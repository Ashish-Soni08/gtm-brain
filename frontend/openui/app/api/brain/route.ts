import { NextResponse } from "next/server"
import { loadBrainSnapshot } from "@/lib/brain-adapter"
import { resetDemoOverlay } from "@/lib/brain-overlay"
import { resetDemoBrainState } from "@/lib/demo-brain"
import { getPublicLiveProviderInfo } from "@/lib/live-providers"
import { streamBus } from "@/lib/stream-bus"

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const brainDir = searchParams.get("brainDir")
  const mode = searchParams.get("mode")
  const snapshot = loadBrainSnapshot({
    brainDir,
    forceDemo: mode === "demo",
  })
  return NextResponse.json({
    ok: true,
    snapshot,
    liveProvider: getPublicLiveProviderInfo(),
    connectedMirrors: streamBus.getConnectedMirrorCount(),
  })
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    action?: "reset_demo" | "switch"
    brainDir?: string | null
    mode?: "demo" | "local"
  }

  if (body.action === "reset_demo") {
    resetDemoOverlay()
    const snapshot = resetDemoBrainState()
    return NextResponse.json({
      ok: true,
      message: "Demo Brain reset to initial snapshot.",
      snapshot,
      liveProvider: getPublicLiveProviderInfo(),
      connectedMirrors: streamBus.getConnectedMirrorCount(),
    })
  }

  const snapshot = loadBrainSnapshot({
    brainDir: body.brainDir ?? null,
    forceDemo: body.mode === "demo",
  })

  return NextResponse.json({
    ok: true,
    message:
      snapshot.mode === "local"
        ? `Connected local GTM Brain at ${snapshot.brainDir} (layout ${snapshot.layout}).`
        : "Switched to zero-setup Demo Brain.",
    snapshot,
    liveProvider: getPublicLiveProviderInfo(),
    connectedMirrors: streamBus.getConnectedMirrorCount(),
  })
}
