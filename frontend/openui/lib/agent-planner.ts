export interface AgentSnapshotEntry {
  ref: string
  component: string
  label?: string
  value?: unknown
  actions?: string[]
  items?: Array<{ value: string; label?: string } | string>
  offPage?: boolean
}

export interface PlannedAgentStep {
  ref: string
  action: string
  args?: unknown[]
}

export interface AgentPlanResult {
  matched: boolean
  summary: string
  steps: PlannedAgentStep[]
  fallbackPrompt?: string
}

function norm(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim()
}

function findEntry(
  snapshot: AgentSnapshotEntry[],
  labelFragment: string,
  componentHint?: string
): AgentSnapshotEntry | undefined {
  const needle = norm(labelFragment)
  return snapshot.find((entry) => {
    if (entry.offPage || entry.component === "more") return false
    if (componentHint && entry.component !== componentHint) return false
    const label = norm(entry.label ?? "")
    return label.includes(needle)
  })
}

function deriveAccountCandidates(
  snapshot: AgentSnapshotEntry[],
  accountNames?: string[]
): string[] {
  const candidates: string[] = []
  const seen = new Set<string>()
  const add = (raw?: string) => {
    const trimmed = (raw ?? "").trim()
    if (!trimmed) return
    const key = norm(trimmed)
    if (!key || seen.has(key)) return
    seen.add(key)
    candidates.push(trimmed)
  }

  for (const name of accountNames ?? []) {
    add(name)
  }

  const selector = findEntry(snapshot, "account selector")
  for (const item of selector?.items ?? []) {
    add(typeof item === "string" ? item : item.label ?? item.value)
  }

  for (const entry of snapshot) {
    if (entry.offPage || entry.component !== "button") continue
    const rawLabel = (entry.label ?? "").trim()
    const match = rawLabel.match(/^open\s+(.+)$/i)
    if (!match) continue
    const target = match[1].trim()
    if (
      /^(waiting on me|account brief|deal health|base docs|warm network)$/i.test(target)
    ) {
      continue
    }
    add(target)
  }

  return candidates
}

export function planUiAgentCommand(
  command: string,
  snapshot: AgentSnapshotEntry[],
  accountNames?: string[]
): AgentPlanResult {
  const text = norm(command)
  if (!text) {
    return { matched: false, summary: "Enter a UI command to run.", steps: [] }
  }

  // 1. Theme toggle
  if (
    text.includes("dark mode") ||
    text.includes("light mode") ||
    text.includes("toggle theme") ||
    text.includes("switch theme")
  ) {
    const btn = findEntry(snapshot, "toggle theme", "button")
    if (btn) {
      return {
        matched: true,
        summary: "Toggled workspace color theme",
        steps: [{ ref: btn.ref, action: "press" }],
      }
    }
  }

  // 2. Risk filter on DealHealthCockpit
  if (text.includes("risk") || text.includes("all deals")) {
    const riskGroup = findEntry(snapshot, "risk filter")
    const target = text.includes("high")
      ? "High risk"
      : text.includes("medium")
        ? "Medium"
        : text.includes("low")
          ? "Low"
          : "All"

    if (riskGroup) {
      const valueKey =
        target === "High risk"
          ? "high"
          : target === "Medium"
            ? "medium"
            : target === "Low"
              ? "low"
              : "all"
      if (riskGroup.actions?.includes("setValue")) {
        return {
          matched: true,
          summary: `Risk filter -> ${target}`,
          steps: [{ ref: riskGroup.ref, action: "setValue", args: [[valueKey]] }],
        }
      }
      const toggleItem = findEntry(snapshot, target, "toggle")
      if (toggleItem) {
        const actionName = toggleItem.actions?.includes("setPressed")
          ? "setPressed"
          : toggleItem.actions?.includes("toggle")
            ? "toggle"
            : (toggleItem.actions?.[0] ?? "toggle")
        return {
          matched: true,
          summary: `Risk filter -> ${target}`,
          steps: [
            actionName === "setPressed"
              ? { ref: toggleItem.ref, action: "setPressed", args: [true] }
              : { ref: toggleItem.ref, action: actionName },
          ],
        }
      }
    }

    return {
      matched: false,
      summary: `Opened Deal Health (${target})`,
      steps: [],
      fallbackPrompt: `Review Q4 deal health filtered to ${target.toLowerCase()}`,
    }
  }

  // 3. Stage filter on DealHealthCockpit
  if (text.includes("stage")) {
    const stageSelect = findEntry(snapshot, "stage filter")
    const stageCandidates = [
      "Security Review",
      "Negotiation",
      "Proposal",
      "Evaluation",
      "Discovery",
      "All stages",
    ]
    const matchedStage = stageCandidates.find((s) => text.includes(norm(s)))
    if (stageSelect && matchedStage) {
      return {
        matched: true,
        summary: `Stage filter -> ${matchedStage}`,
        steps: [{ ref: stageSelect.ref, action: "setValue", args: [matchedStage] }],
      }
    }
  }

  // 4. Tone switcher on WarmNetworkQueue
  if (
    text.includes("tone") ||
    text.includes("concise") ||
    text.includes("direct") ||
    (text.includes("warm") && !text.includes("warm network"))
  ) {
    const toneTarget = text.includes("concise")
      ? "Concise"
      : text.includes("direct")
        ? "Direct"
        : "Warm"
    const toneGroup = findEntry(snapshot, "follow-up tone")
    if (toneGroup) {
      if (toneGroup.actions?.includes("setValue")) {
        return {
          matched: true,
          summary: `Follow-up tone -> ${toneTarget}`,
          steps: [{ ref: toneGroup.ref, action: "setValue", args: [[toneTarget]] }],
        }
      }
      const toggleItem = findEntry(snapshot, toneTarget, "toggle")
      if (toggleItem) {
        const actionName = toggleItem.actions?.includes("setPressed")
          ? "setPressed"
          : toggleItem.actions?.includes("toggle")
            ? "toggle"
            : (toggleItem.actions?.[0] ?? "toggle")
        return {
          matched: true,
          summary: `Follow-up tone -> ${toneTarget}`,
          steps: [
            actionName === "setPressed"
              ? { ref: toggleItem.ref, action: "setPressed", args: [true] }
              : { ref: toggleItem.ref, action: actionName },
          ],
        }
      }
    }
    return {
      matched: false,
      summary: `Opened Warm Network (${toneTarget})`,
      steps: [],
      fallbackPrompt: `Prepare warm network follow-ups in ${toneTarget.toLowerCase()} tone`,
    }
  }

  // 5. Base doc tabs
  const docTabs: Array<{ key: string; label: string }> = [
    { key: "strategy", label: "Strategy" },
    { key: "icp", label: "ICP" },
    { key: "market", label: "Market" },
    { key: "voice", label: "Tone of voice" },
    { key: "offer", label: "Offer" },
  ]
  for (const doc of docTabs) {
    if (
      text.includes(doc.key) ||
      (doc.key === "offer" && text.includes("pricing")) ||
      (doc.key === "voice" && text.includes("voice"))
    ) {
      const tabRoot = findEntry(snapshot, "base document tabs")
      if (tabRoot) {
        return {
          matched: true,
          summary: `Selected base doc -> ${doc.label}`,
          steps: [{ ref: tabRoot.ref, action: "setValue", args: [doc.label] }],
        }
      }
      if (text.includes("doc") || text.includes("edit") || text.includes("open") || text.includes("select")) {
        return {
          matched: false,
          summary: `Opened Base Docs (${doc.label})`,
          steps: [],
          fallbackPrompt: `Open base documents and show ${doc.label}`,
        }
      }
    }
  }

  // 6. Account switcher (Select or sidebar account jump)
  const knownAccounts = deriveAccountCandidates(snapshot, accountNames)
  const matchedAccount = knownAccounts.find((name) => {
    const full = norm(name)
    const first = norm(name.split(" ")[0] ?? "")
    if (full && text.includes(full)) return true
    if (first && first.length >= 3) {
      const re = new RegExp(`\\b${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`)
      return re.test(text)
    }
    return false
  })
  if (matchedAccount) {
    const selector = findEntry(snapshot, "account selector")
    if (selector) {
      return {
        matched: true,
        summary: `Switched account -> ${matchedAccount}`,
        steps: [{ ref: selector.ref, action: "setValue", args: [matchedAccount] }],
      }
    }
    const navBtn = findEntry(snapshot, `open ${matchedAccount}`, "button")
    if (navBtn) {
      return {
        matched: true,
        summary: `Opened Account Brief -> ${matchedAccount}`,
        steps: [{ ref: navBtn.ref, action: "press" }],
      }
    }
    return {
      matched: false,
      summary: `Briefing ${matchedAccount}`,
      steps: [],
      fallbackPrompt: `Brief me on ${matchedAccount}`,
    }
  }

  // 7. Studio navigation buttons
  const studioButtons: Array<{ keywords: string[]; buttonLabel: string; display: string }> = [
    { keywords: ["waiting", "approval", "todo"], buttonLabel: "open waiting on me", display: "Waiting on me" },
    { keywords: ["account brief", "brief"], buttonLabel: "open account brief", display: "Account Brief" },
    { keywords: ["deal health", "pipeline", "cockpit"], buttonLabel: "open deal health", display: "Deal Health" },
    { keywords: ["base doc", "documents", "workshop"], buttonLabel: "open base docs", display: "Base Docs" },
    { keywords: ["warm network", "follow up", "follow-up"], buttonLabel: "open warm network", display: "Warm Network" },
  ]
  for (const nav of studioButtons) {
    if (nav.keywords.some((kw) => text.includes(kw))) {
      const btn = findEntry(snapshot, nav.buttonLabel, "button")
      if (btn) {
        return {
          matched: true,
          summary: `Navigated -> ${nav.display}`,
          steps: [{ ref: btn.ref, action: "press" }],
        }
      }
    }
  }

  return {
    matched: false,
    summary: `Asked OpenUI: "${command.trim()}"`,
    steps: [],
    fallbackPrompt: command.trim(),
  }
}
