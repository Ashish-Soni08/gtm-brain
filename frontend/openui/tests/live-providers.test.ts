import { describe, expect, it } from "vitest"

import { getDemoBrainState } from "@/lib/demo-brain"
import {
  buildLiveSystemPrompt,
  DEFAULT_NEBIUS_BASE_URL,
  DEFAULT_NEBIUS_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_THESYS_BASE_URL,
  DEFAULT_THESYS_MODEL,
  getPublicLiveProviderInfo,
  resolveLiveProvider,
  sanitizeProviderError,
} from "@/lib/live-providers"

describe("live provider defaults, cloud prompt mode, and error sanitization", () => {
  const snapshot = getDemoBrainState()

  it("uses verified OpenUI Gateway defaults (https://api.thesys.dev/v1, openai/gpt-5, cloud: true)", () => {
    const provider = resolveLiveProvider({
      THESYS_API_KEY: "th-test-secret-key",
    })

    expect(provider).toEqual({
      name: "openui-gateway",
      apiKey: "th-test-secret-key",
      baseUrl: DEFAULT_THESYS_BASE_URL,
      model: DEFAULT_THESYS_MODEL,
      useCloudPrompt: true,
    })
    expect(provider?.baseUrl).toBe("https://api.thesys.dev/v1")
    expect(provider?.model).toBe("openai/gpt-5")

    const prompt = buildLiveSystemPrompt(snapshot, "openui-gateway")
    expect(prompt.startsWith("]]>openui:config\n")).toBe(true)
    expect(prompt).toContain("Northstar Telemetry")
  })

  it("uses verified Nebius Token Factory defaults without cloud: true wrapper", () => {
    const provider = resolveLiveProvider({
      NEBIUS_API_KEY: "nebius-test-secret",
    })

    expect(provider).toEqual({
      name: "nebius",
      apiKey: "nebius-test-secret",
      baseUrl: DEFAULT_NEBIUS_BASE_URL,
      model: DEFAULT_NEBIUS_MODEL,
      useCloudPrompt: false,
    })
    expect(provider?.baseUrl).toBe("https://api.tokenfactory.nebius.com/v1")
    expect(provider?.model).toBe("deepseek-ai/DeepSeek-V4.1-Flash-1017")

    const prompt = buildLiveSystemPrompt(snapshot, "nebius")
    expect(prompt.startsWith("]]>openui:config\n")).toBe(false)
    expect(prompt).toContain("WaitingOnMeBoard")
    expect(prompt).toContain("Northstar Telemetry")
  })

  it("supports OpenAI defaults and PROVIDER_PRIORITY ordering", () => {
    const openaiOnly = resolveLiveProvider({
      OPENAI_API_KEY: "sk-test-secret",
    })
    expect(openaiOnly).toMatchObject({
      name: "openai",
      baseUrl: DEFAULT_OPENAI_BASE_URL,
      model: DEFAULT_OPENAI_MODEL,
      useCloudPrompt: false,
    })

    const prioritized = resolveLiveProvider({
      THESYS_API_KEY: "th-key",
      NEBIUS_API_KEY: "nb-key",
      OPENAI_API_KEY: "sk-key",
      PROVIDER_PRIORITY: "nebius,openai,openui-gateway",
    })
    expect(prioritized?.name).toBe("nebius")

    const pub = getPublicLiveProviderInfo({
      THESYS_API_KEY: "th-secret-do-not-expose",
    })
    expect(pub).toEqual({
      configured: true,
      name: "openui-gateway",
      model: "openai/gpt-5",
    })
    expect(JSON.stringify(pub)).not.toContain("th-secret-do-not-expose")

    expect(getPublicLiveProviderInfo({})).toEqual({
      configured: false,
      name: null,
      model: null,
    })
  })

  it("sanitizes provider errors by stripping secrets and capping header length at 200 chars", () => {
    const leaky = new Error(
      "HTTP 401 Unauthorized for Bearer sk-proj-supersecret1234567890\nwith key th_live_abcdef1234567890 and extra details " +
        "x".repeat(260)
    )
    const clean = sanitizeProviderError(leaky, 200)
    expect(clean.length).toBeLessThanOrEqual(200)
    expect(clean).not.toContain("sk-proj-supersecret1234567890")
    expect(clean).not.toContain("th_live_abcdef1234567890")
    expect(clean).not.toContain("\n")
    expect(clean).toContain("HTTP 401 Unauthorized")

    const urlLeaky = new Error(
      "Request failed for https://api.example.com/v1/chat?api_key=superSecret999&key=otherKey42 with sk-proj-abc1234567890xyz and token AbCdEf1234567890GhIjKlMnOpQrStUvWxYz"
    )
    const cleanUrl = sanitizeProviderError(urlLeaky, 200)
    expect(cleanUrl).not.toContain("superSecret999")
    expect(cleanUrl).not.toContain("otherKey42")
    expect(cleanUrl).not.toContain("sk-proj-abc1234567890xyz")
    expect(cleanUrl).not.toContain("AbCdEf1234567890GhIjKlMnOpQrStUvWxYz")
    expect(cleanUrl).toContain("api_key=[redacted]")
  })

  it("delegates detectLlmProvider to resolveLiveProvider as the single source of truth", async () => {
    const { detectLlmProvider } = await import("@/lib/demo-brain")
    expect(detectLlmProvider({})).toBe("demo")
    expect(
      detectLlmProvider({
        THESYS_API_KEY: "th-key",
        NEBIUS_API_KEY: "nb-key",
        PROVIDER_PRIORITY: "nebius-token-factory,gateway",
      })
    ).toBe("nebius")
  })
})
