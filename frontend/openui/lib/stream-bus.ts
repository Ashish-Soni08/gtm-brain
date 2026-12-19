import { resolve } from "node:path"
import type { BrainCounts, WorkspaceStudioId } from "./types"

export const DEMO_STREAM_CHANNEL = "demo"

export function resolveStreamChannel(brainDir?: string | null): string {
  const trimmed = (brainDir ?? "").trim()
  if (!trimmed || trimmed === DEMO_STREAM_CHANNEL) {
    return DEMO_STREAM_CHANNEL
  }
  return resolve(trimmed)
}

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
  channel: string
  start: StreamStartEvent
  chunks: string[]
}

interface ChannelState {
  subscribers: Set<StreamSubscriber>
  latestSnapshot: StreamSnapshotEvent | null
}

export interface StreamBus {
  subscribe: (listener: StreamSubscriber, channel?: string) => () => void
  getConnectedMirrorCount: (channel?: string) => number
  getLatestSnapshot: (channel?: string) => StreamSnapshotEvent | null
  setLatestSnapshot: (snapshot: StreamSnapshotEvent, channel?: string) => void
  clearLatestSnapshot: (channel?: string) => void
  emitStart: (data: StreamStartEvent, channel?: string) => void
  emitChunk: (data: StreamChunkEvent, channel?: string) => void
  emitDone: (data: StreamDoneEvent, channel?: string) => void
  emitBrainUpdated: (data: BrainUpdatedEvent, channel?: string) => void
  reset: () => void
}

export function formatSseEvent(event: StreamBusEvent["event"], data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
}

function createStreamBus(): StreamBus {
  const channels = new Map<string, ChannelState>()
  const activeBuffers = new Map<string, ActiveStreamBuffer>()

  function getChannelKey(channel?: string): string {
    return resolveStreamChannel(channel)
  }

  function getOrCreateChannel(channel?: string): ChannelState {
    const key = getChannelKey(channel)
    let state = channels.get(key)
    if (!state) {
      state = {
        subscribers: new Set<StreamSubscriber>(),
        latestSnapshot: null,
      }
      channels.set(key, state)
    }
    return state
  }

  function pruneIfEmpty(key: string) {
    const state = channels.get(key)
    if (state && state.subscribers.size === 0 && state.latestSnapshot === null) {
      channels.delete(key)
    }
  }

  function broadcast(channelKey: string, payload: StreamBusEvent) {
    const state = channels.get(channelKey)
    if (!state) return
    for (const listener of Array.from(state.subscribers)) {
      try {
        listener(payload)
      } catch {
        state.subscribers.delete(listener)
      }
    }
    pruneIfEmpty(channelKey)
  }

  return {
    subscribe(listener, channel) {
      const key = getChannelKey(channel)
      const state = getOrCreateChannel(key)
      state.subscribers.add(listener)
      let active = true
      return () => {
        if (!active) return
        active = false
        state.subscribers.delete(listener)
        pruneIfEmpty(key)
      }
    },

    getConnectedMirrorCount(channel) {
      if (channel !== undefined) {
        return channels.get(getChannelKey(channel))?.subscribers.size ?? 0
      }
      let total = 0
      for (const state of channels.values()) {
        total += state.subscribers.size
      }
      return total
    },

    getLatestSnapshot(channel) {
      const snap = channels.get(getChannelKey(channel))?.latestSnapshot ?? null
      return snap ? structuredClone(snap) : null
    },

    setLatestSnapshot(snapshot, channel) {
      const state = getOrCreateChannel(channel)
      state.latestSnapshot = structuredClone(snapshot)
    },

    clearLatestSnapshot(channel) {
      if (channel === undefined) {
        for (const [key, state] of Array.from(channels.entries())) {
          state.latestSnapshot = null
          pruneIfEmpty(key)
        }
        return
      }
      const key = getChannelKey(channel)
      const state = channels.get(key)
      if (state) {
        state.latestSnapshot = null
        pruneIfEmpty(key)
      }
    },

    emitStart(data, channel) {
      const key = getChannelKey(channel)
      // Bound in-flight buffers in case a stream disconnects before done
      if (activeBuffers.size >= 16) {
        const oldestKey = activeBuffers.keys().next().value
        if (oldestKey) activeBuffers.delete(oldestKey)
      }
      activeBuffers.set(data.id, { channel: key, start: data, chunks: [] })
      broadcast(key, { event: "start", data })
    },

    emitChunk(data, channel) {
      const buf = activeBuffers.get(data.id)
      const key = buf?.channel ?? getChannelKey(channel)
      if (buf) {
        buf.chunks.push(data.chunk)
      }
      broadcast(key, { event: "chunk", data })
    },

    emitDone(data, channel) {
      const buf = activeBuffers.get(data.id)
      const key = buf?.channel ?? getChannelKey(channel)
      if (buf) {
        const state = getOrCreateChannel(key)
        state.latestSnapshot = {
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
      broadcast(key, { event: "done", data })
    },

    emitBrainUpdated(data, channel) {
      const key = getChannelKey(channel)
      broadcast(key, { event: "brain_updated", data })
    },

    reset() {
      channels.clear()
      activeBuffers.clear()
    },
  }
}

const globalForBus = globalThis as unknown as {
  __gtmBrainStreamBus?: StreamBus
}

export const streamBus: StreamBus =
  globalForBus.__gtmBrainStreamBus ?? (globalForBus.__gtmBrainStreamBus = createStreamBus())
