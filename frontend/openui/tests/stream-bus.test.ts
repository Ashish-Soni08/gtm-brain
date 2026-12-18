import { afterEach, describe, expect, it } from "vitest"

import { formatSseEvent, streamBus, type StreamBusEvent } from "@/lib/stream-bus"

describe("dual-surface streamBus pub/sub, replay, and cleanup", () => {
  afterEach(() => {
    streamBus.reset()
  })

  it("broadcasts start, chunk, and done events and records latest snapshot for replay", () => {
    const received: StreamBusEvent[] = []
    const unsub = streamBus.subscribe((ev) => received.push(ev))
    expect(streamBus.getConnectedMirrorCount()).toBe(1)

    streamBus.emitStart({
      id: "stream-1",
      prompt: "What is waiting on me?",
      studio: "waiting-on-me",
      provider: "demo",
      model: null,
      timestamp: "2026-12-18T10:00:00Z",
    })
    streamBus.emitChunk({ id: "stream-1", chunk: 'title = Title("Queue")\n' })
    streamBus.emitChunk({ id: "stream-1", chunk: "root = Col([title], 16)" })
    streamBus.emitDone({
      id: "stream-1",
      studio: "waiting-on-me",
      provider: "demo",
      model: null,
      retried: false,
      usedFallback: false,
      totalBytes: 46,
      timestamp: "2026-12-18T10:00:01Z",
    })

    expect(received.map((e) => e.event)).toEqual(["start", "chunk", "chunk", "done"])

    const snapshot = streamBus.getLatestSnapshot()
    expect(snapshot).not.toBeNull()
    expect(snapshot?.id).toBe("stream-1")
    expect(snapshot?.program).toBe('title = Title("Queue")\nroot = Col([title], 16)')

    unsub()
    expect(streamBus.getConnectedMirrorCount()).toBe(0)
  })

  it("unsubscribes cleanly and drops throwing listeners without breaking other mirrors", () => {
    const healthy: StreamBusEvent[] = []
    streamBus.subscribe(() => {
      throw new Error("closed socket")
    })
    const unsubHealthy = streamBus.subscribe((ev) => healthy.push(ev))
    expect(streamBus.getConnectedMirrorCount()).toBe(2)

    streamBus.emitBrainUpdated({
      actionType: "approval.resolve",
      message: "Approved memory.",
      updatedAt: "2026-12-18T10:05:00Z",
      counts: {
        contexts: 14,
        entities: 38,
        memories: 215,
        baseDocs: 5,
        pendingApprovals: 2,
        openQuestions: 3,
        dueWorkflows: 3,
        dueFollowUps: 4,
      },
    })

    expect(healthy).toHaveLength(1)
    expect(healthy[0].event).toBe("brain_updated")
    expect(streamBus.getConnectedMirrorCount()).toBe(1)

    unsubHealthy()
    unsubHealthy() // idempotent
    expect(streamBus.getConnectedMirrorCount()).toBe(0)
  })

  it("formats SSE frames cleanly", () => {
    const frame = formatSseEvent("chunk", { id: "s1", chunk: "root = Col([])" })
    expect(frame).toBe('event: chunk\ndata: {"id":"s1","chunk":"root = Col([])"}\n\n')
  })
})
