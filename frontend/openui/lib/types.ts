export type BrainMode = "demo" | "local"

export type RiskLevel = "high" | "medium" | "low"

export type FollowUpTone = "Concise" | "Warm" | "Direct"

export type WorkspaceStudioId =
  | "waiting-on-me"
  | "account-brief"
  | "deal-health"
  | "base-docs"
  | "warm-network"
  | "custom"

export interface PendingApproval {
  id: string
  title: string
  summary: string
  context: string
  entity: string
  proposedBy: string
  source: string
  sourceLabel: string
  createdAt: string
  status: "pending" | "approved" | "rejected" | "deferred" | "dismissed"
}

export interface OpenQuestion {
  id: string
  question: string
  context: string
  entity: string
  askedBy: string
  askedAt: string
  source: string
  status: "open" | "answered"
  answer?: string
  answeredAt?: string
}

export interface WorkflowStep {
  id: string
  title: string
  workflow: string
  account: string
  owner: string
  dueDate: string
  status: "due" | "done"
}

export interface BuyingCommitteeMember {
  id: string
  name: string
  role: string
  stance: "Champion" | "Supporter" | "Neutral" | "Blocker" | "Evaluator"
  lastTouch: string
  note: string
}

export interface EvidenceQuote {
  id: string
  speaker: string
  role: string
  quote: string
  date: string
  source: string
  sourceType: "call" | "email" | "slack" | "crm"
}

export interface AccountBrief {
  id: string
  name: string
  domain: string
  segment: string
  arr: number
  stage: string
  healthScore: number
  risk: RiskLevel
  owner: string
  closeDate: string
  daysSinceLastTouch: number
  summary: string
  buyingCommittee: BuyingCommitteeMember[]
  quotes: EvidenceQuote[]
  objections: string[]
  nextSteps: string[]
}

export interface DealRecord {
  id: string
  account: string
  stage: string
  arr: number
  healthScore: number
  risk: RiskLevel
  stalledDays: number
  owner: string
  closeDate: string
  riskReason: string
  recommendedAction: string
  interventionLogged?: string
}

export interface AcquisitionMetric {
  quarter: string
  segment: string
  pipelineArr: number
  cacPaybackMonths: number
  ltvToCac: number
  winRatePct: number
}

export const BASE_DOC_SLUG_VALUES = [
  "strategy",
  "icp",
  "market",
  "voice",
  "offer",
] as const

export type BaseDocSlug = (typeof BASE_DOC_SLUG_VALUES)[number]

export interface BaseDocument {
  slug: BaseDocSlug
  title: string
  filePath: string
  appliesTo: string[]
  status: "draft" | "approved"
  updatedAt: string
  updatedBy: string
  summary: string
  content: string
}

export interface WarmContact {
  id: string
  name: string
  company: string
  role: string
  relationship: "Client" | "Tier A Prospect" | "Partner" | "Good Relation"
  daysQuiet: number
  play: string
  reason: string
  source: string
  defaultTone: FollowUpTone
  drafts: Record<FollowUpTone, string>
  status: "due" | "sent"
  sentAt?: string
}

export interface BrainCounts {
  contexts: number
  entities: number
  memories: number
  baseDocs: number
  pendingApprovals: number
  openQuestions: number
  dueWorkflows: number
  dueFollowUps: number
}

export interface BrainSnapshot {
  mode: BrainMode
  brainDir: string | null
  layout: number | null
  company: string
  oneLiner: string
  owner: string
  updatedAt: string
  llmProvider: "demo" | "openui-gateway" | "nebius" | "openai"
  counts: BrainCounts
  approvals: PendingApproval[]
  questions: OpenQuestion[]
  workflowSteps: WorkflowStep[]
  accounts: AccountBrief[]
  deals: DealRecord[]
  economics: AcquisitionMetric[]
  baseDocs: BaseDocument[]
  warmQueue: WarmContact[]
  recentActivity: Array<{ id: string; text: string; at: string }>
}

export type BrainActionRequest =
  | { type: "approve_memory"; id: string; brainDir?: string }
  | { type: "defer_memory"; id: string; brainDir?: string }
  | { type: "reject_memory"; id: string; brainDir?: string }
  | { type: "answer_question"; id: string; answer: string; brainDir?: string }
  | { type: "complete_workflow_step"; id: string; brainDir?: string }
  | { type: "save_base_doc"; slug: BaseDocument["slug"]; content: string; brainDir?: string }
  | {
      type: "mark_followup_sent"
      id: string
      tone: FollowUpTone
      message: string
      brainDir?: string
    }
  | { type: "log_account_next_step"; accountId: string; step: string; brainDir?: string }
  | { type: "log_deal_intervention"; dealId: string; action: string; brainDir?: string }
  | { type: "reset_demo" }

export interface BrainActionResponse {
  ok: boolean
  message: string
  snapshot: BrainSnapshot
}
