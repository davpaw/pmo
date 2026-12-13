# Directly runnable Module Atlas

Owner request, 2026-12-13: “make atlas a directly runnable package”.

## Outcome

Create `packages/module-atlas` (`@highered/module-atlas`) from the working Atlas in `packages/ui-suite`. From the repository root, `npm run dev:atlas` opens Atlas directly at `http://localhost:5200/`; workspace-local `dev`, `build`, `preview` and `test` commands also work. Preview uses port 4200. Both ports are strict and are unused in the current PMO catalog. A running suite or platform server is not required for local demonstration mode.

## Extraction

Move the Atlas view, its state labels and Atlas-specific styles and tests into the package. Export its host view and any state-label helpers still used by the suite through declared package exports and dependencies. Keep the suite's `#/atlas` route working against that same implementation. Preserve the generated contract in `src/contracts/module-atlas.generated.json`; do not fork the data or duplicate the renderer. The standalone entry must not import `suiteModules` or load all role packages merely to display Atlas.

The kernel currently requires a role module even when displaying a host view. Add narrowly tested support for a host-view-only entry if needed, retaining existing role-host behavior and access restrictions. Do not invent an Atlas platform role or use a fake role to get through initialization. Production/platform mode must retain the existing audience restriction and hide delivery details; an unauthorized user cannot bypass it using the standalone URL. Demo mode displays the existing snapshot with its provenance, not a claim of live service health.

Preserve all five layouts, filters, state toggles, cell/module/package drawers and plan-command drafting. Links to suite screens must reach the suite rather than becoming broken local routes. Any required suite location uses existing setup conventions, with defaults for local use and no new secrets. The standalone page retains theme, language, text size and motion preferences, keyboard access, focus restoration, responsive layout and right-to-left support (G-036).

The existing matrix is the intended interaction: comparing many roles and modules visually is the concrete reason for this screen (G-037). This change packages that interaction; it introduces no new domain actions or permissions.

## Integration and scope

Add root `dev:atlas`, `build:atlas` and `preview:atlas` aliases, declare workspace dependencies and update only the required lockfile entries. Register the package/ports with the PMO catalog and existing local launcher discovery. Record local locations in setup-orchestrator using existing configuration conventions; no credentials are needed. Refresh `catalog.generated.json` after the package exists. Add the package to the Atlas package inventory/UI-rendering declarations and keep generated data current. Runtime code must not import PMO source.

## Verification

- Run package tests and build: `npm --workspace @highered/module-atlas test` and `npm run build:atlas`.
- Run suite Atlas/state-label regressions and affected kernel host and authorization tests; verify the suite build.
- Start `npm run dev:atlas` locally and exercise initial load, a filter, a layout switch and a drawer in a real browser. Check narrow layout, keyboard closure/focus return, enlarged text and right-to-left.
- Verify a standalone production build does not load the suite role-module graph; verify authorized and denied platform entry explicitly.
- Run `npm run pmo:build`, `npm run pmo:validate`, `npm run pmo -- check --for-pr`, and Atlas registry verification. Record any pre-existing failures separately rather than weakening checks.

## Existing delivery blocker

At planning time PR #1133 and its preceding merged PR #1132 have failing quality groups. Run 49155634968 identifies existing root failures in showcase service coverage, Atlas package/epic validation, the review-workspace module scope and customer-onboarding metadata provenance, plus auditor UI and provost snapshot failures. These are tracked by 6.1.74; they are not permission to bypass required checks or to fold unrelated repairs into this extraction. The existing 6.1.74 worktree and other unfinished work remain owned by their current branches.
