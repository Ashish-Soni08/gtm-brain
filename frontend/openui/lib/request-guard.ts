import { createHash, timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"])
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"])

function splitHostAndPort(
  hostValue: string,
  defaultPort: string
): { hostname: string; port: string } | null {
  const trimmed = hostValue.trim().toLowerCase()
  if (!trimmed) return null

  try {
    const parsed = new URL(`http://${trimmed}`)
    return {
      hostname: parsed.hostname.toLowerCase(),
      port: parsed.port || defaultPort,
    }
  } catch {
    return null
  }
}

export function isSameOriginOrLoopback(originHeader: string, hostHeader: string): boolean {
  let originUrl: URL
  try {
    originUrl = new URL(originHeader)
  } catch {
    return false
  }

  if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") {
    return false
  }

  const defaultPort = originUrl.protocol === "https:" ? "443" : "80"
  const originPort = originUrl.port || defaultPort
  const originHostname = originUrl.hostname.toLowerCase()

  const hostParts = splitHostAndPort(hostHeader, defaultPort)
  if (!hostParts) {
    return false
  }

  if (originHostname === hostParts.hostname && originPort === hostParts.port) {
    return true
  }

  return (
    LOOPBACK_HOSTS.has(originHostname) &&
    LOOPBACK_HOSTS.has(hostParts.hostname) &&
    originPort === hostParts.port
  )
}

export function constantTimeTokenMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false
  const providedDigest = createHash("sha256").update(provided, "utf8").digest()
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest()
  return timingSafeEqual(providedDigest, expectedDigest)
}

export function guardApiRequest(
  request: Request,
  env: Record<string, string | undefined> = process.env
): Response | null {
  const method = request.method.toUpperCase()
  if (MUTATING_METHODS.has(method)) {
    const origin = request.headers.get("origin")
    if (origin !== null) {
      let expectedHost = request.headers.get("host")?.trim() ?? ""
      if (!expectedHost) {
        try {
          expectedHost = new URL(request.url).host
        } catch {
          expectedHost = ""
        }
      }
      if (!expectedHost || !isSameOriginOrLoopback(origin, expectedHost)) {
        return NextResponse.json(
          { ok: false, message: "Forbidden: cross-origin request rejected." },
          { status: 403 }
        )
      }
    }
  }

  const expectedToken = (env.GTM_API_TOKEN ?? "").trim()
  if (expectedToken) {
    const authHeader = request.headers.get("authorization") ?? ""
    const match = authHeader.match(/^Bearer\s+(.+)$/i)
    const providedToken = match?.[1]?.trim() ?? ""
    if (!constantTimeTokenMatch(providedToken, expectedToken)) {
      return NextResponse.json(
        { ok: false, message: "Unauthorized: valid Bearer token required." },
        {
          status: 401,
          headers: { "WWW-Authenticate": "Bearer" },
        }
      )
    }
  }

  return null
}
