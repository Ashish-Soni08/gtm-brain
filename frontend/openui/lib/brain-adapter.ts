import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { basename, join, resolve } from "node:path"

import {
  applyOverlayToSnapshot,
  getDemoOverlay,
  readLocalOverlay,
} from "./brain-overlay"
import {
  applyDemoAction,
  detectLlmProvider,
  getDemoBrainState,
  recomputeCounts,
} from "./demo-brain"
import type {
  AccountBrief,
  BaseDocument,
  BrainActionRequest,
  BrainSnapshot,
  OpenQuestion,
  PendingApproval,
  WorkflowStep,
} from "./types"

interface LocalMemoryRecord {
  id: string
  at?: string
  context?: string
  kind?: string
  content?: string
  by?: string
  entities?: string[]
  source?: Array<{ label?: string; url?: string; kind?: string }> | string
  retracts?: string[]
  tags?: string[]
}

const BASE_DOC_SLUGS: Array<{
  slug: BaseDocument["slug"]
  title: string
  appliesTo: string[]
}> = [
  { slug: "strategy", title: "Strategy", appliesTo: ["planning", "deals", "proposals"] },
  { slug: "icp", title: "ICP", appliesTo: ["prospecting", "qualification", "account briefs"] },
  { slug: "market", title: "Market", appliesTo: ["positioning", "battlecards", "objections"] },
  { slug: "voice", title: "Tone of voice", appliesTo: ["emails", "warm network", "copy"] },
  { slug: "offer", title: "Offer", appliesTo: ["pricing", "proposals", "negotiations"] },
]

export function detectBrainLayout(root: string): 4 | 3 | 1 | null {
  if (!root || !existsSync(root)) return null
  if (existsSync(join(root, "configuration", "settings.yaml"))) return 4
  if (existsSync(join(root, "config", "settings.yaml"))) return 3
  if (existsSync(join(root, "brain", "admin.md"))) return 1
  return null
}

function parseSimpleFrontmatter(raw: string): {
  meta: Record<string, string>
  body: string
} {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) return { meta: {}, body: raw.trim() }
  const meta: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(":")
    if (idx <= 0) continue
    const key = line.slice(0, idx).trim()
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "")
    if (key) meta[key] = val
  }
  return { meta, body: match[2].trim() }
}

function readSettingsMeta(
  root: string,
  layout: 4 | 3 | 1
): { company: string; oneLiner: string; owner: string } {
  const settingsPath =
    layout === 4
      ? join(root, "configuration", "settings.yaml")
      : layout === 3
        ? join(root, "config", "settings.yaml")
        : join(root, "brain", "admin.md")

  let company = basename(root)
  let oneLiner = "Local GTM Brain workspace"
  let owner = "Brain owner"

  if (!existsSync(settingsPath)) return { company, oneLiner, owner }
  try {
    const raw = readFileSync(settingsPath, "utf8")
    const companyMatch = raw.match(/^company:\s*(.+)$/m)
    const oneLinerMatch = raw.match(/^one_liner:\s*(.+)$/m) || raw.match(/^one-liner:\s*(.+)$/m)
    const ownerMatch = raw.match(/^owner:\s*(.+)$/m)
    if (companyMatch) company = companyMatch[1].trim().replace(/^["']|["']$/g, "")
    if (oneLinerMatch) oneLiner = oneLinerMatch[1].trim().replace(/^["']|["']$/g, "")
    if (ownerMatch) owner = ownerMatch[1].trim().replace(/^["']|["']$/g, "")
  } catch {
    // Keep fallback labels if settings file is unreadable
  }
  return { company, oneLiner, owner }
}

function readMemoriesFromDisk(root: string, layout: 4 | 3 | 1): LocalMemoryRecord[] {
  const files: string[] = []
  if (layout === 4) {
    const memDir = join(root, "memories")
    if (existsSync(memDir)) {
      for (const entry of readdirSync(memDir)) {
        if (entry.endsWith(".jsonl")) files.push(join(memDir, entry))
      }
    }
  } else {
    const contextsDir = join(root, "brain", "contexts")
    if (existsSync(contextsDir)) {
      for (const entry of readdirSync(contextsDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const notesFile = join(contextsDir, entry.name, "notes.jsonl")
        if (existsSync(notesFile)) files.push(notesFile)
      }
    }
  }

  const records: LocalMemoryRecord[] = []
  for (const file of files.sort()) {
    try {
      const lines = readFileSync(file, "utf8").split(/\r?\n/)
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue
        try {
          const parsed = JSON.parse(trimmed) as LocalMemoryRecord
          if (parsed && typeof parsed === "object" && parsed.id) {
            records.push(parsed)
          }
        } catch {
          // Skip malformed lines without crashing read
        }
      }
    } catch {
      // Skip unreadable file
    }
  }
  return records
}

function resolveBaseDocDirectory(root: string, layout: 4 | 3 | 1): { dir: string; relPrefix: string } {
  if (layout === 4) {
    return { dir: join(root, "configuration", "about-us"), relPrefix: "configuration/about-us" }
  }
  if (layout === 3) {
    return { dir: join(root, "about-us"), relPrefix: "about-us" }
  }
  return { dir: root, relPrefix: "" }
}

function readBaseDocsFromDisk(root: string, layout: 4 | 3 | 1): BaseDocument[] {
  const { dir, relPrefix } = resolveBaseDocDirectory(root, layout)
  const fallback = getDemoBrainState().baseDocs

  return BASE_DOC_SLUGS.map((spec) => {
    const absPath = join(dir, `${spec.slug}.md`)
    const relPath = relPrefix ? `${relPrefix}/${spec.slug}.md` : `${spec.slug}.md`
    if (existsSync(absPath)) {
      try {
        const raw = readFileSync(absPath, "utf8")
        const { meta, body } = parseSimpleFrontmatter(raw)
        const stat = statSync(absPath)
        const firstLine =
          body
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l && !l.startsWith("#") && !l.startsWith("Made with GTM Brain")) ??
          `${spec.title} document loaded from local GTM Brain.`
        return {
          slug: spec.slug,
          title: meta.title || spec.title,
          filePath: relPath,
          appliesTo: meta.applies_to
            ? meta.applies_to
                .replace(/^\[|\]$/g, "")
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : spec.appliesTo,
          status: meta.status === "approved" ? "approved" : "draft",
          updatedAt: meta.updated || stat.mtime.toISOString().slice(0, 10),
          updatedBy: meta.by || "local",
          summary: firstLine.slice(0, 160),
          content: body || `# ${spec.title}\n\n`,
        }
      } catch {
        // Fall through to blank starter
      }
    }
    const sample = fallback.find((d) => d.slug === spec.slug)
    return {
      slug: spec.slug,
      title: spec.title,
      filePath: relPath,
      appliesTo: spec.appliesTo,
      status: "draft",
      updatedAt: new Date().toISOString().slice(0, 10),
      updatedBy: "uninitialized",
      summary: sample?.summary ?? `Not yet authored in ${relPath}.`,
      content: `# ${spec.title}\n\nStart drafting ${spec.title.toLowerCase()} for this brain.\n`,
    }
  })
}

function readProposalsFromDisk(root: string, layout: 4 | 3 | 1): PendingApproval[] {
  const propDir =
    layout === 4 ? join(root, "configuration", "proposals") : join(root, "brain", "proposals")
  if (!existsSync(propDir)) return []
  const approvals: PendingApproval[] = []
  try {
    for (const entry of readdirSync(propDir)) {
      const full = join(propDir, entry)
      if (!statSync(full).isFile()) continue
      const content = readFileSync(full, "utf8").trim()
      const firstLine = content.split(/\r?\n/)[0]?.replace(/^#+\s*/, "") || entry
      approvals.push({
        id: `prop-${entry.replace(/[^a-zA-Z0-9_-]/g, "-")}`,
        title: firstLine.slice(0, 120),
        summary: content.slice(0, 260),
        context: "configuration/proposals",
        entity: "Workspace",
        proposedBy: "Teammate proposal",
        source: full,
        sourceLabel: entry,
        createdAt: statSync(full).mtime.toISOString().slice(0, 10),
        status: "pending",
      })
    }
  } catch {
    // Ignore unreadable proposals folder
  }
  return approvals
}

function readEntitiesFromDisk(root: string, layout: 4 | 3 | 1): AccountBrief[] {
  const entitiesDir = layout === 4 ? join(root, "entities") : join(root, "brain", "entities")
  if (!existsSync(entitiesDir)) return []
  const found: AccountBrief[] = []
  const walk = (dir: string, depth: number) => {
    if (depth > 2) return
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full, depth + 1)
      } else if (entry.isFile() && entry.name.endsWith(".md") && entry.name !== "index.md") {
        try {
          const raw = readFileSync(full, "utf8")
          const { meta, body } = parseSimpleFrontmatter(raw)
          const kind = (meta.kind || "").toLowerCase()
          if (kind && !["organization", "company", "account"].includes(kind)) continue
          const name = meta.name || entry.name.replace(/\.md$/, "").replace(/-[a-f0-9]{4,}$/, "")
          found.push({
            id: (meta.id || name).toLowerCase().replace(/[^a-z0-9]+/g, "-"),
            name,
            domain: meta.domain || "",
            segment: meta.segment || meta.kind || "Organization",
            arr: Number(meta.arr || 0) || 100000,
            stage: meta.stage || "Active",
            healthScore: 74,
            risk: "medium",
            owner: meta.owner || "Team",
            closeDate: meta.close_date || new Date().toISOString().slice(0, 10),
            daysSinceLastTouch: 4,
            summary:
              body
                .split(/\r?\n/)
                .map((l) => l.trim())
                .find((l) => l && !l.startsWith("#")) ??
              `Entity page loaded from ${entry.name}.`,
            buyingCommittee: [],
            quotes: [],
            objections: [],
            nextSteps: [`Review latest notes for ${name}`],
          })
        } catch {
          // Ignore malformed entity file
        }
      }
    }
  }
  walk(entitiesDir, 0)
  return found.slice(0, 12)
}

function appendLocalMemory(
  root: string,
  layout: 4 | 3 | 1,
  record: Omit<LocalMemoryRecord, "id" | "at"> & { id?: string }
): string {
  const now = new Date()
  const ym = now.toISOString().slice(0, 7)
  const id = record.id ?? `openui-${Date.now().toString(36)}`
  const payload = {
    id,
    at: now.toISOString(),
    context: record.context ?? "openui-workspace",
    kind: record.kind ?? "decision",
    content: record.content ?? "",
    by: record.by ?? "openui-workspace",
    via: "openui",
    ...(record.retracts?.length ? { retracts: record.retracts } : {}),
    ...(record.tags?.length ? { tags: record.tags } : {}),
  }

  let targetFile: string
  if (layout === 4) {
    const dir = join(root, "memories")
    mkdirSync(dir, { recursive: true })
    targetFile = join(dir, `${ym}.jsonl`)
  } else {
    const slug = (record.context ?? "general").replace(/[^a-z0-9-]/gi, "-").toLowerCase()
    const dir = join(root, "brain", "contexts", slug)
    mkdirSync(dir, { recursive: true })
    targetFile = join(dir, "notes.jsonl")
  }

  appendFileSync(targetFile, `${JSON.stringify(payload)}\n`, "utf8")
  return targetFile
}

export function resolveConfiguredBrainDir(explicitDir?: string | null): string | null {
  const candidate = (explicitDir ?? process.env.GTM_BRAIN_DIR ?? "").trim()
  if (!candidate) return null
  const resolved = resolve(candidate)
  return detectBrainLayout(resolved) ? resolved : null
}

export function loadBrainSnapshot(options?: {
  brainDir?: string | null
  forceDemo?: boolean
}): BrainSnapshot {
  if (options?.forceDemo) {
    return applyOverlayToSnapshot(getDemoBrainState(), getDemoOverlay())
  }

  const root = resolveConfiguredBrainDir(options?.brainDir)
  if (!root) {
    return applyOverlayToSnapshot(getDemoBrainState(), getDemoOverlay())
  }

  const layout = detectBrainLayout(root)
  if (!layout) {
    return applyOverlayToSnapshot(getDemoBrainState(), getDemoOverlay())
  }

  const meta = readSettingsMeta(root, layout)
  const memories = readMemoriesFromDisk(root, layout)
  const retractedIds = new Set<string>()
  const handledApprovalIds = new Set<string>()
  for (const m of memories) {
    for (const r of m.retracts ?? []) retractedIds.add(r)
    if (m.tags?.includes("approval-handled") && m.retracts?.length) {
      for (const r of m.retracts) handledApprovalIds.add(r)
    }
  }

  const questions: OpenQuestion[] = memories
    .filter((m) => m.kind === "question" && !retractedIds.has(m.id))
    .slice(-12)
    .reverse()
    .map((m) => ({
      id: m.id,
      question: m.content ?? "Open brain question",
      context: m.context ?? "general",
      entity: m.entities?.[0] ?? meta.company,
      askedBy: m.by ?? "GTM Brain",
      askedAt: (m.at ?? "").slice(0, 10) || new Date().toISOString().slice(0, 10),
      source: typeof m.source === "string" ? m.source : m.source?.[0]?.label ?? "brain:memory",
      status: "open",
    }))

  const approvals = readProposalsFromDisk(root, layout).filter(
    (a) => !handledApprovalIds.has(a.id)
  )

  const workflowsDir = join(root, "workflows")
  const workflowSteps: WorkflowStep[] = []
  if (existsSync(workflowsDir)) {
    try {
      for (const file of readdirSync(workflowsDir).filter((f) => f.endsWith(".md"))) {
        workflowSteps.push({
          id: `wf-${file.replace(/\.md$/, "")}`,
          title: `Review workflow: ${file.replace(/\.md$/, "").replace(/-/g, " ")}`,
          workflow: file.replace(/\.md$/, ""),
          account: meta.company,
          owner: meta.owner,
          dueDate: new Date().toISOString().slice(0, 10),
          status: "due",
        })
      }
    } catch {
      // Ignore unreadable workflows directory
    }
  }

  const diskEntities = readEntitiesFromDisk(root, layout)
  const demoFallback = getDemoBrainState()
  const baseDocs = readBaseDocsFromDisk(root, layout)
  const contexts = new Set(memories.map((m) => m.context).filter(Boolean))

  const snapshot: BrainSnapshot = {
    mode: "local",
    brainDir: root,
    layout,
    company: meta.company,
    oneLiner: meta.oneLiner,
    owner: meta.owner,
    updatedAt: new Date().toISOString(),
    llmProvider: detectLlmProvider(),
    counts: {
      contexts: Math.max(contexts.size, 1),
      entities: diskEntities.length,
      memories: memories.length,
      baseDocs: baseDocs.length,
      pendingApprovals: approvals.length,
      openQuestions: questions.length,
      dueWorkflows: workflowSteps.length,
      dueFollowUps: demoFallback.warmQueue.filter((w) => w.status === "due").length,
    },
    approvals,
    questions,
    workflowSteps,
    accounts: diskEntities.length > 0 ? diskEntities : demoFallback.accounts,
    deals: demoFallback.deals,
    economics: demoFallback.economics,
    baseDocs,
    warmQueue: demoFallback.warmQueue,
    recentActivity: memories
      .slice(-5)
      .reverse()
      .map((m) => ({
        id: m.id,
        text: (m.content ?? "").slice(0, 110),
        at: (m.at ?? "").slice(0, 10),
      })),
  }

  return applyOverlayToSnapshot(recomputeCounts(snapshot), readLocalOverlay(root))
}

export function applyBrainAction(action: BrainActionRequest): {
  message: string
  snapshot: BrainSnapshot
} {
  if (action.type === "reset_demo") {
    return applyDemoAction(action)
  }

  const brainDir = "brainDir" in action ? action.brainDir : undefined
  const root = resolveConfiguredBrainDir(brainDir)
  if (!root) {
    return applyDemoAction(action)
  }

  const layout = detectBrainLayout(root)
  if (!layout) {
    return applyDemoAction(action)
  }

  switch (action.type) {
    case "approve_memory": {
      const target = appendLocalMemory(root, layout, {
        context: "approvals",
        kind: "decision",
        content: `Approved proposed change ${action.id} via OpenUI workspace.`,
        retracts: [action.id],
        tags: ["approval-handled", "approved"],
      })
      return {
        message: `Approval recorded in ${basename(target)}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    case "reject_memory": {
      const target = appendLocalMemory(root, layout, {
        context: "approvals",
        kind: "decision",
        content: `Rejected proposed change ${action.id} via OpenUI workspace.`,
        retracts: [action.id],
        tags: ["approval-handled", "rejected"],
      })
      return {
        message: `Rejection recorded in ${basename(target)}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    case "answer_question": {
      const answer = action.answer.trim()
      if (!answer) {
        return {
          message: "Answer cannot be empty.",
          snapshot: loadBrainSnapshot({ brainDir: root }),
        }
      }
      const target = appendLocalMemory(root, layout, {
        context: "questions",
        kind: "decision",
        content: answer,
        retracts: [action.id],
        tags: ["question-answer"],
      })
      return {
        message: `Saved answer to ${basename(target)} (retracted ${action.id}).`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    case "save_base_doc": {
      const { dir, relPrefix } = resolveBaseDocDirectory(root, layout)
      mkdirSync(dir, { recursive: true })
      const spec = BASE_DOC_SLUGS.find((s) => s.slug === action.slug)
      const absPath = join(dir, `${action.slug}.md`)
      const today = new Date().toISOString().slice(0, 10)
      const frontmatter = [
        "---",
        "kind: document",
        `title: ${spec?.title ?? action.slug}`,
        `applies_to: [${(spec?.appliesTo ?? ["general"]).join(", ")}]`,
        "status: approved",
        "by: openui-workspace",
        `updated: ${today}`,
        "---",
        "",
      ].join("\n")
      const cleanBody = action.content.replace(/^---[\s\S]*?---\s*/, "").trim()
      writeFileSync(absPath, `${frontmatter}${cleanBody}\n`, "utf8")
      const rel = relPrefix ? `${relPrefix}/${action.slug}.md` : `${action.slug}.md`
      return {
        message: `Saved ${spec?.title ?? action.slug} to ${rel}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    case "mark_followup_sent": {
      const target = appendLocalMemory(root, layout, {
        context: "warm-network",
        kind: "action",
        content: `Sent ${action.tone.toLowerCase()} follow-up (${action.id}): ${action.message.slice(0, 220)}`,
        tags: ["warm-network"],
      })
      return {
        message: `Recorded follow-up in ${basename(target)}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    default: {
      const target = appendLocalMemory(root, layout, {
        context: "openui-workspace",
        kind: "action",
        content: `Recorded action ${action.type} from OpenUI workspace.`,
      })
      return {
        message: `Recorded action in ${basename(target)}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
  }
}
