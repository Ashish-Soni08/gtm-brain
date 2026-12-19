import { NextResponse } from "next/server"
import { loadBrainSnapshot, resolveValidatedBrainDir } from "@/lib/brain-adapter"
import { ValidationError } from "@/lib/errors"
import {
  buildLiveSystemPrompt,
  resolveLiveProvider,
  sanitizeProviderError,
  type LiveProviderConfig,
} from "@/lib/live-providers"
import {
  buildProgramForStudio,
  detectStudioFromPrompt,
} from "@/lib/openui-programs"
import { validateWithSingleRetry } from "@/lib/openui-validator"
import { guardApiRequest } from "@/lib/request-guard"
import { resolveStreamChannel, streamBus } from "@/lib/stream-bus"
import type { BaseDocSlug, WorkspaceStudioId } from "@/lib/types"

const LLM_FETCH_TIMEOUT_MS = 60_000

async function callOpenAICompatible(
  provider: LiveProviderConfig,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  requestSignal?: AbortSignal
): Promise<string> {
  const timeoutSignal = AbortSignal.timeout(LLM_FETCH_TIMEOUT_MS)
  const signal =
    requestSignal && typeof AbortSignal.any === "function"
      ? AbortSignal.any([requestSignal, timeoutSignal])
      : timeoutSignal

  let response: Response
  try {
    response = await fetch(`${provider.baseUrl}/chat/completions`, {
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
      signal,
    })
  } catch (err) {
    if (timeoutSignal.aborted) {
      throw new Error(`Provider ${provider.name} request timed out after 60s.`)
    }
    throw err
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "")
    throw new Error(`Provider ${provider.name} HTTP ${response.status}: ${errText.slice(0, 240)}`)
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  return data.choices?.[0]?.message?.content ?? ""
}

function streamOpenUIText(
  code: string,
  meta: {
    prompt: string
    studio: WorkspaceStudioId
    provider: string
    model?: string | null
    retried: boolean
    usedFallback: boolean
    error?: string | null
    channel: string
    signal?: AbortSignal
  }
): Response {
  const encoder = new TextEncoder()
  const lines = code.split("\n")
  const streamId = `stream-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  const startedAt = new Date().toISOString()
  let cancelled = false

  const stream = new ReadableStream({
    start(controller) {
      streamBus.emitStart(
        {
          id: streamId,
          prompt: meta.prompt,
          studio: meta.studio,
          provider: meta.provider,
          model: meta.model ?? null,
          timestamp: startedAt,
        },
        meta.channel
      )

      let totalBytes = 0
      try {
        for (let i = 0; i < lines.length; i += 1) {
          if (cancelled || meta.signal?.aborted) {
            break
          }
          const chunk = i === lines.length - 1 ? lines[i] : `${lines[i]}\n`
          const bytes = encoder.encode(chunk)
          totalBytes += bytes.byteLength
          streamBus.emitChunk({ id: streamId, chunk }, meta.channel)
          try {
            controller.enqueue(bytes)
          } catch {
            cancelled = true
            break
          }
        }
      } finally {
        streamBus.emitDone(
          {
            id: streamId,
            studio: meta.studio,
            provider: meta.provider,
            model: meta.model ?? null,
            retried: meta.retried,
            usedFallback: meta.usedFallback,
            totalBytes,
            timestamp: new Date().toISOString(),
          },
          meta.channel
        )
        try {
          controller.close()
        } catch {
          // Stream may already be closed or cancelled
        }
      }
    },

    cancel() {
      cancelled = true
    },
  })

  const headers: Record<string, string> = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "X-GTM-Stream-Id": streamId,
    "X-GTM-Studio": meta.studio,
    "X-GTM-Provider": meta.provider,
    "X-GTM-Retried": String(meta.retried),
    "X-GTM-Fallback": String(meta.usedFallback),
  }
  if (meta.model) {
    headers["X-GTM-Model"] = meta.model
  }
  if (meta.error) {
    headers["X-GTM-Error"] = sanitizeProviderError(meta.error, 200)
  }

  return new Response(stream, { headers })
}

export async function POST(request: Request) {
  const denied = guardApiRequest(request)
  if (denied) return denied

  const body = (await request.json().catch(() => ({}))) as {
    prompt?: string
    studio?: WorkspaceStudioId
    accountId?: string
    docSlug?: BaseDocSlug
    brainDir?: string | null
    mode?: "demo" | "local"
    preferDemoStream?: boolean
  }

  let validatedDir: string | null = null
  try {
    validatedDir =
      body.mode === "demo" ? null : resolveValidatedBrainDir(body.brainDir ?? null)
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 })
    }
    throw error
  }

  const snapshot = loadBrainSnapshot({
    brainDir: validatedDir,
    forceDemo: body.mode === "demo",
  })
  const channel = resolveStreamChannel(snapshot.brainDir)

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
      prompt: prompt || inferred.studio,
      studio: inferred.studio,
      provider: "demo",
      retried: false,
      usedFallback: false,
      channel,
      signal: request.signal,
    })
  }

  try {
    const systemPrompt = buildLiveSystemPrompt(snapshot, provider.name)
    const initialCode = await callOpenAICompatible(
      provider,
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: prompt },
      ],
      request.signal
    )

    const validated = await validateWithSingleRetry({
      initialCode,
      fallbackCode: deterministicProgram,
      retry: async (errors, badCode) =>
        callOpenAICompatible(
          provider,
          [
            { role: "system", content: systemPrompt },
            { role: "user", content: prompt },
            { role: "assistant", content: badCode },
            {
              role: "user",
              content: `Your openui-lang had validation errors:\n- ${errors.join("\n- ")}\nReturn ONLY the corrected valid openui-lang program starting with statements ending in root = Col([...]).`,
            },
          ],
          request.signal
        ),
    })

    return streamOpenUIText(validated.code, {
      prompt,
      studio: inferred.studio,
      provider: validated.usedFallback ? `${provider.name}-fallback` : provider.name,
      model: provider.model,
      retried: validated.retried,
      usedFallback: validated.usedFallback,
      error: validated.usedFallback
        ? `Validation fallback (${provider.name}): ${validated.errors[0] ?? "Invalid OpenUI Lang output"}`
        : null,
      channel,
      signal: request.signal,
    })
  } catch (err) {
    return streamOpenUIText(deterministicProgram, {
      prompt,
      studio: inferred.studio,
      provider: `${provider.name}-fallback`,
      model: provider.model,
      retried: false,
      usedFallback: true,
      error: sanitizeProviderError(err, 200),
      channel,
      signal: request.signal,
    })
  }
}
