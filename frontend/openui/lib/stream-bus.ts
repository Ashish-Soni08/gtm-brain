import type { BrainCounts, WorkspaceStudioId } from "./types"

export interface StreamStartEvent {
  id: string
  prompt: string
  studio: WorkspaceStudioId
  provider: string
  model: string | null
  timestamp: string
}

export interface StreamChunkEvent {
  id: string
  chunk: string
}

export interface StreamDoneEvent {
  id: string
  studio: WorkspaceStudioId
  provider: string
  model: string | null
  retried: boolean
  usedFallback: boolean
  totalBytes: number
  timestamp: string
}

export interface StreamSnapshotEvent {
  id: string
  prompt: string
  studio: WorkspaceStudioId
  provider: string
  model: string | null
  program: string
  retried: boolean
  usedFallback: boolean
  timestamp: string
}

export interface BrainUpdatedEvent {
  actionType: string
  message: string
  updatedAt: string
  counts: BrainCounts
}

export type StreamBusEvent =
  | { event: "snapshot"; data: StreamSnapshotEvent }
  | { event: "start"; data: StreamStartEvent }
  | { event: "chunk"; data: StreamChunkEvent }
  | { event: "done"; data: StreamDoneEvent }
  | { event: "brain_updated"; data: BrainUpdatedEvent }

export type StreamSubscriber = (payload: StreamBusEvent) => void

interface ActiveStreamBuffer {
  start: StreamStartEvent
  chunks: string[]
}

export interface StreamBus {
  subscribe: (listener: StreamSubscriber) => () => void
  getConnectedMirrorCount: () => number
  getLatestSnapshot: () => StreamSnapshotEvent | null
  setLatestSnapshot: (snapshot: StreamSnapshotEvent) => void
  emitStart: (data: StreamStartEvent) => void
  emitChunk: (data: StreamChunkEvent) => void
  emitDone: (data: StreamDoneEvent) => void
  emitBrainUpdated: (data: BrainUpdatedEvent) => void
  reset: () => void
}

export function formatSseEvent(event: StreamBusEvent["event"], data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
}

function createStreamBus(): StreamBus {
  const subscribers = new Set<StreamSubscriber>()
  const activeBuffers = new Map<string, ActiveStreamBuffer>()
  let latestSnapshot: StreamSnapshotEvent | null = null

  function broadcast(payload: StreamBusEvent) {
    for (const listener of Array.from(subscribers)) {
      try {
        listener(payload)
      } catch {
        subscribers.delete(listener)
      }
    }
  }

  return {
    subscribe(listener) {
      subscribers.add(listener)
      let active = true
      return () => {
        if (!active) return
        active = false
        subscribers.delete(listener)
      }
    },

    getConnectedMirrorCount() {
      return subscribers.size
    },

    getLatestSnapshot() {
      return latestSnapshot ? structuredClone(latestSnapshot) : null
    },

    setLatestSnapshot(snapshot) {
      latestSnapshot = structuredClone(snapshot)
    },

    emitStart(data) {
      // Bound in-flight buffers in case a stream disconnects before done
      if (activeBuffers.size > 16) {
        const oldestKey = activeBuffers.keys().next().value
        if (oldestKey) activeBuffers.delete(oldestKey)
      }
      activeBuffers.set(data.id, { start: data, chunks: [] })
      broadcast({ event: "start", data })
    },

    emitChunk(data) {
      const buf = activeBuffers.get(data.id)
      if (buf) {
        buf.chunks.push(data.chunk)
      }
      broadcast({ event: "chunk", data })
    },

    emitDone(data) {
      const buf = activeBuffers.get(data.id)
      if (buf) {
        latestSnapshot = {
          id: data.id,
          prompt: buf.start.prompt,
          studio: data.studio,
          provider: data.provider,
          model: data.model,
          program: buf.chunks.join(""),
          retried: data.retried,
          usedFallback: data.usedFallback,
          timestamp: data.timestamp,
        }
        activeBuffers.delete(data.id)
      }
      broadcast({ event: "done", data })
    },

    emitBrainUpdated(data) {
      broadcast({ event: "brain_updated", data })
    },

    reset() {
      subscribers.clear()
      activeBuffers.clear()
      latestSnapshot = null
    },
  }
}

const globalForBus = globalThis as unknown as {
  __gtmBrainStreamBus?: StreamBus
}

export const streamBus: StreamBus =
  globalForBus.__gtmBrainStreamBus ?? (globalForBus.__gtmBrainStreamBus = createStreamBus())
