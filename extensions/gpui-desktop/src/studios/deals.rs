use gpui_openui::gpui::{AnyElement, FontWeight, Window, div, prelude::*, px};
use gpui_openui::{OpenUIComponent, RenderContext, Value};

use crate::studios::{format_usd, kpi_card, obj_f64, obj_str, pill, risk_colors};

/// Native Rust GPUI implementation of `DealHealthCockpit(title, deals, economics, defaultRiskFilter)`.
#[derive(Debug, Clone, OpenUIComponent)]
#[openui(
    name = "DealHealthCockpit",
    group = "GTM Brain",
    description = "Pipeline risk filter, deal table, and native GPU unit economics bar chart"
)]
pub struct DealHealthCockpitProps {
    pub title: String,
    pub deals: Vec<Value>,
    pub economics: Vec<Value>,
    #[openui(default = "all")]
    pub default_risk_filter: String,
}

pub fn render(
    props: DealHealthCockpitProps,
    _window: &mut Window,
    ctx: &RenderContext<'_>,
) -> AnyElement {
    let t = ctx.theme;
    let state_key = "__gtm_deal_risk_filter".to_string();
    let active_filter = ctx
        .state_value(&state_key)
        .and_then(Value::as_opt_string)
        .unwrap_or_else(|| props.default_risk_filter.to_ascii_lowercase());

    let filtered: Vec<&Value> = props
        .deals
        .iter()
        .filter(|d| {
            active_filter == "all" || obj_str(d, "risk").eq_ignore_ascii_case(&active_filter)
        })
        .collect();

    let total_arr: f64 = filtered.iter().map(|d| obj_f64(d, "arr")).sum();
    let high_risk_count = props
        .deals
        .iter()
        .filter(|d| obj_str(d, "risk").eq_ignore_ascii_case("high"))
        .count();
    let avg_health = if filtered.is_empty() {
        0.0
    } else {
        filtered
            .iter()
            .map(|d| obj_f64(d, "healthScore"))
            .sum::<f64>()
            / filtered.len() as f64
    };
    let latest_econ = props.economics.last();
    let payback = latest_econ
        .map(|e| obj_f64(e, "cacPaybackMonths"))
        .unwrap_or(0.0);
    let ltv_cac = latest_econ.map(|e| obj_f64(e, "ltvToCac")).unwrap_or(0.0);

    // Filter pills
    let mut filters = div().flex().flex_row().items_center().gap(px(6.0));
    for (idx, (slug, label)) in [
        ("all", "All Deals"),
        ("high", "High Risk"),
        ("medium", "Medium Risk"),
        ("low", "Low Risk"),
    ]
    .into_iter()
    .enumerate()
    {
        let is_active = active_filter == slug;
        let on_state = ctx.callbacks.on_state_change.clone();
        let sk = state_key.clone();
        filters = filters.child(
            div()
                .id(ctx.element_id("risk-flt", idx))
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
                    (on_state)(sk.clone(), Value::String(slug.into()));
                })
                .child(label),
        );
    }

    let header = div()
        .flex()
        .flex_row()
        .w_full()
        .items_center()
        .justify_between()
        .gap(px(12.0))
        .child(
            div()
                .text_size(px(21.0))
                .font_weight(FontWeight::BOLD)
                .text_color(t.text_primary)
                .child(props.title),
        )
        .child(filters);

    let kpis = div()
        .flex()
        .flex_row()
        .w_full()
        .gap(px(12.0))
        .child(kpi_card(
            "Filtered Pipeline",
            format_usd(total_arr),
            format!("{} deals shown", filtered.len()),
            t.accent,
            ctx,
        ))
        .child(kpi_card(
            "High Risk Deals",
            high_risk_count.to_string(),
            "Require exec unblock".into(),
            if high_risk_count > 0 {
                t.danger
            } else {
                t.success
            },
            ctx,
        ))
        .child(kpi_card(
            "Avg MEDDPICC Health",
            format!("{} / 100", avg_health.round() as i64),
            "Across filtered view".into(),
            t.success,
            ctx,
        ))
        .child(kpi_card(
            "CAC Payback",
            format!("{payback:.1} mo"),
            format!("LTV:CAC {ltv_cac:.1}x"),
            t.info,
            ctx,
        ));

    // Native GPU Quarterly Pipeline & Unit Economics Bar Chart
    let max_arr = props
        .economics
        .iter()
        .map(|e| obj_f64(e, "pipelineArr"))
        .fold(1.0_f64, f64::max);

    let mut chart_bars = div()
        .flex()
        .flex_row()
        .w_full()
        .h(px(148.0))
        .items_end()
        .gap(px(16.0))
        .pt(px(12.0))
        .px(px(10.0))
        .border_b_1()
        .border_color(t.border_strong);

    for (idx, econ) in props.economics.iter().enumerate() {
        let q = obj_str(econ, "quarter");
        let arr = obj_f64(econ, "pipelineArr");
        let win = obj_f64(econ, "winRatePct").round() as i64;
        let bar_h = ((arr / max_arr) as f32 * 96.0).clamp(10.0, 96.0);

        chart_bars = chart_bars.child(
            div()
                .flex()
                .flex_col()
                .flex_1()
                .min_w_0()
                .h_full()
                .items_center()
                .justify_end()
                .gap(px(4.0))
                .child(
                    div()
                        .font_family(t.font_mono)
                        .text_size(px(11.0))
                        .text_color(t.text_primary)
                        .child(format_usd(arr)),
                )
                .child(
                    div()
                        .w(px(46.0))
                        .h(px(bar_h))
                        .rounded_t(px(t.radius_sm.min(4.0)))
                        .bg(t.chart_color(idx)),
                )
                .child(
                    div()
                        .font_family(t.font_mono)
                        .text_size(px(11.0))
                        .text_color(t.text_muted)
                        .child(format!("{q} · {win}% win")),
                ),
        );
    }

    let econ_card = div()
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
                        .text_size(px(13.5))
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_color(t.text_primary)
                        .child("Quarterly Pipeline ARR & Win Rate (Native GPU Quads)"),
                )
                .child(pill("120fps GPUI", t.accent_soft, t.accent, t.radius_sm)),
        )
        .child(chart_bars);

    // Deal pipeline table
    let mut table = div()
        .flex()
        .flex_col()
        .w_full()
        .rounded(px(t.radius_lg))
        .bg(t.bg_surface)
        .border_1()
        .border_color(t.border)
        .overflow_hidden()
        .child(
            div()
                .flex()
                .flex_row()
                .w_full()
                .px(px(14.0))
                .py(px(9.0))
                .bg(t.bg_subtle)
                .border_b_1()
                .border_color(t.border)
                .font_family(t.font_mono)
                .text_size(px(11.0))
                .font_weight(FontWeight::SEMIBOLD)
                .text_color(t.text_muted)
                .child(div().w(px(190.0)).child("ACCOUNT"))
                .child(div().w(px(120.0)).child("STAGE"))
                .child(div().w(px(86.0)).child("ARR"))
                .child(div().w(px(80.0)).child("HEALTH"))
                .child(div().w(px(86.0)).child("RISK"))
                .child(div().flex_1().min_w_0().child("RECOMMENDED ACTION")),
        );

    for deal in filtered {
        let acct = obj_str(deal, "account");
        let stage = obj_str(deal, "stage");
        let arr = format_usd(obj_f64(deal, "arr"));
        let health = obj_f64(deal, "healthScore").round() as i64;
        let risk = obj_str(deal, "risk");
        let stalled = obj_f64(deal, "stalledDays").round() as i64;
        let action = obj_str(deal, "recommendedAction");
        let (r_bg, r_fg) = risk_colors(&risk, ctx);

        table = table.child(
            div()
                .flex()
                .flex_row()
                .w_full()
                .items_center()
                .px(px(14.0))
                .py(px(10.0))
                .border_b_1()
                .border_color(t.border)
                .text_size(px(12.5))
                .child(
                    div()
                        .w(px(190.0))
                        .flex()
                        .flex_col()
                        .child(
                            div()
                                .font_weight(FontWeight::SEMIBOLD)
                                .text_color(t.text_primary)
                                .child(acct),
                        )
                        .child(
                            div()
                                .font_family(t.font_mono)
                                .text_size(px(10.5))
                                .text_color(t.text_muted)
                                .child(format!("{stalled}d stalled")),
                        ),
                )
                .child(div().w(px(120.0)).text_color(t.text_secondary).child(stage))
                .child(
                    div()
                        .w(px(86.0))
                        .font_family(t.font_mono)
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_color(t.text_primary)
                        .child(arr),
                )
                .child(
                    div()
                        .w(px(80.0))
                        .font_family(t.font_mono)
                        .text_color(r_fg)
                        .child(format!("{health}/100")),
                )
                .child(
                    div()
                        .w(px(86.0))
                        .child(pill(risk.to_uppercase(), r_bg, r_fg, t.radius_sm)),
                )
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .text_size(px(12.0))
                        .text_color(t.text_secondary)
                        .child(action),
                ),
        );
    }

    div()
        .flex()
        .flex_col()
        .w_full()
        .gap(px(12.0))
        .child(header)
        .child(kpis)
        .child(econ_card)
        .child(table)
        .into_any_element()
}
