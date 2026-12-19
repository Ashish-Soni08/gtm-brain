import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"

import { POST as postLegacyActions } from "@/app/api/actions/route"
import { POST as postStructuredActions } from "@/app/api/brain/actions/route"
import { GET as getBrain } from "@/app/api/brain/route"
import { loadBrainSnapshot } from "@/lib/brain-adapter"
import { executeStructuredBrainAction } from "@/lib/brain-actions"
import {
  OPENUI_STATE_FILENAME,
  resetDemoOverlay,
  validateBaseDocSlug,
} from "@/lib/brain-overlay"
import { ValidationError } from "@/lib/errors"
import { resetDemoBrainState } from "@/lib/demo-brain"
import { streamBus, type StreamBusEvent } from "@/lib/stream-bus"

function createLayout4Brain(prefix = "gtm-openui-actions-"): string {
  const root = mkdtempSync(join(tmpdir(), prefix))
  mkdirSync(join(root, "configuration", "proposals"), { recursive: true })
  mkdirSync(join(root, "memories"), { recursive: true })
  writeFileSync(
    join(root, "configuration", "settings.yaml"),
    "company: Dual Surface Co\none_liner: Testing local writes\nowner: Alex\n"
  )
  return root
}

function readAllJsonlRecords(root: string): Array<Record<string, unknown>> {
  const memDir = join(root, "memories")
  if (!existsSync(memDir)) return []
  const records: Array<Record<string, unknown>> = []
  for (const file of readdirSync(memDir).filter((f) => f.endsWith(".jsonl")).sort()) {
    const lines = readFileSync(join(memDir, file), "utf8").split(/\r?\n/)
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue
      records.push(JSON.parse(trimmed) as Record<string, unknown>)
    }
  }
  return records
}

describe("structured brain actions persistence, path-traversal guard, and SSE broadcast", () => {
  const tempDirs: string[] = []
  const strayFiles: string[] = []

  afterEach(() => {
    resetDemoOverlay()
    resetDemoBrainState()
    streamBus.reset()
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (dir) rmSync(dir, { recursive: true, force: true })
    }
    while (strayFiles.length > 0) {
      const file = strayFiles.pop()
      if (file) rmSync(file, { force: true })
    }
  })

  it("resolves approvals, answers questions, saves base docs, marks follow-ups sent, logs steps/interventions, and resets demo overlay", () => {
    const events: StreamBusEvent[] = []
    const unsub = streamBus.subscribe((ev) => events.push(ev))

    const initial = loadBrainSnapshot({ forceDemo: true })
    const approvalId = initial.approvals[0].id
    const secondApprovalId = initial.approvals[1].id
    const questionId = initial.questions[0].id
    const warmId = initial.warmQueue[0].id
    const accountId = initial.accounts[0].id
    const dealId = initial.deals[0].id

    const approved = executeStructuredBrainAction({
      type: "approval.resolve",
      id: approvalId,
      decision: "approved",
    })
    expect(approved.snapshot.counts.pendingApprovals).toBe(
      initial.counts.pendingApprovals - 1
    )
    expect(approved.snapshot.approvals.find((a) => a.id === approvalId)?.status).toBe("approved")

    const deferred = executeStructuredBrainAction({
      type: "approval.resolve",
      id: secondApprovalId,
      decision: "deferred",
    })
    expect(deferred.snapshot.approvals.find((a) => a.id === secondApprovalId)?.status).toBe(
      "deferred"
    )

    const answered = executeStructuredBrainAction({
      type: "question.answer",
      id: questionId,
      answer: "Confirmed March 2 pilot kick-off.",
    })
    expect(answered.snapshot.questions.find((q) => q.id === questionId)?.status).toBe("answered")

    const savedDoc = executeStructuredBrainAction({
      type: "baseDoc.save",
      slug: "offer",
      content: "# Offer\n\nUpdated dual-surface commercial rules.",
    })
    expect(savedDoc.snapshot.baseDocs.find((d) => d.slug === "offer")?.content).toContain(
      "Updated dual-surface commercial rules."
    )

    const sent = executeStructuredBrainAction({
      type: "warmQueue.markSent",
      id: warmId,
      tone: "Direct",
      message: "Sent follow-up.",
    })
    expect(sent.snapshot.warmQueue.find((w) => w.id === warmId)?.status).toBe("sent")

    const nextStep = executeStructuredBrainAction({
      type: "account.logNextStep",
      accountId,
      step: "Share SOC 2 architecture packet with InfoSec",
    })
    expect(
      nextStep.snapshot.workflowSteps.some(
        (s) => s.title === "Share SOC 2 architecture packet with InfoSec"
      )
    ).toBe(true)

    const intervention = executeStructuredBrainAction({
      type: "deal.logIntervention",
      dealId,
      action: "Executive sponsor outreach scheduled",
    })
    expect(
      intervention.snapshot.deals.find((d) => d.id === dealId)?.interventionLogged
    ).toContain("Executive sponsor outreach scheduled")

    // Reloading Demo snapshot reflects persisted overlay immediately
    const reloaded = loadBrainSnapshot({ forceDemo: true })
    expect(reloaded.approvals.find((a) => a.id === approvalId)?.status).toBe("approved")
    expect(reloaded.baseDocs.find((d) => d.slug === "offer")?.content).toContain(
      "Updated dual-surface commercial rules."
    )

    // Reset clears overlay cleanly
    const reset = executeStructuredBrainAction({ type: "demo.reset" })
    expect(reset.snapshot.counts.pendingApprovals).toBe(initial.counts.pendingApprovals)
    expect(reset.snapshot.approvals.find((a) => a.id === approvalId)?.status).toBe("pending")

    expect(events.filter((e) => e.event === "brain_updated").length).toBe(8)
    unsub()
  })

  it("rejects path-traversal and unknown slugs on baseDoc.save with ValidationError", () => {
    const maliciousSlugs = [
      "../secrets",
      "../../etc/passwd",
      "strategy/../../x",
      "..\\windows",
      "offer\0.md",
      "unknown-doc",
      "",
    ]
    for (const slug of maliciousSlugs) {
      expect(() => validateBaseDocSlug(slug)).toThrow(ValidationError)
      expect(() =>
        executeStructuredBrainAction({
          type: "baseDoc.save",
          slug,
          content: "# Bad",
        })
      ).toThrow(ValidationError)
    }
    expect(validateBaseDocSlug("strategy")).toBe("strategy")
  })

  it("blocks path traversal on both POST /api/actions and POST /api/brain/actions with HTTP 400 and writes nothing outside the brain", async () => {
    const root = createLayout4Brain()
    tempDirs.push(root)
    const pwnFile = "/tmp/thermos-pwn-test.md"
    strayFiles.push(pwnFile)
    rmSync(pwnFile, { force: true })

    const traversalSlug = "../../../../../../tmp/thermos-pwn-test"

    const legacyRes = await postLegacyActions(
      new Request("http://127.0.0.1:3000/api/actions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "127.0.0.1:3000",
        },
        body: JSON.stringify({
          type: "save_base_doc",
          slug: traversalSlug,
          content: "# pwned",
          brainDir: root,
        }),
      })
    )
    expect(legacyRes.status).toBe(400)
    expect(existsSync(pwnFile)).toBe(false)

    const structuredRes = await postStructuredActions(
      new Request("http://127.0.0.1:3000/api/brain/actions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "127.0.0.1:3000",
        },
        body: JSON.stringify({
          type: "baseDoc.save",
          slug: traversalSlug,
          content: "# pwned",
          brainDir: root,
        }),
      })
    )
    expect(structuredRes.status).toBe(400)
    expect(existsSync(pwnFile)).toBe(false)
    expect(existsSync(join(root, "base"))).toBe(false)
  })

  it("returns HTTP 400 on bad legacy /api/actions payloads and normalizes reject_memory to dismissed", async () => {
    const badRes = await postLegacyActions(
      new Request("http://127.0.0.1:3000/api/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Host: "127.0.0.1:3000" },
        body: JSON.stringify({
          type: "answer_question",
          id: "q-1",
          answer: 12345,
        }),
      })
    )
    expect(badRes.status).toBe(400)

    const initial = loadBrainSnapshot({ forceDemo: true })
    const approvalId = initial.approvals[0].id
    const rejectRes = await postLegacyActions(
      new Request("http://127.0.0.1:3000/api/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Host: "127.0.0.1:3000" },
        body: JSON.stringify({
          type: "reject_memory",
          id: approvalId,
        }),
      })
    )
    expect(rejectRes.status).toBe(200)
    const body = (await rejectRes.json()) as {
      ok: boolean
      snapshot: { approvals: Array<{ id: string; status: string }> }
    }
    expect(body.ok).toBe(true)
    expect(body.snapshot.approvals.find((a) => a.id === approvalId)?.status).toBe("dismissed")
  })

  it("rejects non-brain directories with HTTP 400 on /api/brain/actions, /api/actions, and GET /api/brain without writing files", async () => {
    const emptyDir = mkdtempSync(join(tmpdir(), "gtm-non-brain-"))
    tempDirs.push(emptyDir)

    const structuredRes = await postStructuredActions(
      new Request("http://127.0.0.1:3000/api/brain/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Host: "127.0.0.1:3000" },
        body: JSON.stringify({
          type: "baseDoc.save",
          slug: "strategy",
          content: "# Should not write",
          brainDir: emptyDir,
        }),
      })
    )
    expect(structuredRes.status).toBe(400)
    expect(existsSync(join(emptyDir, OPENUI_STATE_FILENAME))).toBe(false)
    expect(existsSync(join(emptyDir, "base"))).toBe(false)

    const legacyRes = await postLegacyActions(
      new Request("http://127.0.0.1:3000/api/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Host: "127.0.0.1:3000" },
        body: JSON.stringify({
          type: "save_base_doc",
          slug: "strategy",
          content: "# Should not write",
          brainDir: emptyDir,
        }),
      })
    )
    expect(legacyRes.status).toBe(400)
    expect(existsSync(join(emptyDir, OPENUI_STATE_FILENAME))).toBe(false)
    expect(existsSync(join(emptyDir, "base"))).toBe(false)

    const getRes = await getBrain(
      new Request(`http://127.0.0.1:3000/api/brain?brainDir=${encodeURIComponent(emptyDir)}`, {
        method: "GET",
        headers: { Host: "127.0.0.1:3000" },
      })
    )
    expect(getRes.status).toBe(400)
  })

  it("writes baseDoc.save to canonical configuration/about-us/<slug>.md, never creates base/, and preserves custom frontmatter", () => {
    const root = createLayout4Brain()
    tempDirs.push(root)

    // (a) Fresh layout-4 brain with no configuration/about-us/ directory yet
    executeStructuredBrainAction({
      type: "baseDoc.save",
      slug: "strategy",
      content: "# Strategy\n\nWin mid-market ops in Q1.",
      brainDir: root,
    })

    const canonicalPath = join(root, "configuration", "about-us", "strategy.md")
    expect(existsSync(canonicalPath)).toBe(true)
    expect(existsSync(join(root, "base"))).toBe(false)
    expect(readFileSync(canonicalPath, "utf8")).toContain("Win mid-market ops in Q1.")

    // (b) Existing base doc with custom YAML frontmatter key must preserve custom_field
    writeFileSync(
      canonicalPath,
      [
        "---",
        "kind: document",
        "title: Strategy",
        "custom_field: keep-me",
        "owner_team: revops",
        "status: draft",
        "updated: 2026-01-01",
        "---",
        "",
        "# Strategy",
        "",
        "Old body.",
        "",
      ].join("\n"),
      "utf8"
    )

    executeStructuredBrainAction({
      type: "baseDoc.save",
      slug: "strategy",
      content: "# Strategy\n\nUpdated Q2 strategy body.",
      brainDir: root,
    })

    const updatedRaw = readFileSync(canonicalPath, "utf8")
    expect(updatedRaw).toContain("custom_field: keep-me")
    expect(updatedRaw).toContain("owner_team: revops")
    expect(updatedRaw).toContain("status: approved")
    expect(updatedRaw).toContain("by: openui-workspace")
    expect(updatedRaw).toContain("Updated Q2 strategy body.")
    expect(existsSync(join(root, "base"))).toBe(false)
  })

  it("appends JSONL records with retracts for approval.resolve and question.answer, and seeds workflow.complete from snapshot status", () => {
    const root = createLayout4Brain()
    tempDirs.push(root)
    mkdirSync(join(root, "workflows"), { recursive: true })

    writeFileSync(
      join(root, "configuration", "proposals", "prop-1.md"),
      "# Pilot discount rule\nApprove 100% pilot credit.\n"
    )
    writeFileSync(
      join(root, "workflows", "weekly-review.md"),
      "# Weekly pipeline review\n"
    )
    writeFileSync(
      join(root, "memories", "2026-12.jsonl"),
      [
        JSON.stringify({
          id: "q-local-99",
          at: "2026-12-14T10:00:00Z",
          context: "pipeline/nordic",
          kind: "question",
          content: "Does Nordic Freight need Frankfurt hosting?",
          by: "alex",
        }),
        JSON.stringify({
          id: "wf-init-done",
          at: "2026-12-14T11:00:00Z",
          context: "workflows",
          kind: "action",
          content: "Completed workflow step wf-weekly-review.",
          entities: ["wf-weekly-review"],
          tags: ["workflow-step", "done"],
        }),
      ].join("\n") + "\n"
    )

    const initial = loadBrainSnapshot({ brainDir: root })
    const propId = initial.approvals[0].id
    expect(initial.workflowSteps.find((s) => s.id === "wf-weekly-review")?.status).toBe("done")

    executeStructuredBrainAction({
      type: "approval.resolve",
      id: propId,
      decision: "approved",
      brainDir: root,
    })

    executeStructuredBrainAction({
      type: "question.answer",
      id: "q-local-99",
      answer: "Yes, Frankfurt EU residency is mandatory.",
      brainDir: root,
    })

    // First toggle of a step already "done" in the brain snapshot (no overlay entry yet) must reopen it to "due"
    const toggled = executeStructuredBrainAction({
      type: "workflow.complete",
      id: "wf-weekly-review",
      brainDir: root,
    })
    expect(
      toggled.snapshot.workflowSteps.find((s) => s.id === "wf-weekly-review")?.status
    ).toBe("due")

    const records = readAllJsonlRecords(root)
    const approvalRec = records.find(
      (r) =>
        Array.isArray(r.retracts) &&
        r.retracts.includes(propId) &&
        Array.isArray(r.tags) &&
        r.tags.includes("approval-handled")
    )
    expect(approvalRec).toBeDefined()
    expect(approvalRec?.retracts).toEqual([propId])

    const questionRec = records.find(
      (r) =>
        Array.isArray(r.retracts) &&
        r.retracts.includes("q-local-99") &&
        Array.isArray(r.tags) &&
        r.tags.includes("question-answer")
    )
    expect(questionRec).toBeDefined()
    expect(questionRec?.retracts).toEqual(["q-local-99"])
    expect(questionRec?.content).toBe("Yes, Frankfurt EU residency is mandatory.")

    const stateJson = JSON.parse(
      readFileSync(join(root, OPENUI_STATE_FILENAME), "utf8")
    ) as { approvals: Record<string, { decision: string }> }
    expect(stateJson.approvals[propId]?.decision).toBe("approved")

    const reloaded = loadBrainSnapshot({ brainDir: root })
    expect(reloaded.approvals.find((a) => a.id === propId)?.status).toBe("approved")
    expect(reloaded.counts.pendingApprovals).toBe(0)
    expect(reloaded.questions.find((q) => q.id === "q-local-99")).toBeUndefined()
  })

  it("serializes concurrent POST /api/brain/actions mutations without losing overlay or JSONL updates", async () => {
    const root = createLayout4Brain("gtm-openui-concurrent-")
    tempDirs.push(root)
    mkdirSync(join(root, "workflows"), { recursive: true })
    writeFileSync(join(root, "configuration", "proposals", "p1.md"), "# Proposal 1\n")
    writeFileSync(join(root, "configuration", "proposals", "p2.md"), "# Proposal 2\n")
    writeFileSync(join(root, "workflows", "step-a.md"), "# Step A\n")
    writeFileSync(join(root, "workflows", "step-b.md"), "# Step B\n")

    const makeReq = (body: Record<string, unknown>) =>
      postStructuredActions(
        new Request("http://127.0.0.1:3000/api/brain/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Host: "127.0.0.1:3000" },
          body: JSON.stringify({ ...body, brainDir: root }),
        })
      )

    const responses = await Promise.all([
      makeReq({ type: "approval.resolve", id: "prop-p1-md", decision: "approved" }),
      makeReq({ type: "approval.resolve", id: "prop-p2-md", decision: "deferred" }),
      makeReq({ type: "question.answer", id: "q-c1", answer: "Answer one" }),
      makeReq({ type: "question.answer", id: "q-c2", answer: "Answer two" }),
      makeReq({ type: "workflow.complete", id: "wf-step-a", completed: true }),
      makeReq({ type: "workflow.complete", id: "wf-step-b", completed: true }),
      makeReq({ type: "baseDoc.save", slug: "icp", content: "# ICP\n\nMid-market ops teams." }),
      makeReq({ type: "warmQueue.markSent", id: "wq-1", tone: "Warm", message: "Quick check-in" }),
    ])

    for (const res of responses) {
      expect(res.status).toBe(200)
    }

    const overlay = JSON.parse(readFileSync(join(root, OPENUI_STATE_FILENAME), "utf8")) as {
      approvals: Record<string, { decision: string }>
      questions: Record<string, { answer: string }>
      workflows: Record<string, { status: string }>
      baseDocs: Record<string, { content: string }>
      warmQueue: Record<string, { status: string }>
    }
    expect(overlay.approvals["prop-p1-md"]?.decision).toBe("approved")
    expect(overlay.approvals["prop-p2-md"]?.decision).toBe("deferred")
    expect(overlay.questions["q-c1"]?.answer).toBe("Answer one")
    expect(overlay.questions["q-c2"]?.answer).toBe("Answer two")
    expect(overlay.workflows["wf-step-a"]?.status).toBe("done")
    expect(overlay.workflows["wf-step-b"]?.status).toBe("done")
    expect(overlay.baseDocs.icp?.content).toContain("Mid-market ops teams.")
    expect(overlay.warmQueue["wq-1"]?.status).toBe("sent")

    const records = readAllJsonlRecords(root)
    expect(records.length).toBeGreaterThanOrEqual(7)
  })
})
