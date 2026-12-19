use std::io::{BufRead, BufReader, Read};
use std::thread;
use std::time::Duration;

use async_channel::{Receiver, unbounded};
use serde::{Deserialize, Serialize};
use serde_json::{Value as JsonValue, json};

use crate::actions::BrainActionPayload;

/// Maximum bytes accepted for a single SSE line (256 KiB cap prevents unbounded OOM).
pub const MAX_RELAY_LINE_BYTES: usize = 256 * 1024;
/// Maximum bytes drained from `POST /api/chat` streaming response (2 MiB cap prevents OOM).
pub const MAX_CHAT_RESPONSE_BYTES: usize = 2 * 1024 * 1024;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const ACTION_TIMEOUT: Duration = Duration::from_secs(20);
const RECONNECT_DELAY: Duration = Duration::from_millis(1500);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamSnapshotPayload {
    pub id: String,
    pub prompt: String,
    pub studio: String,
    pub provider: String,
    #[serde(default)]
    pub model: Option<String>,
    pub program: String,
    #[serde(default)]
    pub retried: bool,
    #[serde(default)]
    pub used_fallback: bool,
    #[serde(default)]
    pub timestamp: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamStartPayload {
    pub id: String,
    pub prompt: String,
    pub studio: String,
    pub provider: String,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub timestamp: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamChunkPayload {
    pub id: String,
    pub chunk: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamDonePayload {
    pub id: String,
    pub studio: String,
    pub provider: String,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub retried: bool,
    #[serde(default)]
    pub used_fallback: bool,
    #[serde(default)]
    pub total_bytes: usize,
    #[serde(default)]
    pub timestamp: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrainUpdatedPayload {
    pub action_type: String,
    pub message: String,
    #[serde(default)]
    pub updated_at: String,
    #[serde(default)]
    pub counts: JsonValue,
}

/// Live events emitted by the `/api/stream/live` SSE relay client.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RelayEvent {
    Connected,
    Disconnected(String),
    Snapshot(StreamSnapshotPayload),
    Start(StreamStartPayload),
    Chunk(StreamChunkPayload),
    Done(StreamDonePayload),
    BrainUpdated(BrainUpdatedPayload),
}

/// Normalize server base URL (trimming trailing slashes).
pub fn normalize_server_url(server: &str) -> String {
    server.trim().trim_end_matches('/').to_string()
}

/// Build an `Authorization` header value (`Bearer <token>`) when a non-empty token is configured.
pub fn bearer_header_value(token: Option<&str>) -> Option<String> {
    token
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(|t| format!("Bearer {t}"))
}

/// Parse a single SSE `(event_name, data_payload)` frame into a typed `RelayEvent`.
pub fn parse_sse_frame(event_name: &str, data_payload: &str) -> Option<RelayEvent> {
    let trimmed = data_payload.trim();
    if trimmed.is_empty() {
        return None;
    }
    match event_name.trim() {
        "snapshot" => serde_json::from_str::<StreamSnapshotPayload>(trimmed)
            .ok()
            .map(RelayEvent::Snapshot),
        "start" => serde_json::from_str::<StreamStartPayload>(trimmed)
            .ok()
            .map(RelayEvent::Start),
        "chunk" => serde_json::from_str::<StreamChunkPayload>(trimmed)
            .ok()
            .map(RelayEvent::Chunk),
        "done" => serde_json::from_str::<StreamDonePayload>(trimmed)
            .ok()
            .map(RelayEvent::Done),
        "brain_updated" => serde_json::from_str::<BrainUpdatedPayload>(trimmed)
            .ok()
            .map(RelayEvent::BrainUpdated),
        _ => None,
    }
}

/// Spawn a background SSE subscriber connected to `<server>/api/stream/live` with automatic
/// reconnection when the Next.js server restarts.
pub fn spawn_live_relay(server_url: String, api_token: Option<String>) -> Receiver<RelayEvent> {
    let (tx, rx) = unbounded();
    let base = normalize_server_url(&server_url);
    let auth_header = bearer_header_value(api_token.as_deref());

    thread::spawn(move || {
        let live_url = format!("{base}/api/stream/live");
        let agent_cfg = ureq::Agent::config_builder()
            .timeout_connect(Some(CONNECT_TIMEOUT))
            .timeout_recv_response(Some(Duration::from_secs(30)))
            // Keepalive comments arrive every 15s from /api/stream/live; 60s body idle timeout
            // safely detects dead sockets and triggers clean reconnect.
            .timeout_recv_body(Some(Duration::from_secs(60)))
            .build();
        let agent: ureq::Agent = agent_cfg.into();

        while !tx.is_closed() {
            let mut req = agent
                .get(&live_url)
                .header("Accept", "text/event-stream")
                .header("Cache-Control", "no-cache");
            if let Some(ref auth) = auth_header {
                req = req.header("Authorization", auth);
            }
            let resp = match req.call() {
                Ok(r) => r,
                Err(err) => {
                    if tx
                        .send_blocking(RelayEvent::Disconnected(format!(
                            "Waiting for {base}: {err}"
                        )))
                        .is_err()
                    {
                        return;
                    }
                    thread::sleep(RECONNECT_DELAY);
                    continue;
                }
            };

            if tx.send_blocking(RelayEvent::Connected).is_err() {
                return;
            }

            let mut reader = BufReader::new(resp.into_body().into_reader());
            let mut raw = Vec::new();
            let mut current_event = String::new();
            let mut data_lines: Vec<String> = Vec::new();

            loop {
                if tx.is_closed() {
                    return;
                }
                raw.clear();
                match read_bounded_line(&mut reader, &mut raw, MAX_RELAY_LINE_BYTES) {
                    Ok(0) => break,
                    Ok(_) => {
                        let line = String::from_utf8_lossy(&raw);
                        let trimmed = line.trim_end_matches(['\r', '\n']);
                        if trimmed.is_empty() {
                            if !data_lines.is_empty() {
                                let joined = data_lines.join("\n");
                                if let Some(ev) = parse_sse_frame(&current_event, &joined)
                                    && tx.send_blocking(ev).is_err()
                                {
                                    return;
                                }
                            }
                            current_event.clear();
                            data_lines.clear();
                            continue;
                        }
                        if trimmed.starts_with(':') {
                            continue;
                        }
                        if let Some(ev_name) = trimmed.strip_prefix("event:") {
                            current_event = ev_name.trim().to_string();
                        } else if let Some(data) = trimmed.strip_prefix("data:") {
                            data_lines.push(data.trim_start().to_string());
                        }
                    }
                    Err(err) => {
                        let _ = tx.send_blocking(RelayEvent::Disconnected(format!(
                            "Relay stream closed: {err}"
                        )));
                        break;
                    }
                }
            }

            if tx.is_closed() {
                return;
            }
            thread::sleep(RECONNECT_DELAY);
        }
    });

    rx
}

/// Dispatch a prompt or studio switch to `POST <server>/api/chat` on a background thread.
/// Because `/api/chat` broadcasts every streamed chunk over `/api/stream/live`, both Web and
/// Native GPUI receive the resulting program simultaneously.
/// Fetch the current brain snapshot and mirror status from `GET <server>/api/brain`.
pub fn fetch_brain_snapshot(
    server_url: String,
    api_token: Option<String>,
) -> Receiver<Result<JsonValue, String>> {
    let (tx, rx) = unbounded();
    let base = normalize_server_url(&server_url);
    let auth_header = bearer_header_value(api_token.as_deref());

    thread::spawn(move || {
        let url = format!("{base}/api/brain");
        let agent_cfg = ureq::Agent::config_builder()
            .timeout_connect(Some(CONNECT_TIMEOUT))
            .timeout_recv_response(Some(ACTION_TIMEOUT))
            .timeout_recv_body(Some(ACTION_TIMEOUT))
            .build();
        let agent: ureq::Agent = agent_cfg.into();

        let mut req = agent.get(&url).header("Accept", "application/json");
        if let Some(ref auth) = auth_header {
            req = req.header("Authorization", auth);
        }

        match req.call() {
            Ok(resp) => match resp.into_body().read_json::<JsonValue>() {
                Ok(val) => {
                    let _ = tx.send_blocking(Ok(val));
                }
                Err(err) => {
                    let _ = tx.send_blocking(Err(format!("GET /api/brain decode failed: {err}")));
                }
            },
            Err(err) => {
                let _ = tx.send_blocking(Err(format!("GET /api/brain failed: {err}")));
            }
        }
    });

    rx
}

pub fn send_chat_prompt(
    server_url: String,
    prompt: Option<String>,
    studio: Option<String>,
    api_token: Option<String>,
) -> Receiver<Result<String, String>> {
    let (tx, rx) = unbounded();
    let base = normalize_server_url(&server_url);
    let auth_header = bearer_header_value(api_token.as_deref());

    thread::spawn(move || {
        let url = format!("{base}/api/chat");
        let agent_cfg = ureq::Agent::config_builder()
            .timeout_connect(Some(CONNECT_TIMEOUT))
            .timeout_recv_response(Some(Duration::from_secs(60)))
            .timeout_recv_body(Some(Duration::from_secs(60)))
            .build();
        let agent: ureq::Agent = agent_cfg.into();

        let mut body = json!({});
        if let Some(map) = body.as_object_mut() {
            if let Some(p) = prompt {
                map.insert("prompt".into(), JsonValue::String(p));
            }
            if let Some(s) = studio {
                map.insert("studio".into(), JsonValue::String(s));
            }
        }

        let mut req = agent.post(&url).header("Content-Type", "application/json");
        if let Some(ref auth) = auth_header {
            req = req.header("Authorization", auth);
        }
        let res = req.send_json(body);

        match res {
            Ok(resp) => {
                let studio_hdr = resp
                    .headers()
                    .get("x-gtm-studio")
                    .and_then(|v| v.to_str().ok())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_string);
                // Drain the streaming response with a hard byte cap so Next.js finishes emitting SSE chunks safely.
                let _ = drain_bounded(resp.into_body().into_reader(), MAX_CHAT_RESPONSE_BYTES);
                let msg = match studio_hdr {
                    Some(st) => format!("Synced {st} across Web + Native GPUI"),
                    None => "Synced prompt across Web + Native GPUI".into(),
                };
                let _ = tx.send_blocking(Ok(msg));
            }
            Err(err) => {
                let _ = tx.send_blocking(Err(format!("POST /api/chat failed: {err}")));
            }
        }
    });

    rx
}

/// Dispatch a structured GTM Brain mutation to `POST <server>/api/brain/actions`.
pub fn send_brain_action(
    server_url: String,
    payload: BrainActionPayload,
    api_token: Option<String>,
) -> Receiver<Result<String, String>> {
    let (tx, rx) = unbounded();
    let base = normalize_server_url(&server_url);
    let auth_header = bearer_header_value(api_token.as_deref());

    thread::spawn(move || {
        let url = format!("{base}/api/brain/actions");
        let agent_cfg = ureq::Agent::config_builder()
            .timeout_connect(Some(CONNECT_TIMEOUT))
            .timeout_recv_response(Some(ACTION_TIMEOUT))
            .timeout_recv_body(Some(ACTION_TIMEOUT))
            .build();
        let agent: ureq::Agent = agent_cfg.into();

        let wire = payload.to_wire_json();
        let mut req = agent.post(&url).header("Content-Type", "application/json");
        if let Some(ref auth) = auth_header {
            req = req.header("Authorization", auth);
        }
        match req.send_json(wire) {
            Ok(resp) => {
                let msg = resp
                    .into_body()
                    .read_json::<JsonValue>()
                    .ok()
                    .and_then(|v| {
                        v.get("message")
                            .and_then(|m| m.as_str())
                            .map(str::to_string)
                    })
                    .unwrap_or_else(|| payload.summary());
                let _ = tx.send_blocking(Ok(msg));
            }
            Err(err) => {
                let _ = tx.send_blocking(Err(format!("POST /api/brain/actions failed: {err}")));
            }
        }
    });

    rx
}

/// Drain up to `max_bytes` from a reader without unbounded allocation.
pub fn drain_bounded<R: Read>(reader: R, max_bytes: usize) -> std::io::Result<usize> {
    let mut limited = reader.take(max_bytes as u64);
    let mut scratch = [0u8; 8192];
    let mut total = 0usize;
    loop {
        let n = limited.read(&mut scratch)?;
        if n == 0 {
            return Ok(total);
        }
        total += n;
    }
}

fn read_bounded_line<R: BufRead>(
    reader: &mut R,
    buf: &mut Vec<u8>,
    max_bytes: usize,
) -> std::io::Result<usize> {
    let mut total = 0usize;
    loop {
        let available = reader.fill_buf()?;
        if available.is_empty() {
            return Ok(total);
        }
        let newline_pos = available.iter().position(|&b| b == b'\n');
        let consume = match newline_pos {
            Some(pos) => pos + 1,
            None => available.len(),
        };
        if total + consume > max_bytes {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("SSE line exceeded {max_bytes} byte safety limit"),
            ));
        }
        buf.extend_from_slice(&available[..consume]);
        reader.consume(consume);
        total += consume;
        if newline_pos.is_some() {
            return Ok(total);
        }
    }
}
