import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"

import { detectBrainLayout, loadBrainSnapshot, resolveConfiguredBrainDir } from "./brain-adapter"
import {
  ALLOWED_BASE_DOC_SLUGS,
  applyOverlayToSnapshot,
  getDemoOverlay,
  OPENUI_STATE_FILENAME,
  readLocalOverlay,
  resetDemoOverlay,
  validateBaseDocSlug,
  writeLocalOverlayAtomic,
  type ApprovalDecision,
  type BrainStateOverlay,
} from "./brain-overlay"
import { resetDemoBrainState } from "./demo-brain"
import { streamBus } from "./stream-bus"
import type { BaseDocument, BrainSnapshot, FollowUpTone } from "./types"

export {
  ALLOWED_BASE_DOC_SLUGS,
  applyOverlayToSnapshot,
  getDemoOverlay,
  OPENUI_STATE_FILENAME,
  readLocalOverlay,
  resetDemoOverlay,
  validateBaseDocSlug,
  writeLocalOverlayAtomic,
  type ApprovalDecision,
  type BrainStateOverlay,
}

export type StructuredBrainAction =
  | {
      type: "approval.resolve"
      id: string
      decision: ApprovalDecision
      brainDir?: string
    }
  | {
      type: "question.answer"
      id: string
      answer: string
      brainDir?: string
    }
  | {
      type: "workflow.complete"
      id: string
      completed?: boolean
      brainDir?: string
    }
  | {
      type: "baseDoc.save"
      slug: string
      content: string
      brainDir?: string
    }
  | {
      type: "warmQueue.markSent"
      id: string
      tone?: FollowUpTone
      message?: string
      brainDir?: string
    }
  | {
      type: "demo.reset"
    }

function writeLocalBaseDoc(root: string, slug: BaseDocument["slug"], content: string): string {
  const baseDir = join(resolve(root), "base")
  validateBaseDocSlug(slug, baseDir)
  mkdirSync(baseDir, { recursive: true })
  const target = join(baseDir, `${slug}.md`)
  const tmp = join(baseDir, `${slug}.${process.pid}.${Date.now()}.tmp`)
  const normalized = content.endsWith("\n") ? content : `${content}\n`
  writeFileSync(tmp, normalized, "utf8")
  renameSync(tmp, target)

  const layout = detectBrainLayout(root)
  if (layout === 4 || layout === 3) {
    const aboutDir =
      layout === 4
        ? join(resolve(root), "configuration", "about-us")
        : join(resolve(root), "about-us")
    const layoutDoc = join(aboutDir, `${slug}.md`)
    if (existsSync(layoutDoc)) {
      const today = new Date().toISOString().slice(0, 10)
      const cleanBody = content.replace(/^---[\s\S]*?---\s*/, "").trim()
      const frontmatter = [
        "---",
        "kind: document",
        `title: ${slug}`,
        "status: approved",
        "by: openui-workspace",
        `updated: ${today}`,
        "---",
        "",
      ].join("\n")
      const layoutTmp = join(aboutDir, `${slug}.${process.pid}.${Date.now()}.tmp`)
      writeFileSync(layoutTmp, `${frontmatter}${cleanBody}\n`, "utf8")
      renameSync(layoutTmp, layoutDoc)
    }
  }

  return target
}

function recordActivity(overlay: BrainStateOverlay, text: string, today: string) {
  overlay.recentActivity.unshift({
    id: `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    at: today,
  })
  overlay.recentActivity = overlay.recentActivity.slice(0, 20)
}

export function executeStructuredBrainAction(action: StructuredBrainAction): {
  ok: boolean
  message: string
  snapshot: BrainSnapshot
} {
  const today = new Date().toISOString().slice(0, 10)
  const nowIso = new Date().toISOString()

  if (action.type === "demo.reset") {
    resetDemoOverlay()
    resetDemoBrainState()
    const snapshot = loadBrainSnapshot({ forceDemo: true })
    const message = "Demo Brain reset to initial snapshot."
    streamBus.emitBrainUpdated({
      actionType: action.type,
      message,
      updatedAt: nowIso,
      counts: snapshot.counts,
    })
    return { ok: true, message, snapshot }
  }

  const explicitDir = "brainDir" in action ? action.brainDir : undefined
  const localRoot =
    explicitDir && existsSync(resolve(explicitDir))
      ? resolve(explicitDir)
      : resolveConfiguredBrainDir(explicitDir)

  const overlay = localRoot ? readLocalOverlay(localRoot) : getDemoOverlay()
  let message = ""

  switch (action.type) {
    case "approval.resolve": {
      if (!["approved", "deferred", "dismissed"].includes(action.decision)) {
        throw new Error(`Invalid approval decision "${action.decision}".`)
      }
      if (!action.id?.trim()) {
        throw new Error("Missing approval id.")
      }
      overlay.approvals[action.id] = {
        decision: action.decision,
        updatedAt: today,
      }
      overlay.updatedAt = nowIso
      message = `Approval ${action.id} marked ${action.decision}.`
      recordActivity(overlay, message, today)
      break
    }

    case "question.answer": {
      const trimmed = (action.answer ?? "").trim()
      if (!action.id?.trim()) throw new Error("Missing question id.")
      if (!trimmed) throw new Error("Answer cannot be empty.")
      overlay.questions[action.id] = {
        answer: trimmed,
        answeredAt: today,
      }
      overlay.updatedAt = nowIso
      message = `Saved answer for question ${action.id}.`
      recordActivity(overlay, message, today)
      break
    }

    case "workflow.complete": {
      if (!action.id?.trim()) throw new Error("Missing workflow step id.")
      const current = overlay.workflows[action.id]?.status
      const nextStatus: "due" | "done" =
        typeof action.completed === "boolean"
          ? action.completed
            ? "done"
            : "due"
          : current === "done"
            ? "due"
            : "done"
      overlay.workflows[action.id] = {
        status: nextStatus,
        updatedAt: today,
      }
      overlay.updatedAt = nowIso
      message =
        nextStatus === "done"
          ? `Completed workflow step ${action.id}.`
          : `Reopened workflow step ${action.id}.`
      recordActivity(overlay, message, today)
      break
    }

    case "baseDoc.save": {
      const slug = validateBaseDocSlug(action.slug)
      const content = String(action.content ?? "")
      if (!content.trim()) throw new Error("Base document content cannot be empty.")
      overlay.baseDocs[slug] = {
        content,
        updatedAt: today,
      }
      overlay.updatedAt = nowIso
      if (localRoot) {
        writeLocalBaseDoc(localRoot, slug, content)
      }
      message = `Saved ${slug}.md to brain.`
      recordActivity(overlay, message, today)
      break
    }

    case "warmQueue.markSent": {
      if (!action.id?.trim()) throw new Error("Missing warm queue contact id.")
      const tone: FollowUpTone = action.tone ?? "Concise"
      overlay.warmQueue[action.id] = {
        status: "sent",
        tone,
        message: action.message,
        sentAt: today,
      }
      overlay.updatedAt = nowIso
      message = `Marked warm follow-up ${action.id} sent (${tone}).`
      recordActivity(overlay, message, today)
      break
    }

    default: {
      throw new Error("Unsupported brain action type.")
    }
  }

  if (localRoot) {
    writeLocalOverlayAtomic(localRoot, overlay)
  }

  const snapshot = localRoot
    ? loadBrainSnapshot({ brainDir: localRoot })
    : loadBrainSnapshot({ forceDemo: true })

  streamBus.emitBrainUpdated({
    actionType: action.type,
    message,
    updatedAt: nowIso,
    counts: snapshot.counts,
  })

  return { ok: true, message, snapshot }
}
