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
})
