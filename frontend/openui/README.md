# GTM Brain OpenUI Interactive Workspace

A live, generative **OpenUI Interactive Workspace** for GTM Brain, built with Next.js 16 (App
Router, React 19), `shadcn --base ui-sdk` (`@ui-sdk/react` + `@ui-sdk/react/agent`), and
`@openuidev/react-lang` + `@openuidev/intelligent-ui-library`.

Instead of scrolling through long chat walls or a read-only viewer, ask *"what is waiting on me?"*,
*"brief me on Acme Retail"*, *"review Q4 deal health"*, or any open-ended GTM question to stream an
interactive studio whose actions write directly back to your GTM Brain.

## Workspace Previews

| Waiting on me (Light) | Account Brief Studio (Light) | Deal Health + `createAgent()` Drive UI (Dark) |
| --- | --- | --- |
| ![Waiting on me studio](public/screenshots/01-waiting-on-me.png) | ![Account Brief Studio for Acme Retail](public/screenshots/02-account-brief.png) | ![Deal Health Cockpit filtered to high risk in dark mode](public/screenshots/03-deal-health-dark.png) |

## Dual-Surface Architecture: Web + Native Rust GPUI Desktop Companion

One OpenUI Lang stream from `POST /api/chat` drives two native surfaces simultaneously:

```text
User prompt (Web or Desktop)
        │
        ▼
POST /api/chat  ──► streams OpenUI Lang ──► Next.js Web Workspace (frontend/openui/)
        │
        ├──► in-process streamBus (start / chunk / done / brain_updated)
        ▼
GET /api/stream/live (SSE) ──────────────► Native Rust GPUI Desktop Companion
                                           (powered by Ashish-Soni08/gpui-openui)
        ▲
        └── POST /api/brain/actions (persisted write-back + live brain_updated broadcast)
```

- **Live SSE Mirror (`GET /api/stream/live`):** Immediately replays the latest OpenUI Lang program
  as `event: snapshot`, forwards every subsequent `start`, `chunk`, `done`, and `brain_updated`
  event live with 15s keepalives, and displays a `Desktop Mirror · Live` badge in the Web toolbar
  whenever a native companion is connected.
- **Native GPUI Renderer:** Built on [Ashish-Soni08/gpui-openui](https://github.com/Ashish-Soni08/gpui-openui)
  to render the exact same 5 GTM studios and ad-hoc Intelligent UI views at 120fps on desktop.
- **Real Write-Back Persistence (`POST /api/brain/actions`):** Persists `approval.resolve`
  (`approved` / `deferred` / `dismissed`), `question.answer`, `workflow.complete`, `baseDoc.save`
  (with strict path-traversal validation), `warmQueue.markSent`, and `demo.reset` atomically to
  `<brainDir>/.openui-state.json` (plus `<brainDir>/base/<slug>.md`) in Local Brain mode or an
  in-memory overlay in Demo mode, then broadcasts `brain_updated` to every connected mirror.

## 5 Custom GTM Studios + Full Intelligent UI Fallback

The component library (`src/lib/openui-library.tsx` -> `src/generated/spec.json`) extends
`@openuidev/intelligent-ui-library` (52 general-purpose layout, chart, table, KPI, and quote
components) with 5 bespoke GTM studios built on `shadcn --base ui-sdk`:

1. **WaitingOnMeBoard**: Pending memory approvals (Approve / Defer / Reject with source citations
   and live badge counts), open customer questions with inline answers saved back to memory, and due
   workflow steps.
2. **AccountBriefStudio**: Buying committee cards (role, stance, last touch), deal health KPIs,
   dated verbatim customer quotes with source attribution, open objections, and clickable next steps.
3. **DealHealthCockpit**: Pipeline risk breakdown, interactive risk and stage filters controllable
   via `createAgent()`, stalled deal interventions, and quarterly acquisition economics.
4. **BaseDocWorkshop**: Inline review and Markdown editor for GTM Brain's 5 base documents
   (`Strategy`, `ICP`, `Market`, `Tone of voice`, `Offer`) with dirty-state indicator and `Cmd/Ctrl+S`
   Save to Brain.
5. **WarmNetworkQueue**: Daily follow-up drafts grounded in `voice.md` with tone switcher
   (`Concise` / `Warm` / `Direct`), inline editor, `Cmd/Ctrl+Enter` Copy, and Mark Sent logging.

## Quick Start (Zero-Setup Demo Brain)

Run locally with zero API keys or external setup:

```bash
npm --prefix frontend/openui install
npm --prefix frontend/openui run dev
```

Open `http://localhost:3000`. Demo Brain mode loads a complete B2B SaaS GTM Brain (`Northstar
Telemetry` with Acme Retail, Bergstrom Industrial, Northwind Logistics, Kestrel Health Systems, and
Veldhoven Freight) and streams schema-validated OpenUI Lang locally.

## Connect a Real Local GTM Brain

Point `GTM_BRAIN_DIR` at any Layout 4 (`configuration/`, `entities/`, `memories/`) or Layout 1-3
(`about-us/`, `config/`, `brain/`) GTM Brain folder on disk, or use **Connect local brain** in the
workspace left rail:

```bash
GTM_BRAIN_DIR=/path/to/your-gtm-brain npm --prefix frontend/openui run dev
```

- Actions via `POST /api/brain/actions` persist atomically to `<brainDir>/.openui-state.json` (and
  update `<brainDir>/base/<slug>.md` cleanly on base-doc edits) without modifying upstream files.
- Legacy JSONL appends via `POST /api/actions` append new validated lines to
  `memories/<YYYY-MM>.jsonl` without editing existing lines.

## Live LLM Streaming (Optional)

Copy `.env.example` to `.env.local` and configure **one** (or more) providers to generate live
OpenUI Lang for studios and ad-hoc GTM questions (with server-side `@openuidev/lang-core` parser
validation, one parser-guided retry turn, and visible fallback error reporting via `X-GTM-Error`):

| Provider | Environment Variable | Default Base URL | Default Model |
| --- | --- | --- | --- |
| OpenUI Gateway (Thesys) | `THESYS_API_KEY` | `https://api.thesys.dev/v1` | `openai/gpt-5` (`cloud: true`) |
| Nebius Token Factory | `NEBIUS_API_KEY` | `https://api.tokenfactory.nebius.com/v1` | `deepseek-ai/DeepSeek-V4.1-Flash-1017` |
| OpenAI / compatible | `OPENAI_API_KEY` | `https://api.openai.com/v1` | `gpt-4.1` |

When multiple API keys are configured, set `PROVIDER_PRIORITY` (e.g.
`PROVIDER_PRIORITY=nebius,openui-gateway,openai`) to choose the active provider. When a live key is
configured, the workspace defaults to **Live LLM** mode (with a toolbar toggle to switch to **Demo
Replay** at any time) and `GET /api/brain` exposes `liveProvider: { configured, name, model }` and
`connectedMirrors` without ever returning credentials.

## Agent UI Steering (`createAgent()`)

The top toolbar includes a **Drive UI** bar wired to `@ui-sdk/react/agent` (`createAgent()`). Try:

- `filter to high risk`
- `switch tone to concise`
- `show Bergstrom Industrial`
- `select Offer doc`
- `toggle dark mode`

## Deploy to Vercel

Deploy `frontend/openui/` directly as a standalone Next.js 16 project (set Root Directory to
`frontend/openui`). With no environment variables configured, the deployed preview starts in
interactive Demo Brain mode automatically.

## Verification Commands

```bash
npm --prefix frontend/openui run generate
npm --prefix frontend/openui run typecheck
npm --prefix frontend/openui run lint
npm --prefix frontend/openui run test
npm --prefix frontend/openui run build
```
