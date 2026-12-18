"use client"

import { z } from "zod/v4"
import { defineComponent } from "@openuidev/react-lang"
import {
  library as intelligentLibrary,
  promptOptions as intelligentPromptOptions,
} from "@openuidev/intelligent-ui-library"

import { WaitingOnMeBoard } from "@/components/studios/waiting-on-me-board"
import { AccountBriefStudio } from "@/components/studios/account-brief-studio"
import { DealHealthCockpit } from "@/components/studios/deal-health-cockpit"
import { BaseDocWorkshop } from "@/components/studios/base-doc-workshop"
import { WarmNetworkQueue } from "@/components/studios/warm-network-queue"
import type {
  AccountBrief,
  AcquisitionMetric,
  BaseDocument,
  DealRecord,
  FollowUpTone,
  OpenQuestion,
  PendingApproval,
  RiskLevel,
  WarmContact,
  WorkflowStep,
} from "@/lib/types"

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
})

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
})

const WorkflowStepSchema = z.object({
  id: z.string(),
  title: z.string(),
  workflow: z.string(),
  account: z.string(),
  owner: z.string(),
  dueDate: z.string(),
  status: z.enum(["due", "done"]),
})

const BuyingCommitteeMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string(),
  stance: z.enum(["Champion", "Supporter", "Neutral", "Blocker", "Evaluator"]),
  lastTouch: z.string(),
  note: z.string(),
})

const EvidenceQuoteSchema = z.object({
  id: z.string(),
  speaker: z.string(),
  role: z.string(),
  quote: z.string(),
  date: z.string(),
  source: z.string(),
  sourceType: z.enum(["call", "email", "slack", "crm"]),
})

const AccountBriefSchema = z.object({
  id: z.string(),
  name: z.string(),
  domain: z.string(),
  segment: z.string(),
  arr: z.number(),
  stage: z.string(),
  healthScore: z.number(),
  risk: z.enum(["high", "medium", "low"]),
  owner: z.string(),
  closeDate: z.string(),
  daysSinceLastTouch: z.number(),
  summary: z.string(),
  buyingCommittee: z.array(BuyingCommitteeMemberSchema),
  quotes: z.array(EvidenceQuoteSchema),
  objections: z.array(z.string()),
  nextSteps: z.array(z.string()),
})

const DealRecordSchema = z.object({
  id: z.string(),
  account: z.string(),
  stage: z.string(),
  arr: z.number(),
  healthScore: z.number(),
  risk: z.enum(["high", "medium", "low"]),
  stalledDays: z.number(),
  owner: z.string(),
  closeDate: z.string(),
  riskReason: z.string(),
  recommendedAction: z.string(),
  interventionLogged: z.string().optional(),
})

const AcquisitionMetricSchema = z.object({
  quarter: z.string(),
  segment: z.string(),
  pipelineArr: z.number(),
  cacPaybackMonths: z.number(),
  ltvToCac: z.number(),
  winRatePct: z.number(),
})

const BaseDocumentSchema = z.object({
  slug: z.enum(["strategy", "icp", "market", "voice", "offer"]),
  title: z.string(),
  filePath: z.string(),
  appliesTo: z.array(z.string()),
  status: z.enum(["draft", "approved"]),
  updatedAt: z.string(),
  updatedBy: z.string(),
  summary: z.string(),
  content: z.string(),
})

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
  defaultTone: z.enum(["Concise", "Warm", "Direct"]),
  drafts: z.object({
    Concise: z.string(),
    Warm: z.string(),
    Direct: z.string(),
  }),
  status: z.enum(["due", "sent"]),
  sentAt: z.string().optional(),
})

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
      approvals={props.approvals as PendingApproval[]}
      questions={props.questions as OpenQuestion[]}
      workflowSteps={props.workflowSteps as WorkflowStep[]}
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
      accounts={props.accounts as AccountBrief[]}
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
      deals={props.deals as DealRecord[]}
      economics={props.economics as AcquisitionMetric[]}
      defaultRiskFilter={(props.defaultRiskFilter ?? "all") as "all" | RiskLevel}
    />
  ),
})

export const BaseDocWorkshopComponent = defineComponent({
  name: "BaseDocWorkshop",
  description:
    "Interactive review and inline Markdown editor for GTM Brain's 5 base documents (Strategy, ICP, Market, Tone of voice, Offer).",
  props: z.object({
    activeSlug: z.enum(["strategy", "icp", "market", "voice", "offer"]).optional(),
    documents: z.array(BaseDocumentSchema),
  }),
  component: ({ props }) => (
    <BaseDocWorkshop
      activeSlug={props.activeSlug as BaseDocument["slug"] | undefined}
      documents={props.documents as BaseDocument[]}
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
    defaultTone: z.enum(["Concise", "Warm", "Direct"]).optional(),
  }),
  component: ({ props }) => (
    <WarmNetworkQueue
      heading={props.heading}
      voiceSummary={props.voiceSummary}
      contacts={props.contacts as WarmContact[]}
      defaultTone={(props.defaultTone ?? "Concise") as FollowUpTone}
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

export const library = gtmOpenUILibrary

export const gtmPromptOptions = {
  ...intelligentPromptOptions,
  additionalRules: [
    ...(intelligentPromptOptions.additionalRules ?? []),
    "When the user asks what is waiting on them, approvals, or open questions, render Col([WaitingOnMeBoard(...)]) grounded in the BrainSnapshot JSON.",
    "When the user asks for an account brief (for example 'brief me on Acme Retail'), render Col([AccountBriefStudio(selectedAccountId, accounts)]) using real quotes and buying committee records from the BrainSnapshot.",
    "When the user asks about deal health, pipeline risk, stalled deals, or CAC payback, render Col([DealHealthCockpit(...)]) using the live deals and economics records.",
    "When the user asks to review or edit base documents (Strategy, ICP, Market, Tone of voice, Offer), render Col([BaseDocWorkshop(activeSlug, documents)]).",
    "When the user asks for warm-network follow-ups or outreach drafts, render Col([WarmNetworkQueue(...)]) grounded in voice.md.",
    "For ad-hoc analytical questions (for example comparing segments, listing objections, or summarizing pipeline tradeoffs), compose standard Intelligent UI components (Col, Row, Card, Title, Text, Badge, Table, Chart, Quote, List) directly from the BrainSnapshot.",
  ],
}
