import { NextResponse } from "next/server"
import { applyBrainAction } from "@/lib/brain-adapter"
import { streamBus } from "@/lib/stream-bus"
import type { BrainActionRequest } from "@/lib/types"

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as BrainActionRequest
    if (!payload || typeof payload !== "object" || !("type" in payload)) {
      return NextResponse.json(
        { ok: false, message: "Missing action type." },
        { status: 400 }
      )
    }

    const result = applyBrainAction(payload)
    streamBus.emitBrainUpdated({
      actionType: payload.type,
      message: result.message,
      updatedAt: result.snapshot.updatedAt,
      counts: result.snapshot.counts,
    })
    return NextResponse.json({
      ok: true,
      message: result.message,
      snapshot: result.snapshot,
    })
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Failed to apply brain action.",
      },
      { status: 500 }
    )
  }
}
