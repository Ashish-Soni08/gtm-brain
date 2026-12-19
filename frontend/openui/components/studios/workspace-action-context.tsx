"use client"

import * as React from "react"
import type { BrainActionRequest, BrainSnapshot } from "@/lib/types"

export interface WorkspaceActionContextValue {
  snapshot: BrainSnapshot
  busyAction: string | null
  lastNotice: string | null
  dispatchAction: (action: BrainActionRequest) => Promise<boolean>
  openPrompt: (prompt: string) => void
}

const WorkspaceActionContext = React.createContext<WorkspaceActionContextValue | null>(null)

export function WorkspaceActionProvider({
  value,
  children,
}: {
  value: WorkspaceActionContextValue
  children: React.ReactNode
}) {
  return (
    <WorkspaceActionContext.Provider value={value}>
      {children}
    </WorkspaceActionContext.Provider>
  )
}

export function useWorkspaceActions(): WorkspaceActionContextValue | null {
  return React.useContext(WorkspaceActionContext)
}
