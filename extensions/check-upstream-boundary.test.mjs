import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

import {
  checkBoundary,
  classifyChangedFiles,
  isUpstreamOwned,
  parseArgs,
} from "./check-upstream-boundary.mjs"

const SCRIPT = fileURLToPath(new URL("./check-upstream-boundary.mjs", import.meta.url))

test("identifies all upstream-owned directories and root files", () => {
  const owned = [
    "plugins/gtm-brain/lib/skill-names.mjs",
    "plugins/gtm-brain/skills/gtmb-openui/SKILL.md",
    "frontend/dashboard/src/main.tsx",
    "docs/SKILLS.md",
    "scripts/sync-derived.mjs",
    "README.md",
    "AGENTS.md",
    "INSTALL.md",
    "IMPORT.md",
    "LICENSE",
    ".github/workflows/ci.yml",
    ".github/CONTRIBUTING.md",
  ]
  for (const file of owned) {
    assert.equal(isUpstreamOwned(file), true, `${file} should be upstream-owned`)
  }
})

test("allows all fork-owned paths without collision", () => {
  const forkOwned = [
    "FORK-ARCHITECTURE.md",
    "frontend/openui/app/page.tsx",
    "frontend/openui/README.md",
    "extensions/README.md",
    "extensions/skills/gtmb-openui/SKILL.md",
    "extensions/check-upstream-boundary.mjs",
    ".github/workflows/sync-upstream.yml",
    ".github/workflows/fork-boundary.yml",
  ]
  for (const file of forkOwned) {
    assert.equal(isUpstreamOwned(file), false, `${file} should be fork-owned`)
  }
})

test("checkBoundary blocks upstream edits by default and respects opt-in flags", () => {
  const mixed = [
    "frontend/openui/app/page.tsx",
    "extensions/skills/gtmb-openui/SKILL.md",
    "README.md",
    "plugins/gtm-brain/lib/skill-names.mjs",
  ]

  const strict = checkBoundary({ files: mixed })
  assert.equal(strict.ok, false)
  assert.deepEqual(strict.upstream, ["README.md", "plugins/gtm-brain/lib/skill-names.mjs"])
  assert.deepEqual(strict.fork, [
    "extensions/skills/gtmb-openui/SKILL.md",
    "frontend/openui/app/page.tsx",
  ])

  const allowed = checkBoundary({ files: mixed, allowUpstreamEdits: true })
  assert.equal(allowed.ok, true)
  assert.equal(allowed.upstream.length, 2)

  const warnOnly = checkBoundary({ files: mixed, warnOnly: true })
  assert.equal(warnOnly.ok, true)
})

test("classifyChangedFiles normalizes Windows slashes and leading dot-slash", () => {
  const res = classifyChangedFiles([
    "./plugins\\gtm-brain\\lib\\brain.mjs",
    "./extensions\\README.md",
  ])
  assert.deepEqual(res.upstream, ["plugins/gtm-brain/lib/brain.mjs"])
  assert.deepEqual(res.fork, ["extensions/README.md"])
})

test("CLI exits 0 for fork-only files and 1 when upstream files are modified", () => {
  const okRun = spawnSync(
    process.execPath,
    [SCRIPT, "--files", "FORK-ARCHITECTURE.md,extensions/README.md,frontend/openui/app/page.tsx"],
    { encoding: "utf8" }
  )
  assert.equal(okRun.status, 0, okRun.stderr)
  assert.match(okRun.stdout, /Upstream boundary check passed/)

  const failRun = spawnSync(
    process.execPath,
    [SCRIPT, "--files", "frontend/openui/app/page.tsx,README.md"],
    { encoding: "utf8" }
  )
  assert.equal(failRun.status, 1)
  assert.match(failRun.stderr, /README\.md/)

  const optInRun = spawnSync(
    process.execPath,
    [SCRIPT, "--files", "README.md", "--allow-upstream-edits"],
    { encoding: "utf8" }
  )
  assert.equal(optInRun.status, 0)
  assert.match(optInRun.stderr, /WARNING/)
})

test("parseArgs reads base, head, and boolean flags", () => {
  const parsed = parseArgs([
    "--base",
    "origin/main",
    "--head",
    "HEAD",
    "--allow-upstream-edits",
  ])
  assert.deepEqual(parsed, {
    base: "origin/main",
    head: "HEAD",
    allowUpstreamEdits: true,
    warnOnly: false,
    files: null,
  })
})
