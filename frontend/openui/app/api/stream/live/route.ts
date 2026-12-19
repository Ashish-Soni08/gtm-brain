import { NextResponse } from "next/server"
import { loadBrainSnapshot, resolveValidatedBrainDir } from "@/lib/brain-adapter"
import { ValidationError } from "@/lib/errors"
import { buildWaitingOnMeProgram } from "@/lib/openui-programs"
import { guardApiRequest } from "@/lib/request-guard"
import { formatSseEvent, resolveStreamChannel, streamBus } from "@/lib/stream-bus"

export const dynamic = "force-dynamic"

const KEEPALIVE_INTERVAL_MS = 15_000

export async function GET(request: Request) {
  const denied = guardApiRequest(request)
  if (denied) return denied

  const { searchParams } = new URL(request.url)
  const brainDirParam = searchParams.get("brainDir")
  const mode = searchParams.get("mode")

  let validatedDir: string | null = null
  try {
    validatedDir = mode === "demo" ? null : resolveValidatedBrainDir(brainDirParam)
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 })
    }
    throw error
  }

  const channel = resolveStreamChannel(validatedDir)
  const encoder = new TextEncoder()
  let unsubscribe: (() => void) | null = null
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null
  let closed = false

  function cleanup() {
    if (closed) return
    closed = true
    if (keepaliveTimer) {
      clearInterval(keepaliveTimer)
      keepaliveTimer = null
    }
    if (unsubscribe) {
      unsubscribe()
      unsubscribe = null
    }
  }

  const stream = new ReadableStream({
    start(controller) {
      const safeEnqueue = (chunk: string) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(chunk))
        } catch {
          cleanup()
        }
      }

      // Replay the latest completed program for this channel, or seed from the matching BrainSnapshot
      const latest = streamBus.getLatestSnapshot(channel)
      if (latest) {
        safeEnqueue(formatSseEvent("snapshot", latest))
      } else {
        const brain = loadBrainSnapshot({
          brainDir: validatedDir,
          forceDemo: mode === "demo",
        })
        safeEnqueue(
          formatSseEvent("snapshot", {
            id: "initial-snapshot",
            prompt: "What is waiting on me?",
            studio: "waiting-on-me",
            provider: brain.llmProvider,
            model: null,
            program: buildWaitingOnMeProgram(brain),
            retried: false,
            usedFallback: false,
            timestamp: brain.updatedAt,
          })
        )
      }

      unsubscribe = streamBus.subscribe((payload) => {
        safeEnqueue(formatSseEvent(payload.event, payload.data))
      }, channel)

      keepaliveTimer = setInterval(() => {
        safeEnqueue(": keepalive\n\n")
      }, KEEPALIVE_INTERVAL_MS)

      request.signal.addEventListener(
        "abort",
        () => {
          cleanup()
          try {
            controller.close()
          } catch {
            // Stream may already be closed
          }
        },
        { once: true }
      )
    },

    cancel() {
      cleanup()
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}
