#!/usr/bin/env node
// Guardrail verifying fork PRs do not modify upstream-owned gtm-week/gtm-brain files.
// Zero dependencies (Node built-ins only).
import { execFileSync } from "node:child_process"
import { realpathSync } from "node:fs"
import { pathToFileURL } from "node:url"

export const UPSTREAM_OWNED_DIRS = [
  "plugins/",
  "frontend/dashboard/",
  "docs/",
  "scripts/",
]

export const UPSTREAM_OWNED_FILES = new Set([
  "README.md",
  "AGENTS.md",
  "INSTALL.md",
  "IMPORT.md",
  "LICENSE",
  ".github/workflows/ci.yml",
  ".github/CONTRIBUTING.md",
])

export function normalizePath(filePath) {
  return String(filePath || "")
    .replace(/\\/g, "/")
    .replace(/^\.\/+/, "")
    .trim()
}

export function isUpstreamOwned(filePath) {
  const clean = normalizePath(filePath)
  if (!clean) return false
  if (UPSTREAM_OWNED_FILES.has(clean)) return true
  return UPSTREAM_OWNED_DIRS.some((prefix) => clean.startsWith(prefix))
}

export function classifyChangedFiles(files) {
  const upstream = []
  const fork = []
  for (const raw of files) {
    const clean = normalizePath(raw)
    if (!clean) continue
    if (isUpstreamOwned(clean)) upstream.push(clean)
    else fork.push(clean)
  }
  return { upstream: upstream.sort(), fork: fork.sort() }
}

export function checkBoundary({
  files,
  allowUpstreamEdits = false,
  warnOnly = false,
} = {}) {
  const { upstream, fork } = classifyChangedFiles(files || [])
  const blocked = upstream.length > 0 && !allowUpstreamEdits && !warnOnly
  return {
    ok: !blocked,
    upstream,
    fork,
    allowUpstreamEdits,
    warnOnly,
  }
}

export function parseArgs(argv) {
  const opts = {
    base: "main",
    head: "HEAD",
    allowUpstreamEdits: false,
    warnOnly: false,
    files: null,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === "--base" && argv[i + 1]) {
      opts.base = argv[++i]
    } else if (arg === "--head" && argv[i + 1]) {
      opts.head = argv[++i]
    } else if (arg === "--files" && argv[i + 1] !== undefined) {
      const raw = argv[++i]
      opts.files = raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : []
    } else if (arg === "--allow-upstream-edits") {
      opts.allowUpstreamEdits = true
    } else if (arg === "--warn-only") {
      opts.warnOnly = true
    }
  }
  return opts
}

function listChangedFiles(base, head) {
  const output = execFileSync("git", ["diff", "--name-only", `${base}...${head}`], {
    encoding: "utf8",
  })
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

function main(argv) {
  const opts = parseArgs(argv)
  const files = opts.files !== null ? opts.files : listChangedFiles(opts.base, opts.head)
  const result = checkBoundary({
    files,
    allowUpstreamEdits: opts.allowUpstreamEdits,
    warnOnly: opts.warnOnly,
  })

  if (result.upstream.length === 0) {
    console.log(
      `Upstream boundary check passed: ${result.fork.length} fork file(s) changed, 0 upstream-owned files modified.`
    )
    return 0
  }

  const header =
    opts.allowUpstreamEdits || opts.warnOnly
      ? "WARNING: Upstream-owned files modified (allowed by flag):"
      : "ERROR: Fork PR modifies upstream-owned gtm-week/gtm-brain files:"

  console.error(header)
  for (const file of result.upstream) {
    console.error(`  - ${file}`)
  }
  console.error(
    "\nMove fork additions under frontend/openui/, extensions/, FORK-ARCHITECTURE.md, or .github/workflows/fork-*.yml."
  )
  console.error(
    "If an upstream change is strictly intentional, re-run with --allow-upstream-edits."
  )

  return result.ok ? 0 : 1
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
  } catch {
    return false
  }
})()

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2))
}
