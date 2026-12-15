"use client"

import * as React from "react"
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  MessageSquareQuote,
  Users,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useWorkspaceActions } from "./workspace-action-context"
import type { AccountBrief } from "@/lib/types"

export interface AccountBriefStudioProps {
  selectedAccountId: string
  accounts: AccountBrief[]
}

function formatArr(amount: number): string {
  return `$${Math.round(amount / 1000).toLocaleString("en-US")}k`
}

function stanceTone(stance: string): string {
  if (stance === "Champion") return "bg-editorial-sage-soft text-editorial-sage"
  if (stance === "Blocker") return "bg-editorial-rose-soft text-editorial-rose"
  if (stance === "Supporter") return "bg-editorial-teal-soft text-editorial-teal"
  return "bg-muted text-muted-foreground"
}

export function AccountBriefStudio({
  selectedAccountId,
  accounts: propAccounts,
}: AccountBriefStudioProps) {
  const ctx = useWorkspaceActions()
  const accounts = ctx?.snapshot.accounts ?? propAccounts
  const [override, setOverride] = React.useState<{
    forProp: string
    id: string
  } | null>(null)
  const [queuedSteps, setQueuedSteps] = React.useState<Record<string, boolean>>({})
  const activeId = override?.forProp === selectedAccountId ? override.id : selectedAccountId

  const account =
    accounts.find((a) => a.id === activeId || a.name.toLowerCase() === activeId.toLowerCase()) ??
    accounts[0]

  if (!account) {
    return (
      <div className="surface-card rounded-lg p-6 text-sm text-muted-foreground">
        No accounts available in this GTM Brain yet.
      </div>
    )
  }

  async function queueNextStep(step: string) {
    const key = `${account.id}:${step}`
    setQueuedSteps((prev) => ({ ...prev, [key]: true }))
    if (ctx) {
      await ctx.dispatchAction({
        type: "log_account_next_step",
        accountId: account.id,
        step,
      })
    }
  }

  const riskBadgeClass =
    account.risk === "high"
      ? "bg-editorial-rose-soft text-editorial-rose"
      : account.risk === "medium"
        ? "bg-editorial-amber-soft text-editorial-amber"
        : "bg-editorial-sage-soft text-editorial-sage"

  return (
    <section className="flex flex-col gap-6" aria-label="Account brief studio">
      {/* Header with account switcher */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Building2 className="size-3.5 text-editorial-teal" aria-hidden="true" />
            <p className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
              Account Brief · {account.segment}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
              {account.name}
            </h1>
            <Badge className={riskBadgeClass}>{account.risk} risk</Badge>
            <Badge variant="outline">{account.stage}</Badge>
          </div>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {account.summary}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select
            value={account.id}
            onValueChange={(val) => {
              if (val) setOverride({ forProp: selectedAccountId, id: val })
            }}
          >
            <SelectTrigger aria-label="Account selector" className="w-52">
              <SelectValue placeholder="Switch account" />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </header>

      {/* Deal Health KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="surface-card flex flex-col gap-1 rounded-lg px-4 py-3">
          <span className="text-xs text-muted-foreground">Annual Value</span>
          <span className="text-xl font-semibold tracking-[-0.02em] text-foreground tabular-nums">
            {formatArr(account.arr)}
          </span>
          <span className="text-[11px] text-muted-foreground">Target ARR</span>
        </div>

        <div className="surface-card flex flex-col gap-1 rounded-lg px-4 py-3">
          <span className="text-xs text-muted-foreground">Deal Health</span>
          <span className="text-xl font-semibold tracking-[-0.02em] text-foreground tabular-nums">
            {account.healthScore}
            <span className="text-xs font-normal text-muted-foreground">/100</span>
          </span>
          <span className="text-[11px] text-muted-foreground">MEDDPICC rubric</span>
        </div>

        <div className="surface-card flex flex-col gap-1 rounded-lg px-4 py-3">
          <span className="text-xs text-muted-foreground">Last Touch</span>
          <span className="text-xl font-semibold tracking-[-0.02em] text-foreground tabular-nums">
            {account.daysSinceLastTouch}d ago
          </span>
          <span className="text-[11px] text-muted-foreground">Owner: {account.owner}</span>
        </div>

        <div className="surface-card flex flex-col gap-1 rounded-lg px-4 py-3">
          <span className="text-xs text-muted-foreground">Target Close</span>
          <span className="text-xl font-semibold tracking-[-0.02em] text-foreground tabular-nums">
            {account.closeDate}
          </span>
          <span className="text-[11px] text-muted-foreground">{account.domain || "Active"}</span>
        </div>
      </div>

      {/* Buying Committee */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Users className="size-4 text-editorial-teal" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
            Buying Committee
          </h2>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {account.buyingCommittee.map((person) => (
            <article
              key={person.id}
              className="surface-card flex flex-col gap-2 rounded-lg p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col">
                  <h3 className="text-sm font-semibold text-foreground">{person.name}</h3>
                  <p className="text-xs text-muted-foreground">{person.role}</p>
                </div>
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${stanceTone(person.stance)}`}
                >
                  {person.stance}
                </span>
              </div>
              <p className="text-[13px] leading-relaxed text-muted-foreground">{person.note}</p>
              <p className="mt-auto font-mono text-[11px] text-muted-foreground tabular-nums">
                Last touch: {person.lastTouch}
              </p>
            </article>
          ))}
        </div>
      </div>

      {/* Customer Evidence Quotes & Objections/Next Steps */}
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="flex flex-col gap-3 lg:col-span-3">
          <div className="flex items-center gap-2">
            <MessageSquareQuote className="size-4 text-editorial-teal" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Dated Customer Evidence
            </h2>
          </div>

          <div className="surface-card divide-y divide-border overflow-hidden rounded-lg">
            {account.quotes.map((q) => (
              <blockquote key={q.id} className="flex flex-col gap-2 px-4 py-4">
                <p className="text-[13.5px] leading-relaxed text-foreground">
                  &ldquo;{q.quote}&rdquo;
                </p>
                <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    <strong className="font-medium text-foreground">{q.speaker}</strong> · {q.role}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums">
                    {q.date} · {q.source}
                  </span>
                </footer>
              </blockquote>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-2">
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-editorial-amber" aria-hidden="true" />
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Open Objections
              </h2>
            </div>
            <div className="surface-card flex flex-col gap-2 rounded-lg p-4">
              {account.objections.map((obj) => (
                <p key={obj} className="text-[13px] leading-relaxed text-foreground">
                  • {obj}
                </p>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Clickable Next Steps
            </h2>
            <div className="surface-card divide-y divide-border overflow-hidden rounded-lg">
              {account.nextSteps.map((step) => {
                const done = Boolean(queuedSteps[`${account.id}:${step}`])
                return (
                  <div
                    key={step}
                    className="flex items-center justify-between gap-3 px-3.5 py-3"
                  >
                    <span className="text-[13px] leading-snug text-foreground">{step}</span>
                    <Button
                      size="xs"
                      variant={done ? "secondary" : "outline"}
                      disabled={done}
                      aria-label={`Queue next step: ${step}`}
                      onClick={() => queueNextStep(step)}
                    >
                      {done ? (
                        <>
                          <CheckCircle2 className="size-3 text-editorial-sage" aria-hidden="true" />
                          Queued
                        </>
                      ) : (
                        <>
                          Queue
                          <ArrowUpRight className="size-3" aria-hidden="true" />
                        </>
                      )}
                    </Button>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
