import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { basename, join, resolve } from "node:path"

import {
  applyOverlayToSnapshot,
  getDemoOverlay,
  readLocalOverlay,
  validateBaseDocSlug,
} from "./brain-overlay"
import {
  applyDemoAction,
  detectLlmProvider,
  getDemoBrainState,
  recomputeCounts,
} from "./demo-brain"
import { ValidationError } from "./errors"
import {
  BASE_DOC_SLUG_VALUES,
  type AccountBrief,
  type BaseDocSlug,
  type BaseDocument,
  type BrainActionRequest,
  type BrainSnapshot,
  type FollowUpTone,
  type OpenQuestion,
  type PendingApproval,
  type WorkflowStep,
} from "./types"

export interface LocalMemoryRecord {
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

const ALLOWED_TONES = new Set<FollowUpTone>(["Concise", "Warm", "Direct"])

const BASE_DOC_META: Record<BaseDocSlug, { title: string; appliesTo: string[] }> = {
  strategy: { title: "Strategy", appliesTo: ["planning", "deals", "proposals"] },
  icp: { title: "ICP", appliesTo: ["prospecting", "qualification", "account briefs"] },
  market: { title: "Market", appliesTo: ["positioning", "battlecards", "objections"] },
  voice: { title: "Tone of voice", appliesTo: ["emails", "warm network", "copy"] },
  offer: { title: "Offer", appliesTo: ["pricing", "proposals", "negotiations"] },
}

export const BASE_DOC_SLUGS: Array<{
  slug: BaseDocSlug
  title: string
  appliesTo: string[]
}> = BASE_DOC_SLUG_VALUES.map((slug) => ({
  slug,
  ...BASE_DOC_META[slug],
}))

export function detectBrainLayout(root: string): 4 | 3 | 1 | null {
  if (!root || !existsSync(root)) return null
  if (existsSync(join(root, "configuration", "settings.yaml"))) return 4
  if (existsSync(join(root, "config", "settings.yaml"))) return 3
  if (existsSync(join(root, "brain", "admin.md"))) return 1
  return null
}

export function parseSimpleFrontmatter(raw: string): {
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

function buildMergedFrontmatter(
  existingRaw: string | null,
  incomingRaw: string,
  slug: BaseDocument["slug"],
  today: string
): string {
  const spec = BASE_DOC_SLUGS.find((s) => s.slug === slug)
  const fmRegex = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/
  const existingMatch = existingRaw?.match(fmRegex)
  const incomingMatch = !existingMatch ? incomingRaw.match(fmRegex) : null
  const sourceBlock = existingMatch?.[1] ?? incomingMatch?.[1] ?? null

  const overrides: Record<string, string> = {
    status: "approved",
    by: "openui-workspace",
    updated: today,
  }
  const defaults: Array<[string, string]> = [
    ["kind", "document"],
    ["title", spec?.title ?? slug],
    ["applies_to", `[${(spec?.appliesTo ?? ["general"]).join(", ")}]`],
  ]

  if (!sourceBlock) {
    return [
      "---",
      ...defaults.map(([k, v]) => `${k}: ${v}`),
      `status: ${overrides.status}`,
      `by: ${overrides.by}`,
      `updated: ${overrides.updated}`,
      "---",
      "",
    ].join("\n")
  }

  const seen = new Set<string>()
  const outputLines: string[] = []
  for (const line of sourceBlock.split(/\r?\n/)) {
    const keyMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (keyMatch) {
      const key = keyMatch[1]
      seen.add(key)
      if (key in overrides) {
        outputLines.push(`${key}: ${overrides[key]}`)
        continue
      }
    }
    outputLines.push(line)
  }

  const missingDefaults = defaults
    .filter(([k]) => !seen.has(k))
    .map(([k, v]) => `${k}: ${v}`)
  const missingOverrides = Object.entries(overrides)
    .filter(([k]) => !seen.has(k))
    .map(([k, v]) => `${k}: ${v}`)

  return ["---", ...missingDefaults, ...outputLines, ...missingOverrides, "---", ""].join("\n")
}

export function writeCanonicalBaseDoc(
  root: string,
  layout: 4 | 3 | 1,
  rawSlug: string,
  content: string
): { absPath: string; relPath: string; slug: BaseDocument["slug"]; title: string } {
  if (typeof content !== "string" || !content.trim()) {
    throw new ValidationError("Base document content cannot be empty.")
  }
  const { dir, relPrefix } = resolveBaseDocDirectory(root, layout)
  const slug = validateBaseDocSlug(rawSlug, dir)
  const spec = BASE_DOC_SLUGS.find((s) => s.slug === slug)
  const absPath = join(dir, `${slug}.md`)
  const today = new Date().toISOString().slice(0, 10)

  const existingRaw = existsSync(absPath) ? readFileSync(absPath, "utf8") : null
  const frontmatter = buildMergedFrontmatter(existingRaw, content, slug, today)
  const cleanBody = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim()

  mkdirSync(dir, { recursive: true })
  const tmp = join(dir, `${slug}.${process.pid}.${Date.now()}.tmp`)
  writeFileSync(tmp, `${frontmatter}${cleanBody}\n`, "utf8")
  renameSync(tmp, absPath)

  const relPath = relPrefix ? `${relPrefix}/${slug}.md` : `${slug}.md`
  return { absPath, relPath, slug, title: spec?.title ?? slug }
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

export function resolveBaseDocDirectory(
  root: string,
  layout: 4 | 3 | 1
): { dir: string; relPrefix: string } {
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

export function appendLocalMemory(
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
    ...(record.entities?.length ? { entities: record.entities } : {}),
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

export function resolveValidatedBrainDir(explicitDir?: unknown): string | null {
  if (explicitDir === undefined || explicitDir === null) {
    return resolveConfiguredBrainDir(undefined)
  }
  if (typeof explicitDir !== "string") {
    throw new ValidationError("Invalid brainDir: expected a string path.")
  }
  const trimmed = explicitDir.trim()
  if (!trimmed) {
    return resolveConfiguredBrainDir(undefined)
  }
  const resolved = resolveConfiguredBrainDir(trimmed)
  if (!resolved) {
    throw new ValidationError(
      `Invalid GTM Brain directory "${trimmed}": no valid brain layout found.`
    )
  }
  return resolved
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
  const handledApprovalDecisions = new Map<string, PendingApproval["status"]>()
  const workflowStatuses = new Map<string, "due" | "done">()
  for (const m of memories) {
    for (const r of m.retracts ?? []) retractedIds.add(r)
    if (m.tags?.includes("approval-handled") && m.retracts?.length) {
      const decision: PendingApproval["status"] = m.tags.includes("approved")
        ? "approved"
        : m.tags.includes("deferred")
          ? "deferred"
          : "dismissed"
      for (const r of m.retracts) handledApprovalDecisions.set(r, decision)
    }
    if (m.tags?.includes("workflow-step") && m.entities?.length) {
      const st = m.tags.includes("done") ? "done" : m.tags.includes("due") ? "due" : null
      if (st) {
        for (const stepId of m.entities) workflowStatuses.set(stepId, st)
      }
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

  const approvals = readProposalsFromDisk(root, layout).map((a) => {
    const decision = handledApprovalDecisions.get(a.id)
    return decision ? { ...a, status: decision } : a
  })

  const workflowsDir = join(root, "workflows")
  const workflowSteps: WorkflowStep[] = []
  if (existsSync(workflowsDir)) {
    try {
      for (const file of readdirSync(workflowsDir).filter((f) => f.endsWith(".md"))) {
        const id = `wf-${file.replace(/\.md$/, "")}`
        workflowSteps.push({
          id,
          title: `Review workflow: ${file.replace(/\.md$/, "").replace(/-/g, " ")}`,
          workflow: file.replace(/\.md$/, ""),
          account: meta.company,
          owner: meta.owner,
          dueDate: new Date().toISOString().slice(0, 10),
          status: workflowStatuses.get(id) ?? "due",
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
      pendingApprovals: approvals.filter((a) => a.status === "pending").length,
      openQuestions: questions.length,
      dueWorkflows: workflowSteps.filter((w) => w.status === "due").length,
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
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    throw new ValidationError("Missing action type.")
  }

  if (action.type === "reset_demo") {
    return applyDemoAction(action)
  }

  const brainDir = "brainDir" in action ? action.brainDir : undefined
  const root = resolveValidatedBrainDir(brainDir)
  if (!root) {
    if (action.type === "save_base_doc") {
      validateBaseDocSlug(action.slug)
      if (typeof action.content !== "string" || !action.content.trim()) {
        throw new ValidationError("Base document content cannot be empty.")
      }
    }
    return applyDemoAction(action)
  }

  const layout = detectBrainLayout(root)
  if (!layout) {
    throw new ValidationError(`Invalid GTM Brain directory "${root}": no valid brain layout found.`)
  }

  switch (action.type) {
    case "approve_memory": {
      if (typeof action.id !== "string" || !action.id.trim()) {
        throw new ValidationError("Missing approval id.")
      }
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
    case "defer_memory": {
      if (typeof action.id !== "string" || !action.id.trim()) {
        throw new ValidationError("Missing approval id.")
      }
      const target = appendLocalMemory(root, layout, {
        context: "approvals",
        kind: "decision",
        content: `Deferred proposed change ${action.id} via OpenUI workspace.`,
        retracts: [action.id],
        tags: ["approval-handled", "deferred"],
      })
      return {
        message: `Deferral recorded in ${basename(target)}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    case "reject_memory": {
      if (typeof action.id !== "string" || !action.id.trim()) {
        throw new ValidationError("Missing approval id.")
      }
      const target = appendLocalMemory(root, layout, {
        context: "approvals",
        kind: "decision",
        content: `Dismissed proposed change ${action.id} via OpenUI workspace.`,
        retracts: [action.id],
        tags: ["approval-handled", "dismissed"],
      })
      return {
        message: `Dismissal recorded in ${basename(target)}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    case "answer_question": {
      if (typeof action.id !== "string" || !action.id.trim()) {
        throw new ValidationError("Missing question id.")
      }
      if (typeof action.answer !== "string" || !action.answer.trim()) {
        throw new ValidationError("Answer cannot be empty.")
      }
      const answer = action.answer.trim()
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
      const saved = writeCanonicalBaseDoc(root, layout, action.slug, action.content)
      return {
        message: `Saved ${saved.title} to ${saved.relPath}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    case "mark_followup_sent": {
      if (typeof action.id !== "string" || !action.id.trim()) {
        throw new ValidationError("Missing warm queue contact id.")
      }
      const tone: FollowUpTone =
        typeof action.tone === "string" && ALLOWED_TONES.has(action.tone as FollowUpTone)
          ? (action.tone as FollowUpTone)
          : "Concise"
      const msg = typeof action.message === "string" ? action.message : ""
      const target = appendLocalMemory(root, layout, {
        context: "warm-network",
        kind: "action",
        content: `Sent ${tone.toLowerCase()} follow-up (${action.id}): ${msg.slice(0, 220)}`,
        tags: ["warm-network"],
      })
      return {
        message: `Recorded follow-up in ${basename(target)}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    case "complete_workflow_step": {
      if (typeof action.id !== "string" || !action.id.trim()) {
        throw new ValidationError("Missing workflow step id.")
      }
      const target = appendLocalMemory(root, layout, {
        context: "workflows",
        kind: "action",
        content: `Updated workflow step ${action.id} from OpenUI workspace.`,
        entities: [action.id],
        tags: ["workflow-step", "done"],
      })
      return {
        message: `Recorded workflow step update in ${basename(target)}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    case "log_account_next_step": {
      if (typeof action.accountId !== "string" || !action.accountId.trim()) {
        throw new ValidationError("Missing accountId.")
      }
      if (typeof action.step !== "string" || !action.step.trim()) {
        throw new ValidationError("Account next step cannot be empty.")
      }
      const target = appendLocalMemory(root, layout, {
        context: "accounts",
        kind: "action",
        content: `Queued next step (${action.accountId}): ${action.step.trim()}`,
        entities: [action.accountId],
        tags: ["account-next-step"],
      })
      return {
        message: `Recorded next step in ${basename(target)}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    case "log_deal_intervention": {
      if (typeof action.dealId !== "string" || !action.dealId.trim()) {
        throw new ValidationError("Missing dealId.")
      }
      if (typeof action.action !== "string" || !action.action.trim()) {
        throw new ValidationError("Deal intervention action cannot be empty.")
      }
      const target = appendLocalMemory(root, layout, {
        context: "deals",
        kind: "action",
        content: `Logged deal intervention (${action.dealId}): ${action.action.trim()}`,
        entities: [action.dealId],
        tags: ["deal-intervention"],
      })
      return {
        message: `Recorded deal intervention in ${basename(target)}.`,
        snapshot: loadBrainSnapshot({ brainDir: root }),
      }
    }
    default: {
      throw new ValidationError("Unsupported brain action type.")
    }
  }
}
