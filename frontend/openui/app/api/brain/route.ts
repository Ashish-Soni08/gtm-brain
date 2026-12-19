import { NextResponse } from "next/server"
import { loadBrainSnapshot, resolveValidatedBrainDir } from "@/lib/brain-adapter"
import { resetDemoOverlay } from "@/lib/brain-overlay"
import { resetDemoBrainState } from "@/lib/demo-brain"
import { ValidationError } from "@/lib/errors"
import { getPublicLiveProviderInfo } from "@/lib/live-providers"
import { guardApiRequest } from "@/lib/request-guard"
import { DEMO_STREAM_CHANNEL, resolveStreamChannel, streamBus } from "@/lib/stream-bus"

export async function GET(request: Request) {
  const denied = guardApiRequest(request)
  if (denied) return denied

  try {
    const { searchParams } = new URL(request.url)
    const brainDir = searchParams.get("brainDir")
    const mode = searchParams.get("mode")
    const validatedDir = mode === "demo" ? null : resolveValidatedBrainDir(brainDir)
    const snapshot = loadBrainSnapshot({
      brainDir: validatedDir,
      forceDemo: mode === "demo",
    })
    return NextResponse.json({
      ok: true,
      snapshot,
      liveProvider: getPublicLiveProviderInfo(),
      connectedMirrors: streamBus.getConnectedMirrorCount(
        resolveStreamChannel(snapshot.brainDir)
      ),
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load brain snapshot."
    return NextResponse.json(
      { ok: false, message },
      { status: error instanceof ValidationError ? 400 : 500 }
    )
  }
}

export async function POST(request: Request) {
  const denied = guardApiRequest(request)
  if (denied) return denied

  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: "reset_demo" | "switch"
      brainDir?: string | null
      mode?: "demo" | "local"
    }

    if (body.action === "reset_demo") {
      resetDemoOverlay()
      streamBus.clearLatestSnapshot(DEMO_STREAM_CHANNEL)
      const snapshot = resetDemoBrainState()
      return NextResponse.json({
        ok: true,
        message: "Demo Brain reset to initial snapshot.",
        snapshot,
        liveProvider: getPublicLiveProviderInfo(),
        connectedMirrors: streamBus.getConnectedMirrorCount(DEMO_STREAM_CHANNEL),
      })
    }

    const validatedDir =
      body.mode === "demo" ? null : resolveValidatedBrainDir(body.brainDir ?? null)
    const snapshot = loadBrainSnapshot({
      brainDir: validatedDir,
      forceDemo: body.mode === "demo",
    })
    const targetChannel = resolveStreamChannel(snapshot.brainDir)
    streamBus.clearLatestSnapshot()

    return NextResponse.json({
      ok: true,
      message:
        snapshot.mode === "local"
          ? `Connected local GTM Brain at ${snapshot.brainDir} (layout ${snapshot.layout}).`
          : "Switched to zero-setup Demo Brain.",
      snapshot,
      liveProvider: getPublicLiveProviderInfo(),
      connectedMirrors: streamBus.getConnectedMirrorCount(targetChannel),
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to switch brain source."
    return NextResponse.json(
      { ok: false, message },
      { status: error instanceof ValidationError ? 400 : 500 }
    )
  }
}
