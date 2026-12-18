# GTM Brain Native GPUI Desktop Companion (`extensions/gpui-desktop`)

Native 120fps Rust GPUI desktop companion for GTM Brain, powered by [`gpui-openui`](https://github.com/Ashish-Soni08/gpui-openui).

It subscribes to the exact same OpenUI Lang 1.0 stream emitted by `frontend/openui/` (`GET /api/stream/live`), renders all five GTM Brain studios plus ad-hoc Intelligent UI natively on the GPU, supports 0ms hot-swapping across five Design Systems, and persists interactive mutations back to `POST /api/brain/actions`.

## Architecture (Dual-Surface Mirror)

```text
  Next.js Web Surface (http://localhost:3000)
     |  POST /api/chat  <---- prompts from Web OR Native GPUI
     |  GET  /api/stream/live (SSE: snapshot | start | chunk | done | brain_updated)
     |  POST /api/brain/actions (approval.resolve, workflow.complete, warmQueue.markSent, ...)
     v
  Native Rust GPUI Companion (extensions/gpui-desktop)
     - 5 #[derive(OpenUIComponent)] GTM Brain Studios + Caption/Quote/Chart adapters
     - 5 hot-swappable Design Systems (Zinc, Paper, Tokyo Night, Catppuccin, Terminal)
     - Live Perf HUD + AgentHandle semantic inspection
     - Built-in --offline mode with zero-setup Northstar Telemetry demo data
```

## Quickstart

### 1. Split-Screen Live Mirror (Next.js Web + Native GPUI)

Terminal 1 - start the GTM Brain Next.js server:

```bash
npm --prefix frontend/openui install
npm --prefix frontend/openui run build
npm --prefix frontend/openui run start
```

Terminal 2 - launch the native Rust GPUI desktop companion:

```bash
cargo run --manifest-path extensions/gpui-desktop/Cargo.toml -- \
  --server http://localhost:3000 \
  --design-system paper
```

Verify the live mirror connection:

```bash
curl -s http://localhost:3000/api/brain | grep connectedMirrors
# -> "connectedMirrors": 1
```

Now submit any prompt in either the Next.js web workspace or the GPUI prompt bar (or via `POST /api/chat`), and both surfaces stream the identical OpenUI Lang program simultaneously.

### 2. Zero-Setup Offline Demo Mode

Run standalone with built-in Northstar Telemetry studios and no server required:

```bash
cargo run --manifest-path extensions/gpui-desktop/Cargo.toml -- \
  --offline \
  --studio deal-health \
  --design-system tokyo
```

## CLI Flags

| Flag | Default | Description |
|------|---------|-------------|
| `--server <url>` | `http://localhost:3000` | GTM Brain Next.js server URL |
| `--offline` | `false` | Run standalone with embedded Northstar Telemetry studios |
| `--studio <name>` | `waiting-on-me` | Initial studio (`waiting-on-me`, `account-brief`, `deal-health`, `base-docs`, `warm-network`) |
| `--design-system <id>` | `paper` | Initial design system (`zinc`, `paper`, `tokyo`, `catppuccin`, `terminal`) |
| `--inspector` / `--no-inspector` | `--inspector` | Show or hide the right-hand Perf HUD & AgentHandle drawer |
| `--width <px>` / `--height <px>` | `1440` / `900` | Initial window dimensions |

## Upstream Fork Boundary

This companion lives strictly under `extensions/gpui-desktop/` with zero modifications to upstream `gtm-week/gtm-brain` files. Verify with:

```bash
node extensions/check-upstream-boundary.mjs --base main --head HEAD
```
