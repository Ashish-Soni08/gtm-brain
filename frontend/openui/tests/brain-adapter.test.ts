import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"

import {
  applyBrainAction,
  detectBrainLayout,
  loadBrainSnapshot,
} from "@/lib/brain-adapter"
import { applyDemoAction, getDemoBrainState, resetDemoBrainState } from "@/lib/demo-brain"

describe("Demo Brain mutations and Local Brain disk adapter", () => {
  const tempDirs: string[] = []

  afterEach(() => {
    resetDemoBrainState()
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (dir) rmSync(dir, { recursive: true, force: true })
    }
  })

  it("applies Demo Brain mutations and updates counts accurately", () => {
    const before = getDemoBrainState()
    const approvalId = before.approvals[0].id
    const questionId = before.questions[0].id
    const warmId = before.warmQueue[0].id

    const afterApprove = applyDemoAction({ type: "approve_memory", id: approvalId })
    expect(afterApprove.snapshot.counts.pendingApprovals).toBe(
      before.counts.pendingApprovals - 1
    )

    const afterAnswer = applyDemoAction({
      type: "answer_question",
      id: questionId,
      answer: "Henrik confirmed March 2 is acceptable once InfoSec signs off.",
    })
    expect(afterAnswer.snapshot.counts.openQuestions).toBe(before.counts.openQuestions - 1)
    expect(
      afterAnswer.snapshot.questions.find((q) => q.id === questionId)?.status
    ).toBe("answered")

    const afterDoc = applyDemoAction({
      type: "save_base_doc",
      slug: "offer",
      content: "# Offer\n\nUpdated Q4 commercial policy.",
    })
    expect(
      afterDoc.snapshot.baseDocs.find((d) => d.slug === "offer")?.content
    ).toContain("Updated Q4 commercial policy.")

    const afterWarm = applyDemoAction({
      type: "mark_followup_sent",
      id: warmId,
      tone: "Direct",
      message: "Sent direct follow-up.",
    })
    expect(afterWarm.snapshot.counts.dueFollowUps).toBe(before.counts.dueFollowUps - 1)
  })

  it("reads a real Layout 4 GTM Brain on disk and persists append-only JSONL + doc updates", () => {
    const root = mkdtempSync(join(tmpdir(), "gtm-brain-openui-test-"))
    tempDirs.push(root)

    mkdirSync(join(root, "configuration", "about-us"), { recursive: true })
    mkdirSync(join(root, "configuration", "proposals"), { recursive: true })
    mkdirSync(join(root, "memories"), { recursive: true })
    mkdirSync(join(root, "entities", "organizations"), { recursive: true })

    writeFileSync(
      join(root, "configuration", "settings.yaml"),
      "company: Acme Cloud\none_liner: Telemetry for ops teams\nowner: Alex Rivera\n"
    )
    writeFileSync(
      join(root, "configuration", "about-us", "strategy.md"),
      "---\nkind: document\ntitle: Strategy\napplies_to: [planning]\nstatus: approved\nupdated: 2026-12-10\n---\n# Strategy\n\nFocus on mid-market EU.\n"
    )
    writeFileSync(
      join(root, "configuration", "proposals", "pricing-change.md"),
      "# Update pilot fee credit rule\nCredit 100% of pilot fees toward Year 1.\n"
    )
    writeFileSync(
      join(root, "memories", "2026-12.jsonl"),
      `${JSON.stringify({
        id: "q-local-1",
        at: "2026-12-14T10:00:00Z",
        context: "pipeline/nordic",
        kind: "question",
        content: "Does Nordic Freight need Frankfurt hosting?",
        by: "alex",
      })}\n`
    )

    expect(detectBrainLayout(root)).toBe(4)

    const loaded = loadBrainSnapshot({ brainDir: root })
    expect(loaded.mode).toBe("local")
    expect(loaded.company).toBe("Acme Cloud")
    expect(loaded.questions).toHaveLength(1)
    expect(loaded.approvals).toHaveLength(1)

    const answered = applyBrainAction({
      type: "answer_question",
      id: "q-local-1",
      answer: "Yes, Frankfurt EU residency is mandatory.",
      brainDir: root,
    })
    expect(answered.snapshot.questions).toHaveLength(0)

    const savedDoc = applyBrainAction({
      type: "save_base_doc",
      slug: "strategy",
      content: "# Strategy\n\nFocus on EU mid-market and DACH manufacturing.",
      brainDir: root,
    })
    expect(
      savedDoc.snapshot.baseDocs.find((d) => d.slug === "strategy")?.content
    ).toContain("DACH manufacturing")

    const writtenStrategy = readFileSync(
      join(root, "configuration", "about-us", "strategy.md"),
      "utf8"
    )
    expect(writtenStrategy).toContain("kind: document")
    expect(writtenStrategy).toContain("DACH manufacturing")
  })
})
