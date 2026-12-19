import {
  appendLocalMemory,
  detectBrainLayout,
  loadBrainSnapshot,
  resolveValidatedBrainDir,
  writeCanonicalBaseDoc,
} from "./brain-adapter"
import {
  getDemoOverlay,
  readLocalOverlay,
  resetDemoOverlay,
  validateBaseDocSlug,
  writeLocalOverlayAtomic,
  type ApprovalDecision,
  type BrainStateOverlay,
} from "./brain-overlay"
import { resetDemoBrainState } from "./demo-brain"
import { ValidationError } from "./errors"
import { DEMO_STREAM_CHANNEL, resolveStreamChannel, streamBus } from "./stream-bus"
import type { BrainSnapshot, FollowUpTone } from "./types"

const ALLOWED_DECISIONS = new Set<ApprovalDecision>(["approved", "deferred", "dismissed"])
const ALLOWED_TONES = new Set<FollowUpTone>(["Concise", "Warm", "Direct"])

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
      type: "account.logNextStep"
      accountId: string
      step: string
      brainDir?: string
    }
  | {
      type: "deal.logIntervention"
      dealId: string
      action: string
      brainDir?: string
    }
  | {
      type: "demo.reset"
    }

const globalForLocks = globalThis as unknown as {
  __gtmBrainOverlayLocks?: Map<string, Promise<void>>
}

function getOverlayLockMap(): Map<string, Promise<void>> {
  if (!globalForLocks.__gtmBrainOverlayLocks) {
    globalForLocks.__gtmBrainOverlayLocks = new Map<string, Promise<void>>()
  }
  return globalForLocks.__gtmBrainOverlayLocks
}

/**
 * Serialize overlay read-modify-write mutations per brain root key so concurrent
 * requests from Web and GPUI mirrors never clobber each other's updates.
 */
export async function withBrainOverlayLock<T>(
  lockKey: string,
  task: () => Promise<T> | T
): Promise<T> {
  const locks = getOverlayLockMap()
  const previous = locks.get(lockKey) ?? Promise.resolve()
  let release!: () => void
  const current = new Promise<void>((resolveLock) => {
    release = resolveLock
  })
  const tail = previous.then(() => current)
  locks.set(lockKey, tail)

  await previous
  try {
    return await task()
  } finally {
    release()
    if (locks.get(lockKey) === tail) {
      locks.delete(lockKey)
    }
  }
}

function requireNonEmptyString(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new ValidationError(`Missing or invalid ${fieldName}.`)
  }
  return value.trim()
}

function optionalBrainDir(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "string") {
    throw new ValidationError("Invalid brainDir: expected a string path.")
  }
  const trimmed = value.trim()
  return trimmed || undefined
}

function optionalTone(value: unknown): FollowUpTone | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "string" || !ALLOWED_TONES.has(value as FollowUpTone)) {
    throw new ValidationError(
      `Invalid follow-up tone "${String(value)}". Allowed: Concise, Warm, Direct.`
    )
  }
  return value as FollowUpTone
}

export function toStructuredBrainAction(payload: unknown): StructuredBrainAction {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new ValidationError("Invalid action payload: expected a JSON object.")
  }

  const raw = payload as Record<string, unknown>
  const type = raw.type
  if (typeof type !== "string" || !type.trim()) {
    throw new ValidationError("Missing action type.")
  }

  const brainDir = optionalBrainDir(raw.brainDir)

  switch (type) {
    case "reset_demo":
    case "demo.reset":
      return { type: "demo.reset" }

    case "approve_memory":
      return {
        type: "approval.resolve",
        id: requireNonEmptyString(raw.id, "approval id"),
        decision: "approved",
        brainDir,
      }

    case "defer_memory":
      return {
        type: "approval.resolve",
        id: requireNonEmptyString(raw.id, "approval id"),
        decision: "deferred",
        brainDir,
      }

    case "reject_memory":
      return {
        type: "approval.resolve",
        id: requireNonEmptyString(raw.id, "approval id"),
        decision: "dismissed",
        brainDir,
      }

    case "approval.resolve": {
      const decision = raw.decision
      if (typeof decision !== "string" || !ALLOWED_DECISIONS.has(decision as ApprovalDecision)) {
        throw new ValidationError(`Invalid approval decision "${String(decision)}".`)
      }
      return {
        type: "approval.resolve",
        id: requireNonEmptyString(raw.id, "approval id"),
        decision: decision as ApprovalDecision,
        brainDir,
      }
    }

    case "answer_question":
    case "question.answer":
      return {
        type: "question.answer",
        id: requireNonEmptyString(raw.id, "question id"),
        answer: requireNonEmptyString(raw.answer, "answer"),
        brainDir,
      }

    case "complete_workflow_step":
    case "workflow.complete": {
      if (raw.completed !== undefined && typeof raw.completed !== "boolean") {
        throw new ValidationError("Invalid workflow completed flag: expected boolean.")
      }
      return {
        type: "workflow.complete",
        id: requireNonEmptyString(raw.id, "workflow step id"),
        completed: raw.completed as boolean | undefined,
        brainDir,
      }
    }

    case "save_base_doc":
    case "baseDoc.save": {
      if (typeof raw.slug !== "string") {
        throw new ValidationError("Base document slug must be a string.")
      }
      const slug = validateBaseDocSlug(raw.slug)
      if (typeof raw.content !== "string" || !raw.content.trim()) {
        throw new ValidationError("Base document content cannot be empty.")
      }
      return {
        type: "baseDoc.save",
        slug,
        content: raw.content,
        brainDir,
      }
    }

    case "mark_followup_sent":
    case "warmQueue.markSent": {
      if (raw.message !== undefined && typeof raw.message !== "string") {
        throw new ValidationError("Invalid warm queue message: expected string.")
      }
      return {
        type: "warmQueue.markSent",
        id: requireNonEmptyString(raw.id, "warm queue contact id"),
        tone: optionalTone(raw.tone),
        message: raw.message as string | undefined,
        brainDir,
      }
    }

    case "log_account_next_step":
    case "account.logNextStep":
      return {
        type: "account.logNextStep",
        accountId: requireNonEmptyString(raw.accountId, "accountId"),
        step: requireNonEmptyString(raw.step, "step"),
        brainDir,
      }

    case "log_deal_intervention":
    case "deal.logIntervention":
      return {
        type: "deal.logIntervention",
        dealId: requireNonEmptyString(raw.dealId, "dealId"),
        action: requireNonEmptyString(raw.action, "action"),
        brainDir,
      }

    default:
      throw new ValidationError(`Unsupported brain action type "${type}".`)
  }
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
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    throw new ValidationError("Missing action type.")
  }

  const today = new Date().toISOString().slice(0, 10)
  const nowIso = new Date().toISOString()

  if (action.type === "demo.reset") {
    resetDemoOverlay()
    resetDemoBrainState()
    streamBus.clearLatestSnapshot(DEMO_STREAM_CHANNEL)
    const snapshot = loadBrainSnapshot({ forceDemo: true })
    const message = "Demo Brain reset to initial snapshot."
    streamBus.emitBrainUpdated(
      {
        actionType: action.type,
        message,
        updatedAt: nowIso,
        counts: snapshot.counts,
      },
      DEMO_STREAM_CHANNEL
    )
    return { ok: true, message, snapshot }
  }

  const explicitDir = "brainDir" in action ? action.brainDir : undefined
  const localRoot = resolveValidatedBrainDir(explicitDir)
  const layout = localRoot ? detectBrainLayout(localRoot) : null

  const overlay = localRoot ? readLocalOverlay(localRoot) : getDemoOverlay()
  let message = ""

  switch (action.type) {
    case "approval.resolve": {
      if (typeof action.decision !== "string" || !ALLOWED_DECISIONS.has(action.decision)) {
        throw new ValidationError(`Invalid approval decision "${String(action.decision)}".`)
      }
      const id = requireNonEmptyString(action.id, "approval id")
      overlay.approvals[id] = {
        decision: action.decision,
        updatedAt: today,
      }
      overlay.updatedAt = nowIso
      if (localRoot && layout) {
        appendLocalMemory(localRoot, layout, {
          context: "approvals",
          kind: "decision",
          content: `Marked proposed change ${id} ${action.decision} via OpenUI workspace.`,
          retracts: [id],
          tags: ["approval-handled", action.decision],
        })
      }
      message = `Approval ${id} marked ${action.decision}.`
      recordActivity(overlay, message, today)
      break
    }

    case "question.answer": {
      const id = requireNonEmptyString(action.id, "question id")
      if (typeof action.answer !== "string" || !action.answer.trim()) {
        throw new ValidationError("Answer cannot be empty.")
      }
      const trimmed = action.answer.trim()
      overlay.questions[id] = {
        answer: trimmed,
        answeredAt: today,
      }
      overlay.updatedAt = nowIso
      if (localRoot && layout) {
        appendLocalMemory(localRoot, layout, {
          context: "questions",
          kind: "decision",
          content: trimmed,
          retracts: [id],
          tags: ["question-answer"],
        })
      }
      message = `Saved answer for question ${id}.`
      recordActivity(overlay, message, today)
      break
    }

    case "workflow.complete": {
      const id = requireNonEmptyString(action.id, "workflow step id")
      if (action.completed !== undefined && typeof action.completed !== "boolean") {
        throw new ValidationError("Invalid workflow completed flag: expected boolean.")
      }
      const baseSnapshot = localRoot
        ? loadBrainSnapshot({ brainDir: localRoot })
        : loadBrainSnapshot({ forceDemo: true })
      const current =
        overlay.workflows[id]?.status ??
        baseSnapshot.workflowSteps.find((step) => step.id === id)?.status
      const nextStatus: "due" | "done" =
        typeof action.completed === "boolean"
          ? action.completed
            ? "done"
            : "due"
          : current === "done"
            ? "due"
            : "done"
      overlay.workflows[id] = {
        status: nextStatus,
        updatedAt: today,
      }
      overlay.updatedAt = nowIso
      if (localRoot && layout) {
        appendLocalMemory(localRoot, layout, {
          context: "workflows",
          kind: "action",
          content:
            nextStatus === "done"
              ? `Completed workflow step ${id} via OpenUI workspace.`
              : `Reopened workflow step ${id} via OpenUI workspace.`,
          entities: [id],
          tags: ["workflow-step", nextStatus],
        })
      }
      message =
        nextStatus === "done"
          ? `Completed workflow step ${id}.`
          : `Reopened workflow step ${id}.`
      recordActivity(overlay, message, today)
      break
    }

    case "baseDoc.save": {
      const slug = validateBaseDocSlug(action.slug)
      if (typeof action.content !== "string" || !action.content.trim()) {
        throw new ValidationError("Base document content cannot be empty.")
      }
      const content = action.content
      overlay.baseDocs[slug] = {
        content,
        updatedAt: today,
      }
      overlay.updatedAt = nowIso
      if (localRoot && layout) {
        const saved = writeCanonicalBaseDoc(localRoot, layout, slug, content)
        message = `Saved ${saved.relPath} to brain.`
      } else {
        message = `Saved ${slug}.md to brain.`
      }
      recordActivity(overlay, message, today)
      break
    }

    case "warmQueue.markSent": {
      const id = requireNonEmptyString(action.id, "warm queue contact id")
      const tone: FollowUpTone = optionalTone(action.tone) ?? "Concise"
      if (action.message !== undefined && typeof action.message !== "string") {
        throw new ValidationError("Invalid warm queue message: expected string.")
      }
      overlay.warmQueue[id] = {
        status: "sent",
        tone,
        message: action.message,
        sentAt: today,
      }
      overlay.updatedAt = nowIso
      if (localRoot && layout) {
        const preview = action.message?.trim()
        appendLocalMemory(localRoot, layout, {
          context: "warm-network",
          kind: "action",
          content: preview
            ? `Sent ${tone.toLowerCase()} follow-up (${id}): ${preview.slice(0, 220)}`
            : `Sent ${tone.toLowerCase()} follow-up (${id}) via OpenUI workspace.`,
          tags: ["warm-network"],
        })
      }
      message = `Marked warm follow-up ${id} sent (${tone}).`
      recordActivity(overlay, message, today)
      break
    }

    case "account.logNextStep": {
      const accountId = requireNonEmptyString(action.accountId, "accountId")
      const step = requireNonEmptyString(action.step, "step")
      const baseSnapshot = localRoot
        ? loadBrainSnapshot({ brainDir: localRoot })
        : loadBrainSnapshot({ forceDemo: true })
      const acct = baseSnapshot.accounts.find((a) => a.id === accountId)
      if (!acct) {
        throw new ValidationError(`Account "${accountId}" not found.`)
      }
      overlay.addedWorkflowSteps.unshift({
        id: `wf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: step,
        workflow: "Account action",
        account: acct.name,
        owner: acct.owner,
        dueDate: today,
        status: "due",
      })
      overlay.updatedAt = nowIso
      if (localRoot && layout) {
        appendLocalMemory(localRoot, layout, {
          context: "accounts",
          kind: "action",
          content: `Queued next step for ${acct.name}: ${step}`,
          entities: [acct.name],
          tags: ["account-next-step"],
        })
      }
      message = `Added next step to Waiting on me for ${acct.name}.`
      recordActivity(overlay, `Queued next step for ${acct.name}: ${step}`, today)
      break
    }

    case "deal.logIntervention": {
      const dealId = requireNonEmptyString(action.dealId, "dealId")
      const intervention = requireNonEmptyString(action.action, "action")
      const baseSnapshot = localRoot
        ? loadBrainSnapshot({ brainDir: localRoot })
        : loadBrainSnapshot({ forceDemo: true })
      const deal = baseSnapshot.deals.find((d) => d.id === dealId)
      if (!deal) {
        throw new ValidationError(`Deal "${dealId}" not found.`)
      }
      overlay.dealInterventions[deal.id] = {
        action: intervention,
        loggedAt: today,
      }
      overlay.updatedAt = nowIso
      if (localRoot && layout) {
        appendLocalMemory(localRoot, layout, {
          context: "deals",
          kind: "action",
          content: `Logged deal intervention on ${deal.account}: ${intervention}`,
          entities: [deal.account],
          tags: ["deal-intervention"],
        })
      }
      message = `Intervention logged for ${deal.account} and saved to brain memory.`
      recordActivity(overlay, `Logged deal intervention on ${deal.account}: ${intervention}`, today)
      break
    }

    default: {
      throw new ValidationError("Unsupported brain action type.")
    }
  }

  if (localRoot) {
    writeLocalOverlayAtomic(localRoot, overlay)
  }

  const snapshot = localRoot
    ? loadBrainSnapshot({ brainDir: localRoot })
    : loadBrainSnapshot({ forceDemo: true })

  streamBus.emitBrainUpdated(
    {
      actionType: action.type,
      message,
      updatedAt: nowIso,
      counts: snapshot.counts,
    },
    resolveStreamChannel(snapshot.brainDir)
  )

  return { ok: true, message, snapshot }
}

export async function executeStructuredBrainActionSerialized(
  action: StructuredBrainAction
): Promise<{
  ok: boolean
  message: string
  snapshot: BrainSnapshot
}> {
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    throw new ValidationError("Missing action type.")
  }
  const explicitDir =
    action.type === "demo.reset" ? undefined : "brainDir" in action ? action.brainDir : undefined
  const lockKey =
    action.type === "demo.reset"
      ? DEMO_STREAM_CHANNEL
      : resolveStreamChannel(resolveValidatedBrainDir(explicitDir))
  return withBrainOverlayLock(lockKey, () => executeStructuredBrainAction(action))
}
