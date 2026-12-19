use gpui_openui::{ComponentRegistry, DesignSystemId, OpenUIComponentProps, OpenUIRuntime, Value};
use gtm_brain_gpui::actions::{BrainActionPayload, noop_action_dispatcher};
use gtm_brain_gpui::app::{DesktopCliArgs, infer_studio_from_prompt};
use gtm_brain_gpui::offline::{StudioKind, offline_program};
use gtm_brain_gpui::relay::{
    RelayEvent, bearer_header_value, drain_bounded, normalize_server_url, parse_sse_frame,
};
use gtm_brain_gpui::studios::{
    AccountBriefStudioProps, BaseDocWorkshopProps, CaptionProps, ChartProps,
    DealHealthCockpitProps, QuoteProps, WaitingOnMeBoardProps, WarmNetworkQueueProps,
    register_gtm_brain_studios,
};

fn build_runtime() -> OpenUIRuntime {
    let mut reg = ComponentRegistry::with_builtins();
    reg.register_extras();
    register_gtm_brain_studios(&mut reg, noop_action_dispatcher());
    OpenUIRuntime::new(reg)
}

#[test]
fn sse_frame_parser_handles_all_live_relay_events() {
    let snap = parse_sse_frame(
        "snapshot",
        r#"{"id":"s1","prompt":"What is waiting on me?","studio":"waiting-on-me","provider":"demo","program":"root = Text(\"ok\")","retried":false,"usedFallback":false,"timestamp":"2026-12-13T10:00:00Z"}"#,
    );
    assert!(matches!(snap, Some(RelayEvent::Snapshot(p)) if p.studio == "waiting-on-me"));

    let start = parse_sse_frame(
        "start",
        r#"{"id":"s2","prompt":"Show Q4 deal health","studio":"deal-health","provider":"anthropic","model":"claude-sonnet-4","timestamp":"2026-12-13T10:01:00Z"}"#,
    );
    assert!(
        matches!(start, Some(RelayEvent::Start(p)) if p.provider == "anthropic" && p.model.as_deref() == Some("claude-sonnet-4"))
    );

    let chunk = parse_sse_frame("chunk", r#"{"id":"s2","chunk":"root = Col([c1])\n"}"#);
    assert!(matches!(chunk, Some(RelayEvent::Chunk(p)) if p.chunk.contains("root = Col")));

    let done = parse_sse_frame(
        "done",
        r#"{"id":"s2","studio":"deal-health","provider":"anthropic","totalBytes":412,"timestamp":"2026-12-13T10:01:02Z"}"#,
    );
    assert!(matches!(done, Some(RelayEvent::Done(p)) if p.total_bytes == 412));

    let updated = parse_sse_frame(
        "brain_updated",
        r#"{"actionType":"approval.resolve","message":"Approved apr-1","updatedAt":"2026-12-13T10:02:00Z","counts":{"approvals":2}}"#,
    );
    assert!(
        matches!(updated, Some(RelayEvent::BrainUpdated(p)) if p.action_type == "approval.resolve")
    );

    assert!(parse_sse_frame("unknown", "{}").is_none());
    assert!(parse_sse_frame("chunk", "   ").is_none());
    assert!(parse_sse_frame("chunk", "not-json").is_none());
}

#[test]
fn all_five_offline_studios_parse_and_decode_typed_props() {
    let mut rt = build_runtime();

    for &studio in StudioKind::ALL {
        let src = offline_program(studio);
        let eval = rt.set_source(&src);
        assert!(
            eval.errors.is_empty(),
            "studio {:?} had eval errors: {:?}",
            studio,
            eval.errors
        );
        let root = eval.root.as_ref().expect("evaluated root element");
        let children = root
            .props
            .values()
            .next()
            .and_then(|v| match v.unwrap_binding() {
                Value::Array(arr) => Some(arr),
                _ => None,
            })
            .expect("Col children array");
        let studio_node = match children.first().map(Value::unwrap_binding) {
            Some(Value::Element(el)) => el,
            other => panic!("expected studio element inside Col, got {other:?}"),
        };

        match studio {
            StudioKind::WaitingOnMe => {
                let props = WaitingOnMeBoardProps::from_element_node(studio_node)
                    .expect("WaitingOnMeBoardProps decode");
                assert_eq!(props.approvals.len(), 3);
                assert_eq!(props.questions.len(), 2);
                assert_eq!(props.workflow_steps.len(), 2);
            }
            StudioKind::AccountBrief => {
                let props = AccountBriefStudioProps::from_element_node(studio_node)
                    .expect("AccountBriefStudioProps decode");
                assert_eq!(props.selected_account_id, "acme-retail");
                assert_eq!(props.accounts.len(), 2);
            }
            StudioKind::DealHealth => {
                let props = DealHealthCockpitProps::from_element_node(studio_node)
                    .expect("DealHealthCockpitProps decode");
                assert_eq!(props.deals.len(), 4);
                assert_eq!(props.economics.len(), 4);
            }
            StudioKind::BaseDocs => {
                let props = BaseDocWorkshopProps::from_element_node(studio_node)
                    .expect("BaseDocWorkshopProps decode");
                assert_eq!(props.active_slug, "strategy");
                assert_eq!(props.base_docs.len(), 3);
            }
            StudioKind::WarmNetwork => {
                let props = WarmNetworkQueueProps::from_element_node(studio_node)
                    .expect("WarmNetworkQueueProps decode");
                assert_eq!(props.warm_queue.len(), 2);
                assert_eq!(props.default_tone, "Concise");
            }
        }
    }
}

#[test]
fn adhoc_intelligent_ui_adapters_decode_cleanly() {
    let mut rt = build_runtime();
    let program = r#"
c = Caption("Q4 recurring objections")
q = Quote("No telemetry payload can traverse US-East", "Lars Lindqvist - Bergstrom Industrial")
ch = Chart("bar", [{"stage": "Discovery", "arr": 96}, {"stage": "Negotiation", "arr": 148}], "stage", ["arr"], "currency", false, 200)
root = Col([c, q, ch], 12)
"#;
    let eval = rt.set_source(program);
    assert!(eval.errors.is_empty(), "errors: {:?}", eval.errors);
    let root = eval.root.as_ref().expect("root");
    let children = match root.props.values().next().unwrap().unwrap_binding() {
        Value::Array(arr) => arr,
        _ => panic!("expected array"),
    };
    fn as_el(v: &Value) -> &gpui_openui::ElementNode {
        match v.unwrap_binding() {
            Value::Element(el) => el,
            other => panic!("expected element, got {other:?}"),
        }
    }

    let cap = CaptionProps::from_element_node(as_el(&children[0])).unwrap();
    assert_eq!(cap.text, "Q4 recurring objections");

    let quote = QuoteProps::from_element_node(as_el(&children[1])).unwrap();
    assert!(quote.quote.contains("US-East"));
    assert!(quote.attribution.unwrap().contains("Lars Lindqvist"));

    let chart = ChartProps::from_element_node(as_el(&children[2])).unwrap();
    assert_eq!(chart.kind, "bar");
    assert_eq!(chart.x_key, "stage");
    assert_eq!(chart.y_keys, vec!["arr".to_string()]);
    assert_eq!(chart.data.len(), 2);
}

#[test]
fn brain_action_wire_payloads_match_nextjs_api_contract() {
    let apr = BrainActionPayload::ApprovalResolve {
        id: "apr-1".into(),
        decision: "approved".into(),
    }
    .to_wire_json();
    assert_eq!(apr["type"], "approval.resolve");
    assert_eq!(apr["id"], "apr-1");
    assert_eq!(apr["decision"], "approved");

    let q = BrainActionPayload::QuestionAnswer {
        id: "q-1".into(),
        answer: "Confirmed March 2 kickoff".into(),
    }
    .to_wire_json();
    assert_eq!(q["type"], "question.answer");
    assert_eq!(q["answer"], "Confirmed March 2 kickoff");

    let wf = BrainActionPayload::WorkflowComplete {
        id: "wf-1".into(),
        completed: Some(true),
    }
    .to_wire_json();
    assert_eq!(wf["type"], "workflow.complete");
    assert_eq!(wf["completed"], true);

    let doc = BrainActionPayload::BaseDocSave {
        slug: "strategy".into(),
        content: "# Updated".into(),
    }
    .to_wire_json();
    assert_eq!(doc["type"], "baseDoc.save");
    assert_eq!(doc["slug"], "strategy");

    let warm = BrainActionPayload::WarmQueueMarkSent {
        id: "wq-1".into(),
        tone: "Concise".into(),
        message: Some("Checking in".into()),
    }
    .to_wire_json();
    assert_eq!(warm["type"], "warmQueue.markSent");
    assert_eq!(warm["tone"], "Concise");
    assert_eq!(warm["message"], "Checking in");

    let reset = BrainActionPayload::DemoReset.to_wire_json();
    assert_eq!(reset["type"], "demo.reset");
}

#[test]
fn cli_args_and_url_normalization_parse_correctly() {
    let args: Vec<String> = [
        "--server",
        "http://127.0.0.1:3000///",
        "--studio",
        "deal-health",
        "--design-system",
        "tokyo",
        "--no-inspector",
        "--width",
        "1280",
        "--height",
        "800",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();

    let cfg = DesktopCliArgs::parse_from(&args);
    assert_eq!(cfg.server_url, "http://127.0.0.1:3000");
    assert!(!cfg.offline);
    assert_eq!(cfg.studio, StudioKind::DealHealth);
    assert!(cfg.studio_explicit);
    assert_eq!(cfg.design_system, DesignSystemId::TokyoNight);
    assert!(!cfg.inspector_open);
    assert_eq!(cfg.width, 1280.0);
    assert_eq!(cfg.height, 800.0);
    assert_eq!(
        normalize_server_url("http://localhost:3000/"),
        "http://localhost:3000"
    );
}

#[test]
fn api_token_config_and_bearer_header_work() {
    assert_eq!(bearer_header_value(None), None);
    assert_eq!(bearer_header_value(Some("")), None);
    assert_eq!(bearer_header_value(Some("   ")), None);
    assert_eq!(
        bearer_header_value(Some("  gtm-secret-token  ")),
        Some("Bearer gtm-secret-token".to_string())
    );

    let from_env = DesktopCliArgs::parse_from_with_env(&[], Some("env-token-123"));
    assert_eq!(from_env.api_token.as_deref(), Some("env-token-123"));

    let args: Vec<String> = ["--token", "cli-token-456"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    let overridden = DesktopCliArgs::parse_from_with_env(&args, Some("env-token-123"));
    assert_eq!(overridden.api_token.as_deref(), Some("cli-token-456"));

    let empty_env = DesktopCliArgs::parse_from_with_env(&[], Some("   "));
    assert_eq!(empty_env.api_token, None);
}

#[test]
fn offline_studio_inference_matches_web_precedence_and_drain_is_bounded() {
    // Waiting on me takes precedence over account/deal keywords (matches Web detectStudioFromPrompt)
    assert_eq!(
        infer_studio_from_prompt("waiting on me for the Acme deal"),
        Some(StudioKind::WaitingOnMe)
    );
    assert_eq!(
        infer_studio_from_prompt("brief me on Acme Retail"),
        Some(StudioKind::AccountBrief)
    );
    assert_eq!(
        infer_studio_from_prompt("show Q4 deal health"),
        Some(StudioKind::DealHealth)
    );
    assert_eq!(
        infer_studio_from_prompt("edit strategy.md"),
        Some(StudioKind::BaseDocs)
    );
    assert_eq!(
        infer_studio_from_prompt("prepare warm-network follow-ups"),
        Some(StudioKind::WarmNetwork)
    );

    // drain_bounded stops strictly at max_bytes even on larger streams
    let payload = vec![b'x'; 4096];
    let drained = drain_bounded(payload.as_slice(), 1024).expect("bounded drain");
    assert_eq!(drained, 1024);
}
