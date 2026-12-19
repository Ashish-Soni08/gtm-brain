# Fork Architecture and Upstream Sync Contract

This repository (`Ashish-Soni08/gtm-brain`) is a maintained fork of
[gtm-week/gtm-brain](https://github.com/gtm-week/gtm-brain) (MIT License). Its layout separates
upstream GTM Brain assets from fork-built interfaces and frameworks so upstream updates merge
cleanly without conflicts.

## Directory Ownership Contract

### Upstream-Owned (Never Edit in Place)

These paths belong to upstream `gtm-week/gtm-brain`. Leave them unmodified on fork feature branches
so every upstream sync merges automatically:

| Path | Upstream Role |
| --- | --- |
| `plugins/` | Shipped GTM Brain plugin, MCP server, scripts, skills, and tests |
| `frontend/dashboard/` | Existing read-only GTM Brain dashboard source |
| `docs/` | Upstream user and contributor documentation |
| `scripts/` | Upstream build, sync-derived, and release scripts |
| `README.md`, `AGENTS.md`, `INSTALL.md`, `IMPORT.md`, `LICENSE` | Upstream root documentation and MIT license |
| `.github/workflows/ci.yml`, `.github/CONTRIBUTING.md` | Upstream CI and contributor guidelines |

### Fork-Owned (Build Freely Here)

All fork features, generative UIs, custom skills, adapters, and frameworks live exclusively in
fork-owned paths that upstream does not touch:

| Path | Fork Role |
| --- | --- |
| `frontend/openui/` | Standalone Next.js 16 + React 19 + OpenUI Interactive Workspace |
| `extensions/` | Custom skills (`extensions/skills/`), adapters, frameworks, and fork tooling |
| `FORK-ARCHITECTURE.md` | This ownership and sync contract |
| `.github/workflows/sync-upstream.yml` | Weekly and manual upstream sync PR workflow |
| `.github/workflows/fork-*.yml` | Fork-specific CI checks (such as the upstream boundary guard) |

## Shared Data Contract

Upstream GTM Brain skills and our fork workspaces communicate exclusively through the plain-file
GTM Brain folder on disk:

- **Layout 4 (current):** `configuration/` (including `configuration/about-us/` base docs,
  `settings.yaml`, `proposals/`), `entities/`, `memories/<YYYY-MM>.jsonl`, and `workflows/`.
- **Layouts 1-3 (legacy):** `about-us/`, `config/`, `brain/`, and `work/`.
- **Write discipline:** Fork tools never edit existing JSONL memory lines in place. Every decision,
  approval, or question answer appends a validated JSONL record (using `retracts` when closing an
  approval proposal or open question) or updates a canonical base document under
  `configuration/about-us/` (Layout 4) / `about-us/` (Layout 3) with preserved YAML frontmatter.
- **UI overlay sidecar (`.openui-state.json`):** Alongside canonical append-only JSONL memories and
  base document updates, the OpenUI workspace atomically maintains `<brainDir>/.openui-state.json`
  for instant dual-surface UI refresh (Next.js web + native GPUI desktop companion). It is strictly
  an auxiliary UI state overlay and never replaces canonical JSONL or base document writes.

Because both sides talk through this file format rather than modifying each other's source files,
upstream can evolve GTM skills, playbooks, and MCP tools while this fork evolves interactive UIs,
agent steering, and new frameworks independently.

## Automated Guardrails

1. **Boundary check (`extensions/check-upstream-boundary.mjs` + `.github/workflows/fork-boundary.yml`):**
   Every PR targeting `main` (except `sync/*` branches) is checked automatically to confirm it
   modifies zero upstream-owned files. Because `fork-boundary.yml` triggers on `pull_request`,
   configure GitHub branch protection on `main` (requiring pull requests and the boundary check) so
   direct pushes to `main` cannot bypass this guardrail. Run locally before opening a PR:

   ```bash
   node extensions/check-upstream-boundary.mjs --base origin/main --head HEAD
   ```

   If an intentional upstream patch is ever required, run with `--allow-upstream-edits` and document
   the reason in the PR description.

2. **Fork OpenUI & GPUI CI (`.github/workflows/fork-openui.yml`):**
   Runs on pushes to `main` and every pull request, verifying `frontend/openui/` (`npm ci`,
   `typecheck`, `lint`, `test`, `build`) and `extensions/gpui-desktop/` (`cargo test` with Linux
   GPUI system dependencies).

3. **Automated upstream sync (`.github/workflows/sync-upstream.yml`):**
   Runs weekly (Mondays 09:00 UTC) and on demand via **Actions -> Sync Upstream -> Run workflow**.
   It fetches `https://github.com/gtm-week/gtm-brain.git` (`main`), merges `upstream/main` into a
   dedicated `sync/upstream` branch, and opens a PR into `main` without ever force-pushing `main`.

## Manual Local Upstream Sync

Always merge upstream via a sync branch and pull request. Never rebase `main`.

```bash
# 1. Add upstream remote once
git remote add upstream https://github.com/gtm-week/gtm-brain.git

# 2. Fetch latest upstream and origin state
git fetch upstream main
git fetch origin main

# 3. Create a sync branch from origin/main and merge upstream/main
git checkout -B sync/upstream origin/main
git merge --no-edit upstream/main

# 4. Run upstream and fork checks
node --test 'plugins/gtm-brain/test/*.test.mjs'
node --test extensions/check-upstream-boundary.test.mjs

# 5. Push sync branch and open a merge PR into main
git push -u origin sync/upstream
gh pr create --base main --head sync/upstream --title "Sync upstream gtm-week/gtm-brain"
```

## MIT Attribution and Standalone Product Path

Upstream `gtm-week/gtm-brain` is licensed under the MIT License (`LICENSE`). Keeping fork code
isolated under `frontend/openui/` and `extensions/` gives two clean long-term options:

1. **Stay synced as a fork:** Keep absorbing new upstream GTM Brain playbooks, lessons, and ontology
   improvements every week with zero merge conflicts.
2. **Spin out as a standalone product:** Extract `frontend/openui/` and `extensions/` cleanly into
   a dedicated repository (or keep upstream bundled while preserving the original MIT copyright
   notice and `LICENSE` attribution to `gtm-week/gtm-brain`).
