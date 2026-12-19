use std::collections::VecDeque;
use std::env;
use std::sync::Arc;

use async_channel::unbounded;
use gpui_openui::gpui::{
    AnyElement, App, Bounds, Context, Entity, FocusHandle, FontWeight, KeyDownEvent, Render,
    SharedString, Window, WindowBounds, WindowOptions, div, prelude::*, px, size,
};
use gpui_openui::{ComponentRegistry, DesignSystemId, OpenUIRenderer, Theme};
use gpui_platform::application;

use crate::actions::{BrainActionDispatcher, BrainActionPayload};
use crate::offline::{StudioKind, offline_program};
use crate::relay::{
    RelayEvent, normalize_server_url, send_brain_action, send_chat_prompt, spawn_live_relay,
};
use crate::studios::register_gtm_brain_studios;

const MAX_EVENT_LOG: usize = 12;

/// CLI configuration for the GTM Brain native GPUI desktop companion.
#[derive(Debug, Clone, PartialEq)]
pub struct DesktopCliArgs {
    pub server_url: String,
    pub api_token: Option<String>,
    pub offline: bool,
    pub studio: StudioKind,
    pub studio_explicit: bool,
    pub design_system: DesignSystemId,
    pub inspector_open: bool,
    pub width: f32,
    pub height: f32,
}

impl Default for DesktopCliArgs {
    fn default() -> Self {
        Self {
            server_url: "http://localhost:3000".into(),
            api_token: None,
            offline: false,
            studio: StudioKind::WaitingOnMe,
            studio_explicit: false,
            design_system: DesignSystemId::ShadcnPaper,
            inspector_open: true,
            width: 1440.0,
            height: 900.0,
        }
    }
}

impl DesktopCliArgs {
    pub fn from_env() -> Self {
        let args: Vec<String> = env::args().skip(1).collect();
        let env_token = env::var("GTM_API_TOKEN").ok();
        Self::parse_from_with_env(&args, env_token.as_deref())
    }

    pub fn parse_from(args: &[String]) -> Self {
        Self::parse_from_with_env(args, None)
    }

    pub fn parse_from_with_env(args: &[String], env_token: Option<&str>) -> Self {
        let mut cfg = Self {
            api_token: env_token
                .map(str::trim)
                .filter(|t| !t.is_empty())
                .map(str::to_string),
            ..Self::default()
        };
        let mut i = 0;
        while i < args.len() {
            match args[i].as_str() {
                "--server" if i + 1 < args.len() => {
                    i += 1;
                    cfg.server_url = normalize_server_url(&args[i]);
                }
                "--token" if i + 1 < args.len() => {
                    i += 1;
                    let trimmed = args[i].trim();
                    cfg.api_token = if trimmed.is_empty() {
                        None
                    } else {
                        Some(trimmed.to_string())
                    };
                }
                "--offline" => {
                    cfg.offline = true;
                }
                "--studio" if i + 1 < args.len() => {
                    i += 1;
                    if let Some(st) = StudioKind::parse(&args[i]) {
                        cfg.studio = st;
                        cfg.studio_explicit = true;
                    }
                }
                "--design-system" | "--ds" if i + 1 < args.len() => {
                    i += 1;
                    if let Some(ds) = DesignSystemId::parse(&args[i]) {
                        cfg.design_system = ds;
                    }
                }
                "--inspector" => cfg.inspector_open = true,
                "--no-inspector" => cfg.inspector_open = false,
                "--width" if i + 1 < args.len() => {
                    i += 1;
                    if let Ok(w) = args[i].parse::<f32>() {
                        cfg.width = w.clamp(800.0, 2560.0);
                    }
                }
                "--height" if i + 1 < args.len() => {
                    i += 1;
                    if let Ok(h) = args[i].parse::<f32>() {
                        cfg.height = h.clamp(600.0, 1600.0);
                    }
                }
                _ => {}
            }
            i += 1;
        }
        cfg
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum ConnectionStatus {
    Offline,
    Connecting,
    Connected,
    Reconnecting(String),
}

pub struct GtmBrainDesktopApp {
    renderer: Entity<OpenUIRenderer>,
    args: DesktopCliArgs,
    design_system: DesignSystemId,
    active_studio: StudioKind,
    active_prompt: String,
    active_provider: String,
    connection: ConnectionStatus,
    inspector_open: bool,
    prompt_draft: String,
    prompt_focus: FocusHandle,
    toast: Option<(bool, String)>,
    event_log: VecDeque<String>,
    received_live_program: bool,
    live_chunks_received: usize,
}

impl GtmBrainDesktopApp {
    pub fn new(args: DesktopCliArgs, cx: &mut Context<Self>) -> Self {
        let (action_tx, action_rx) = unbounded::<BrainActionPayload>();
        let dispatcher: BrainActionDispatcher = Arc::new(move |payload| {
            let _ = action_tx.try_send(payload);
        });

        let theme = Theme::preset(args.design_system);
        let initial_program = offline_program(args.studio);
        let initial_prompt = args.studio.default_prompt().to_string();

        let renderer = cx.new(|cx| {
            let mut reg = ComponentRegistry::with_builtins();
            reg.register_extras();
            register_gtm_brain_studios(&mut reg, dispatcher);
            let mut r = OpenUIRenderer::new(reg, theme, cx);
            r.set_empty_state_message(
                "Waiting for OpenUI Lang stream from GTM Brain server (/api/stream/live).",
            );
            r.set_source(&initial_program, cx);
            r
        });

        let connection = if args.offline {
            ConnectionStatus::Offline
        } else {
            ConnectionStatus::Connecting
        };

        let mut app = Self {
            renderer,
            design_system: args.design_system,
            active_studio: args.studio,
            active_prompt: initial_prompt,
            active_provider: if args.offline {
                "offline-northstar".into()
            } else {
                "awaiting-stream".into()
            },
            connection,
            inspector_open: args.inspector_open,
            prompt_draft: String::new(),
            prompt_focus: cx.focus_handle(),
            toast: None,
            event_log: VecDeque::new(),
            received_live_program: false,
            live_chunks_received: 0,
            args: args.clone(),
        };

        app.push_log(if args.offline {
            format!("Offline demo ready ({})", args.studio.label())
        } else {
            format!("Connecting to {}/api/stream/live", args.server_url)
        });

        // Listen for interactive write-back actions emitted by native GPUI studio widgets.
        cx.spawn(async move |this, cx| {
            while let Ok(payload) = action_rx.recv().await {
                let res = this.update(cx, |app, cx| {
                    app.handle_brain_action(payload, cx);
                });
                if res.is_err() {
                    break;
                }
            }
        })
        .detach();

        // Start background SSE live mirror subscriber when running in live dual-surface mode.
        if !args.offline {
            let relay_rx = spawn_live_relay(args.server_url.clone(), args.api_token.clone());
            cx.spawn(async move |this, cx| {
                while let Ok(event) = relay_rx.recv().await {
                    let res = this.update(cx, |app, cx| {
                        app.handle_relay_event(event, cx);
                    });
                    if res.is_err() {
                        break;
                    }
                }
            })
            .detach();
        }

        app
    }

    fn push_log(&mut self, entry: String) {
        self.event_log.push_front(entry);
        while self.event_log.len() > MAX_EVENT_LOG {
            self.event_log.pop_back();
        }
    }

    fn set_design_system(&mut self, ds: DesignSystemId, cx: &mut Context<Self>) {
        self.design_system = ds;
        let next = Theme::preset(ds);
        self.renderer.update(cx, |r, cx| r.set_theme(next, cx));
        self.push_log(format!("Design system -> {}", ds.label()));
        cx.notify();
    }

    fn switch_studio(&mut self, studio: StudioKind, cx: &mut Context<Self>) {
        self.active_studio = studio;
        self.active_prompt = studio.default_prompt().to_string();
        if self.args.offline {
            let src = offline_program(studio);
            self.renderer.update(cx, |r, cx| r.set_source(&src, cx));
            self.active_provider = "offline-northstar".into();
            self.toast = Some((true, format!("Loaded {} (offline demo)", studio.label())));
            self.push_log(format!("Offline switch -> {}", studio.label()));
            cx.notify();
            return;
        }

        self.dispatch_chat_prompt(None, Some(studio.api_id().to_string()), cx);
    }

    fn dispatch_chat_prompt(
        &mut self,
        prompt: Option<String>,
        studio: Option<String>,
        cx: &mut Context<Self>,
    ) {
        if let Some(ref p) = prompt {
            self.active_prompt = p.clone();
        }
        if self.args.offline {
            let target = studio
                .as_deref()
                .and_then(StudioKind::parse)
                .or_else(|| prompt.as_deref().and_then(infer_studio_from_prompt))
                .unwrap_or(self.active_studio);
            self.switch_studio(target, cx);
            return;
        }

        let label = prompt
            .clone()
            .or_else(|| studio.clone())
            .unwrap_or_else(|| "refresh".into());
        self.toast = Some((true, format!("Syncing \"{label}\" via POST /api/chat...")));
        self.push_log(format!("POST /api/chat -> {label}"));
        let rx = send_chat_prompt(
            self.args.server_url.clone(),
            prompt,
            studio,
            self.args.api_token.clone(),
        );
        cx.spawn(async move |this, cx| {
            if let Ok(result) = rx.recv().await {
                let _ = this.update(cx, |app, cx| match result {
                    Ok(msg) => {
                        app.toast = Some((true, msg));
                        cx.notify();
                    }
                    Err(err) => {
                        app.toast = Some((false, err.clone()));
                        app.push_log(err);
                        cx.notify();
                    }
                });
            }
        })
        .detach();
        cx.notify();
    }

    fn handle_brain_action(&mut self, payload: BrainActionPayload, cx: &mut Context<Self>) {
        let summary = payload.summary();
        if self.args.offline {
            self.toast = Some((true, format!("Offline demo action: {summary}")));
            self.push_log(format!("Offline action -> {summary}"));
            cx.notify();
            return;
        }

        self.toast = Some((true, format!("Saving {summary} to /api/brain/actions...")));
        self.push_log(format!("POST /api/brain/actions -> {summary}"));
        let rx = send_brain_action(
            self.args.server_url.clone(),
            payload,
            self.args.api_token.clone(),
        );
        cx.spawn(async move |this, cx| {
            if let Ok(result) = rx.recv().await {
                let _ = this.update(cx, |app, cx| match result {
                    Ok(msg) => {
                        app.toast = Some((true, msg.clone()));
                        app.push_log(format!("Saved -> {msg}"));
                        cx.notify();
                    }
                    Err(err) => {
                        app.toast = Some((false, err.clone()));
                        app.push_log(err);
                        cx.notify();
                    }
                });
            }
        })
        .detach();
        cx.notify();
    }

    fn handle_relay_event(&mut self, event: RelayEvent, cx: &mut Context<Self>) {
        match event {
            RelayEvent::Connected => {
                self.connection = ConnectionStatus::Connected;
                self.push_log(format!("SSE connected ({})", self.server_host()));
                if self.args.studio_explicit && !self.received_live_program {
                    self.dispatch_chat_prompt(
                        None,
                        Some(self.args.studio.api_id().to_string()),
                        cx,
                    );
                }
            }
            RelayEvent::Disconnected(reason) => {
                self.connection = ConnectionStatus::Reconnecting(reason.clone());
                self.push_log(reason);
            }
            RelayEvent::Snapshot(snap) => {
                self.received_live_program = true;
                if let Some(st) = StudioKind::parse(&snap.studio) {
                    self.active_studio = st;
                }
                self.active_prompt = snap.prompt;
                self.active_provider = match snap.model {
                    Some(m) if !m.is_empty() => format!("{}/{}", snap.provider, m),
                    _ => snap.provider,
                };
                self.renderer
                    .update(cx, |r, cx| r.set_source(&snap.program, cx));
                self.push_log(format!(
                    "Snapshot synced ({}, {} bytes)",
                    snap.studio,
                    snap.program.len()
                ));
            }
            RelayEvent::Start(start) => {
                self.received_live_program = true;
                self.live_chunks_received = 0;
                if let Some(st) = StudioKind::parse(&start.studio) {
                    self.active_studio = st;
                }
                self.active_prompt = start.prompt.clone();
                self.active_provider = match start.model {
                    Some(m) if !m.is_empty() => format!("{}/{}", start.provider, m),
                    _ => start.provider,
                };
                self.renderer.update(cx, |r, cx| r.reset(cx));
                self.push_log(format!("Stream start ({})", start.studio));
            }
            RelayEvent::Chunk(chunk) => {
                self.live_chunks_received += 1;
                self.renderer
                    .update(cx, |r, cx| r.push_chunk(&chunk.chunk, cx));
            }
            RelayEvent::Done(done) => {
                if let Some(st) = StudioKind::parse(&done.studio) {
                    self.active_studio = st;
                }
                self.renderer.update(cx, |r, cx| r.finish_stream(cx));
                self.toast = Some((
                    true,
                    format!(
                        "Synced {} ({} chunks, {} bytes)",
                        done.studio, self.live_chunks_received, done.total_bytes
                    ),
                ));
                self.push_log(format!(
                    "Stream done ({}, {} bytes)",
                    done.studio, done.total_bytes
                ));
            }
            RelayEvent::BrainUpdated(updated) => {
                self.toast = Some((true, format!("Brain updated: {}", updated.message)));
                self.push_log(format!(
                    "brain_updated ({}): {}",
                    updated.action_type, updated.message
                ));
                // Re-sync the active studio so mutations from either Web or GPUI reflect immediately.
                self.dispatch_chat_prompt(None, Some(self.active_studio.api_id().to_string()), cx);
            }
        }
        cx.notify();
    }

    fn handle_prompt_keydown(
        &mut self,
        event: &KeyDownEvent,
        _window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let key = event.keystroke.key.as_str();
        match key {
            "enter" => {
                let trimmed = self.prompt_draft.trim().to_string();
                if !trimmed.is_empty() {
                    self.prompt_draft.clear();
                    self.dispatch_chat_prompt(Some(trimmed), None, cx);
                }
            }
            "backspace" => {
                self.prompt_draft.pop();
                cx.notify();
            }
            "escape" => {
                self.prompt_draft.clear();
                cx.notify();
            }
            _ => {
                if !event.keystroke.modifiers.control
                    && !event.keystroke.modifiers.platform
                    && let Some(ch) = &event.keystroke.key_char
                    && !ch.chars().any(char::is_control)
                {
                    self.prompt_draft.push_str(ch);
                    cx.notify();
                }
            }
        }
    }

    fn server_host(&self) -> String {
        self.args
            .server_url
            .trim_start_matches("http://")
            .trim_start_matches("https://")
            .to_string()
    }

    fn render_header(&self, t: &Theme, cx: &mut Context<Self>) -> AnyElement {
        let (dot_color, pill_bg, pill_fg, pill_text) = match &self.connection {
            ConnectionStatus::Connected => (
                t.success,
                t.success_soft,
                t.success,
                format!("Live Mirror · {}", self.server_host()),
            ),
            ConnectionStatus::Connecting | ConnectionStatus::Reconnecting(_) => (
                t.warning,
                t.warning_soft,
                t.warning,
                format!("Connecting · {}", self.server_host()),
            ),
            ConnectionStatus::Offline => (
                t.text_muted,
                t.bg_subtle,
                t.text_secondary,
                "Offline Demo · Northstar".into(),
            ),
        };

        let mut studio_tabs = div()
            .flex()
            .flex_row()
            .items_center()
            .gap(px(4.0))
            .p(px(3.0))
            .rounded(px(t.radius_md))
            .bg(t.bg_canvas)
            .border_1()
            .border_color(t.border);

        for &studio in StudioKind::ALL {
            let active = studio == self.active_studio;
            studio_tabs = studio_tabs.child(
                div()
                    .id(SharedString::from(format!(
                        "studio-tab-{}",
                        studio.api_id()
                    )))
                    .cursor_pointer()
                    .px(px(10.0))
                    .py(px(5.0))
                    .rounded(px(t.radius_sm))
                    .text_size(px(12.0))
                    .font_weight(FontWeight::MEDIUM)
                    .when(active, |s| {
                        s.bg(t.bg_surface)
                            .text_color(t.text_primary)
                            .border_1()
                            .border_color(t.border_strong)
                    })
                    .when(!active, |s| {
                        s.text_color(t.text_secondary)
                            .hover(|h| h.bg(t.bg_hover).text_color(t.text_primary))
                    })
                    .on_click(cx.listener(move |app, _, _, cx| app.switch_studio(studio, cx)))
                    .child(studio.label()),
            );
        }

        let inspector_active = self.inspector_open;
        div()
            .flex()
            .flex_row()
            .w_full()
            .h(px(52.0))
            .px(px(16.0))
            .items_center()
            .justify_between()
            .gap(px(12.0))
            .bg(t.bg_surface)
            .border_b_1()
            .border_color(t.border)
            .child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(10.0))
                    .child(
                        div()
                            .w(px(26.0))
                            .h(px(26.0))
                            .rounded(px(t.radius_sm))
                            .bg(t.accent)
                            .flex()
                            .items_center()
                            .justify_center()
                            .text_size(px(11.5))
                            .font_weight(FontWeight::BOLD)
                            .text_color(t.text_on_accent)
                            .child("GB"),
                    )
                    .child(
                        div()
                            .text_size(px(13.5))
                            .font_weight(FontWeight::BOLD)
                            .text_color(t.text_primary)
                            .child("GTM Brain · Native GPUI"),
                    )
                    .child(
                        div()
                            .flex()
                            .flex_row()
                            .items_center()
                            .gap(px(6.0))
                            .px(px(9.0))
                            .py(px(3.5))
                            .rounded(px(999.0))
                            .bg(pill_bg)
                            .child(div().w(px(7.0)).h(px(7.0)).rounded(px(999.0)).bg(dot_color))
                            .child(
                                div()
                                    .font_family(t.font_mono)
                                    .text_size(px(10.5))
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(pill_fg)
                                    .child(pill_text),
                            ),
                    ),
            )
            .child(studio_tabs)
            .child(
                div().flex().flex_row().items_center().gap(px(6.0)).child(
                    div()
                        .id("toggle-inspector")
                        .cursor_pointer()
                        .px(px(10.0))
                        .py(px(5.0))
                        .rounded(px(t.radius_sm))
                        .border_1()
                        .text_size(px(11.5))
                        .font_weight(FontWeight::MEDIUM)
                        .when(inspector_active, |s| {
                            s.bg(t.accent_soft)
                                .border_color(t.accent)
                                .text_color(t.accent)
                        })
                        .when(!inspector_active, |s| {
                            s.bg(t.bg_canvas)
                                .border_color(t.border)
                                .text_color(t.text_secondary)
                        })
                        .on_click(cx.listener(|app, _, _, cx| {
                            app.inspector_open = !app.inspector_open;
                            cx.notify();
                        }))
                        .child(if inspector_active {
                            "Perf HUD: On"
                        } else {
                            "Perf HUD"
                        }),
                ),
            )
            .into_any_element()
    }

    fn render_design_system_bar(&self, t: &Theme, cx: &mut Context<Self>) -> AnyElement {
        let r = self.renderer.read(cx);
        let parse_us = r.parse_time_us();
        let eval_us = r.eval_time_us();
        crate::hud::render_design_system_strip(
            self.design_system,
            parse_us,
            eval_us,
            t,
            Self::set_design_system,
            cx,
        )
    }

    fn render_inspector(&self, t: &Theme, cx: &mut Context<Self>) -> AnyElement {
        let renderer = self.renderer.read(cx);
        crate::hud::render_perf_hud(
            renderer,
            t,
            &self.active_provider,
            &self.active_prompt,
            &self.event_log,
        )
    }

    fn render_prompt_bar(&self, t: &Theme, cx: &mut Context<Self>) -> AnyElement {
        let quick_prompts: &[(&str, &str)] = &[
            (
                "objections",
                "Show me recurring customer objections with quotes",
            ),
            ("deal-risk", "Show Q4 deal health and pipeline risk"),
            ("acme-brief", "Show account brief for Acme Retail"),
        ];

        let mut quick_row = div().flex().flex_row().items_center().gap(px(6.0));
        for &(id, prompt) in quick_prompts {
            let prompt_owned = prompt.to_string();
            quick_row = quick_row.child(
                div()
                    .id(SharedString::from(format!("quick-prompt-{id}")))
                    .cursor_pointer()
                    .px(px(9.0))
                    .py(px(5.0))
                    .rounded(px(t.radius_sm))
                    .bg(t.bg_canvas)
                    .border_1()
                    .border_color(t.border)
                    .hover(|h| h.bg(t.bg_hover))
                    .text_size(px(11.0))
                    .text_color(t.text_secondary)
                    .on_click(cx.listener(move |app, _, _, cx| {
                        app.dispatch_chat_prompt(Some(prompt_owned.clone()), None, cx);
                    }))
                    .child(prompt),
            );
        }

        let input_display = if self.prompt_draft.is_empty() {
            "Type a GTM Brain prompt and press Enter to stream to Web + Native GPUI...".to_string()
        } else {
            format!("{}|", self.prompt_draft)
        };
        let has_draft = !self.prompt_draft.is_empty();

        div()
            .flex()
            .flex_row()
            .w_full()
            .h(px(54.0))
            .px(px(16.0))
            .items_center()
            .justify_between()
            .gap(px(10.0))
            .bg(t.bg_surface)
            .border_t_1()
            .border_color(t.border)
            .child(
                div()
                    .id("prompt-input")
                    .track_focus(&self.prompt_focus)
                    .on_key_down(cx.listener(Self::handle_prompt_keydown))
                    .cursor_text()
                    .flex_1()
                    .min_w_0()
                    .px(px(12.0))
                    .py(px(7.0))
                    .rounded(px(t.radius_md))
                    .bg(t.bg_canvas)
                    .border_1()
                    .border_color(if has_draft { t.accent } else { t.border_strong })
                    .text_size(px(12.0))
                    .text_color(if has_draft {
                        t.text_primary
                    } else {
                        t.text_muted
                    })
                    .child(input_display),
            )
            .child(quick_row)
            .child(
                div()
                    .id("reset-demo-btn")
                    .cursor_pointer()
                    .px(px(10.0))
                    .py(px(6.0))
                    .rounded(px(t.radius_sm))
                    .bg(t.bg_canvas)
                    .border_1()
                    .border_color(t.border)
                    .hover(|h| h.bg(t.bg_hover))
                    .text_size(px(11.0))
                    .font_weight(FontWeight::MEDIUM)
                    .text_color(t.text_secondary)
                    .on_click(cx.listener(|app, _, _, cx| {
                        app.handle_brain_action(BrainActionPayload::DemoReset, cx);
                    }))
                    .child("Reset Demo"),
            )
            .into_any_element()
    }
}

impl Render for GtmBrainDesktopApp {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let t = self.renderer.read(cx).theme().clone();

        let mut canvas_inner = div()
            .flex()
            .flex_col()
            .w_full()
            .max_w(px(1180.0))
            .mx_auto()
            .gap(px(14.0))
            .p(px(20.0));

        if let Some((ok, ref msg)) = self.toast {
            canvas_inner = canvas_inner.child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .justify_between()
                    .px(px(12.0))
                    .py(px(8.0))
                    .rounded(px(t.radius_md))
                    .bg(if ok { t.success_soft } else { t.danger_soft })
                    .border_1()
                    .border_color(if ok { t.success } else { t.danger })
                    .child(
                        div()
                            .font_family(t.font_mono)
                            .text_size(px(11.5))
                            .font_weight(FontWeight::MEDIUM)
                            .text_color(if ok { t.success } else { t.danger })
                            .child(msg.clone()),
                    ),
            );
        }

        canvas_inner = canvas_inner.child(self.renderer.clone());

        let mut main_body = div().flex().flex_row().flex_1().min_h_0().w_full().child(
            div()
                .id("studio-canvas-scroll")
                .flex_1()
                .min_w_0()
                .h_full()
                .overflow_y_scroll()
                .bg(t.bg_canvas)
                .child(canvas_inner),
        );

        if self.inspector_open {
            main_body = main_body.child(self.render_inspector(&t, cx));
        }

        div()
            .flex()
            .flex_col()
            .size_full()
            .bg(t.bg_canvas)
            .text_color(t.text_primary)
            .child(self.render_header(&t, cx))
            .child(self.render_design_system_bar(&t, cx))
            .child(main_body)
            .child(self.render_prompt_bar(&t, cx))
    }
}

/// Offline-only fallback studio inference aligned with Web's `detectStudioFromPrompt` precedence
/// (`waiting on me` -> `account brief` -> `deal health` -> `base docs` -> `warm network`).
/// In live mode, the desktop companion trusts server-emitted `X-GTM-Studio` / SSE `studio`.
pub fn infer_studio_from_prompt(prompt: &str) -> Option<StudioKind> {
    let lower = prompt.to_ascii_lowercase();
    if lower.contains("waiting on me")
        || lower.contains("waiting")
        || lower.contains("approval")
        || lower.contains("open question")
        || lower.contains("todo")
        || lower.contains("what should i do")
        || lower.contains("inbox")
    {
        Some(StudioKind::WaitingOnMe)
    } else if lower.contains("account brief")
        || lower.contains("brief me")
        || lower.contains("account")
        || lower.contains("brief")
        || lower.contains("committee")
    {
        Some(StudioKind::AccountBrief)
    } else if lower.contains("deal health")
        || lower.contains("stalled")
        || lower.contains("pipeline risk")
        || lower.contains("meddpicc")
        || lower.contains("deal")
        || lower.contains("pipeline")
        || lower.contains("risk")
    {
        Some(StudioKind::DealHealth)
    } else if lower.contains("base doc")
        || lower.contains("strategy.md")
        || lower.contains("icp.md")
        || lower.contains("voice.md")
        || lower.contains("market.md")
        || lower.contains("offer.md")
        || lower.contains("base")
        || lower.contains("strategy")
        || lower.contains("doc")
    {
        Some(StudioKind::BaseDocs)
    } else if lower.contains("warm network")
        || lower.contains("warm-network")
        || lower.contains("follow-up")
        || lower.contains("follow up")
        || lower.contains("reconnect")
        || lower.contains("warm")
    {
        Some(StudioKind::WarmNetwork)
    } else {
        None
    }
}

/// Launch the native GPUI desktop companion window.
pub fn launch_desktop_companion(args: DesktopCliArgs) {
    let width = args.width;
    let height = args.height;
    let mut args_opt = Some(args);

    application().run(move |cx: &mut App| {
        cx.on_window_closed(|cx, _| {
            if cx.windows().is_empty() {
                cx.quit();
            }
        })
        .detach();

        let bounds = Bounds::centered(None, size(px(width), px(height)), cx);
        let cli = args_opt
            .take()
            .expect("application().run callback invoked more than once");
        let opening = cx.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                ..Default::default()
            },
            move |_window, cx| cx.new(|cx| GtmBrainDesktopApp::new(cli, cx)),
        );
        cx.spawn(async move |cx| {
            if let Err(err) = opening.await {
                eprintln!("gtm-brain-gpui: failed to open GPUI window: {err:#}");
                cx.update(|cx| cx.quit());
            }
        })
        .detach();
        cx.activate(true);
    });
}
