import { generateSystemPrompt } from "@openuidev/lang-core"
import { promptOptions as intelligentPromptOptions } from "@openuidev/intelligent-ui-library"

import { getGeneratedLibrarySpec } from "./openui-validator"
import type { BrainSnapshot } from "./types"

export type LiveProviderName = "openui-gateway" | "nebius" | "openai"

export interface LiveProviderConfig {
  name: LiveProviderName
  apiKey: string
  baseUrl: string
  model: string
  useCloudPrompt: boolean
}

export interface PublicLiveProviderInfo {
  configured: boolean
  name: LiveProviderName | null
  model: string | null
}

export const DEFAULT_THESYS_BASE_URL = "https://api.thesys.dev/v1"
export const DEFAULT_THESYS_MODEL = "openai/gpt-5"

export const DEFAULT_NEBIUS_BASE_URL = "https://api.tokenfactory.nebius.com/v1"
export const DEFAULT_NEBIUS_MODEL = "deepseek-ai/DeepSeek-V4.1-Flash-1017"

export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1"
export const DEFAULT_OPENAI_MODEL = "gpt-4.1"

const DEFAULT_ORDER: LiveProviderName[] = ["openui-gateway", "nebius", "openai"]

function normalizeProviderToken(raw: string): LiveProviderName | null {
  const token = raw.trim().toLowerCase()
  if (token === "openui-gateway" || token === "thesys" || token === "gateway") {
    return "openui-gateway"
  }
  if (token === "nebius" || token === "nebius-token-factory") {
    return "nebius"
  }
  if (token === "openai") {
    return "openai"
  }
  return null
}

export type ProviderEnv = Record<string, string | undefined>

function getProviderOrder(env: ProviderEnv): LiveProviderName[] {
  const raw = (env.PROVIDER_PRIORITY || "").trim()
  if (!raw) return DEFAULT_ORDER
  const parsed = raw
    .split(",")
    .map(normalizeProviderToken)
    .filter((item): item is LiveProviderName => item !== null)
  return Array.from(new Set([...parsed, ...DEFAULT_ORDER]))
}

function buildConfigForProvider(
  name: LiveProviderName,
  env: ProviderEnv
): LiveProviderConfig | null {
  if (name === "openui-gateway" && env.THESYS_API_KEY?.trim()) {
    return {
      name: "openui-gateway",
      apiKey: env.THESYS_API_KEY.trim(),
      baseUrl: (env.THESYS_BASE_URL?.trim() || DEFAULT_THESYS_BASE_URL).replace(/\/$/, ""),
      model: env.THESYS_MODEL?.trim() || DEFAULT_THESYS_MODEL,
      useCloudPrompt: true,
    }
  }
  if (name === "nebius" && env.NEBIUS_API_KEY?.trim()) {
    return {
      name: "nebius",
      apiKey: env.NEBIUS_API_KEY.trim(),
      baseUrl: (env.NEBIUS_BASE_URL?.trim() || DEFAULT_NEBIUS_BASE_URL).replace(/\/$/, ""),
      model: env.NEBIUS_MODEL?.trim() || DEFAULT_NEBIUS_MODEL,
      useCloudPrompt: false,
    }
  }
  if (name === "openai" && env.OPENAI_API_KEY?.trim()) {
    return {
      name: "openai",
      apiKey: env.OPENAI_API_KEY.trim(),
      baseUrl: (env.OPENAI_BASE_URL?.trim() || DEFAULT_OPENAI_BASE_URL).replace(/\/$/, ""),
      model: env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL,
      useCloudPrompt: false,
    }
  }
  return null
}

export function resolveLiveProvider(
  env: ProviderEnv = process.env
): LiveProviderConfig | null {
  for (const name of getProviderOrder(env)) {
    const config = buildConfigForProvider(name, env)
    if (config) return config
  }
  return null
}

export function getPublicLiveProviderInfo(
  env: ProviderEnv = process.env
): PublicLiveProviderInfo {
  const provider = resolveLiveProvider(env)
  if (!provider) {
    return { configured: false, name: null, model: null }
  }
  return {
    configured: true,
    name: provider.name,
    model: provider.model,
  }
}

const GTM_ADDITIONAL_RULES = [
  "Always output valid openui-lang starting with statements ending in `root = Col([...])`. Do not wrap output in markdown fences.",
  "Use WaitingOnMeBoard, AccountBriefStudio, DealHealthCockpit, BaseDocWorkshop, or WarmNetworkQueue when the user asks for those workflows, passing real data from the BrainSnapshot JSON below.",
  "For ad-hoc analytical GTM questions, compose Col, Row, Card, Title, Text, Caption, Badge, Chart, Table, Quote, and List from the BrainSnapshot JSON.",
]

export function buildLiveSystemPrompt(
  snapshot: BrainSnapshot,
  providerName: LiveProviderName
): string {
  const spec = getGeneratedLibrarySpec()
  const additionalRules = [
    ...(intelligentPromptOptions.additionalRules ?? []),
    ...GTM_ADDITIONAL_RULES,
  ]
  const snapshotContext = `## Live GTM Brain Snapshot (JSON)\n${JSON.stringify(snapshot)}`

  if (providerName === "openui-gateway") {
    return generateSystemPrompt({
      cloud: true,
      library: spec,
      promptOptions: {
        examples: intelligentPromptOptions.examples,
        additionalRules,
      },
      instructions: snapshotContext,
    })
  }

  const basePrompt = generateSystemPrompt({
    library: spec,
    promptOptions: {
      ...intelligentPromptOptions,
      additionalRules,
    },
  })

  return `${basePrompt}\n\n${snapshotContext}`
}

export function sanitizeProviderError(error: unknown, maxLength = 200): string {
  const raw = error instanceof Error ? error.message : String(error ?? "Unknown provider error")
  const cleaned = raw
    .replace(/Bearer\s+[A-Za-z0-9._\-/+]+=*/gi, "Bearer [redacted]")
    .replace(/Authorization\s*:\s*[^\s,;]+/gi, "Authorization: [redacted]")
    .replace(/([?&](?:api[_-]?key|key|access_token|token)=)[^&\s"'`]+/gi, "$1[redacted]")
    .replace(/\b((?:api[_-]?key|access_token)\s*[=:]\s*)[^\s,;'"`]+/gi, "$1[redacted]")
    .replace(/\b(?:sk-proj|sk|th|nebius|key)[-_][A-Za-z0-9._\-]{8,}/gi, "[redacted-key]")
    .replace(
      /\b(?=[A-Za-z0-9_+/=-]*[A-Za-z])(?=[A-Za-z0-9_+/=-]*[0-9])[A-Za-z0-9_+/=-]{28,}\b/g,
      "[redacted-token]"
    )
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()

  if (!cleaned) return "Live provider request failed."
  if (cleaned.length <= maxLength) return cleaned
  return `${cleaned.slice(0, maxLength - 3)}...`
}
