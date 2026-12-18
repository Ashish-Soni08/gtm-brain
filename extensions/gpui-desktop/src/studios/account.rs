use gpui_openui::gpui::{AnyElement, FontWeight, Window, div, prelude::*, px};
use gpui_openui::{OpenUIComponent, RenderContext, Value};

use crate::studios::{format_usd, kpi_card, obj_array, obj_f64, obj_str, pill, risk_colors};

/// Native Rust GPUI implementation of `AccountBriefStudio(selectedAccountId, accounts)`.
#[derive(Debug, Clone, OpenUIComponent)]
#[openui(
    name = "AccountBriefStudio",
    group = "GTM Brain",
    description = "Account brief with stakeholder committee, verbatim quotes, and objections"
)]
pub struct AccountBriefStudioProps {
    pub selected_account_id: String,
    pub accounts: Vec<Value>,
}

pub fn render(
    props: AccountBriefStudioProps,
    _window: &mut Window,
    ctx: &RenderContext<'_>,
) -> AnyElement {
    let t = ctx.theme;
    if props.accounts.is_empty() {
        return div()
            .p(px(16.0))
            .text_color(t.text_muted)
            .child("No accounts available in snapshot.")
            .into_any_element();
    }

    let state_key = "__gtm_account_selected".to_string();
    let active_id = ctx
        .state_value(&state_key)
        .and_then(Value::as_opt_string)
        .filter(|id| props.accounts.iter().any(|a| obj_str(a, "id") == *id))
        .unwrap_or_else(|| props.selected_account_id.clone());

    let account = props
        .accounts
        .iter()
        .find(|a| obj_str(a, "id") == active_id)
        .unwrap_or(&props.accounts[0]);

    // Account selector pills
    let mut tabs = div()
        .flex()
        .flex_row()
        .flex_wrap()
        .items_center()
        .gap(px(8.0));
    for (idx, acct) in props.accounts.iter().enumerate() {
        let id = obj_str(acct, "id");
        let name = obj_str(acct, "name");
        let arr = format_usd(obj_f64(acct, "arr"));
        let is_active = id == obj_str(account, "id");
        let on_state = ctx.callbacks.on_state_change.clone();
        let sk = state_key.clone();

        tabs = tabs.child(
            div()
                .id(ctx.element_id("acct-tab", idx))
                .cursor_pointer()
                .px(px(12.0))
                .py(px(6.0))
                .rounded(px(t.radius_sm))
                .border_1()
                .text_size(px(12.5))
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
                        .hover(|h| h.bg(t.bg_hover).text_color(t.text_primary))
                })
                .on_click(move |_, _, _| {
                    (on_state)(sk.clone(), Value::String(id.clone()));
                })
                .child(format!("{name} · {arr}")),
        );
    }

    let name = obj_str(account, "name");
    let segment = obj_str(account, "segment");
    let owner = obj_str(account, "owner");
    let stage = obj_str(account, "stage");
    let arr = obj_f64(account, "arr");
    let health = obj_f64(account, "healthScore").round() as i64;
    let risk = obj_str(account, "risk");
    let close_date = obj_str(account, "closeDate");
    let quiet_days = obj_f64(account, "daysSinceLastTouch").round() as i64;
    let summary = obj_str(account, "summary");
    let (r_bg, r_fg) = risk_colors(&risk, ctx);

    let header = div()
        .flex()
        .flex_col()
        .w_full()
        .gap(px(8.0))
        .p(px(16.0))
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
                                .text_size(px(20.0))
                                .font_weight(FontWeight::BOLD)
                                .text_color(t.text_primary)
                                .child(name),
                        )
                        .child(
                            div()
                                .font_family(t.font_mono)
                                .text_size(px(11.5))
                                .text_color(t.text_muted)
                                .child(format!("{segment} · Owner: {owner} · Close: {close_date}")),
                        ),
                )
                .child(pill(
                    format!("{} RISK", risk.to_uppercase()),
                    r_bg,
                    r_fg,
                    t.radius_sm,
                )),
        )
        .child(
            div()
                .text_size(px(13.0))
                .text_color(t.text_secondary)
                .child(summary),
        );

    let kpis = div()
        .flex()
        .flex_row()
        .w_full()
        .gap(px(12.0))
        .child(kpi_card(
            "Annual Value",
            format_usd(arr),
            "Target ARR".into(),
            t.accent,
            ctx,
        ))
        .child(kpi_card(
            "Deal Stage",
            stage,
            format!("Target {close_date}"),
            t.text_primary,
            ctx,
        ))
        .child(kpi_card(
            "MEDDPICC Health",
            format!("{health} / 100"),
            format!("Risk: {}", risk.to_uppercase()),
            r_fg,
            ctx,
        ))
        .child(kpi_card(
            "Last Touch",
            format!("{quiet_days}d ago"),
            "Recency window".into(),
            if quiet_days >= 14 {
                t.danger
            } else {
                t.success
            },
            ctx,
        ));

    // Buying Committee
    let mut committee_card = div()
        .flex()
        .flex_col()
        .flex_1()
        .min_w_0()
        .gap(px(8.0))
        .p(px(14.0))
        .rounded(px(t.radius_lg))
        .bg(t.bg_surface)
        .border_1()
        .border_color(t.border)
        .child(
            div()
                .text_size(px(13.5))
                .font_weight(FontWeight::SEMIBOLD)
                .text_color(t.text_primary)
                .child("Buying Committee"),
        );

    for member in obj_array(account, "buyingCommittee") {
        let m_name = obj_str(member, "name");
        let role = obj_str(member, "role");
        let stance = obj_str(member, "stance");
        let note = obj_str(member, "note");
        let (s_bg, s_fg) = risk_colors(&stance, ctx);

        committee_card = committee_card.child(
            div()
                .flex()
                .flex_col()
                .gap(px(4.0))
                .p(px(10.0))
                .rounded(px(t.radius_md))
                .bg(t.bg_subtle)
                .child(
                    div()
                        .flex()
                        .flex_row()
                        .items_center()
                        .justify_between()
                        .child(
                            div()
                                .text_size(px(13.0))
                                .font_weight(FontWeight::SEMIBOLD)
                                .text_color(t.text_primary)
                                .child(format!("{m_name} · {role}")),
                        )
                        .child(pill(stance, s_bg, s_fg, t.radius_sm)),
                )
                .child(
                    div()
                        .text_size(px(12.0))
                        .text_color(t.text_secondary)
                        .child(note),
                ),
        );
    }

    // Verbatim Quotes + Objections
    let mut quotes_card = div()
        .flex()
        .flex_col()
        .flex_1()
        .min_w_0()
        .gap(px(8.0))
        .p(px(14.0))
        .rounded(px(t.radius_lg))
        .bg(t.bg_surface)
        .border_1()
        .border_color(t.border)
        .child(
            div()
                .text_size(px(13.5))
                .font_weight(FontWeight::SEMIBOLD)
                .text_color(t.text_primary)
                .child("Verbatim Evidence & Active Objections"),
        );

    for q in obj_array(account, "quotes") {
        let speaker = obj_str(q, "speaker");
        let role = obj_str(q, "role");
        let text = obj_str(q, "quote");
        let date = obj_str(q, "date");
        let source = obj_str(q, "source");
        quotes_card = quotes_card.child(
            div()
                .flex()
                .flex_row()
                .gap(px(8.0))
                .p(px(10.0))
                .rounded(px(t.radius_md))
                .bg(t.bg_subtle)
                .child(div().w(px(3.0)).rounded(px(2.0)).bg(t.accent))
                .child(
                    div()
                        .flex()
                        .flex_col()
                        .flex_1()
                        .min_w_0()
                        .gap(px(4.0))
                        .child(
                            div()
                                .text_size(px(12.5))
                                .text_color(t.text_primary)
                                .child(format!("“{text}”")),
                        )
                        .child(
                            div()
                                .font_family(t.font_mono)
                                .text_size(px(10.5))
                                .text_color(t.text_muted)
                                .child(format!("{speaker} ({role}) · {date} · {source}")),
                        ),
                ),
        );
    }

    for obj in obj_array(account, "objections") {
        if let Some(txt) = obj.as_opt_string() {
            quotes_card = quotes_card.child(
                div()
                    .flex()
                    .flex_row()
                    .items_center()
                    .gap(px(8.0))
                    .px(px(10.0))
                    .py(px(7.0))
                    .rounded(px(t.radius_sm))
                    .bg(t.danger_soft)
                    .child(
                        div()
                            .font_family(t.font_mono)
                            .text_size(px(10.5))
                            .font_weight(FontWeight::BOLD)
                            .text_color(t.danger)
                            .child("OBJECTION"),
                    )
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .text_size(px(12.0))
                            .text_color(t.text_primary)
                            .child(txt),
                    ),
            );
        }
    }

    div()
        .flex()
        .flex_col()
        .w_full()
        .gap(px(12.0))
        .child(tabs)
        .child(header)
        .child(kpis)
        .child(
            div()
                .flex()
                .flex_row()
                .w_full()
                .gap(px(12.0))
                .child(committee_card)
                .child(quotes_card),
        )
        .into_any_element()
}
