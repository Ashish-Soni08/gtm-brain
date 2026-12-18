use gpui_openui::gpui::{AnyElement, FontWeight, Window, div, prelude::*, px};
use gpui_openui::{OpenUIComponent, RenderContext, Value};

use crate::actions::{BrainActionDispatcher, BrainActionPayload};
use crate::studios::{obj_f64, obj_field, obj_str, pill, risk_colors};

/// Native Rust GPUI implementation of `WarmNetworkQueue(title, voiceSummary, warmQueue, defaultTone)`.
#[derive(Debug, Clone, OpenUIComponent)]
#[openui(
    name = "WarmNetworkQueue",
    group = "GTM Brain",
    description = "Warm follow-up outreach queue with tone switching and Mark Sent persistence"
)]
pub struct WarmNetworkQueueProps {
    pub title: String,
    pub voice_summary: String,
    pub warm_queue: Vec<Value>,
    #[openui(default = "Concise")]
    pub default_tone: String,
}

pub fn render(
    props: WarmNetworkQueueProps,
    dispatcher: &BrainActionDispatcher,
    _window: &mut Window,
    ctx: &RenderContext<'_>,
) -> AnyElement {
    let t = ctx.theme;
    let state_key = "__gtm_warm_tone".to_string();
    let active_tone = ctx
        .state_value(&state_key)
        .and_then(Value::as_opt_string)
        .unwrap_or_else(|| props.default_tone.clone());

    let mut tone_bar = div().flex().flex_row().items_center().gap(px(6.0));
    for (idx, tone) in ["Concise", "Warm", "Direct"].into_iter().enumerate() {
        let is_active = active_tone.eq_ignore_ascii_case(tone);
        let on_state = ctx.callbacks.on_state_change.clone();
        let sk = state_key.clone();
        tone_bar = tone_bar.child(
            div()
                .id(ctx.element_id("warm-tone", idx))
                .cursor_pointer()
                .px(px(10.0))
                .py(px(5.0))
                .rounded(px(t.radius_sm))
                .border_1()
                .text_size(px(12.0))
                .font_weight(FontWeight::SEMIBOLD)
                .when(is_active, |s| {
                    s.bg(t.accent_soft)
                        .border_color(t.accent)
                        .text_color(t.accent)
                })
                .when(!is_active, |s| {
                    s.bg(t.bg_surface)
                        .border_color(t.border)
                        .text_color(t.text_secondary)
                        .hover(|h| h.bg(t.bg_hover))
                })
                .on_click(move |_, _, _| {
                    (on_state)(sk.clone(), Value::String(tone.into()));
                })
                .child(tone),
        );
    }

    let header = div()
        .flex()
        .flex_col()
        .w_full()
        .gap(px(6.0))
        .child(
            div()
                .flex()
                .flex_row()
                .items_center()
                .justify_between()
                .child(
                    div()
                        .text_size(px(21.0))
                        .font_weight(FontWeight::BOLD)
                        .text_color(t.text_primary)
                        .child(props.title),
                )
                .child(tone_bar),
        )
        .child(
            div()
                .p(px(10.0))
                .rounded(px(t.radius_md))
                .bg(t.accent_soft)
                .border_1()
                .border_color(t.accent)
                .text_size(px(12.0))
                .text_color(t.text_primary)
                .child(format!("Voice Guide: {}", props.voice_summary)),
        );

    let mut cards = div().flex().flex_col().w_full().gap(px(10.0));
    for (idx, contact) in props.warm_queue.iter().enumerate() {
        let id = obj_str(contact, "id");
        let name = obj_str(contact, "name");
        let company = obj_str(contact, "company");
        let role = obj_str(contact, "role");
        let rel = obj_str(contact, "relationship");
        let days_quiet = obj_f64(contact, "daysQuiet").round() as i64;
        let play = obj_str(contact, "play");
        let status = obj_str(contact, "status");
        let is_sent = status == "sent";
        let (s_bg, s_fg) = risk_colors(&status, ctx);

        let draft = obj_field(contact, "drafts")
            .and_then(|d| {
                obj_field(d, &active_tone)
                    .or_else(|| obj_field(d, "Concise"))
                    .and_then(Value::as_opt_string)
            })
            .unwrap_or_default();

        let disp = dispatcher.clone();
        let tone_for_click = active_tone.clone();
        let draft_for_click = draft.clone();

        cards = cards.child(
            div()
                .flex()
                .flex_col()
                .w_full()
                .gap(px(8.0))
                .p(px(14.0))
                .rounded(px(t.radius_lg))
                .bg(t.bg_surface)
                .border_1()
                .border_color(t.border)
                .child(
                    div()
                        .flex()
                        .flex_row()
                        .items_center()
                        .justify_between()
                        .child(
                            div()
                                .flex()
                                .flex_col()
                                .gap(px(2.0))
                                .child(
                                    div()
                                        .text_size(px(14.5))
                                        .font_weight(FontWeight::SEMIBOLD)
                                        .text_color(t.text_primary)
                                        .child(format!("{name} · {company}")),
                                )
                                .child(
                                    div()
                                        .font_family(t.font_mono)
                                        .text_size(px(11.0))
                                        .text_color(t.text_muted)
                                        .child(format!(
                                            "{role} · {rel} · {days_quiet}d quiet · {play}"
                                        )),
                                ),
                        )
                        .child(pill(status.to_uppercase(), s_bg, s_fg, t.radius_sm)),
                )
                .child(
                    div()
                        .p(px(11.0))
                        .rounded(px(t.radius_md))
                        .bg(t.bg_subtle)
                        .border_1()
                        .border_color(t.border)
                        .text_size(px(12.5))
                        .text_color(t.text_primary)
                        .child(draft),
                )
                .child(
                    div()
                        .flex()
                        .flex_row()
                        .items_center()
                        .justify_between()
                        .child(
                            div()
                                .font_family(t.font_mono)
                                .text_size(px(10.5))
                                .text_color(t.text_muted)
                                .child(format!("Draft tone: {active_tone}")),
                        )
                        .child(
                            div()
                                .id(ctx.element_id("warm-sent", idx))
                                .cursor_pointer()
                                .px(px(11.0))
                                .py(px(5.0))
                                .rounded(px(t.radius_sm))
                                .border_1()
                                .text_size(px(11.5))
                                .font_weight(FontWeight::SEMIBOLD)
                                .when(is_sent, |s| {
                                    s.bg(t.success_soft)
                                        .border_color(t.success)
                                        .text_color(t.success)
                                })
                                .when(!is_sent, |s| {
                                    s.bg(t.accent)
                                        .border_color(t.accent)
                                        .text_color(t.text_on_accent)
                                })
                                .on_click(move |_, _, _| {
                                    if !is_sent {
                                        (disp)(BrainActionPayload::WarmQueueMarkSent {
                                            id: id.clone(),
                                            tone: tone_for_click.clone(),
                                            message: Some(draft_for_click.clone()),
                                        });
                                    }
                                })
                                .child(if is_sent { "Sent ✓" } else { "Mark Sent" }),
                        ),
                ),
        );
    }

    div()
        .flex()
        .flex_col()
        .w_full()
        .gap(px(12.0))
        .child(header)
        .child(cards)
        .into_any_element()
}
