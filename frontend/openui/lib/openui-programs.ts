import type {
  BaseDocument,
  BrainSnapshot,
  FollowUpTone,
  RiskLevel,
  WorkspaceStudioId,
} from "./types"

function lit(value: unknown): string {
  return JSON.stringify(value)
}

export function detectStudioFromPrompt(
  prompt: string,
  snapshot: BrainSnapshot
): {
  studio: WorkspaceStudioId
  accountId?: string
  riskFilter?: "all" | RiskLevel
  docSlug?: BaseDocument["slug"]
  tone?: FollowUpTone
} {
  const lower = prompt.toLowerCase().trim()

  if (
    lower.includes("waiting on me") ||
    lower.includes("approval") ||
    lower.includes("open question") ||
    lower.includes("todo") ||
    lower.includes("what should i do")
  ) {
    return { studio: "waiting-on-me" }
  }

  for (const acct of snapshot.accounts) {
    const firstToken = acct.name.split(" ")[0]?.toLowerCase() ?? ""
    const firstTokenRe = firstToken
      ? new RegExp(`\\b${firstToken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`)
      : null
    if (
      lower.includes(acct.name.toLowerCase()) ||
      lower.includes(acct.id.toLowerCase()) ||
      (firstTokenRe !== null && firstTokenRe.test(lower))
    ) {
      if (
        lower.includes("brief") ||
        lower.includes("account") ||
        lower.includes("committee") ||
        lower.includes("prepare") ||
        lower.includes("tell me about") ||
        lower.includes("know about") ||
        /\bshow\b/.test(lower)
      ) {
        return { studio: "account-brief", accountId: acct.id }
      }
    }
  }

  if (lower.includes("account brief") || lower.includes("brief me")) {
    return { studio: "account-brief", accountId: snapshot.accounts[0]?.id ?? "acme-retail" }
  }

  if (
    lower.includes("deal health") ||
    lower.includes("stalled") ||
    lower.includes("pipeline risk") ||
    lower.includes("meddpicc") ||
    lower.includes("review q4 deal")
  ) {
    const riskFilter: "all" | RiskLevel = lower.includes("high risk")
      ? "high"
      : lower.includes("medium risk")
        ? "medium"
        : lower.includes("low risk")
          ? "low"
          : "all"
    return { studio: "deal-health", riskFilter }
  }

  if (
    lower.includes("base doc") ||
    lower.includes("strategy.md") ||
    lower.includes("icp.md") ||
    lower.includes("voice.md") ||
    lower.includes("market.md") ||
    lower.includes("offer.md") ||
    lower.includes("edit strategy") ||
    lower.includes("edit icp") ||
    lower.includes("edit offer") ||
    lower.includes("edit voice") ||
    lower.includes("edit market") ||
    lower.includes("review our strategy") ||
    lower.includes("base documents")
  ) {
    let docSlug: BaseDocument["slug"] = "strategy"
    if (lower.includes("icp")) docSlug = "icp"
    else if (lower.includes("market")) docSlug = "market"
    else if (lower.includes("voice") || lower.includes("tone")) docSlug = "voice"
    else if (lower.includes("offer") || lower.includes("pricing")) docSlug = "offer"
    return { studio: "base-docs", docSlug }
  }

  if (
    lower.includes("warm network") ||
    lower.includes("warm-network") ||
    lower.includes("follow-up") ||
    lower.includes("follow up") ||
    lower.includes("reconnect")
  ) {
    const tone: FollowUpTone = lower.includes("warm") && !lower.includes("warm network") && !lower.includes("warm-network")
      ? "Warm"
      : lower.includes("direct")
        ? "Direct"
        : "Concise"
    return { studio: "warm-network", tone }
  }

  return { studio: "custom" }
}

export function buildWaitingOnMeProgram(snapshot: BrainSnapshot): string {
  const subtitle = `${snapshot.counts.pendingApprovals} memory approvals, ${snapshot.counts.openQuestions} open questions, and ${snapshot.counts.dueWorkflows} due workflow steps across ${snapshot.company}.`
  return [
    `board = WaitingOnMeBoard(${lit("What is waiting on me")}, ${lit(subtitle)}, ${lit(snapshot.approvals)}, ${lit(snapshot.questions)}, ${lit(snapshot.workflowSteps)})`,
    `root = Col([board], 16)`,
  ].join("\n")
}

export function buildAccountBriefProgram(
  snapshot: BrainSnapshot,
  accountId?: string
): string {
  const selected = accountId ?? snapshot.accounts[0]?.id ?? "acme-retail"
  return [
    `studio = AccountBriefStudio(${lit(selected)}, ${lit(snapshot.accounts)})`,
    `root = Col([studio], 16)`,
  ].join("\n")
}

export function buildDealHealthProgram(
  snapshot: BrainSnapshot,
  defaultRiskFilter: "all" | RiskLevel = "all"
): string {
  return [
    `cockpit = DealHealthCockpit(${lit("Q4 Deal Health & Pipeline Risk")}, ${lit(snapshot.deals)}, ${lit(snapshot.economics)}, ${lit(defaultRiskFilter)})`,
    `root = Col([cockpit], 16)`,
  ].join("\n")
}

export function buildBaseDocsProgram(
  snapshot: BrainSnapshot,
  activeSlug: BaseDocument["slug"] = "strategy"
): string {
  return [
    `workshop = BaseDocWorkshop(${lit(activeSlug)}, ${lit(snapshot.baseDocs)})`,
    `root = Col([workshop], 16)`,
  ].join("\n")
}

export function buildWarmNetworkProgram(
  snapshot: BrainSnapshot,
  defaultTone: FollowUpTone = "Concise"
): string {
  const voiceDoc = snapshot.baseDocs.find((d) => d.slug === "voice")
  const voiceSummary =
    voiceDoc?.summary ??
    "Direct, concrete, peer-to-peer follow-ups under 90 words with one specific question."
  return [
    `queue = WarmNetworkQueue(${lit("Today's Warm Network Queue")}, ${lit(voiceSummary)}, ${lit(snapshot.warmQueue)}, ${lit(defaultTone)})`,
    `root = Col([queue], 16)`,
  ].join("\n")
}

/**
 * Generates an ad-hoc Intelligent UI composition (pure @openuidev/intelligent-ui-library
 * components: Col, Row, Card, Title, Text, Badge, Chart, Table, Quote, List) for any
 * open-ended GTM question not tied to one of the 5 fixed studios.
 */
export function buildAdHocIntelligentProgram(
  prompt: string,
  snapshot: BrainSnapshot
): string {
  const lower = prompt.toLowerCase()
  const totalArr = snapshot.deals.reduce((sum, d) => sum + d.arr, 0)
  const highRiskDeals = snapshot.deals.filter((d) => d.risk === "high")
  const latestEcon = snapshot.economics[snapshot.economics.length - 1]

  if (lower.includes("objection") || lower.includes("quote") || lower.includes("call")) {
    const allQuotes = snapshot.accounts.flatMap((acct) =>
      acct.quotes.map((q) => ({ ...q, account: acct.name }))
    )
    const rows = snapshot.accounts.flatMap((acct) =>
      acct.objections.map((obj) => [
        acct.name,
        acct.stage,
        `$${Math.round(acct.arr / 1000)}k`,
        obj,
      ])
    )
    const quoteLines = allQuotes
      .slice(0, 3)
      .map(
        (q, i) =>
          `q${i} = Quote(${lit(q.quote)}, ${lit(`${q.speaker} (${q.account}) · ${q.date} · ${q.source}`)})`
      )
    const quoteRefs = allQuotes
      .slice(0, 3)
      .map((_, i) => `q${i}`)
      .join(", ")

    return [
      `badge = Badge("Intelligent UI · Live Evidence", "info")`,
      `heading = Title("Recurring Customer Objections & Verbatim Proof", "xl")`,
      `lead = Text(${lit(`Synthesized from ${allQuotes.length} dated customer quotes across ${snapshot.accounts.length} active accounts in ${snapshot.company}'s GTM Brain.`)}, "sm")`,
      `header = Col([badge, heading, lead], 6)`,
      `objTitle = Title("Active Objections by Account", "md")`,
      `objTable = Table(["Account", "Stage", "ARR", "Open Objection"], ${lit(rows)})`,
      `tableCard = Card([objTitle, objTable], "outline", 12, 16)`,
      `quoteTitle = Title("Primary Source Quotes", "md")`,
      ...quoteLines,
      `quoteCard = Card([quoteTitle, ${quoteRefs}], "outline", 12, 16)`,
      `root = Col([header, tableCard, quoteCard], 16)`,
    ].join("\n")
  }

  const chartData = snapshot.economics.map((e) => ({
    quarter: e.quarter,
    pipelineK: Math.round(e.pipelineArr / 1000),
    paybackMo: e.cacPaybackMonths,
  }))

  const dealRows = snapshot.deals.map((d) => [
    d.account,
    d.stage,
    `$${Math.round(d.arr / 1000)}k`,
    `${d.healthScore}/100`,
    d.risk.toUpperCase(),
    d.recommendedAction,
  ])

  const insights = [
    `Active pipeline totals $${Math.round(totalArr / 1000)}k across ${snapshot.deals.length} deals, with ${highRiskDeals.length} high-risk accounts requiring intervention this week.`,
    `CAC payback improved from ${snapshot.economics[0]?.cacPaybackMonths ?? 11.4} months to ${latestEcon?.cacPaybackMonths ?? 8.6} months as live CSV replay demos replaced custom POCs.`,
    `Top commercial lever: waiving the $18k implementation fee on 24-month prepay unblocks Kestrel Health ($185k) and accelerates Acme Retail ($148k).`,
  ]

  return [
    `badge = Badge("Intelligent UI · Ad-hoc Analysis", "info")`,
    `heading = Title(${lit(prompt.trim() || "GTM Pipeline & Unit Economics Snapshot")}, "xl")`,
    `lead = Text(${lit(`Composed on the fly from ${snapshot.company}'s live GTM Brain (${snapshot.counts.memories} memories, ${snapshot.counts.entities} entities).`)}, "sm")`,
    `header = Col([badge, heading, lead], 6)`,
    `kpi1 = Card([Caption("Active Pipeline"), Title(${lit(`$${Math.round(totalArr / 1000)}k`)}, "lg"), Text(${lit(`${snapshot.deals.length} active deals`)}, "xs")], "outline", 4, 14)`,
    `kpi2 = Card([Caption("CAC Payback"), Title(${lit(`${latestEcon?.cacPaybackMonths ?? 8.6} mo`)}, "lg"), Text(${lit(`LTV:CAC ${latestEcon?.ltvToCac ?? 5.1}x`)}, "xs")], "outline", 4, 14)`,
    `kpi3 = Card([Caption("Win Rate"), Title(${lit(`${latestEcon?.winRatePct ?? 33}%`)}, "lg"), Text("Q4 blended conversion", "xs")], "outline", 4, 14)`,
    `kpiRow = Row([kpi1, kpi2, kpi3], 12, "stretch", "between", true)`,
    `chartTitle = Title("Quarterly Pipeline ($k ARR)", "md")`,
    `chart = Chart("bar", ${lit(chartData)}, "quarter", ["pipelineK"], "number", false, 220)`,
    `chartCard = Card([chartTitle, chart], "outline", 12, 16)`,
    `tableTitle = Title("Deal Priorities & Recommended Plays", "md")`,
    `table = Table(["Account", "Stage", "ARR", "Health", "Risk", "Next Move"], ${lit(dealRows)})`,
    `tableCard = Card([tableTitle, table], "outline", 12, 16)`,
    `notesTitle = Title("Key Takeaways from Brain Memory", "md")`,
    `notesList = List(${lit(insights)}, "bullet")`,
    `notesCard = Card([notesTitle, notesList], "outline", 10, 16)`,
    `root = Col([header, kpiRow, chartCard, tableCard, notesCard], 16)`,
  ].join("\n")
}

export function buildProgramForStudio(
  studio: WorkspaceStudioId,
  snapshot: BrainSnapshot,
  options?: {
    prompt?: string
    accountId?: string
    riskFilter?: "all" | RiskLevel
    docSlug?: BaseDocument["slug"]
    tone?: FollowUpTone
  }
): string {
  switch (studio) {
    case "waiting-on-me":
      return buildWaitingOnMeProgram(snapshot)
    case "account-brief":
      return buildAccountBriefProgram(snapshot, options?.accountId)
    case "deal-health":
      return buildDealHealthProgram(snapshot, options?.riskFilter ?? "all")
    case "base-docs":
      return buildBaseDocsProgram(snapshot, options?.docSlug ?? "strategy")
    case "warm-network":
      return buildWarmNetworkProgram(snapshot, options?.tone ?? "Concise")
    case "custom":
      return buildAdHocIntelligentProgram(options?.prompt ?? "", snapshot)
  }
}
