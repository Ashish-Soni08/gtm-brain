---
name: gtmb-openui
description: |
  Launch the interactive OpenUI workspace for this GTM Brain to review approvals, account briefs,
  deal health, base documents, and warm-network follow-ups in a live generative UI. Triggers:
  "/gtmb-openui", "open the interactive workspace", "open openui", "launch openui workspace".
allowed-tools: [Bash, Read]
---

# GTM Brain: OpenUI Interactive Workspace

Open the live, generative OpenUI workspace (`frontend/openui/`) against the current GTM Brain
folder so the operator can interact with approvals, account briefs, deal health, base documents,
and warm-network follow-ups instead of reading long chat walls.

This fork skill lives in `extensions/skills/gtmb-openui/` so it never collides with upstream
`gtm-week/gtm-brain` plugin catalogs or version checks during upstream syncs.

## Install or invoke in Codex, Claude Code, or Droid

Copy or symlink `extensions/skills/gtmb-openui` into your workspace's `.agents/skills/` (or your
host's user skills directory), or reference it directly when working inside this repository:

```bash
mkdir -p .agents/skills
ln -sfn "$(pwd)/extensions/skills/gtmb-openui" .agents/skills/gtmb-openui
```

## Step 1: check the folder

Resolve the absolute path of the active GTM Brain folder (the directory holding
`configuration/settings.yaml`, `config/settings.yaml`, or `brain/admin.md`). If the user is trying
the workspace outside an initialized brain, Demo Brain mode starts automatically with zero setup.

## Step 2: start the OpenUI workspace

Run the standalone Next.js workspace in `frontend/openui/`, pointing `GTM_BRAIN_DIR` at the active
brain folder:

```bash
GTM_BRAIN_DIR="/absolute/path/to/your-gtm-brain" npm --prefix frontend/openui run dev
```

To try zero-setup Demo Brain mode without a local folder:

```bash
npm --prefix frontend/openui run dev
```

Open `http://localhost:3000` in the browser.

## Step 3: optional live LLM streaming

By default, Demo Mode streams schema-validated OpenUI Lang locally with zero API keys. To enable
live LLM generation for open-ended GTM questions, export one of:

- `THESYS_API_KEY` (OpenUI Gateway)
- `NEBIUS_API_KEY` (Nebius Token Factory)
- `OPENAI_API_KEY` (OpenAI or compatible endpoint)

## Hard rules

- Never edit existing JSONL memory lines in place; workspace mutations append new validated records
  (with `retracts` when answering open questions) or update base documents with preserved frontmatter.
- Keep `frontend/dashboard/` and `plugins/gtm-brain/` untouched; the OpenUI workspace and this skill
  run strictly from fork-owned directories (`frontend/openui/` and `extensions/`).
