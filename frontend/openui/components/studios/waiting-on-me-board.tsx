"use client"

import * as React from "react"
import {
  Check,
  CheckCircle2,
  Circle,
  Clock,
  FileCheck2,
  HelpCircle,
  Send,
  X,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { useWorkspaceActions } from "./workspace-action-context"
import type { OpenQuestion, PendingApproval, WorkflowStep } from "@/lib/types"

export interface WaitingOnMeBoardProps {
  heading: string
  subtitle?: string
  approvals: PendingApproval[]
  questions: OpenQuestion[]
  workflowSteps: WorkflowStep[]
}

export function WaitingOnMeBoard({
  heading,
  subtitle,
  approvals: initialApprovals,
  questions: initialQuestions,
  workflowSteps: initialSteps,
}: WaitingOnMeBoardProps) {
  const ctx = useWorkspaceActions()
  const approvals = ctx?.snapshot.approvals ?? initialApprovals
  const questions = ctx?.snapshot.questions ?? initialQuestions
  const workflowSteps = ctx?.snapshot.workflowSteps ?? initialSteps

  const [draftAnswers, setDraftAnswers] = React.useState<Record<string, string>>({})
  const [localApprovals, setLocalApprovals] = React.useState<
    Record<string, "pending" | "approved" | "rejected" | "deferred" | "dismissed">
  >({})
  const [localAnswers, setLocalAnswers] = React.useState<Record<string, string>>({})
  const [localStepDone, setLocalStepDone] = React.useState<Record<string, boolean>>({})

  const effectiveApprovals = approvals.map((item) => ({
    ...item,
    status: ctx ? item.status : (localApprovals[item.id] ?? item.status),
  }))
  const effectiveQuestions = questions.map((item) => ({
    ...item,
    status: ctx ? item.status : localAnswers[item.id] ? ("answered" as const) : item.status,
    answer: ctx ? item.answer : (localAnswers[item.id] ?? item.answer),
  }))
  const effectiveSteps = workflowSteps.map((item) => ({
    ...item,
    status: ctx
      ? item.status
      : localStepDone[item.id]
        ? ("done" as const)
        : item.status,
  }))

  const pendingApprovals = effectiveApprovals.filter((a) => a.status === "pending")
  const openQuestions = effectiveQuestions.filter((q) => q.status === "open")
  const dueSteps = effectiveSteps.filter((w) => w.status === "due")

  async function handleApproval(
    id: string,
    decision: "approve_memory" | "defer_memory" | "reject_memory"
  ) {
    if (ctx) {
      await ctx.dispatchAction({ type: decision, id })
    } else {
      setLocalApprovals((prev) => ({
        ...prev,
        [id]:
          decision === "approve_memory"
            ? "approved"
            : decision === "defer_memory"
              ? "deferred"
              : "dismissed",
      }))
    }
  }

  async function handleAnswerSubmit(id: string) {
    const answer = (draftAnswers[id] ?? "").trim()
    if (!answer) return
    if (ctx) {
      await ctx.dispatchAction({ type: "answer_question", id, answer })
    } else {
      setLocalAnswers((prev) => ({ ...prev, [id]: answer }))
    }
    setDraftAnswers((prev) => ({ ...prev, [id]: "" }))
  }

  async function handleToggleStep(id: string) {
    if (ctx) {
      await ctx.dispatchAction({ type: "complete_workflow_step", id })
    } else {
      setLocalStepDone((prev) => ({ ...prev, [id]: !prev[id] }))
    }
  }

  return (
    <section className="flex flex-col gap-6" aria-label="Waiting on me workspace">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="flex flex-col gap-1">
          <p className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
            Daily Operator Queue
          </p>
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
            {heading}
          </h1>
          {subtitle ? (
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="tabular-nums">
            {pendingApprovals.length} pending approvals
          </Badge>
          <Badge variant="outline" className="tabular-nums">
            {openQuestions.length} open questions
          </Badge>
          <Badge variant="outline" className="tabular-nums">
            {dueSteps.length} due steps
          </Badge>
        </div>
      </header>

      {/* Pending Brain Memory Approvals */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCheck2 className="size-4 text-editorial-amber" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Proposed Memory Approvals
            </h2>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {pendingApprovals.length} awaiting review
          </span>
        </div>

        <div className="surface-card divide-y divide-border overflow-hidden rounded-lg">
          {effectiveApprovals.map((item) => {
            const isPending = item.status === "pending"
            return (
              <article
                key={item.id}
                className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-editorial-amber-soft px-2 py-0.5 font-mono text-[11px] font-medium text-editorial-amber">
                      {item.context}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {item.sourceLabel}
                    </span>
                    <span className="text-xs text-muted-foreground">·</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {item.createdAt}
                    </span>
                    {!isPending ? (
                      <Badge
                        variant={item.status === "approved" ? "secondary" : "outline"}
                        className={
                          item.status === "approved"
                            ? "bg-editorial-sage-soft text-editorial-sage"
                            : item.status === "deferred"
                              ? "bg-editorial-amber-soft text-editorial-amber"
                              : "text-muted-foreground"
                        }
                      >
                        {item.status === "approved"
                          ? "Approved"
                          : item.status === "deferred"
                            ? "Deferred"
                            : "Dismissed"}
                      </Badge>
                    ) : null}
                  </div>
                  <h3 className="text-[14px] font-medium leading-snug text-foreground">
                    {item.title}
                  </h3>
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    {item.summary}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    Source: {item.source} · Entity: {item.entity}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="default"
                    disabled={!isPending}
                    aria-label={`Approve ${item.title}`}
                    onClick={() => handleApproval(item.id, "approve_memory")}
                  >
                    <Check className="size-3.5" aria-hidden="true" />
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!isPending}
                    aria-label={`Defer ${item.title}`}
                    onClick={() => handleApproval(item.id, "defer_memory")}
                  >
                    Defer
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!isPending}
                    aria-label={`Reject ${item.title}`}
                    data-agent-confirm={`Reject proposed memory: ${item.title}`}
                    onClick={() => handleApproval(item.id, "reject_memory")}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                    Reject
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      </div>

      {/* Open Brain Questions */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HelpCircle className="size-4 text-editorial-teal" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Open Questions Waiting for an Answer
            </h2>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {openQuestions.length} open
          </span>
        </div>

        <div className="surface-card divide-y divide-border overflow-hidden rounded-lg">
          {effectiveQuestions.map((q) => {
            const isOpen = q.status === "open"
            return (
              <article key={q.id} className="flex flex-col gap-2.5 px-4 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-editorial-teal-soft px-2 py-0.5 font-mono text-[11px] font-medium text-editorial-teal">
                      {q.entity}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {q.source}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {q.askedAt}
                    </span>
                  </div>
                  {!isOpen ? (
                    <Badge className="bg-editorial-sage-soft text-editorial-sage">
                      Saved to brain
                    </Badge>
                  ) : null}
                </div>

                <p className="text-[14px] font-medium leading-relaxed text-foreground">
                  {q.question}
                </p>

                {isOpen ? (
                  <form
                    className="flex flex-col gap-2 sm:flex-row sm:items-center"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void handleAnswerSubmit(q.id)
                    }}
                  >
                    <Input
                      aria-label={`Answer question for ${q.entity}`}
                      placeholder="Type the answer to record in brain memory..."
                      value={draftAnswers[q.id] ?? ""}
                      onValueChange={(value) =>
                        setDraftAnswers((prev) => ({ ...prev, [q.id]: value }))
                      }
                      className="flex-1"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="secondary"
                      aria-label={`Save answer for ${q.entity}`}
                      disabled={!(draftAnswers[q.id] ?? "").trim()}
                    >
                      <Send className="size-3.5" aria-hidden="true" />
                      Save answer
                    </Button>
                  </form>
                ) : (
                  <div className="rounded-md bg-muted/60 px-3 py-2 text-[13px] text-foreground">
                    <span className="font-medium text-editorial-sage">Recorded answer: </span>
                    {q.answer}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      </div>

      {/* Due Workflow Steps */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="size-4 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Due Workflow Steps
            </h2>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {dueSteps.length} remaining
          </span>
        </div>

        <div className="surface-card divide-y divide-border overflow-hidden rounded-lg">
          {effectiveSteps.map((step) => {
            const done = step.status === "done"
            return (
              <div
                key={step.id}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Toggle workflow step ${step.title}`}
                    onClick={() => handleToggleStep(step.id)}
                  >
                    {done ? (
                      <CheckCircle2
                        className="size-4 text-editorial-sage"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle className="size-4 text-muted-foreground" aria-hidden="true" />
                    )}
                  </Button>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p
                      className={
                        done
                          ? "text-sm text-muted-foreground line-through"
                          : "text-sm font-medium text-foreground"
                      }
                    >
                      {step.title}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {step.account} · {step.workflow} · Owner: {step.owner}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    Due {step.dueDate}
                  </span>
                  {ctx ? (
                    <>
                      <Separator orientation="vertical" className="h-3.5" />
                      <Button
                        size="xs"
                        variant="ghost"
                        aria-label={`Open account brief for ${step.account}`}
                        onClick={() => ctx.openPrompt(`Brief me on ${step.account}`)}
                      >
                        Brief
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
