import { GtmWorkspace } from "@/components/workspace/gtm-workspace"
import { loadBrainSnapshot } from "@/lib/brain-adapter"
import { getPublicLiveProviderInfo } from "@/lib/live-providers"
import { buildWaitingOnMeProgram } from "@/lib/openui-programs"
import { streamBus } from "@/lib/stream-bus"

export const dynamic = "force-dynamic"

export default function HomePage() {
  const initialSnapshot = loadBrainSnapshot()
  const initialProgram = buildWaitingOnMeProgram(initialSnapshot)
  const initialLiveProvider = getPublicLiveProviderInfo()
  const initialConnectedMirrors = streamBus.getConnectedMirrorCount()

  return (
    <GtmWorkspace
      initialSnapshot={initialSnapshot}
      initialProgram={initialProgram}
      initialLiveProvider={initialLiveProvider}
      initialConnectedMirrors={initialConnectedMirrors}
    />
  )
}
