"use client"

import * as React from "react"
import { Activity, ArrowUpRight, CheckCircle2, ShieldAlert } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useWorkspaceActions } from "./workspace-action-context"
import type { AcquisitionMetric, DealRecord, RiskLevel } from "@/lib/types"

export interface DealHealthCockpitProps {
  heading: string
  deals: DealRecord[]
  economics: AcquisitionMetric[]
  defaultRiskFilter?: "all" | RiskLevel
}

function formatK(amount: number): string {
  return `$${Math.round(amount / 1000).toLocaleString("en-US")}k`
}

export function DealHealthCockpit({
  heading,
  deals: propDeals,
  economics: propEconomics,
  defaultRiskFilter = "all",
}: DealHealthCockpitProps) {
  const ctx = useWorkspaceActions()
  const deals = ctx?.snapshot.deals ?? propDeals
  const economics = ctx?.snapshot.economics ?? propEconomics

  const [riskFilter, setRiskFilter] = React.useState<"all" | RiskLevel>(defaultRiskFilter)
  const [stageFilter, setStageFilter] = React.useState<string>("all")
  const [localInterventions, setLocalInterventions] = React.useState<Record<string, string>>({})

  const stages = React.useMemo(
    () => Array.from(new Set(deals.map((d) => d.stage))),
    [deals]
  )

  const filteredDeals = deals.filter((deal) => {
    if (riskFilter !== "all" && deal.risk !== riskFilter) return false
    if (stageFilter !== "all" && deal.stage !== stageFilter) return false
    return true
  })

  const totalPipeline = deals.reduce((acc, d) => acc + d.arr, 0)
  const highRiskArr = deals
    .filter((d) => d.risk === "high")
    .reduce((acc, d) => acc + d.arr, 0)
  const avgHealth = Math.round(
    deals.reduce((acc, d) => acc + d.healthScore, 0) / Math.max(deals.length, 1)
  )
  const latestEcon = economics[economics.length - 1]
  const maxPipeline = Math.max(...economics.map((e) => e.pipelineArr), 1)

  async function logIntervention(deal: DealRecord) {
    if (ctx) {
      await ctx.dispatchAction({
        type: "log_deal_intervention",
        dealId: deal.id,
        action: deal.recommendedAction,
      })
    } else {
      setLocalInterventions((prev) => ({
        ...prev,
        [deal.id]: `${deal.recommendedAction} (logged)`,
      }))
    }
  }

  return (
    <section className="flex flex-col gap-6" aria-label="Deal health cockpit">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Activity className="size-3.5 text-editorial-teal" aria-hidden="true" />
            <p className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
              Pipeline Risk & Acquisition Economics
            </p>
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
            {heading}
          </h1>
        </div>

        {/* Agent-ready ui-sdk filter controls */}
        <div className="flex flex-wrap items-center gap-3">
          <ToggleGroup
            aria-label="Risk filter"
            variant="outline"
            size="sm"
            value={[riskFilter]}
            onValueChange={(next) => {
              const first = next[0] as "all" | RiskLevel | undefined
              if (first) setRiskFilter(first)
            }}
          >
            <ToggleGroupItem value="all">All</ToggleGroupItem>
            <ToggleGroupItem value="high">High risk</ToggleGroupItem>
            <ToggleGroupItem value="medium">Medium</ToggleGroupItem>
            <ToggleGroupItem value="low">Low</ToggleGroupItem>
          </ToggleGroup>

          <Select
            value={stageFilter}
            onValueChange={(val) => {
              if (val) setStageFilter(val)
            }}
          >
            <SelectTrigger aria-label="Stage filter" size="sm" className="w-40">
              <SelectValue placeholder="All stages" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All stages</SelectItem>
              {stages.map((stage) => (
                <SelectItem key={stage} value={stage}>
                  {stage}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </header>

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="surface-card flex flex-col gap-1 rounded-lg px-4 py-3">
          <span className="text-xs text-muted-foreground">Active Pipeline</span>
          <span className="text-xl font-semibold tracking-[-0.02em] text-foreground tabular-nums">
            {formatK(totalPipeline)}
          </span>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {deals.length} tracked deals
          </span>
        </div>

        <div className="surface-card flex flex-col gap-1 rounded-lg px-4 py-3">
          <span className="text-xs text-muted-foreground">At-Risk ARR</span>
          <span className="text-xl font-semibold tracking-[-0.02em] text-editorial-rose tabular-nums">
            {formatK(highRiskArr)}
          </span>
          <span className="text-[11px] text-muted-foreground">Needs immediate intervention</span>
        </div>

        <div className="surface-card flex flex-col gap-1 rounded-lg px-4 py-3">
          <span className="text-xs text-muted-foreground">Avg MEDDPICC</span>
          <span className="text-xl font-semibold tracking-[-0.02em] text-foreground tabular-nums">
            {avgHealth}
            <span className="text-xs font-normal text-muted-foreground">/100</span>
          </span>
          <span className="text-[11px] text-muted-foreground">Evidence-weighted</span>
        </div>

        <div className="surface-card flex flex-col gap-1 rounded-lg px-4 py-3">
          <span className="text-xs text-muted-foreground">CAC Payback</span>
          <span className="text-xl font-semibold tracking-[-0.02em] text-editorial-sage tabular-nums">
            {latestEcon ? `${latestEcon.cacPaybackMonths} mo` : "8.6 mo"}
          </span>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            LTV:CAC {latestEcon ? `${latestEcon.ltvToCac}x` : "5.1x"}
          </span>
        </div>
      </div>

      {/* Filtered Deals & Intervention Queue */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-editorial-amber" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Stalled & Monitored Deals
            </h2>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            Showing {filteredDeals.length} of {deals.length}
          </span>
        </div>

        <div className="surface-card divide-y divide-border overflow-hidden rounded-lg">
          {filteredDeals.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              No deals match the current risk and stage filters.
            </div>
          ) : (
            filteredDeals.map((deal) => {
              const logged = deal.interventionLogged ?? localInterventions[deal.id]
              const badgeStyle =
                deal.risk === "high"
                  ? "bg-editorial-rose-soft text-editorial-rose"
                  : deal.risk === "medium"
                    ? "bg-editorial-amber-soft text-editorial-amber"
                    : "bg-editorial-sage-soft text-editorial-sage"

              return (
                <article
                  key={deal.id}
                  className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-center md:justify-between"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-foreground">{deal.account}</h3>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-medium capitalize ${badgeStyle}`}
                      >
                        {deal.risk} risk
                      </span>
                      <Badge variant="outline">{deal.stage}</Badge>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {formatK(deal.arr)} · Score {deal.healthScore} · {deal.stalledDays}d quiet
                      </span>
                    </div>
                    <p className="text-[13px] text-muted-foreground">{deal.riskReason}</p>
                    {logged ? (
                      <p className="flex items-center gap-1.5 text-xs font-medium text-editorial-sage">
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        Intervention logged: {logged}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {ctx ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Open brief for ${deal.account}`}
                        onClick={() => ctx.openPrompt(`Brief me on ${deal.account}`)}
                      >
                        Brief
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant={logged ? "secondary" : "default"}
                      disabled={Boolean(logged)}
                      aria-label={`Log intervention for ${deal.account}`}
                      onClick={() => logIntervention(deal)}
                    >
                      {logged ? "Intervened" : "Run intervention"}
                    </Button>
                  </div>
                </article>
              )
            })
          )}
        </div>
      </div>

      {/* Acquisition Economics Visualization */}
      <div className="surface-card flex flex-col gap-4 rounded-lg p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Quarterly Pipeline & CAC Payback Trajectory
            </h2>
            <p className="text-xs text-muted-foreground">
              Evidence-backed payback improvement as live CSV replays replace 6-week POCs
            </p>
          </div>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            Target payback &lt; 9.0 mo
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          {economics.map((row) => {
            const pct = Math.max(12, Math.round((row.pipelineArr / maxPipeline) * 100))
            return (
              <div
                key={row.quarter}
                className="flex flex-col gap-2 rounded-md border border-border/80 bg-muted/30 p-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">{row.quarter}</span>
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {row.winRatePct}% win
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-editorial-teal transition-[width] duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-baseline justify-between pt-0.5">
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    {formatK(row.pipelineArr)}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {row.cacPaybackMonths}m · {row.ltvToCac}x
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
