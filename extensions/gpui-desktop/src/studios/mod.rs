pub mod account;
pub mod deals;
pub mod docs;
pub mod waiting;
pub mod warm;

use gpui_openui::gpui::{AnyElement, FontWeight, Rgba, Window, div, prelude::*, px};
use gpui_openui::{ComponentRegistry, OpenUIComponent, RenderContext, Value};

use crate::actions::BrainActionDispatcher;

pub use account::AccountBriefStudioProps;
pub use deals::DealHealthCockpitProps;
pub use docs::BaseDocWorkshopProps;
pub use waiting::WaitingOnMeBoardProps;
pub use warm::WarmNetworkQueueProps;

/// Ad-hoc Intelligent UI `Caption(text)` component emitted by `buildAdHocIntelligentProgram`.
#[derive(Debug, Clone, OpenUIComponent)]
#[openui(
    name = "Caption",
    group = "GTM Brain",
    description = "Small uppercase KPI caption"
)]
pub struct CaptionProps {
    pub text: String,
}

/// Ad-hoc Intelligent UI `Quote(quote, attribution?)` verbatim evidence callout.
#[derive(Debug, Clone, OpenUIComponent)]
#[openui(
    name = "Quote",
    group = "GTM Brain",
    description = "Verbatim customer evidence quote with source citation"
)]
pub struct QuoteProps {
    pub quote: String,
    pub attribution: Option<String>,
}

/// Ad-hoc Intelligent UI `Chart(kind, data, xKey, yKeys, format?, stacked?, height?)` adapter.
#[derive(Debug, Clone, OpenUIComponent)]
#[openui(
    name = "Chart",
    group = "GTM Brain",
    description = "Native GPU bar/series chart from JSON record array"
)]
pub struct ChartProps {
    pub kind: String,
    pub data: Vec<Value>,
    pub x_key: String,
    pub y_keys: Vec<String>,
    pub format: Option<String>,
    #[openui(default = false)]
    pub stacked: bool,
    #[openui(default = 210.0)]
    pub height: f64,
}

/// Register all 5 native Rust GTM Brain studio components + ad-hoc Intelligent UI adapters
/// (`Caption`, `Quote`, `Chart`) onto a `gpui-openui` `ComponentRegistry`.
pub fn register_gtm_brain_studios(reg: &mut ComponentRegistry, dispatcher: BrainActionDispatcher) {
    let d_wait = dispatcher.clone();
    reg.register_typed::<WaitingOnMeBoardProps, _>(move |props, window, ctx| {
        waiting::render(props, &d_wait, window, ctx)
    });

    reg.register_typed::<AccountBriefStudioProps, _>(account::render);
    reg.register_typed::<DealHealthCockpitProps, _>(deals::render);
    reg.register_typed::<BaseDocWorkshopProps, _>(docs::render);

    let d_warm = dispatcher;
    reg.register_typed::<WarmNetworkQueueProps, _>(move |props, window, ctx| {
        warm::render(props, &d_warm, window, ctx)
    });

    reg.register_typed::<CaptionProps, _>(render_caption);
    reg.register_typed::<QuoteProps, _>(render_quote);
    reg.register_typed::<ChartProps, _>(render_adhoc_chart);
}

fn render_caption(
    props: CaptionProps,
    _window: &mut Window,
    ctx: &RenderContext<'_>,
) -> AnyElement {
    let t = ctx.theme;
    div()
        .font_family(t.font_mono)
        .text_size(px(10.5))
        .font_weight(FontWeight::SEMIBOLD)
        .text_color(t.text_muted)
        .child(props.text.to_uppercase())
        .into_any_element()
}

fn render_quote(props: QuoteProps, _window: &mut Window, ctx: &RenderContext<'_>) -> AnyElement {
    let t = ctx.theme;
    let mut inner = div()
        .flex()
        .flex_col()
        .flex_1()
        .min_w_0()
        .gap(px(5.0))
        .child(
            div()
                .text_size(px(13.0))
                .text_color(t.text_primary)
                .child(format!("“{}”", props.quote)),
        );
    if let Some(attr) = props.attribution
        && !attr.is_empty()
    {
        inner = inner.child(
            div()
                .font_family(t.font_mono)
                .text_size(px(11.0))
                .text_color(t.text_muted)
                .child(format!("- {attr}")),
        );
    }

    div()
        .flex()
        .flex_row()
        .w_full()
        .gap(px(10.0))
        .p(px(12.0))
        .rounded(px(t.radius_md))
        .bg(t.bg_subtle)
        .border_1()
        .border_color(t.border)
        .child(div().w(px(3.0)).rounded(px(2.0)).bg(t.accent))
        .child(inner)
        .into_any_element()
}

fn render_adhoc_chart(
    props: ChartProps,
    _window: &mut Window,
    ctx: &RenderContext<'_>,
) -> AnyElement {
    let t = ctx.theme;
    let rows: Vec<&Value> = props.data.iter().take(32).collect();
    if rows.is_empty() || props.y_keys.is_empty() {
        return div().into_any_element();
    }
    let y_keys: Vec<&String> = props.y_keys.iter().take(6).collect();

    let mut max_val = 1.0_f64;
    for row in &rows {
        for yk in &y_keys {
            let v = obj_f64(row, yk).abs();
            if v.is_finite() {
                max_val = max_val.max(v);
            }
        }
    }

    let chart_h = (props.height as f32).clamp(140.0, 280.0);
    let bar_max_px = (chart_h - 44.0).max(60.0);

    let mut legend = div()
        .flex()
        .flex_row()
        .flex_wrap()
        .items_center()
        .gap(px(12.0));
    for (idx, yk) in y_keys.iter().enumerate() {
        legend = legend.child(
            div()
                .flex()
                .flex_row()
                .items_center()
                .gap(px(6.0))
                .child(
                    div()
                        .w(px(9.0))
                        .h(px(9.0))
                        .rounded(px(2.0))
                        .bg(t.chart_color(idx)),
                )
                .child(
                    div()
                        .font_family(t.font_mono)
                        .text_size(px(11.0))
                        .text_color(t.text_secondary)
                        .child((*yk).clone()),
                ),
        );
    }

    let mut plot = div()
        .flex()
        .flex_row()
        .w_full()
        .h(px(chart_h))
        .items_end()
        .gap(px(12.0))
        .pt(px(14.0))
        .px(px(8.0))
        .border_b_1()
        .border_color(t.border_strong);

    for row in &rows {
        let x_label = obj_str(row, &props.x_key);
        let mut group = div()
            .flex()
            .flex_row()
            .flex_1()
            .min_w_0()
            .h_full()
            .items_end()
            .justify_center()
            .gap(px(4.0));

        for (s_idx, yk) in y_keys.iter().enumerate() {
            let v = obj_f64(row, yk).max(0.0);
            let h = ((v / max_val) as f32 * bar_max_px).clamp(4.0, bar_max_px);
            group = group.child(
                div()
                    .flex()
                    .flex_col()
                    .flex_1()
                    .max_w(px(54.0))
                    .items_center()
                    .justify_end()
                    .gap(px(3.0))
                    .child(
                        div()
                            .font_family(t.font_mono)
                            .text_size(px(10.5))
                            .text_color(t.text_muted)
                            .child(format_compact_num(v)),
                    )
                    .child(
                        div()
                            .w_full()
                            .h(px(h))
                            .rounded_t(px(t.radius_sm.min(4.0)))
                            .bg(t.chart_color(s_idx)),
                    ),
            );
        }

        plot = plot.child(
            div()
                .flex()
                .flex_col()
                .flex_1()
                .min_w_0()
                .h_full()
                .items_center()
                .justify_end()
                .gap(px(6.0))
                .child(group)
                .child(
                    div()
                        .font_family(t.font_mono)
                        .text_size(px(11.0))
                        .text_color(t.text_secondary)
                        .child(x_label),
                ),
        );
    }

    div()
        .flex()
        .flex_col()
        .w_full()
        .gap(px(8.0))
        .child(legend)
        .child(plot)
        .into_any_element()
}

pub(crate) fn obj_field<'a>(val: &'a Value, key: &str) -> Option<&'a Value> {
    match val.unwrap_binding() {
        Value::Object(map) => map.get(key),
        _ => None,
    }
}

pub(crate) fn obj_str(val: &Value, key: &str) -> String {
    obj_field(val, key)
        .and_then(Value::as_opt_string)
        .unwrap_or_default()
}

pub(crate) fn obj_f64(val: &Value, key: &str) -> f64 {
    obj_field(val, key)
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite())
        .unwrap_or(0.0)
}

pub(crate) fn obj_array<'a>(val: &'a Value, key: &str) -> &'a [Value] {
    match obj_field(val, key).map(Value::unwrap_binding) {
        Some(Value::Array(arr)) => arr.as_slice(),
        _ => &[],
    }
}

pub(crate) fn format_usd(amount: f64) -> String {
    let n = amount.round() as i64;
    if n >= 1_000_000 {
        format!("${:.2}M", amount / 1_000_000.0)
    } else if n >= 1_000 {
        format!("${}k", (amount / 1_000.0).round() as i64)
    } else {
        format!("${n}")
    }
}

pub(crate) fn format_compact_num(v: f64) -> String {
    if (v - v.round()).abs() < 0.05 {
        format!("{}", v.round() as i64)
    } else {
        format!("{v:.1}")
    }
}

pub(crate) fn pill(label: impl Into<String>, bg: Rgba, fg: Rgba, radius: f32) -> AnyElement {
    div()
        .px(px(8.0))
        .py(px(3.0))
        .rounded(px(radius))
        .bg(bg)
        .text_size(px(11.0))
        .font_weight(FontWeight::SEMIBOLD)
        .text_color(fg)
        .child(label.into())
        .into_any_element()
}

pub(crate) fn risk_colors(risk: &str, ctx: &RenderContext<'_>) -> (Rgba, Rgba) {
    let t = ctx.theme;
    match risk.to_ascii_lowercase().as_str() {
        "high" | "blocker" | "rejected" | "dismissed" => (t.danger_soft, t.danger),
        "medium" | "pending" | "due" | "evaluator" | "deferred" => (t.warning_soft, t.warning),
        "low" | "approved" | "done" | "sent" | "champion" | "answered" => {
            (t.success_soft, t.success)
        }
        _ => (t.info_soft, t.info),
    }
}

pub(crate) fn kpi_card(
    label: &str,
    value: String,
    sub: String,
    accent: Rgba,
    ctx: &RenderContext<'_>,
) -> AnyElement {
    let t = ctx.theme;
    div()
        .flex()
        .flex_col()
        .flex_1()
        .min_w_0()
        .gap(px(5.0))
        .p(px(14.0))
        .rounded(px(t.radius_lg))
        .bg(t.bg_surface)
        .border_1()
        .border_color(t.border)
        .child(
            div()
                .font_family(t.font_mono)
                .text_size(px(10.5))
                .font_weight(FontWeight::SEMIBOLD)
                .text_color(t.text_muted)
                .child(label.to_uppercase()),
        )
        .child(
            div()
                .text_size(px(24.0))
                .font_weight(FontWeight::BOLD)
                .text_color(accent)
                .child(value),
        )
        .child(
            div()
                .text_size(px(11.5))
                .text_color(t.text_secondary)
                .child(sub),
        )
        .into_any_element()
}
