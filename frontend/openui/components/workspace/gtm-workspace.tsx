"use client"

import * as React from "react"
import { useTheme } from "next-themes"
import { createAgent } from "@ui-sdk/react/agent"
import { Renderer } from "@openuidev/react-lang"
import { ThemeProvider as IntelligentThemeProvider } from "@openuidev/intelligent-ui-library"
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Building2,
  CheckSquare,
  CornerDownLeft,
  FolderOpen,
  Mail,
  Moon,
  Radio,
  RotateCcw,
  Sparkles,
  Sun,
  Terminal,
  X,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { WorkspaceActionProvider } from "@/components/studios/workspace-action-context"
import {
  planUiAgentCommand,
  type AgentSnapshotEntry,
} from "@/lib/agent-planner"
import type { PublicLiveProviderInfo } from "@/lib/live-providers"
import type {
  BrainActionRequest,
  BrainSnapshot,
  WorkspaceStudioId,
} from "@/lib/types"
import { gtmOpenUILibrary } from "@/src/lib/openui-library"

interface GtmWorkspaceProps {
  initialSnapshot: BrainSnapshot
  initialProgram: string
  initialLiveProvider?: PublicLiveProviderInfo
  initialConnectedMirrors?: number
}

const STUDIO_ITEMS: Array<{
  id: Exclude<WorkspaceStudioId, "custom">
  label: string
  prompt: string
  icon: React.ComponentType<{ className?: string }>
  badgeKey?: "waiting" | "deals" | "docs" | "warm"
}> = [
  {
    id: "waiting-on-me",
    label: "Waiting on me",
    prompt: "What is waiting on me?",
    icon: CheckSquare,
    badgeKey: "waiting",
  },
  {
    id: "account-brief",
    label: "Account Brief",
    prompt: "Brief me on Acme Retail",
    icon: Building2,
  },
  {
    id: "deal-health",
    label: "Deal Health",
    prompt: "Review Q4 deal health",
    icon: Activity,
    badgeKey: "deals",
  },
  {
    id: "base-docs",
    label: "Base Docs",
    prompt: "Review our base documents",
    icon: BookOpen,
    badgeKey: "docs",
  },
  {
    id: "warm-network",
    label: "Warm Network",
    prompt: "Prepare today's warm-network follow-ups",
    icon: Mail,
    badgeKey: "warm",
  },
]

const EXAMPLE_PROMPTS = [
  "Compare Q4 pipeline vs CAC payback",
  "Summarize customer objections from recent calls",
  "Brief me on Bergstrom Industrial",
]

export function GtmWorkspace({
  initialSnapshot,
  initialProgram,
  initialLiveProvider = { configured: false, name: null, model: null },
  initialConnectedMirrors = 0,
}: GtmWorkspaceProps) {
  const { resolvedTheme, setTheme } = useTheme()
  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  )

  const [snapshot, setSnapshot] = React.useState<BrainSnapshot>(initialSnapshot)
  const [activeStudio, setActiveStudio] = React.useState<WorkspaceStudioId>("waiting-on-me")
  const [openuiProgram, setOpenuiProgram] = React.useState<string>(initialProgram)
  const [isStreaming, setIsStreaming] = React.useState<boolean>(false)
  const [liveProvider, setLiveProvider] = React.useState<PublicLiveProviderInfo>(initialLiveProvider)
  const [useLiveLlm, setUseLiveLlm] = React.useState<boolean>(initialLiveProvider.configured)
  const [activeProvider, setActiveProvider] = React.useState<string>(
    initialLiveProvider.configured && initialLiveProvider.name
      ? initialLiveProvider.name
      : initialSnapshot.llmProvider
  )
  const [providerError, setProviderError] = React.useState<string | null>(null)
  const [connectedMirrors, setConnectedMirrors] = React.useState<number>(initialConnectedMirrors)
  const [busyAction, setBusyAction] = React.useState<string | null>(null)
  const [lastNotice, setLastNotice] = React.useState<string | null>(null)

  // Bottom open-ended OpenUI prompt composer
  const [composerText, setComposerText] = React.useState<string>("")

  // Top toolbar Drive UI (createAgent) state
  const [driveCommand, setDriveCommand] = React.useState<string>("")
  const [driveFeedback, setDriveFeedback] = React.useState<string | null>(null)
  const [agentControlCount, setAgentControlCount] = React.useState<number>(0)

  // Local Brain folder switcher panel
  const [showBrainSource, setShowBrainSource] = React.useState<boolean>(false)
  const [brainDirInput, setBrainDirInput] = React.useState<string>(initialSnapshot.brainDir ?? "")

  const agentRef = React.useRef<ReturnType<typeof createAgent> | null>(null)

  React.useEffect(() => {
    const bridge = createAgent({
      allow: () => true,
    })
    agentRef.current = bridge
    const syncCount = () => {
      try {
        const list = bridge
          .snapshot()
          .filter((item) => !item.offPage && item.component !== "more")
        setAgentControlCount(list.length)
      } catch {
        // Ignore snapshot errors during unmount
      }
    }
    syncCount()
    const timer = setInterval(syncCount, 1200)
    const mirrorTimer = setInterval(async () => {
      if (document.visibilityState !== "visible") return
      try {
        const res = await fetch("/api/brain", { cache: "no-store" })
        if (!res.ok) return
        const data = (await res.json()) as { connectedMirrors?: number }
        if (typeof data.connectedMirrors === "number") {
          setConnectedMirrors(data.connectedMirrors)
        }
      } catch {
        // Ignore transient mirror poll errors
      }
    }, 10_000)
    return () => {
      clearInterval(timer)
      clearInterval(mirrorTimer)
    }
  }, [])

  const showTransientNotice = React.useCallback((message: string) => {
    setLastNotice(message)
    window.setTimeout(() => {
      setLastNotice((curr) => (curr === message ? null : curr))
    }, 3200)
  }, [])

  const streamStudioOrPrompt = React.useCallback(
    async (options: {
      prompt?: string
      studio?: WorkspaceStudioId
      accountId?: string
      docSlug?: "strategy" | "icp" | "market" | "voice" | "offer"
    }) => {
      setIsStreaming(true)
      setProviderError(null)
      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: options.prompt,
            studio: options.studio,
            accountId: options.accountId,
            docSlug: options.docSlug,
            brainDir: snapshot.brainDir,
            mode: snapshot.mode,
            preferDemoStream: !useLiveLlm,
          }),
        })

        const studioHeader = response.headers.get("X-GTM-Studio") as WorkspaceStudioId | null
        const providerHeader = response.headers.get("X-GTM-Provider")
        const errorHeader = response.headers.get("X-GTM-Error")
        if (studioHeader) setActiveStudio(studioHeader)
        if (providerHeader) setActiveProvider(providerHeader)
        if (errorHeader) setProviderError(errorHeader)

        if (!response.body) {
          const text = await response.text()
          setOpenuiProgram(text)
          return
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let accumulated = ""
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          accumulated += decoder.decode(value, { stream: true })
          setOpenuiProgram(accumulated)
        }
        accumulated += decoder.decode()
        if (accumulated.trim()) {
          setOpenuiProgram(accumulated)
        }
      } catch (err) {
        showTransientNotice(
          err instanceof Error ? err.message : "Failed to stream OpenUI workspace."
        )
      } finally {
        setIsStreaming(false)
      }
    },
    [snapshot.brainDir, snapshot.mode, showTransientNotice, useLiveLlm]
  )

  const dispatchAction = React.useCallback(
    async (action: BrainActionRequest) => {
      setBusyAction(action.type)
      try {
        const brainDir = snapshot.brainDir ?? undefined
        let body: Record<string, unknown>

        switch (action.type) {
          case "approve_memory":
            body = { type: "approval.resolve", id: action.id, decision: "approved", brainDir }
            break
          case "defer_memory":
            body = { type: "approval.resolve", id: action.id, decision: "deferred", brainDir }
            break
          case "reject_memory":
            body = { type: "approval.resolve", id: action.id, decision: "dismissed", brainDir }
            break
          case "answer_question":
            body = { type: "question.answer", id: action.id, answer: action.answer, brainDir }
            break
          case "complete_workflow_step":
            body = { type: "workflow.complete", id: action.id, brainDir }
            break
          case "save_base_doc":
            body = { type: "baseDoc.save", slug: action.slug, content: action.content, brainDir }
            break
          case "mark_followup_sent":
            body = {
              type: "warmQueue.markSent",
              id: action.id,
              tone: action.tone,
              message: action.message,
              brainDir,
            }
            break
          case "log_account_next_step":
            body = {
              type: "account.logNextStep",
              accountId: action.accountId,
              step: action.step,
              brainDir,
            }
            break
          case "log_deal_intervention":
            body = {
              type: "deal.logIntervention",
              dealId: action.dealId,
              action: action.action,
              brainDir,
            }
            break
          case "reset_demo":
            body = { type: "demo.reset" }
            break
        }

        const res = await fetch("/api/brain/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean
          message?: string
          snapshot?: BrainSnapshot
        } | null
        const succeeded = res.ok && Boolean(data?.ok)
        if (!succeeded) {
          showTransientNotice(
            data?.message || `Action failed to persist (HTTP ${res.status}).`
          )
          return false
        }
        if (data?.snapshot) {
          setSnapshot(data.snapshot)
        }
        if (data?.message) {
          showTransientNotice(data.message)
        }
        return true
      } catch (err) {
        showTransientNotice(
          err instanceof Error ? err.message : "Action failed to persist."
        )
        return false
      } finally {
        setBusyAction(null)
      }
    },
    [snapshot.brainDir, showTransientNotice]
  )

  async function handleDriveUiSubmit(e: React.FormEvent) {
    e.preventDefault()
    const cmd = driveCommand.trim()
    if (!cmd) return

    const bridge = agentRef.current
    const entries: AgentSnapshotEntry[] = bridge
      ? (bridge.snapshot() as AgentSnapshotEntry[])
      : []
    const plan = planUiAgentCommand(
      cmd,
      entries,
      snapshot.accounts.map((a) => a.name)
    )

    if (plan.matched && bridge && plan.steps.length > 0) {
      const result = await bridge.act({ steps: plan.steps })
      if (result.ok) {
        setDriveFeedback(plan.summary)
      } else {
        setDriveFeedback(result.error?.message ?? "UI action could not run")
      }
    } else if (plan.fallbackPrompt) {
      setDriveFeedback(plan.summary)
      await streamStudioOrPrompt({ prompt: plan.fallbackPrompt })
    } else {
      setDriveFeedback(plan.summary)
    }

    setDriveCommand("")
  }

  async function handleComposerSubmit(e: React.FormEvent) {
    e.preventDefault()
    const q = composerText.trim()
    if (!q || isStreaming) return
    setComposerText("")
    await streamStudioOrPrompt({ prompt: q })
  }

  async function handleBrainSwitch(mode: "demo" | "local", customDir?: string) {
    const res = await fetch("/api/brain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "switch",
        mode,
        brainDir: mode === "local" ? (customDir ?? brainDirInput) : null,
      }),
    })
    const data = (await res.json()) as {
      ok: boolean
      message: string
      snapshot: BrainSnapshot
      liveProvider?: PublicLiveProviderInfo
    }
    if (data.liveProvider) {
      setLiveProvider(data.liveProvider)
    }
    if (data.snapshot) {
      setSnapshot(data.snapshot)
      showTransientNotice(data.message)
      setShowBrainSource(false)
      await streamStudioOrPrompt({ studio: activeStudio === "custom" ? "waiting-on-me" : activeStudio })
    } else if (data.message) {
      showTransientNotice(data.message)
    }
  }

  async function handleResetDemo() {
    await dispatchAction({ type: "reset_demo" })
    await streamStudioOrPrompt({ studio: "waiting-on-me" })
  }

  const waitingTotal =
    snapshot.counts.pendingApprovals +
    snapshot.counts.openQuestions +
    snapshot.counts.dueWorkflows
  const highRiskCount = snapshot.deals.filter((d) => d.risk === "high").length
  const effectiveMode = mounted && resolvedTheme === "dark" ? "dark" : "light"

  const activeStudioTitle =
    STUDIO_ITEMS.find((s) => s.id === activeStudio)?.label ?? "Intelligent UI Answer"

  return (
    <div className="flex min-h-dvh w-full bg-background text-foreground">
      {/* Compact Editorial Left Rail */}
      <aside
        aria-label="GTM Brain navigation"
        className="sticky top-0 hidden h-dvh w-[252px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex"
      >
        <div className="flex h-12 items-center justify-between border-b border-sidebar-border px-4">
          <div className="flex items-center gap-2">
            <span
              className="flex size-5 items-center justify-center rounded bg-editorial-teal text-[11px] font-semibold text-white dark:text-zinc-950"
              aria-hidden="true"
            >
              G
            </span>
            <span className="text-sm font-semibold tracking-[-0.02em] text-sidebar-foreground">
              GTM Brain
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sidebar-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            <span
              className={`size-1.5 rounded-full ${
                snapshot.mode === "local" ? "bg-editorial-sage" : "bg-editorial-teal"
              }`}
              aria-hidden="true"
            />
            {snapshot.mode === "local" ? "Local" : "Demo"}
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-4">
          {/* Active company header */}
          <div className="flex flex-col gap-0.5 px-1.5">
            <p className="truncate text-xs font-semibold text-foreground">
              {snapshot.company}
            </p>
            <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
              {snapshot.oneLiner}
            </p>
          </div>

          {/* Primary GTM Studios */}
          <nav aria-label="GTM studios" className="flex flex-col gap-0.5">
            <p className="px-2 pb-1 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              Workspaces
            </p>
            {STUDIO_ITEMS.map((item) => {
              const Icon = item.icon
              const isActive = activeStudio === item.id
              const badgeVal =
                item.badgeKey === "waiting"
                  ? waitingTotal
                  : item.badgeKey === "deals"
                    ? highRiskCount
                    : item.badgeKey === "docs"
                      ? snapshot.counts.baseDocs
                      : item.badgeKey === "warm"
                        ? snapshot.counts.dueFollowUps
                        : null

              return (
                <Button
                  key={item.id}
                  variant="ghost"
                  size="sm"
                  aria-label={`Open ${item.label}`}
                  onClick={() =>
                    streamStudioOrPrompt({ studio: item.id, prompt: item.prompt })
                  }
                  className={`h-8 w-full justify-between px-2 font-medium ${
                    isActive
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {badgeVal !== null && badgeVal > 0 ? (
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                        item.badgeKey === "deals" && badgeVal > 0
                          ? "bg-editorial-rose-soft text-editorial-rose"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {badgeVal}
                    </span>
                  ) : null}
                </Button>
              )
            })}
          </nav>

          {/* Tracked Accounts */}
          <div className="flex flex-col gap-0.5">
            <p className="px-2 pb-1 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              Tracked Accounts
            </p>
            {snapshot.accounts.slice(0, 5).map((acct) => (
              <Button
                key={acct.id}
                variant="ghost"
                size="sm"
                aria-label={`Open ${acct.name}`}
                onClick={() =>
                  streamStudioOrPrompt({
                    studio: "account-brief",
                    accountId: acct.id,
                    prompt: `Brief me on ${acct.name}`,
                  })
                }
                className="h-7 w-full justify-between px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
              >
                <span className="truncate">{acct.name}</span>
                <span
                  className={`size-1.5 shrink-0 rounded-full ${
                    acct.risk === "high"
                      ? "bg-editorial-rose"
                      : acct.risk === "medium"
                        ? "bg-editorial-amber"
                        : "bg-editorial-sage"
                  }`}
                  aria-hidden="true"
                />
              </Button>
            ))}
          </div>

          <div className="mt-auto flex flex-col gap-3 pt-2">
            <Separator />
            {/* Compact Brain Memory Pulse */}
            <div className="grid grid-cols-2 gap-2 px-1 text-[11px]">
              <div className="flex flex-col">
                <span className="text-muted-foreground">Memories</span>
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {snapshot.counts.memories}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-muted-foreground">Entities</span>
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {snapshot.counts.entities}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-muted-foreground">Contexts</span>
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {snapshot.counts.contexts}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-muted-foreground">Agent UI</span>
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {agentControlCount} controls
                </span>
              </div>
            </div>

            {/* Brain source switcher */}
            <div className="flex items-center gap-1.5">
              <Button
                size="xs"
                variant="outline"
                aria-label="Configure brain folder"
                className="flex-1 justify-start text-xs"
                onClick={() => setShowBrainSource((prev) => !prev)}
              >
                <FolderOpen className="size-3" aria-hidden="true" />
                {snapshot.mode === "local" ? "Switch folder" : "Connect local brain"}
              </Button>
              {snapshot.mode === "demo" ? (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Reset demo brain"
                  onClick={handleResetDemo}
                >
                  <RotateCcw className="size-3" aria-hidden="true" />
                </Button>
              ) : null}
            </div>

            {showBrainSource ? (
              <div className="flex flex-col gap-2 rounded-md border border-border bg-background p-2.5">
                <Input
                  aria-label="Local GTM Brain folder path"
                  placeholder="/path/to/your-gtm-brain"
                  value={brainDirInput}
                  onValueChange={setBrainDirInput}
                  className="h-7 text-xs"
                />
                <div className="flex items-center gap-1.5">
                  <Button
                    size="xs"
                    variant="default"
                    aria-label="Connect local brain path"
                    className="flex-1"
                    onClick={() => handleBrainSwitch("local", brainDirInput)}
                  >
                    Connect
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    aria-label="Use demo brain"
                    onClick={() => handleBrainSwitch("demo")}
                  >
                    Demo
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </aside>

      {/* Main Column: Single 48px Top Toolbar + Generative Canvas + Prompt Bar */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur-xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="truncate text-sm font-medium text-foreground">
              {activeStudioTitle}
            </span>
            {liveProvider.configured ? (
              <Button
                size="xs"
                variant="outline"
                aria-label="Toggle live LLM mode"
                onClick={() => {
                  const next = !useLiveLlm
                  setUseLiveLlm(next)
                  setProviderError(null)
                  setActiveProvider(next && liveProvider.name ? liveProvider.name : "demo")
                }}
                className="hidden h-6 gap-1.5 px-2 font-mono text-[10px] sm:inline-flex"
              >
                <span
                  className={`size-1.5 rounded-full ${
                    useLiveLlm ? "bg-editorial-sage" : "bg-muted-foreground"
                  }`}
                  aria-hidden="true"
                />
                {useLiveLlm
                  ? `Live · ${activeProvider}${liveProvider.model ? ` (${liveProvider.model})` : ""}`
                  : "Demo Replay"}
              </Button>
            ) : (
              <Badge variant="outline" className="hidden font-mono text-[10px] sm:inline-flex">
                OpenUI · {activeProvider}
              </Badge>
            )}
            {connectedMirrors > 0 ? (
              <Badge
                variant="outline"
                className="hidden items-center gap-1.5 border-editorial-sage/40 bg-editorial-sage-soft font-mono text-[10px] text-editorial-sage md:inline-flex"
              >
                <span className="size-1.5 rounded-full bg-editorial-sage" aria-hidden="true" />
                Desktop Mirror · Live{connectedMirrors > 1 ? ` (${connectedMirrors})` : ""}
              </Badge>
            ) : (
              <Button
                size="xs"
                variant="ghost"
                aria-label="Copy live SSE stream URL"
                onClick={async () => {
                  const url =
                    typeof window !== "undefined"
                      ? `${window.location.origin}/api/stream/live`
                      : "/api/stream/live"
                  try {
                    await navigator.clipboard?.writeText(url)
                  } catch {
                    // Clipboard may be unavailable in headless sessions
                  }
                  showTransientNotice("Copied /api/stream/live for GPUI Desktop Mirror.")
                }}
                className="hidden h-6 gap-1 px-2 font-mono text-[10px] text-muted-foreground hover:text-foreground lg:inline-flex"
              >
                <Radio className="size-3" aria-hidden="true" />
                GPUI Mirror
              </Button>
            )}
            {lastNotice ? (
              <span
                role="status"
                className="hidden truncate text-xs text-editorial-teal lg:inline"
              >
                {lastNotice}
              </span>
            ) : null}
          </div>

          {/* Compressed createAgent() Drive UI bar + Theme Toggle */}
          <div className="flex items-center gap-2">
            <form
              onSubmit={handleDriveUiSubmit}
              className="flex items-center gap-1.5"
              aria-label="Drive UI agent bar"
            >
              <div className="relative flex items-center">
                <Terminal
                  className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  aria-label="Drive UI command"
                  placeholder='Drive UI: "filter to high risk", "switch tone to concise"'
                  value={driveCommand}
                  onValueChange={setDriveCommand}
                  className="h-7 w-56 pl-8 text-xs sm:w-72"
                />
              </div>
              <Button
                type="submit"
                size="xs"
                variant="secondary"
                aria-label="Run Drive UI command"
              >
                Drive UI
              </Button>
            </form>

            {driveFeedback ? (
              <span
                role="status"
                className="hidden max-w-44 truncate rounded bg-editorial-teal-soft px-2 py-0.5 text-[11px] font-medium text-editorial-teal xl:inline"
              >
                {driveFeedback}
              </span>
            ) : null}

            <Separator orientation="vertical" className="h-4" />

            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Toggle theme"
              onClick={() => setTheme(effectiveMode === "dark" ? "light" : "dark")}
            >
              {effectiveMode === "dark" ? (
                <Sun className="size-4" aria-hidden="true" />
              ) : (
                <Moon className="size-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </header>

        {/* Mobile studio switcher */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-border px-4 py-2 md:hidden">
          {STUDIO_ITEMS.map((item) => (
            <Button
              key={item.id}
              size="xs"
              variant={activeStudio === item.id ? "default" : "outline"}
              onClick={() => streamStudioOrPrompt({ studio: item.id, prompt: item.prompt })}
            >
              {item.label}
            </Button>
          ))}
        </div>

        {/* Generative OpenUI Canvas */}
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
          {providerError ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-lg border border-editorial-amber/40 bg-editorial-amber-soft px-3.5 py-2.5 text-xs text-foreground"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 size-3.5 shrink-0 text-editorial-amber"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium">
                    Live LLM request fell back to Demo Replay
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {providerError}
                  </span>
                </div>
              </div>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Dismiss provider error"
                onClick={() => setProviderError(null)}
              >
                <X className="size-3" aria-hidden="true" />
              </Button>
            </div>
          ) : null}
          <WorkspaceActionProvider
            value={{
              snapshot,
              busyAction,
              lastNotice,
              dispatchAction,
              openPrompt: (prompt) => {
                void streamStudioOrPrompt({ prompt })
              },
            }}
          >
            <IntelligentThemeProvider mode={effectiveMode}>
              <Renderer
                response={openuiProgram}
                library={gtmOpenUILibrary}
                isStreaming={isStreaming}
              />
            </IntelligentThemeProvider>
          </WorkspaceActionProvider>
        </main>

        {/* Bottom Ask-Anything OpenUI Prompt Bar */}
        <footer className="sticky bottom-0 z-10 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-xs sm:px-6">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-2">
            <form onSubmit={handleComposerSubmit} className="flex items-center gap-2">
              <div className="relative flex flex-1 items-center">
                <Sparkles
                  className="pointer-events-none absolute left-3 size-3.5 text-editorial-teal"
                  aria-hidden="true"
                />
                <Input
                  aria-label="Ask GTM Brain anything"
                  placeholder="Ask GTM Brain anything to generate an interactive OpenUI view..."
                  value={composerText}
                  onValueChange={setComposerText}
                  className="h-9 pl-9 text-sm"
                />
              </div>
              <Button
                type="submit"
                size="default"
                disabled={isStreaming || !composerText.trim()}
                aria-label="Generate OpenUI response"
              >
                <span>{isStreaming ? "Streaming..." : "Generate"}</span>
                <CornerDownLeft className="size-3.5" aria-hidden="true" />
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">Try:</span>
              {EXAMPLE_PROMPTS.map((example) => (
                <Button
                  key={example}
                  size="xs"
                  variant="ghost"
                  className="h-6 rounded-full border border-border/70 px-2.5 text-[11px] font-normal text-muted-foreground hover:text-foreground"
                  onClick={() => streamStudioOrPrompt({ prompt: example })}
                >
                  {example}
                </Button>
              ))}
            </div>
          </div>
        </footer>
      </div>
    </div>
  )
}
