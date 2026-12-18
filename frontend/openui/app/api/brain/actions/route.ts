import { NextResponse } from "next/server"

import {
  executeStructuredBrainAction,
  type StructuredBrainAction,
} from "@/lib/brain-actions"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    const payload = (await request.json().catch(() => null)) as StructuredBrainAction | null
    if (!payload || typeof payload !== "object" || !("type" in payload)) {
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
    const isValidation =
      /Invalid|Missing|Unsupported|cannot be empty|path traversal|escapes base directory/i.test(
        message
      )
    return NextResponse.json(
      { ok: false, message },
      { status: isValidation ? 400 : 500 }
    )
  }
}
