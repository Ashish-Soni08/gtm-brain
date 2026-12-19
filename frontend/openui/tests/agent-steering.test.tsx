import * as React from "react"
import { render, screen } from "@testing-library/react"
import { createAgent } from "@ui-sdk/react/agent"
import { describe, expect, it } from "vitest"

import { DealHealthCockpit } from "@/components/studios/deal-health-cockpit"
import { WarmNetworkQueue } from "@/components/studios/warm-network-queue"
import { planUiAgentCommand, type AgentSnapshotEntry } from "@/lib/agent-planner"
import { getDemoBrainState } from "@/lib/demo-brain"

const agent = createAgent({ allow: () => true })

describe("createAgent UI steering and accessibility", () => {
  const snapshot = getDemoBrainState()

  it("discovers named controls in DealHealthCockpit and steers risk filter via createAgent()", async () => {
    render(
      <DealHealthCockpit
        heading="Q4 Deal Health"
        deals={snapshot.deals}
        economics={snapshot.economics}
      />
    )

    const entries = agent
      .snapshot()
      .filter((entry) => !entry.offPage && entry.component !== "more") as AgentSnapshotEntry[]

    for (const entry of entries) {
      expect(entry.label, `${entry.component} ${entry.ref} must be named`).toBeTruthy()
    }

    const plan = planUiAgentCommand("filter to high risk", entries)
    expect(plan.matched).toBe(true)
    expect(plan.steps.length).toBeGreaterThan(0)

    const result = await agent.act({ steps: plan.steps })
    expect(result.ok, result.error?.message).toBe(true)

    expect(screen.getByText("Bergstrom Industrial")).toBeTruthy()
    expect(screen.queryByText("Northwind Logistics")).toBeNull()
  })

  it("steers follow-up tone in WarmNetworkQueue via createAgent()", async () => {
    render(
      <WarmNetworkQueue
        heading="Today's Warm Network Queue"
        voiceSummary="Direct, grounded, under 90 words."
        contacts={snapshot.warmQueue}
      />
    )

    const entries = agent
      .snapshot()
      .filter((entry) => !entry.offPage && entry.component !== "more") as AgentSnapshotEntry[]

    const plan = planUiAgentCommand("switch tone to direct", entries)
    expect(plan.matched).toBe(true)

    const result = await agent.act({ steps: plan.steps })
    expect(result.ok, result.error?.message).toBe(true)

    const editor = screen.getByLabelText("Draft message for Anna Lind") as HTMLTextAreaElement
    expect(editor.value).toContain("Confirm if we should lock Thursday")
  })

  it("derives account candidates from the live snapshot rather than hardcoded demo accounts", () => {
    const entries: AgentSnapshotEntry[] = [
      {
        ref: "sel-1",
        component: "select",
        label: "Account selector",
        actions: ["setValue"],
        items: [{ value: "nordic-robotics", label: "Nordic Robotics" }],
      },
    ]

    const customPlan = planUiAgentCommand(
      "switch to Nordic Robotics",
      entries,
      ["Nordic Robotics"]
    )
    expect(customPlan.matched).toBe(true)
    expect(customPlan.steps).toEqual([
      { ref: "sel-1", action: "setValue", args: ["Nordic Robotics"] },
    ])

    // Demo account names are not matched when absent from the live brain
    const nonexistentPlan = planUiAgentCommand(
      "brief me on Acme Retail",
      entries,
      ["Nordic Robotics"]
    )
    expect(nonexistentPlan.matched).toBe(false)
    expect(nonexistentPlan.summary).toContain("Asked OpenUI")
  })

  it("surfaces save failure in BaseDocWorkshop instead of falsely showing Saved to brain", async () => {
    const { fireEvent, waitFor } = await import("@testing-library/react")
    const { BaseDocWorkshop } = await import("@/components/studios/base-doc-workshop")
    const { WorkspaceActionProvider } = await import(
      "@/components/studios/workspace-action-context"
    )

    render(
      <WorkspaceActionProvider
        value={{
          snapshot,
          busyAction: null,
          lastNotice: null,
          dispatchAction: async () => false,
          openPrompt: () => {},
        }}
      >
        <BaseDocWorkshop activeSlug="strategy" documents={snapshot.baseDocs} />
      </WorkspaceActionProvider>
    )

    const textarea = screen.getByLabelText("Strategy document editor") as HTMLTextAreaElement
    fireEvent.change(textarea, { target: { value: "# Strategy\n\nEdited draft." } })
    const saveBtn = screen.getByLabelText("Save Strategy to Brain")
    fireEvent.click(saveBtn)

    await waitFor(() => {
      expect(screen.getByText("Save failed")).toBeTruthy()
    })
    expect(screen.queryByText("Saved to brain")).toBeNull()
  })
})
