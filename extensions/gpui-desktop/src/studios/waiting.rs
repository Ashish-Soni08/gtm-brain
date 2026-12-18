use gpui_openui::gpui::{AnyElement, FontWeight, Window, div, prelude::*, px};
use gpui_openui::{OpenUIComponent, RenderContext, Value};

use crate::actions::{BrainActionDispatcher, BrainActionPayload};
use crate::studios::{kpi_card, obj_str, pill, risk_colors};

/// Native Rust GPUI implementation of `WaitingOnMeBoard(title, subtitle, approvals, questions, workflowSteps)`.
#[derive(Debug, Clone, OpenUIComponent)]
#[openui(
    name = "WaitingOnMeBoard",
    group = "GTM Brain",
    description = "Actionable inbox for pending memory approvals, open questions, and due workflow steps"
)]
pub struct WaitingOnMeBoardProps {
    pub title: String,
    pub subtitle: String,
    pub approvals: Vec<Value>,
    pub questions: Vec<Value>,
    pub workflow_steps: Vec<Value>,
}

pub fn render(
    props: WaitingOnMeBoardProps,
    dispatcher: &BrainActionDispatcher,
    _window: &mut Window,
    ctx: &RenderContext<'_>,
) -> AnyElement {
    let t = ctx.theme;
    let pending_approvals = props
        .approvals
        .iter()
        .filter(|a| obj_str(a, "status") == "pending")
        .count();
    let open_questions = props
        .questions
        .iter()
        .filter(|q| obj_str(q, "status") == "open")
        .count();
    let due_steps = props
        .workflow_steps
        .iter()
        .filter(|w| obj_str(w, "status") == "due")
        .count();

    let header = div()
        .flex()
        .flex_col()
        .w_full()
        .gap(px(4.0))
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
                .child(pill(
                    "GTM Brain · Action Inbox",
                    t.accent_soft,
                    t.accent,
                    t.radius_sm,
                )),
        )
        .child(
            div()
                .text_size(px(13.0))
                .text_color(t.text_secondary)
                .child(props.subtitle),
        );

    let kpis = div()
        .flex()
        .flex_row()
        .w_full()
        .gap(px(12.0))
        .child(kpi_card(
            "Memory Approvals",
            pending_approvals.to_string(),
            format!("{} total queued", props.approvals.len()),
            if pending_approvals > 0 {
                t.warning
            } else {
                t.success
            },
            ctx,
        ))
        .child(kpi_card(
            "Open Questions",
            open_questions.to_string(),
            format!("{} tracked", props.questions.len()),
            t.info,
            ctx,
        ))
        .child(kpi_card(
            "Due Workflow Steps",
            due_steps.to_string(),
            format!("{} total steps", props.workflow_steps.len()),
            t.accent,
            ctx,
        ));

    // Approvals section
    let mut approvals_col = div().flex().flex_col().w_full().gap(px(10.0)).child(
        div()
            .text_size(px(14.0))
            .font_weight(FontWeight::SEMIBOLD)
            .text_color(t.text_primary)
            .child("Pending Memory Approvals (Write-Back to /api/brain/actions)"),
    );

    for (idx, item) in props.approvals.iter().enumerate() {
        let id = obj_str(item, "id");
        let title = obj_str(item, "title");
        let summary = obj_str(item, "summary");
        let entity = obj_str(item, "entity");
        let source_label = obj_str(item, "sourceLabel");
        let status = obj_str(item, "status");
        let (badge_bg, badge_fg) = risk_colors(&status, ctx);

        let mut card = div()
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
                    .gap(px(8.0))
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .text_size(px(14.0))
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(t.text_primary)
                            .child(title),
                    )
                    .child(pill(status.to_uppercase(), badge_bg, badge_fg, t.radius_sm)),
            )
            .child(
                div()
                    .text_size(px(12.5))
                    .text_color(t.text_secondary)
                    .child(summary),
            );

        let mut footer = div()
            .flex()
            .flex_row()
            .items_center()
            .justify_between()
            .gap(px(8.0))
            .child(
                div()
                    .font_family(t.font_mono)
                    .text_size(px(11.0))
                    .text_color(t.text_muted)
                    .child(format!("{entity} · {source_label}")),
            );

        if status == "pending" {
            let mut btns = div().flex().flex_row().items_center().gap(px(6.0));
            for (slot, (label, decision, is_primary)) in [
                ("Approve", "approved", true),
                ("Defer", "deferred", false),
                ("Dismiss", "dismissed", false),
            ]
            .into_iter()
            .enumerate()
            {
                let disp = dispatcher.clone();
                let item_id = id.clone();
                btns = btns.child(
                    div()
                        .id(ctx.element_id("apr-act", idx * 4 + slot))
                        .cursor_pointer()
                        .px(px(10.0))
                        .py(px(5.0))
                        .rounded(px(t.radius_sm))
                        .border_1()
                        .text_size(px(11.5))
                        .font_weight(FontWeight::SEMIBOLD)
                        .when(is_primary, |s| {
                            s.bg(t.accent)
                                .border_color(t.accent)
                                .text_color(t.text_on_accent)
                        })
                        .when(!is_primary, |s| {
                            s.bg(t.bg_subtle)
                                .border_color(t.border_strong)
                                .text_color(t.text_primary)
                                .hover(|h| h.bg(t.bg_hover))
                        })
                        .on_click(move |_, _, _| {
                            (disp)(BrainActionPayload::ApprovalResolve {
                                id: item_id.clone(),
                                decision: decision.into(),
                            });
                        })
                        .child(label),
                );
            }
            footer = footer.child(btns);
        }

        card = card.child(footer);
        approvals_col = approvals_col.child(card);
    }

    // Bottom split: Open Questions + Due Workflow Steps
    let mut questions_card = div()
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
                .child("Open Questions"),
        );

    for q in &props.questions {
        let q_text = obj_str(q, "question");
        let entity = obj_str(q, "entity");
        let status = obj_str(q, "status");
        let (bg, fg) = risk_colors(&status, ctx);
        questions_card = questions_card.child(
            div()
                .flex()
                .flex_col()
                .gap(px(4.0))
                .p(px(10.0))
                .rounded(px(t.radius_md))
                .bg(t.bg_subtle)
                .child(
                    div()
                        .text_size(px(12.5))
                        .text_color(t.text_primary)
                        .child(q_text),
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
                                .child(entity),
                        )
                        .child(pill(status.to_uppercase(), bg, fg, t.radius_sm)),
                ),
        );
    }

    let mut workflow_card = div()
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
                .child("Due Workflow Steps"),
        );

    for (idx, w) in props.workflow_steps.iter().enumerate() {
        let id = obj_str(w, "id");
        let title = obj_str(w, "title");
        let account = obj_str(w, "account");
        let due = obj_str(w, "dueDate");
        let status = obj_str(w, "status");
        let is_done = status == "done";
        let disp = dispatcher.clone();

        workflow_card = workflow_card.child(
            div()
                .flex()
                .flex_row()
                .items_center()
                .justify_between()
                .gap(px(10.0))
                .p(px(10.0))
                .rounded(px(t.radius_md))
                .bg(t.bg_subtle)
                .child(
                    div()
                        .flex()
                        .flex_col()
                        .flex_1()
                        .min_w_0()
                        .gap(px(3.0))
                        .child(
                            div()
                                .text_size(px(12.5))
                                .font_weight(FontWeight::MEDIUM)
                                .text_color(t.text_primary)
                                .child(title),
                        )
                        .child(
                            div()
                                .font_family(t.font_mono)
                                .text_size(px(10.5))
                                .text_color(t.text_muted)
                                .child(format!("{account} · due {due}")),
                        ),
                )
                .child(
                    div()
                        .id(ctx.element_id("wf-done", idx))
                        .cursor_pointer()
                        .px(px(9.0))
                        .py(px(4.0))
                        .rounded(px(t.radius_sm))
                        .border_1()
                        .text_size(px(11.0))
                        .font_weight(FontWeight::SEMIBOLD)
                        .when(is_done, |s| {
                            s.bg(t.success_soft)
                                .border_color(t.success)
                                .text_color(t.success)
                        })
                        .when(!is_done, |s| {
                            s.bg(t.bg_surface)
                                .border_color(t.border_strong)
                                .text_color(t.text_primary)
                                .hover(|h| h.bg(t.bg_hover))
                        })
                        .on_click(move |_, _, _| {
                            (disp)(BrainActionPayload::WorkflowComplete {
                                id: id.clone(),
                                completed: Some(!is_done),
                            });
                        })
                        .child(if is_done { "Done ✓" } else { "Complete" }),
                ),
        );
    }

    div()
        .flex()
        .flex_col()
        .w_full()
        .gap(px(14.0))
        .child(header)
        .child(kpis)
        .child(approvals_col)
        .child(
            div()
                .flex()
                .flex_row()
                .w_full()
                .gap(px(12.0))
                .child(questions_card)
                .child(workflow_card),
        )
        .into_any_element()
}
