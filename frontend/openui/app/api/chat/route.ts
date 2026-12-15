import { generateSystemPrompt } from "@openuidev/lang-core"
import { promptOptions as intelligentPromptOptions } from "@openuidev/intelligent-ui-library"

import { loadBrainSnapshot } from "@/lib/brain-adapter"
import {
  buildProgramForStudio,
  detectStudioFromPrompt,
} from "@/lib/openui-programs"
import {
  getGeneratedLibrarySpec,
  validateWithSingleRetry,
} from "@/lib/openui-validator"
import type { BrainSnapshot, WorkspaceStudioId } from "@/lib/types"

interface LiveProviderConfig {
  name: "openui-gateway" | "nebius" | "openai"
  apiKey: string
  baseUrl: string
  model: string
}

function resolveLiveProvider(): LiveProviderConfig | null {
  if (process.env.THESYS_API_KEY) {
    return {
      name: "openui-gateway",
      apiKey: process.env.THESYS_API_KEY,
      baseUrl: (process.env.THESYS_BASE_URL || "https://api.thesys.dev/v1/embed").replace(/\/$/, ""),
      model: process.env.THESYS_MODEL || "c1/anthropic/claude-sonnet-4/v-20250815",
    }
  }
  if (process.env.NEBIUS_API_KEY) {
    return {
      name: "nebius",
      apiKey: process.env.NEBIUS_API_KEY,
      baseUrl: (process.env.NEBIUS_BASE_URL || "https://api.studio.nebius.com/v1").replace(/\/$/, ""),
      model: process.env.NEBIUS_MODEL || "Qwen/Qwen3-235B-A22B-Instruct-2507",
    }
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      name: "openai",
      apiKey: process.env.OPENAI_API_KEY,
      baseUrl: (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, ""),
      model: process.env.OPENAI_MODEL || "gpt-4.1",
    }
  }
  return null
}

function buildLiveSystemPrompt(snapshot: BrainSnapshot): string {
  const spec = getGeneratedLibrarySpec()
  const basePrompt = generateSystemPrompt({
    library: spec,
    promptOptions: {
      ...intelligentPromptOptions,
      additionalRules: [
        ...(intelligentPromptOptions.additionalRules ?? []),
        "Always output valid openui-lang starting with statements ending in `root = Col([...])`. Do not wrap output in markdown fences.",
        "Use WaitingOnMeBoard, AccountBriefStudio, DealHealthCockpit, BaseDocWorkshop, or WarmNetworkQueue when the user asks for those workflows, passing real data from the BrainSnapshot JSON below.",
        "For ad-hoc analytical GTM questions, compose Col, Row, Card, Title, Text, Caption, Badge, Chart, Table, Quote, and List from the BrainSnapshot JSON.",
      ],
    },
  })

  return `${basePrompt}\n\n## Live GTM Brain Snapshot (JSON)\n${JSON.stringify(snapshot)}`
}

async function callOpenAICompatible(
  provider: LiveProviderConfig,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>
): Promise<string> {
  const response = await fetch(`${provider.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${provider.apiKey}`,
    },
    body: JSON.stringify({
      model: provider.model,
      temperature: 0.1,
      messages,
    }),
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => "")
    throw new Error(`Provider ${provider.name} HTTP ${response.status}: ${errText.slice(0, 200)}`)
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  return data.choices?.[0]?.message?.content ?? ""
}

function streamOpenUIText(
  code: string,
  meta: {
    studio: WorkspaceStudioId
    provider: string
    retried: boolean
    usedFallback: boolean
  }
): Response {
  const encoder = new TextEncoder()
  const lines = code.split("\n")

  const stream = new ReadableStream({
    async start(controller) {
      for (let i = 0; i < lines.length; i += 1) {
        const chunk = i === lines.length - 1 ? lines[i] : `${lines[i]}\n`
        controller.enqueue(encoder.encode(chunk))
        if (lines.length > 1) {
          await new Promise((r) => setTimeout(r, 12))
        }
      }
      controller.close()
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-GTM-Studio": meta.studio,
      "X-GTM-Provider": meta.provider,
      "X-GTM-Retried": String(meta.retried),
      "X-GTM-Fallback": String(meta.usedFallback),
    },
  })
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    prompt?: string
    studio?: WorkspaceStudioId
    accountId?: string
    docSlug?: "strategy" | "icp" | "market" | "voice" | "offer"
    brainDir?: string | null
    mode?: "demo" | "local"
    preferDemoStream?: boolean
  }

  const snapshot = loadBrainSnapshot({
    brainDir: body.brainDir ?? null,
    forceDemo: body.mode === "demo",
  })

  const prompt = (body.prompt ?? "").trim()
  const inferred = body.studio
    ? {
        studio: body.studio,
        accountId: body.accountId,
        docSlug: body.docSlug,
      }
    : detectStudioFromPrompt(prompt, snapshot)

  const deterministicProgram = buildProgramForStudio(inferred.studio, snapshot, {
    prompt,
    accountId: body.accountId ?? inferred.accountId,
    riskFilter: "riskFilter" in inferred ? inferred.riskFilter : undefined,
    docSlug: body.docSlug ?? ("docSlug" in inferred ? inferred.docSlug : undefined),
    tone: "tone" in inferred ? inferred.tone : undefined,
  })

  const provider = body.preferDemoStream ? null : resolveLiveProvider()
  if (!provider || !prompt) {
    return streamOpenUIText(deterministicProgram, {
      studio: inferred.studio,
      provider: "demo",
      retried: false,
      usedFallback: false,
    })
  }

  try {
    const systemPrompt = buildLiveSystemPrompt(snapshot)
    const initialCode = await callOpenAICompatible(provider, [
      { role: "system", content: systemPrompt },
      { role: "user", content: prompt },
    ])

    const validated = await validateWithSingleRetry({
      initialCode,
      fallbackCode: deterministicProgram,
      retry: async (errors, badCode) =>
        callOpenAICompatible(provider, [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
          { role: "assistant", content: badCode },
          {
            role: "user",
            content: `Your openui-lang had validation errors:\n- ${errors.join("\n- ")}\nReturn ONLY the corrected valid openui-lang program starting with statements ending in root = Col([...]).`,
          },
        ]),
    })

    return streamOpenUIText(validated.code, {
      studio: inferred.studio,
      provider: provider.name,
      retried: validated.retried,
      usedFallback: validated.usedFallback,
    })
  } catch {
    return streamOpenUIText(deterministicProgram, {
      studio: inferred.studio,
      provider: `${provider.name}-fallback`,
      retried: false,
      usedFallback: true,
    })
  }
}
