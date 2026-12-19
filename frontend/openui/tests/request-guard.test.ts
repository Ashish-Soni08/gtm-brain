import { describe, expect, it } from "vitest"

import { POST as postLegacyActions } from "@/app/api/actions/route"
import { POST as postStructuredActions } from "@/app/api/brain/actions/route"
import { GET as getBrain } from "@/app/api/brain/route"
import {
  constantTimeTokenMatch,
  guardApiRequest,
  isSameOriginOrLoopback,
} from "@/lib/request-guard"

describe("API request guard (same-origin + optional Bearer token)", () => {
  it("allows same-origin and loopback-equivalent POST requests, rejects cross-origin with HTTP 403", () => {
    expect(isSameOriginOrLoopback("http://127.0.0.1:3000", "127.0.0.1:3000")).toBe(true)
    expect(isSameOriginOrLoopback("http://localhost:3000", "127.0.0.1:3000")).toBe(true)
    expect(isSameOriginOrLoopback("http://[::1]:3000", "localhost:3000")).toBe(true)
    expect(isSameOriginOrLoopback("http://localhost:9999", "127.0.0.1:3000")).toBe(false)
    expect(isSameOriginOrLoopback("https://evil.example", "127.0.0.1:3000")).toBe(false)
    expect(isSameOriginOrLoopback("null", "127.0.0.1:3000")).toBe(false)

    const crossOriginReq = new Request("http://127.0.0.1:3000/api/brain/actions", {
      method: "POST",
      headers: {
        Host: "127.0.0.1:3000",
        Origin: "https://evil.example",
      },
    })
    const crossOriginRes = guardApiRequest(crossOriginReq, {})
    expect(crossOriginRes).not.toBeNull()
    expect(crossOriginRes?.status).toBe(403)

    const sameOriginReq = new Request("http://127.0.0.1:3000/api/brain/actions", {
      method: "POST",
      headers: {
        Host: "127.0.0.1:3000",
        Origin: "http://localhost:3000",
      },
    })
    expect(guardApiRequest(sameOriginReq, {})).toBeNull()

    const noOriginReq = new Request("http://127.0.0.1:3000/api/brain/actions", {
      method: "POST",
      headers: { Host: "127.0.0.1:3000" },
    })
    expect(guardApiRequest(noOriginReq, {})).toBeNull()
  })

  it("enforces constant-time Bearer token auth on all routes when GTM_API_TOKEN is set", () => {
    const env = { GTM_API_TOKEN: "top-secret-token-value" }

    expect(constantTimeTokenMatch("top-secret-token-value", "top-secret-token-value")).toBe(true)
    expect(constantTimeTokenMatch("wrong", "top-secret-token-value")).toBe(false)
    expect(constantTimeTokenMatch("", "top-secret-token-value")).toBe(false)

    const missingTokenGet = new Request("http://127.0.0.1:3000/api/brain", {
      method: "GET",
      headers: { Host: "127.0.0.1:3000" },
    })
    expect(guardApiRequest(missingTokenGet, env)?.status).toBe(401)

    const wrongTokenPost = new Request("http://127.0.0.1:3000/api/brain/actions", {
      method: "POST",
      headers: {
        Host: "127.0.0.1:3000",
        Authorization: "Bearer incorrect-token",
      },
    })
    expect(guardApiRequest(wrongTokenPost, env)?.status).toBe(401)

    const validTokenGet = new Request("http://127.0.0.1:3000/api/brain", {
      method: "GET",
      headers: {
        Host: "127.0.0.1:3000",
        Authorization: "Bearer top-secret-token-value",
      },
    })
    expect(guardApiRequest(validTokenGet, env)).toBeNull()

    const validTokenPost = new Request("http://127.0.0.1:3000/api/brain/actions", {
      method: "POST",
      headers: {
        Host: "127.0.0.1:3000",
        Origin: "http://127.0.0.1:3000",
        Authorization: "Bearer top-secret-token-value",
      },
    })
    expect(guardApiRequest(validTokenPost, env)).toBeNull()
  })

  it("wires guardApiRequest into API routes end-to-end", async () => {
    const prev = process.env.GTM_API_TOKEN
    try {
      delete process.env.GTM_API_TOKEN
      const crossRes = await postStructuredActions(
        new Request("http://127.0.0.1:3000/api/brain/actions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Host: "127.0.0.1:3000",
            Origin: "https://attacker.invalid",
          },
          body: JSON.stringify({ type: "demo.reset" }),
        })
      )
      expect(crossRes.status).toBe(403)

      const crossLegacyRes = await postLegacyActions(
        new Request("http://127.0.0.1:3000/api/actions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Host: "127.0.0.1:3000",
            Origin: "https://attacker.invalid",
          },
          body: JSON.stringify({ type: "reset_demo" }),
        })
      )
      expect(crossLegacyRes.status).toBe(403)

      process.env.GTM_API_TOKEN = "route-test-secret"
      const unauthGet = await getBrain(
        new Request("http://127.0.0.1:3000/api/brain", {
          method: "GET",
          headers: { Host: "127.0.0.1:3000" },
        })
      )
      expect(unauthGet.status).toBe(401)

      const authGet = await getBrain(
        new Request("http://127.0.0.1:3000/api/brain", {
          method: "GET",
          headers: {
            Host: "127.0.0.1:3000",
            Authorization: "Bearer route-test-secret",
          },
        })
      )
      expect(authGet.status).toBe(200)
    } finally {
      if (prev === undefined) delete process.env.GTM_API_TOKEN
      else process.env.GTM_API_TOKEN = prev
    }
  })
})
