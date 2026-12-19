import { resolveLiveProvider, type ProviderEnv } from "../live-providers"
import type { BrainActionRequest, BrainSnapshot, FollowUpTone } from "../types"
import { createInitialDemoSnapshot } from "./demo-data"

export function detectLlmProvider(
  env: ProviderEnv = process.env
): BrainSnapshot["llmProvider"] {
  return resolveLiveProvider(env)?.name ?? "demo"
}

export function recomputeCounts(snapshot: BrainSnapshot): BrainSnapshot {
  return {
    ...snapshot,
    llmProvider: detectLlmProvider(),
    counts: {
      ...snapshot.counts,
      baseDocs: snapshot.baseDocs.length,
      pendingApprovals: snapshot.approvals.filter((a) => a.status === "pending").length,
      openQuestions: snapshot.questions.filter((q) => q.status === "open").length,
      dueWorkflows: snapshot.workflowSteps.filter((w) => w.status === "due").length,
      dueFollowUps: snapshot.warmQueue.filter((w) => w.status === "due").length,
    },
  }
}

const globalStore = globalThis as unknown as {
  __gtmBrainDemoSnapshot?: BrainSnapshot
}

export function getDemoBrainState(): BrainSnapshot {
  const state =
    globalStore.__gtmBrainDemoSnapshot ??
    (globalStore.__gtmBrainDemoSnapshot = createInitialDemoSnapshot(detectLlmProvider()))
  return recomputeCounts(structuredClone(state))
}

export function resetDemoBrainState(): BrainSnapshot {
  globalStore.__gtmBrainDemoSnapshot = createInitialDemoSnapshot(detectLlmProvider())
  return getDemoBrainState()
}

export function applyDemoAction(action: BrainActionRequest): {
  message: string
  snapshot: BrainSnapshot
} {
  const state =
    globalStore.__gtmBrainDemoSnapshot ??
    (globalStore.__gtmBrainDemoSnapshot = createInitialDemoSnapshot(detectLlmProvider()))
  const today = new Date().toISOString().slice(0, 10)
  const nowIso = new Date().toISOString()

  switch (action.type) {
    case "reset_demo": {
      const fresh = resetDemoBrainState()
      return { message: "Demo Brain reset to initial snapshot.", snapshot: fresh }
    }
    case "approve_memory": {
      const item = state.approvals.find((a) => a.id === action.id)
      if (!item) {
        return { message: `Approval ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      item.status = "approved"
      state.counts.memories += 1
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Approved memory: ${item.title}`,
        at: today,
      })
      return {
        message: `Approved and saved to ${item.context}.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "defer_memory": {
      const item = state.approvals.find((a) => a.id === action.id)
      if (!item) {
        return { message: `Approval ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      item.status = "deferred"
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Deferred proposed memory: ${item.title}`,
        at: today,
      })
      return {
        message: `Deferred proposed memory from ${item.sourceLabel}.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "reject_memory": {
      const item = state.approvals.find((a) => a.id === action.id)
      if (!item) {
        return { message: `Approval ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      item.status = "dismissed"
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Dismissed proposed memory: ${item.title}`,
        at: today,
      })
      return {
        message: `Dismissed proposed memory from ${item.sourceLabel}.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "answer_question": {
      const q = state.questions.find((item) => item.id === action.id)
      if (!q) {
        return { message: `Question ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      const trimmed = action.answer.trim()
      if (!trimmed) {
        return { message: "Answer cannot be empty.", snapshot: getDemoBrainState() }
      }
      q.status = "answered"
      q.answer = trimmed
      q.answeredAt = today
      state.counts.memories += 1
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Answered open question on ${q.entity}`,
        at: today,
      })
      return {
        message: `Saved answer to ${q.context} (retracted ${q.id}).`,
        snapshot: getDemoBrainState(),
      }
    }
    case "complete_workflow_step": {
      const step = state.workflowSteps.find((w) => w.id === action.id)
      if (!step) {
        return { message: `Workflow step ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      step.status = step.status === "done" ? "due" : "done"
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `${step.status === "done" ? "Completed" : "Reopened"} step: ${step.title}`,
        at: today,
      })
      return {
        message:
          step.status === "done"
            ? `Marked "${step.title}" complete.`
            : `Reopened "${step.title}".`,
        snapshot: getDemoBrainState(),
      }
    }
    case "save_base_doc": {
      const doc = state.baseDocs.find((d) => d.slug === action.slug)
      if (!doc) {
        return { message: `Document ${action.slug} not found.`, snapshot: getDemoBrainState() }
      }
      doc.content = action.content
      doc.updatedAt = today
      doc.status = "approved"
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Saved base document: ${doc.title} (${doc.filePath})`,
        at: today,
      })
      return {
        message: `Saved ${doc.title} to ${doc.filePath}.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "mark_followup_sent": {
      const contact = state.warmQueue.find((c) => c.id === action.id)
      if (!contact) {
        return { message: `Contact ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      contact.status = "sent"
      contact.sentAt = today
      contact.drafts[action.tone as FollowUpTone] = action.message
      state.counts.memories += 1
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Logged Warm Network follow-up to ${contact.name} (${contact.company})`,
        at: today,
      })
      return {
        message: `Marked follow-up to ${contact.name} sent and recorded in brain memory.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "log_account_next_step": {
      const acct = state.accounts.find((a) => a.id === action.accountId)
      if (!acct) {
        return { message: `Account ${action.accountId} not found.`, snapshot: getDemoBrainState() }
      }
      state.workflowSteps.unshift({
        id: `wf-${Date.now()}`,
        title: action.step,
        workflow: "Account action",
        account: acct.name,
        owner: acct.owner,
        dueDate: today,
        status: "due",
      })
      state.counts.memories += 1
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Queued next step for ${acct.name}: ${action.step}`,
        at: today,
      })
      return {
        message: `Added next step to Waiting on me for ${acct.name}.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "log_deal_intervention": {
      const deal = state.deals.find((d) => d.id === action.dealId)
      if (!deal) {
        return { message: `Deal ${action.dealId} not found.`, snapshot: getDemoBrainState() }
      }
      deal.interventionLogged = `${action.action} (${today})`
      deal.healthScore = Math.min(95, deal.healthScore + 8)
      if (deal.risk === "high") deal.risk = "medium"
      state.counts.memories += 1
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Logged deal intervention on ${deal.account}: ${action.action}`,
        at: today,
      })
      return {
        message: `Intervention logged for ${deal.account} and saved to brain memory.`,
        snapshot: getDemoBrainState(),
      }
    }
  }
}
