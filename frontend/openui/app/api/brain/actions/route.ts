import { NextResponse } from "next/server"

import {
  executeStructuredBrainAction,
  ValidationError,
  type StructuredBrainAction,
} from "@/lib/brain-actions"
import { guardApiRequest } from "@/lib/request-guard"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const denied = guardApiRequest(request)
  if (denied) return denied

  try {
    const payload = (await request.json().catch(() => null)) as StructuredBrainAction | null
    if (!payload || typeof payload !== "object" || Array.isArray(payload) || !("type" in payload)) {
      return NextResponse.json(
        { ok: false, message: "Missing action type." },
        { status: 400 }
      )
    }

    const result = executeStructuredBrainAction(payload)
    return NextResponse.json(result)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to persist brain action."
    return NextResponse.json(
      { ok: false, message },
      { status: error instanceof ValidationError ? 400 : 500 }
    )
  }
}
