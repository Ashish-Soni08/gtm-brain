use gpui_openui::gpui::{AnyElement, FontWeight, Window, div, prelude::*, px};
use gpui_openui::{OpenUIComponent, RenderContext, Value};

use crate::studios::{obj_array, obj_str, pill, risk_colors};

/// Native Rust GPUI implementation of `BaseDocWorkshop(activeSlug, baseDocs)`.
#[derive(Debug, Clone, OpenUIComponent)]
#[openui(
    name = "BaseDocWorkshop",
    group = "GTM Brain",
    description = "Base strategy, ICP, market, voice, and offer document browser"
)]
pub struct BaseDocWorkshopProps {
    pub active_slug: String,
    pub base_docs: Vec<Value>,
}

pub fn render(
    props: BaseDocWorkshopProps,
    _window: &mut Window,
    ctx: &RenderContext<'_>,
) -> AnyElement {
    let t = ctx.theme;
    if props.base_docs.is_empty() {
        return div()
            .p(px(16.0))
            .text_color(t.text_muted)
            .child("No base documents loaded.")
            .into_any_element();
    }

    let state_key = "__gtm_base_doc_slug".to_string();
    let active_slug = ctx
        .state_value(&state_key)
        .and_then(Value::as_opt_string)
        .filter(|slug| props.base_docs.iter().any(|d| obj_str(d, "slug") == *slug))
        .unwrap_or_else(|| props.active_slug.clone());

    let doc = props
        .base_docs
        .iter()
        .find(|d| obj_str(d, "slug") == active_slug)
        .unwrap_or(&props.base_docs[0]);

    let mut tabs = div()
        .flex()
        .flex_row()
        .flex_wrap()
        .items_center()
        .gap(px(8.0));
    for (idx, d) in props.base_docs.iter().enumerate() {
        let slug = obj_str(d, "slug");
        let title = obj_str(d, "title");
        let is_active = slug == obj_str(doc, "slug");
        let on_state = ctx.callbacks.on_state_change.clone();
        let sk = state_key.clone();

        tabs = tabs.child(
            div()
                .id(ctx.element_id("doc-tab", idx))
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
                        .hover(|h| h.bg(t.bg_hover))
                })
                .on_click({
                    let slug_click = slug.clone();
                    move |_, _, _| {
                        (on_state)(sk.clone(), Value::String(slug_click.clone()));
                    }
                })
                .child(format!("{title} ({slug}.md)")),
        );
    }

    let title = obj_str(doc, "title");
    let file_path = obj_str(doc, "filePath");
    let status = obj_str(doc, "status");
    let updated_at = obj_str(doc, "updatedAt");
    let updated_by = obj_str(doc, "updatedBy");
    let summary = obj_str(doc, "summary");
    let content = obj_str(doc, "content");
    let (s_bg, s_fg) = risk_colors(&status, ctx);

    let mut applies_row = div()
        .flex()
        .flex_row()
        .flex_wrap()
        .items_center()
        .gap(px(6.0));
    for tag in obj_array(doc, "appliesTo") {
        if let Some(s) = tag.as_opt_string() {
            applies_row = applies_row.child(pill(s, t.bg_subtle, t.text_secondary, t.radius_sm));
        }
    }

    let meta_card = div()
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
                                .text_size(px(19.0))
                                .font_weight(FontWeight::BOLD)
                                .text_color(t.text_primary)
                                .child(title),
                        )
                        .child(
                            div()
                                .font_family(t.font_mono)
                                .text_size(px(11.5))
                                .text_color(t.text_muted)
                                .child(format!(
                                    "{file_path} · Updated {updated_at} by {updated_by}"
                                )),
                        ),
                )
                .child(pill(status.to_uppercase(), s_bg, s_fg, t.radius_sm)),
        )
        .child(
            div()
                .text_size(px(13.0))
                .text_color(t.text_secondary)
                .child(summary),
        )
        .child(applies_row);

    let mut preview = div()
        .flex()
        .flex_col()
        .w_full()
        .gap(px(4.0))
        .p(px(16.0))
        .rounded(px(t.radius_lg))
        .bg(t.bg_code)
        .border_1()
        .border_color(t.border);

    for line in content.lines().take(60) {
        let trimmed = line.trim();
        let is_heading = trimmed.starts_with('#');
        preview = preview.child(
            div()
                .font_family(t.font_mono)
                .text_size(px(if is_heading { 13.5 } else { 12.0 }))
                .font_weight(if is_heading {
                    FontWeight::BOLD
                } else {
                    FontWeight::NORMAL
                })
                .text_color(if is_heading { t.accent } else { t.text_primary })
                .child(if line.is_empty() { " " } else { line }.to_string()),
        );
    }

    div()
        .flex()
        .flex_col()
        .w_full()
        .gap(px(12.0))
        .child(tabs)
        .child(meta_card)
        .child(preview)
        .into_any_element()
}
