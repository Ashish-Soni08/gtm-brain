import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"

import { loadBrainSnapshot } from "@/lib/brain-adapter"
import {
  executeStructuredBrainAction,
  OPENUI_STATE_FILENAME,
  resetDemoOverlay,
  validateBaseDocSlug,
} from "@/lib/brain-actions"
import { resetDemoBrainState } from "@/lib/demo-brain"
import { streamBus, type StreamBusEvent } from "@/lib/stream-bus"

describe("structured brain actions persistence, path-traversal guard, and SSE broadcast", () => {
  const tempDirs: string[] = []

  afterEach(() => {
    resetDemoOverlay()
    resetDemoBrainState()
    streamBus.reset()
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (dir) rmSync(dir, { recursive: true, force: true })
    }
  })

  it("resolves approvals, answers questions, saves base docs, marks follow-ups sent, and resets demo overlay", () => {
    const events: StreamBusEvent[] = []
    const unsub = streamBus.subscribe((ev) => events.push(ev))

    const initial = loadBrainSnapshot({ forceDemo: true })
    const approvalId = initial.approvals[0].id
    const secondApprovalId = initial.approvals[1].id
    const questionId = initial.questions[0].id
    const warmId = initial.warmQueue[0].id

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

    expect(events.filter((e) => e.event === "brain_updated").length).toBe(6)
    unsub()
  })

  it("rejects path-traversal and unknown slugs on baseDoc.save", () => {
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
      expect(() => validateBaseDocSlug(slug)).toThrow()
      expect(() =>
        executeStructuredBrainAction({
          type: "baseDoc.save",
          slug,
          content: "# Bad",
        })
      ).toThrow()
    }
    expect(validateBaseDocSlug("strategy")).toBe("strategy")
  })

  it("atomically writes .openui-state.json and base/<slug>.md in local brain mode", () => {
    const root = mkdtempSync(join(tmpdir(), "gtm-openui-actions-"))
    tempDirs.push(root)

    mkdirSync(join(root, "configuration", "about-us"), { recursive: true })
    mkdirSync(join(root, "configuration", "proposals"), { recursive: true })
    mkdirSync(join(root, "memories"), { recursive: true })

    writeFileSync(
      join(root, "configuration", "settings.yaml"),
      "company: Dual Surface Co\none_liner: Testing local writes\nowner: Alex\n"
    )
    writeFileSync(
      join(root, "configuration", "proposals", "prop-1.md"),
      "# Pilot discount rule\nApprove 100% pilot credit.\n"
    )

    const initial = loadBrainSnapshot({ brainDir: root })
    const propId = initial.approvals[0].id

    executeStructuredBrainAction({
      type: "approval.resolve",
      id: propId,
      decision: "approved",
      brainDir: root,
    })

    executeStructuredBrainAction({
      type: "baseDoc.save",
      slug: "strategy",
      content: "# Strategy\n\nWin mid-market ops in Q1.",
      brainDir: root,
    })

    const stateJson = JSON.parse(
      readFileSync(join(root, OPENUI_STATE_FILENAME), "utf8")
    ) as { approvals: Record<string, { decision: string }>; baseDocs: Record<string, { content: string }> }

    expect(stateJson.approvals[propId]?.decision).toBe("approved")
    expect(stateJson.baseDocs.strategy?.content).toContain("Win mid-market ops in Q1.")

    const baseMd = readFileSync(join(root, "base", "strategy.md"), "utf8")
    expect(baseMd).toContain("Win mid-market ops in Q1.")

    const reloaded = loadBrainSnapshot({ brainDir: root })
    expect(reloaded.approvals.find((a) => a.id === propId)?.status).toBe("approved")
    expect(reloaded.baseDocs.find((d) => d.slug === "strategy")?.content).toContain(
      "Win mid-market ops in Q1."
    )
  })
})
