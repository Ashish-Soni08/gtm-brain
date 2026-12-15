import { GtmWorkspace } from "@/components/workspace/gtm-workspace"
import { loadBrainSnapshot } from "@/lib/brain-adapter"
import { buildWaitingOnMeProgram } from "@/lib/openui-programs"

export const dynamic = "force-dynamic"

export default function HomePage() {
  const initialSnapshot = loadBrainSnapshot()
  const initialProgram = buildWaitingOnMeProgram(initialSnapshot)

  return (
    <GtmWorkspace
      initialSnapshot={initialSnapshot}
      initialProgram={initialProgram}
    />
  )
}
