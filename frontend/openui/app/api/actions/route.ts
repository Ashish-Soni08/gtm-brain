import { NextResponse } from "next/server"

import {
  executeStructuredBrainActionSerialized,
  toStructuredBrainAction,
} from "@/lib/brain-actions"
import { ValidationError } from "@/lib/errors"
import { guardApiRequest } from "@/lib/request-guard"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const denied = guardApiRequest(request)
  if (denied) return denied

  try {
    const payload = await request.json().catch(() => null)
    const structured = toStructuredBrainAction(payload)
    const result = await executeStructuredBrainActionSerialized(structured)
    return NextResponse.json(result)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to apply brain action."
    return NextResponse.json(
      { ok: false, message },
      { status: error instanceof ValidationError ? 400 : 500 }
    )
  }
}
