import { describe, expect, it } from "vitest"

import { getDemoBrainState } from "@/lib/demo-brain"
import {
  buildAdHocIntelligentProgram,
  buildProgramForStudio,
  detectStudioFromPrompt,
} from "@/lib/openui-programs"
import {
  validateOpenUIProgram,
  validateWithSingleRetry,
} from "@/lib/openui-validator"

describe("OpenUI spec validation and retry", () => {
  const snapshot = getDemoBrainState()

  it("validates all 5 GTM studio programs against generated spec.json", () => {
    const studios = [
      "waiting-on-me",
      "account-brief",
      "deal-health",
      "base-docs",
      "warm-network",
    ] as const

    for (const studio of studios) {
      const code = buildProgramForStudio(studio, snapshot)
      const result = validateOpenUIProgram(code)
      expect(result.valid, `${studio} failed: ${result.errors.join("; ")}`).toBe(true)
      expect(result.rootComponent).toBe("Col")
    }
  })

  it("validates ad-hoc Intelligent UI programs (charts, tables, quotes)", () => {
    const econCode = buildAdHocIntelligentProgram(
      "Compare Q4 pipeline vs CAC payback",
      snapshot
    )
    const econResult = validateOpenUIProgram(econCode)
    expect(econResult.valid, econResult.errors.join("; ")).toBe(true)

    const objCode = buildAdHocIntelligentProgram(
      "Summarize customer objections from recent calls",
      snapshot
    )
    const objResult = validateOpenUIProgram(objCode)
    expect(objResult.valid, objResult.errors.join("; ")).toBe(true)
  })

  it("retries once with parser errors and accepts corrected OpenUI Lang", async () => {
    const validProgram = buildProgramForStudio("waiting-on-me", snapshot)
    let retryCalls = 0
    let seenErrors: string[] = []

    const outcome = await validateWithSingleRetry({
      initialCode: 'root = NonExistentStudio("broken")',
      fallbackCode: validProgram,
      retry: async (errors) => {
        retryCalls += 1
        seenErrors = errors
        return validProgram
      },
    })

    expect(retryCalls).toBe(1)
    expect(seenErrors.length).toBeGreaterThan(0)
    expect(outcome.retried).toBe(true)
    expect(outcome.usedFallback).toBe(false)
    expect(outcome.code).toBe(validProgram)
  })

  it("falls back cleanly when both initial and retry outputs are invalid", async () => {
    const fallback = buildProgramForStudio("deal-health", snapshot)
    const outcome = await validateWithSingleRetry({
      initialCode: "not valid openui",
      fallbackCode: fallback,
      retry: async () => "still invalid openui",
    })

    expect(outcome.retried).toBe(true)
    expect(outcome.usedFallback).toBe(true)
    expect(outcome.code).toBe(fallback)
  })

  it("routes natural-language prompts to the right studio or ad-hoc UI", () => {
    expect(detectStudioFromPrompt("what is waiting on me?", snapshot).studio).toBe(
      "waiting-on-me"
    )
    expect(detectStudioFromPrompt("brief me on Acme Retail", snapshot)).toMatchObject({
      studio: "account-brief",
      accountId: "acme-retail",
    })
    expect(detectStudioFromPrompt("review Q4 deal health", snapshot).studio).toBe(
      "deal-health"
    )
    expect(detectStudioFromPrompt("edit offer.md base doc", snapshot)).toMatchObject({
      studio: "base-docs",
      docSlug: "offer",
    })
    expect(
      detectStudioFromPrompt("prepare warm-network follow-ups", snapshot).studio
    ).toBe("warm-network")
    expect(
      detectStudioFromPrompt("Compare Q4 pipeline vs CAC payback", snapshot).studio
    ).toBe("custom")
  })

  it("enforces deterministic studio precedence and word-boundary matching in detectStudioFromPrompt", () => {
    // Waiting on me takes precedence over account/deal keywords
    expect(
      detectStudioFromPrompt("What is waiting on me for the Acme deal?", snapshot)
    ).toEqual({ studio: "waiting-on-me" })

    // Word boundary prevents "slideshow" from matching "show"
    expect(
      detectStudioFromPrompt("Build a slideshow comparing Acme metrics", snapshot).studio
    ).toBe("custom")
    expect(detectStudioFromPrompt("show Acme", snapshot)).toMatchObject({
      studio: "account-brief",
      accountId: "acme-retail",
    })

    // Deal health risk filter extraction
    expect(detectStudioFromPrompt("Show high risk stalled deals", snapshot)).toEqual({
      studio: "deal-health",
      riskFilter: "high",
    })
    expect(detectStudioFromPrompt("Review medium risk pipeline risk", snapshot)).toEqual({
      studio: "deal-health",
      riskFilter: "medium",
    })

    // Base docs slug extraction
    expect(detectStudioFromPrompt("edit icp.md", snapshot)).toEqual({
      studio: "base-docs",
      docSlug: "icp",
    })
    expect(detectStudioFromPrompt("review our strategy base doc", snapshot)).toEqual({
      studio: "base-docs",
      docSlug: "strategy",
    })

    // Warm network tone extraction without self-colliding on "warm network"
    expect(detectStudioFromPrompt("prepare warm network follow-ups", snapshot)).toEqual({
      studio: "warm-network",
      tone: "Concise",
    })
    expect(
      detectStudioFromPrompt("write a direct follow up to reconnect", snapshot)
    ).toEqual({
      studio: "warm-network",
      tone: "Direct",
    })
    expect(detectStudioFromPrompt("draft a warm follow-up note", snapshot)).toEqual({
      studio: "warm-network",
      tone: "Warm",
    })
  })
})
