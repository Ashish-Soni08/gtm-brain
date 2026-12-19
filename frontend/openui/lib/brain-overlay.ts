import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs"
import { join, relative, resolve, sep } from "node:path"

import { recomputeCounts } from "./demo-brain"
import { ValidationError } from "./errors"
import type { BaseDocument, BrainSnapshot, FollowUpTone, WorkflowStep } from "./types"

export { ValidationError }

export type ApprovalDecision = "approved" | "deferred" | "dismissed"

export interface BrainStateOverlay {
  approvals: Record<string, { decision: ApprovalDecision; updatedAt: string }>
  questions: Record<string, { answer: string; answeredAt: string }>
  workflows: Record<string, { status: "due" | "done"; updatedAt: string }>
  addedWorkflowSteps: WorkflowStep[]
  dealInterventions: Record<string, { action: string; loggedAt: string }>
  baseDocs: Record<string, { content: string; updatedAt: string }>
  warmQueue: Record<
    string,
    { status: "sent"; tone: FollowUpTone; message?: string; sentAt: string }
  >
  recentActivity: Array<{ id: string; text: string; at: string }>
  updatedAt: string | null
}

export const ALLOWED_BASE_DOC_SLUGS = new Set<BaseDocument["slug"]>([
  "strategy",
  "icp",
  "market",
  "voice",
  "offer",
])

export const OPENUI_STATE_FILENAME = ".openui-state.json"

export function createEmptyOverlay(): BrainStateOverlay {
  return {
    approvals: {},
    questions: {},
    workflows: {},
    addedWorkflowSteps: [],
    dealInterventions: {},
    baseDocs: {},
    warmQueue: {},
    recentActivity: [],
    updatedAt: null,
  }
}

const globalOverlayStore = globalThis as unknown as {
  __gtmBrainDemoOverlay?: BrainStateOverlay
}

export function getDemoOverlay(): BrainStateOverlay {
  if (!globalOverlayStore.__gtmBrainDemoOverlay) {
    globalOverlayStore.__gtmBrainDemoOverlay = createEmptyOverlay()
  }
  return globalOverlayStore.__gtmBrainDemoOverlay
}

export function resetDemoOverlay(): BrainStateOverlay {
  globalOverlayStore.__gtmBrainDemoOverlay = createEmptyOverlay()
  return globalOverlayStore.__gtmBrainDemoOverlay
}

export function validateBaseDocSlug(
  slug: string,
  baseDir?: string
): BaseDocument["slug"] {
  if (typeof slug !== "string") {
    throw new ValidationError("Base document slug must be a string.")
  }
  const trimmed = slug.trim()
  if (
    !trimmed ||
    trimmed.includes("..") ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("\0") ||
    !/^[a-z0-9-]+$/.test(trimmed)
  ) {
    throw new ValidationError(
      `Invalid base document slug "${slug}": path traversal or illegal characters rejected.`
    )
  }
  if (!ALLOWED_BASE_DOC_SLUGS.has(trimmed as BaseDocument["slug"])) {
    throw new ValidationError(
      `Unsupported base document slug "${trimmed}". Allowed: ${Array.from(ALLOWED_BASE_DOC_SLUGS).join(", ")}.`
    )
  }
  if (baseDir) {
    const resolvedBase = resolve(baseDir)
    const targetPath = resolve(resolvedBase, `${trimmed}.md`)
    const rel = relative(resolvedBase, targetPath)
    if (rel.startsWith("..") || rel.includes(sep)) {
      throw new ValidationError(`Resolved path for "${trimmed}" escapes base directory.`)
    }
  }
  return trimmed as BaseDocument["slug"]
}

export function readLocalOverlay(brainDir: string): BrainStateOverlay {
  const filePath = join(resolve(brainDir), OPENUI_STATE_FILENAME)
  if (!existsSync(filePath)) return createEmptyOverlay()
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as Partial<BrainStateOverlay>
    return {
      approvals: parsed.approvals ?? {},
      questions: parsed.questions ?? {},
      workflows: parsed.workflows ?? {},
      addedWorkflowSteps: Array.isArray(parsed.addedWorkflowSteps)
        ? parsed.addedWorkflowSteps
        : [],
      dealInterventions: parsed.dealInterventions ?? {},
      baseDocs: parsed.baseDocs ?? {},
      warmQueue: parsed.warmQueue ?? {},
      recentActivity: Array.isArray(parsed.recentActivity) ? parsed.recentActivity : [],
      updatedAt: parsed.updatedAt ?? null,
    }
  } catch {
    return createEmptyOverlay()
  }
}

export function writeLocalOverlayAtomic(brainDir: string, overlay: BrainStateOverlay): string {
  const root = resolve(brainDir)
  mkdirSync(root, { recursive: true })
  const target = join(root, OPENUI_STATE_FILENAME)
  const tmp = join(root, `${OPENUI_STATE_FILENAME}.${process.pid}.${Date.now()}.tmp`)
  writeFileSync(tmp, `${JSON.stringify(overlay, null, 2)}\n`, "utf8")
  renameSync(tmp, target)
  return target
}

export function applyOverlayToSnapshot(
  snapshot: BrainSnapshot,
  overlay: BrainStateOverlay
): BrainSnapshot {
  const next = structuredClone(snapshot)

  for (const item of next.approvals) {
    const entry = overlay.approvals[item.id]
    if (entry) {
      item.status = entry.decision
    }
  }

  for (const q of next.questions) {
    const entry = overlay.questions[q.id]
    if (entry) {
      q.status = "answered"
      q.answer = entry.answer
      q.answeredAt = entry.answeredAt
    }
  }

  if (overlay.addedWorkflowSteps.length > 0) {
    const existingStepIds = new Set(next.workflowSteps.map((s) => s.id))
    const newSteps = overlay.addedWorkflowSteps
      .filter((s) => !existingStepIds.has(s.id))
      .map((s) => ({ ...s }))
    next.workflowSteps = [...newSteps, ...next.workflowSteps]
  }

  for (const step of next.workflowSteps) {
    const entry = overlay.workflows[step.id]
    if (entry) {
      step.status = entry.status
    }
  }

  for (const deal of next.deals) {
    const entry = overlay.dealInterventions[deal.id]
    if (entry) {
      deal.interventionLogged = `${entry.action} (${entry.loggedAt})`
      deal.healthScore = Math.min(95, deal.healthScore + 8)
      if (deal.risk === "high") deal.risk = "medium"
    }
  }

  for (const doc of next.baseDocs) {
    const entry = overlay.baseDocs[doc.slug]
    if (entry) {
      doc.content = entry.content
      doc.updatedAt = entry.updatedAt
      doc.status = "approved"
    }
  }

  for (const contact of next.warmQueue) {
    const entry = overlay.warmQueue[contact.id]
    if (entry) {
      contact.status = "sent"
      contact.sentAt = entry.sentAt
      if (entry.message) {
        contact.drafts[entry.tone] = entry.message
      }
    }
  }

  if (overlay.recentActivity.length > 0) {
    const existingIds = new Set(next.recentActivity.map((a) => a.id))
    const merged = [
      ...overlay.recentActivity.filter((a) => !existingIds.has(a.id)),
      ...next.recentActivity,
    ]
    next.recentActivity = merged.slice(0, 12)
  }

  if (overlay.updatedAt) {
    next.updatedAt = overlay.updatedAt
  }

  if (snapshot.mode === "demo") {
    const resolvedApprovalsCount = Object.values(overlay.approvals).filter(
      (a) => a.decision === "approved"
    ).length
    const answeredCount = Object.keys(overlay.questions).length
    const sentCount = Object.keys(overlay.warmQueue).length
    const nextStepsCount = overlay.addedWorkflowSteps.length
    const interventionsCount = Object.keys(overlay.dealInterventions).length
    next.counts.memories +=
      resolvedApprovalsCount +
      answeredCount +
      sentCount +
      nextStepsCount +
      interventionsCount
  }

  return recomputeCounts(next)
}
