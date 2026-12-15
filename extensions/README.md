# Fork Extensions (`extensions/`)

This folder holds all fork-owned skills, adapters, frameworks, and guardrails for
`Ashish-Soni08/gtm-brain`. Everything placed here is isolated from upstream `gtm-week/gtm-brain`
so upstream syncs merge with zero conflicts.

See [FORK-ARCHITECTURE.md](../FORK-ARCHITECTURE.md) for the full directory ownership and sync
contract.

## Layout

- `extensions/skills/` - Custom fork skills (such as `gtmb-openui`) that do not touch upstream's
  `plugins/gtm-brain/skills/` catalog or plugin version checks.
- `extensions/check-upstream-boundary.mjs` - Zero-dependency guardrail verifying fork PRs do not
  modify upstream-owned files.
- `extensions/check-upstream-boundary.test.mjs` - Unit test suite for the boundary checker.
- Future subdirectories (`extensions/adapters/`, `extensions/frameworks/`, etc.) can be added
  freely without colliding with upstream paths.

## Running the Boundary Check

```bash
# Check changes on the current branch against main
node extensions/check-upstream-boundary.mjs --base main --head HEAD

# Run unit tests
node --test extensions/check-upstream-boundary.test.mjs
```
