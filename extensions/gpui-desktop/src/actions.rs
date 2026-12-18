use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::{Value as JsonValue, json};

/// Structured GTM Brain mutation payload matching `frontend/openui/lib/brain-actions.ts`
/// (`POST /api/brain/actions`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum BrainActionPayload {
    ApprovalResolve {
        id: String,
        decision: String,
    },
    QuestionAnswer {
        id: String,
        answer: String,
    },
    WorkflowComplete {
        id: String,
        completed: Option<bool>,
    },
    BaseDocSave {
        slug: String,
        content: String,
    },
    WarmQueueMarkSent {
        id: String,
        tone: String,
        message: Option<String>,
    },
    DemoReset,
}

impl BrainActionPayload {
    /// Convert to the exact JSON wire payload expected by `POST /api/brain/actions`.
    pub fn to_wire_json(&self) -> JsonValue {
        match self {
            Self::ApprovalResolve { id, decision } => json!({
                "type": "approval.resolve",
                "id": id,
                "decision": decision,
            }),
            Self::QuestionAnswer { id, answer } => json!({
                "type": "question.answer",
                "id": id,
                "answer": answer,
            }),
            Self::WorkflowComplete { id, completed } => match completed {
                Some(done) => json!({
                    "type": "workflow.complete",
                    "id": id,
                    "completed": done,
                }),
                None => json!({
                    "type": "workflow.complete",
                    "id": id,
                }),
            },
            Self::BaseDocSave { slug, content } => json!({
                "type": "baseDoc.save",
                "slug": slug,
                "content": content,
            }),
            Self::WarmQueueMarkSent { id, tone, message } => {
                let mut obj = json!({
                    "type": "warmQueue.markSent",
                    "id": id,
                    "tone": tone,
                });
                if let Some(msg) = message
                    && let Some(map) = obj.as_object_mut()
                {
                    map.insert("message".into(), JsonValue::String(msg.clone()));
                }
                obj
            }
            Self::DemoReset => json!({ "type": "demo.reset" }),
        }
    }

    pub fn summary(&self) -> String {
        match self {
            Self::ApprovalResolve { id, decision } => format!("approval {id} -> {decision}"),
            Self::QuestionAnswer { id, .. } => format!("answered question {id}"),
            Self::WorkflowComplete { id, .. } => format!("workflow step {id} completed"),
            Self::BaseDocSave { slug, .. } => format!("saved base/{slug}.md"),
            Self::WarmQueueMarkSent { id, tone, .. } => {
                format!("marked follow-up {id} sent ({tone})")
            }
            Self::DemoReset => "reset demo brain".into(),
        }
    }
}

/// Callback used by native GPUI studio widgets to dispatch live write-back actions to `/api/brain/actions`.
pub type BrainActionDispatcher = Arc<dyn Fn(BrainActionPayload) + Send + Sync>;

pub fn noop_action_dispatcher() -> BrainActionDispatcher {
    Arc::new(|_| {})
}
