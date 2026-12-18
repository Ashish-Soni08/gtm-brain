use std::collections::VecDeque;

use gpui_openui::gpui::{AnyElement, FontWeight, SharedString, div, prelude::*, px};
use gpui_openui::{DesignSystemId, OpenUIRenderer, Theme};

/// Render the Perf HUD & AgentHandle right-hand streaming inspector drawer.
pub fn render_perf_hud(
    renderer: &OpenUIRenderer,
    t: &Theme,
    active_provider: &str,
    active_prompt: &str,
    event_log: &VecDeque<String>,
) -> AnyElement {
    let parse_us = renderer.parse_time_us();
    let eval_us = renderer.eval_time_us();
    let is_streaming = renderer.is_streaming();
    let snapshot = renderer.agent_snapshot();
    let source = renderer.source();

    let metric_box = |label: &'static str, val: String| {
        div()
            .flex()
            .flex_col()
            .flex_1()
            .min_w_0()
            .p(px(8.0))
            .gap(px(2.0))
            .rounded(px(t.radius_sm))
            .bg(t.bg_canvas)
            .border_1()
            .border_color(t.border)
            .child(
                div()
                    .font_family(t.font_mono)
                    .text_size(px(10.0))
                    .text_color(t.text_muted)
                    .child(label),
            )
            .child(
                div()
                    .font_family(t.font_mono)
                    .text_size(px(12.5))
                    .font_weight(FontWeight::BOLD)
                    .text_color(t.text_primary)
                    .child(val),
            )
    };

    let preview_lines: Vec<String> = source
        .lines()
        .take(12)
        .map(|line| {
            if line.chars().count() > 42 {
                let s: String = line.chars().take(41).collect();
                format!("{s}...")
            } else {
                line.to_string()
            }
        })
        .collect();

    let mut code_box = div()
        .flex()
        .flex_col()
        .w_full()
        .p(px(9.0))
        .gap(px(2.0))
        .rounded(px(t.radius_md))
        .bg(t.bg_code)
        .border_1()
        .border_color(t.border)
        .font_family(t.font_mono)
        .text_size(px(10.0));

    for (i, line) in preview_lines.iter().enumerate() {
        code_box = code_box.child(
            div()
                .flex()
                .flex_row()
                .gap(px(6.0))
                .child(
                    div()
                        .w(px(18.0))
                        .text_color(t.text_muted)
                        .child(format!("{:>2}", i + 1)),
                )
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .text_color(t.text_primary)
                        .child(line.clone()),
                ),
        );
    }

    let mut log_box = div()
        .flex()
        .flex_col()
        .w_full()
        .rounded(px(t.radius_md))
        .bg(t.bg_canvas)
        .border_1()
        .border_color(t.border)
        .overflow_hidden();

    for (idx, line) in event_log.iter().take(7).enumerate() {
        log_box = log_box.child(
            div()
                .px(px(9.0))
                .py(px(6.0))
                .when(idx > 0, |s| s.border_t_1().border_color(t.border))
                .font_family(t.font_mono)
                .text_size(px(10.0))
                .text_color(if idx == 0 {
                    t.text_primary
                } else {
                    t.text_secondary
                })
                .child(line.clone()),
        );
    }

    div()
        .id("perf-hud-drawer")
        .w(px(320.0))
        .h_full()
        .overflow_y_scroll()
        .flex()
        .flex_col()
        .gap(px(12.0))
        .p(px(14.0))
        .bg(t.bg_surface)
        .border_l_1()
        .border_color(t.border)
        .child(
            div()
                .flex()
                .flex_row()
                .items_center()
                .justify_between()
                .child(
                    div()
                        .text_size(px(13.0))
                        .font_weight(FontWeight::BOLD)
                        .text_color(t.text_primary)
                        .child("Perf HUD · AgentHandle"),
                )
                .child(
                    div()
                        .px(px(8.0))
                        .py(px(3.0))
                        .rounded(px(999.0))
                        .bg(if is_streaming {
                            t.accent_soft
                        } else {
                            t.success_soft
                        })
                        .text_size(px(10.5))
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_color(if is_streaming { t.accent } else { t.success })
                        .child(if is_streaming {
                            "Streaming"
                        } else {
                            "120fps GPU"
                        }),
                ),
        )
        .child(
            div()
                .flex()
                .flex_row()
                .gap(px(6.0))
                .child(metric_box("PARSE", format!("{parse_us}us")))
                .child(metric_box("EVAL", format!("{eval_us}us")))
                .child(metric_box("NODES", snapshot.component_count.to_string())),
        )
        .child(
            div()
                .flex()
                .flex_row()
                .gap(px(6.0))
                .child(metric_box("CONTROLS", snapshot.controls.len().to_string()))
                .child(metric_box("PROVIDER", active_provider.to_string())),
        )
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(4.0))
                .child(
                    div()
                        .font_family(t.font_mono)
                        .text_size(px(10.5))
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_color(t.text_muted)
                        .child("ACTIVE PROMPT"),
                )
                .child(
                    div()
                        .p(px(9.0))
                        .rounded(px(t.radius_sm))
                        .bg(t.bg_canvas)
                        .border_1()
                        .border_color(t.border)
                        .text_size(px(11.5))
                        .text_color(t.text_primary)
                        .child(active_prompt.to_string()),
                ),
        )
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(4.0))
                .child(
                    div()
                        .font_family(t.font_mono)
                        .text_size(px(10.5))
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_color(t.text_muted)
                        .child(format!("OPENUI LANG STREAM ({} BYTES)", source.len())),
                )
                .child(code_box),
        )
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(4.0))
                .child(
                    div()
                        .font_family(t.font_mono)
                        .text_size(px(10.5))
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_color(t.text_muted)
                        .child("DUAL-SURFACE RELAY LOG"),
                )
                .child(log_box),
        )
        .into_any_element()
}

/// Render the 5-Design-System 0ms hot-swap bar.
pub fn render_design_system_strip<V: 'static>(
    active_ds: DesignSystemId,
    parse_us: u64,
    eval_us: u64,
    t: &Theme,
    on_select: impl Fn(&mut V, DesignSystemId, &mut gpui_openui::gpui::Context<V>) + Copy + 'static,
    cx: &mut gpui_openui::gpui::Context<V>,
) -> AnyElement {
    let mut pills = div().flex().flex_row().items_center().gap(px(5.0));
    for &ds in DesignSystemId::SHOWCASE {
        let preview = Theme::preset(ds);
        let is_active = ds == active_ds;
        pills = pills.child(
            div()
                .id(SharedString::from(format!("ds-{}", ds.slug())))
                .cursor_pointer()
                .flex()
                .flex_row()
                .items_center()
                .gap(px(6.0))
                .px(px(9.0))
                .py(px(3.0))
                .rounded(px(t.radius_sm))
                .border_1()
                .text_size(px(11.5))
                .font_weight(FontWeight::MEDIUM)
                .when(is_active, |s| {
                    s.bg(t.accent_soft)
                        .border_color(t.accent)
                        .text_color(t.accent)
                })
                .when(!is_active, |s| {
                    s.bg(t.bg_canvas)
                        .border_color(t.border)
                        .text_color(t.text_secondary)
                        .hover(|h| h.bg(t.bg_hover).text_color(t.text_primary))
                })
                .on_click(cx.listener(move |app, _, _, cx| on_select(app, ds, cx)))
                .child(
                    div()
                        .w(px(9.0))
                        .h(px(9.0))
                        .rounded(px(999.0))
                        .bg(preview.accent)
                        .border_1()
                        .border_color(preview.bg_canvas),
                )
                .child(ds.label()),
        );
    }

    div()
        .flex()
        .flex_row()
        .w_full()
        .h(px(36.0))
        .px(px(16.0))
        .items_center()
        .justify_between()
        .gap(px(12.0))
        .bg(t.bg_subtle)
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
                        .font_family(t.font_mono)
                        .text_size(px(10.5))
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_color(t.text_muted)
                        .child("DESIGN SYSTEM"),
                )
                .child(pills),
        )
        .child(
            div()
                .font_family(t.font_mono)
                .text_size(px(10.5))
                .text_color(t.text_muted)
                .child(format!(
                    "{} · parse {}us · eval {}us · 0ms swap",
                    t.name, parse_us, eval_us
                )),
        )
        .into_any_element()
}
