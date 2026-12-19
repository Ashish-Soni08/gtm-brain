"use client"

import { z } from "zod/v4"
import { defineComponent } from "@openuidev/react-lang"
import { library as intelligentLibrary } from "@openuidev/intelligent-ui-library"

import { WaitingOnMeBoard } from "@/components/studios/waiting-on-me-board"
import { AccountBriefStudio } from "@/components/studios/account-brief-studio"
import { DealHealthCockpit } from "@/components/studios/deal-health-cockpit"
import { BaseDocWorkshop } from "@/components/studios/base-doc-workshop"
import { WarmNetworkQueue } from "@/components/studios/warm-network-queue"
import {
  BASE_DOC_SLUG_VALUES,
  type AccountBrief,
  type AcquisitionMetric,
  type BaseDocSlug,
  type BaseDocument,
  type BuyingCommitteeMember,
  type DealRecord,
  type EvidenceQuote,
  type FollowUpTone,
  type OpenQuestion,
  type PendingApproval,
  type RiskLevel,
  type WarmContact,
  type WorkflowStep,
} from "@/lib/types"

const RiskLevelSchema = z.enum(["high", "medium", "low"]) satisfies z.ZodType<RiskLevel>
const FollowUpToneSchema = z.enum(["Concise", "Warm", "Direct"]) satisfies z.ZodType<FollowUpTone>
const BaseDocSlugSchema = z.enum(BASE_DOC_SLUG_VALUES) satisfies z.ZodType<BaseDocSlug>

const PendingApprovalSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  context: z.string(),
  entity: z.string(),
  proposedBy: z.string(),
  source: z.string(),
  sourceLabel: z.string(),
  createdAt: z.string(),
  status: z.enum(["pending", "approved", "rejected", "deferred", "dismissed"]),
}) satisfies z.ZodType<PendingApproval>

const OpenQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  context: z.string(),
  entity: z.string(),
  askedBy: z.string(),
  askedAt: z.string(),
  source: z.string(),
  status: z.enum(["open", "answered"]),
  answer: z.string().optional(),
  answeredAt: z.string().optional(),
}) satisfies z.ZodType<OpenQuestion>

const WorkflowStepSchema = z.object({
  id: z.string(),
  title: z.string(),
  workflow: z.string(),
  account: z.string(),
  owner: z.string(),
  dueDate: z.string(),
  status: z.enum(["due", "done"]),
}) satisfies z.ZodType<WorkflowStep>

const BuyingCommitteeMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string(),
  stance: z.enum(["Champion", "Supporter", "Neutral", "Blocker", "Evaluator"]),
  lastTouch: z.string(),
  note: z.string(),
}) satisfies z.ZodType<BuyingCommitteeMember>

const EvidenceQuoteSchema = z.object({
  id: z.string(),
  speaker: z.string(),
  role: z.string(),
  quote: z.string(),
  date: z.string(),
  source: z.string(),
  sourceType: z.enum(["call", "email", "slack", "crm"]),
}) satisfies z.ZodType<EvidenceQuote>

const AccountBriefSchema = z.object({
  id: z.string(),
  name: z.string(),
  domain: z.string(),
  segment: z.string(),
  arr: z.number(),
  stage: z.string(),
  healthScore: z.number(),
  risk: RiskLevelSchema,
  owner: z.string(),
  closeDate: z.string(),
  daysSinceLastTouch: z.number(),
  summary: z.string(),
  buyingCommittee: z.array(BuyingCommitteeMemberSchema),
  quotes: z.array(EvidenceQuoteSchema),
  objections: z.array(z.string()),
  nextSteps: z.array(z.string()),
}) satisfies z.ZodType<AccountBrief>

const DealRecordSchema = z.object({
  id: z.string(),
  account: z.string(),
  stage: z.string(),
  arr: z.number(),
  healthScore: z.number(),
  risk: RiskLevelSchema,
  stalledDays: z.number(),
  owner: z.string(),
  closeDate: z.string(),
  riskReason: z.string(),
  recommendedAction: z.string(),
  interventionLogged: z.string().optional(),
}) satisfies z.ZodType<DealRecord>

const AcquisitionMetricSchema = z.object({
  quarter: z.string(),
  segment: z.string(),
  pipelineArr: z.number(),
  cacPaybackMonths: z.number(),
  ltvToCac: z.number(),
  winRatePct: z.number(),
}) satisfies z.ZodType<AcquisitionMetric>

const BaseDocumentSchema = z.object({
  slug: BaseDocSlugSchema,
  title: z.string(),
  filePath: z.string(),
  appliesTo: z.array(z.string()),
  status: z.enum(["draft", "approved"]),
  updatedAt: z.string(),
  updatedBy: z.string(),
  summary: z.string(),
  content: z.string(),
}) satisfies z.ZodType<BaseDocument>

const WarmContactSchema = z.object({
  id: z.string(),
  name: z.string(),
  company: z.string(),
  role: z.string(),
  relationship: z.enum(["Client", "Tier A Prospect", "Partner", "Good Relation"]),
  daysQuiet: z.number(),
  play: z.string(),
  reason: z.string(),
  source: z.string(),
  defaultTone: FollowUpToneSchema,
  drafts: z.object({
    Concise: z.string(),
    Warm: z.string(),
    Direct: z.string(),
  }),
  status: z.enum(["due", "sent"]),
  sentAt: z.string().optional(),
}) satisfies z.ZodType<WarmContact>

export const WaitingOnMeBoardComponent = defineComponent({
  name: "WaitingOnMeBoard",
  description:
    "Interactive GTM Brain queue showing pending memory approvals (Approve/Reject), open questions with inline answers, and due workflow steps.",
  props: z.object({
    heading: z.string(),
    subtitle: z.string().optional(),
    approvals: z.array(PendingApprovalSchema),
    questions: z.array(OpenQuestionSchema),
    workflowSteps: z.array(WorkflowStepSchema),
  }),
  component: ({ props }) => (
    <WaitingOnMeBoard
      heading={props.heading}
      subtitle={props.subtitle}
      approvals={props.approvals}
      questions={props.questions}
      workflowSteps={props.workflowSteps}
    />
  ),
})

export const AccountBriefStudioComponent = defineComponent({
  name: "AccountBriefStudio",
  description:
    "Sourced account brief showing buying committee cards, deal health KPIs, dated customer quotes, objections, and clickable next steps.",
  props: z.object({
    selectedAccountId: z.string(),
    accounts: z.array(AccountBriefSchema),
  }),
  component: ({ props }) => (
    <AccountBriefStudio
      selectedAccountId={props.selectedAccountId}
      accounts={props.accounts}
    />
  ),
})

export const DealHealthCockpitComponent = defineComponent({
  name: "DealHealthCockpit",
  description:
    "Pipeline risk cockpit with interactive risk and stage filters, stalled deal intervention queue, and acquisition economics.",
  props: z.object({
    heading: z.string(),
    deals: z.array(DealRecordSchema),
    economics: z.array(AcquisitionMetricSchema),
    defaultRiskFilter: z.enum(["all", "high", "medium", "low"]).optional(),
  }),
  component: ({ props }) => (
    <DealHealthCockpit
      heading={props.heading}
      deals={props.deals}
      economics={props.economics}
      defaultRiskFilter={props.defaultRiskFilter ?? "all"}
    />
  ),
})

export const BaseDocWorkshopComponent = defineComponent({
  name: "BaseDocWorkshop",
  description:
    "Interactive review and inline Markdown editor for GTM Brain's 5 base documents (Strategy, ICP, Market, Tone of voice, Offer).",
  props: z.object({
    activeSlug: BaseDocSlugSchema.optional(),
    documents: z.array(BaseDocumentSchema),
  }),
  component: ({ props }) => (
    <BaseDocWorkshop
      activeSlug={props.activeSlug}
      documents={props.documents}
    />
  ),
})

export const WarmNetworkQueueComponent = defineComponent({
  name: "WarmNetworkQueue",
  description:
    "Daily warm-network follow-up queue grounded in voice.md with tone switcher (Concise/Warm/Direct), inline editing, Copy, and Mark Sent.",
  props: z.object({
    heading: z.string(),
    voiceSummary: z.string(),
    contacts: z.array(WarmContactSchema),
    defaultTone: FollowUpToneSchema.optional(),
  }),
  component: ({ props }) => (
    <WarmNetworkQueue
      heading={props.heading}
      voiceSummary={props.voiceSummary}
      contacts={props.contacts}
      defaultTone={props.defaultTone ?? "Concise"}
    />
  ),
})

export const gtmOpenUILibrary = intelligentLibrary.extend({
  components: {
    add: [
      WaitingOnMeBoardComponent,
      AccountBriefStudioComponent,
      DealHealthCockpitComponent,
      BaseDocWorkshopComponent,
      WarmNetworkQueueComponent,
    ],
  },
})
