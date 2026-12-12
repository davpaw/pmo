# Demo shell adoption: decisions

Recorded 2026-12-12 on `plan/demo-shell-adoption` (PR #1086). Owner direction from a planning conversation. The steps named here are in `packages/pmo/data/plan.json`.

## Decisions

1. **The demo is the design target for desktop.** `/demo#student/` (the root `src/` app) is preferred over the current kernel default. It stays frozen as the reference (`docs/DEMO-DESIGN-REFERENCE.md`). The modules adopt its shell; modules are not ported into the demo, and no second runtime is built.
2. **Mobile has its own design, not a squeezed desktop.** AI-first and less is more: header, hamburger, AI section, then a few high-level cards that can be asked about through the AI. The rail, demo bar and full panels are desktop only (768px and wider).
3. **Mobile home limit.** At most 5 cards. Every card can be answered through the AI. Nothing else is shown on the home screen. The kernel rejects a module that declares more than 5.
4. **Modules must be easy to add or replace for a role.** Each role package declares a manifest (`module.json`: id, role, entry, enabled, optional `replaces`). The suite builds its module list from the manifests, so no central list is edited. The kernel keeps importing no pilot package.
5. **Mobile never breaks when a module is replaced.** A module may declare `mobile` cards; one that does not gets an automatic condensed card from its landing view, limited by its grants and reads.
6. **Multi-agent git problems are fixed by process and tooling first.** The cause is shared hot files and shared checkouts. Fix: serial markers for steps that edit shared files, catalog regeneration in CI, and refusing to start in a checkout with another session's edits.
7. **No new git version, release or long-lived branch.** No `release/` branch (no version or `integrity.lock.json` change). No `redesign` branch. Work lands on `main` in small pieces behind an opt-in layout, then a flag-flip step.
8. **Fewer PRs and fewer test runs.** Batch related plan changes into one plan PR (folded into 6.1.80). Run CI only for what a PR changes: docs and plan PRs skip the test matrix, other PRs run the groups their paths map to, and the post-merge run on `main` becomes nightly (6.1.83). `quality` must still always report. The path map and the nightly change need owner approval when that step starts.
9. **Run every step in its own worktree** (`pmo start <id> --worktree`), one agent per worktree, until 6.1.80 and 6.1.82 enforce it.

At the time of writing, every check on PR #1086 and on `main` failed to start because of a GitHub billing block, so no CI result exists for these plan changes.

## Order

A (git hygiene) and B (pluggable modules) first. The desktop and mobile tracks then run in parallel. The student role is the pilot for both. Remaining roles migrate one step each, planned in 8.27.29.

| Track | Steps |
| --- | --- |
| A: git collisions and CI load | 6.1.80, 6.1.81, 6.1.82, 6.1.83 |
| B: pluggable modules | 8.1.30, 8.1.31 |
| Desktop | 8.2.5 (rail layout), 8.2.6 (buttons and pills), 8.27.27 (student), 8.2.9 (flip default) |
| Mobile | 8.37.6 (shared patterns), 8.2.7 (module cards), 8.2.8 (mobile shell), 8.27.28 (student) |
| Wrap-up | 8.27.29 (per-role order) |

First to start once the plan PR merges: 6.1.80, 6.1.82, 6.1.83, 8.1.30 and 8.37.6.

## Constraints and follow-ups

- Steps 6.1.80 to 6.1.82 are generic PMO behaviour. Per G-033 they are built in the upstream `davpaw/pmo` repo first and received here with a contribution receipt.
- The flip of the desktop default (8.2.9) happens only after the student pilot is accepted.
- The `entrypoints` branch has two commits not on `main`. Open a PR for it or fold it into a step before the UI work starts.
- Four uncommitted edits under `packages/pmo/src/` appeared in the main checkout during planning, from another session. They are not part of this plan and need an owner.
- Every UI step records its G-036 (locale, language, preferences) and G-037 (AI-first) coverage in its acceptance.
