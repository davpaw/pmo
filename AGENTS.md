# HigherEd: agent and developer guide

The plan of record is `packages/pmo/data/plan.json`; the app that shows it is `npm run dev:pmo` (port 5199). Read it before changing anything.

## "Implement step X.Y.Z"

1. Run `npm run pmo -- brief X.Y.Z`. It prints, for that step: whether it can start, prerequisites, questions, git commands, environment, ports, services, the exact files you may change, guardrails, tasks, acceptance criteria and the commands that verify it.
2. Ask the questions marked **blocking**, all in one message, and nothing else. Use each non-blocking question's default and list it as an assumption in the pull request.
3. Run `npm run pmo -- start X.Y.Z`. It refuses to start if a prerequisite is incomplete, the tree is dirty, the step is already claimed by another branch, or Node is too old. It creates `step/X.Y.Z-<slug>` from an up-to-date `main` (add `--worktree` for a separate directory).
4. Work inside the step's scope only. Commit as `[X.Y.Z] summary`.
5. Finish: set the step to `complete` in `plan.json` with `evidence` (paths that exist) and `completedAt`, run `npm run pmo -- check --for-pr`, run the verification commands from the brief, push, and open a pull request using the checklist. Do this before reporting the task done (G-032).
6. Any task, with or without a step: update the PMO before you say it is done. Work that has no step is not finished until a step exists; add it on a `plan/<slug>` branch (G-032).

## Rules that are enforced

- One step per branch. Branch names: `step/<id>-<slug>`, `plan/<slug>` (plan and docs only), `release/<slug>` (versions and `integrity.lock.json` only).
- A step may change only the packages it lists, plus `plan.json` for its own step. Importing another package needs a declared dependency; relative imports may not leave the package (except `src/contracts/**`).
- Frozen without a step that names them: `packages/pilot-ui/**`, `tokens.css`, `integrity.lock.json`, `.env`, `package-lock.json`.
- Never commit directly to `main`. Hooks (`npm run pmo:hooks`) check locally and can be bypassed; the `pmo-guard` workflow is the check of record.
- New functionality that needs configuration, keys, tokens, URLs or locations is added to `packages/setup-orchestrator` in the same change or in a step it names. Setup records secret references, never values, and says how a credential is rotated (G-031).
- Every agent updates the PMO when a task ends: step status, `evidence` and `completedAt` in `plan.json`, or the follow-up added as a plan change, then `npm run pmo -- check` (G-032).
- Foundational rules are in `packages/pmo/data/guardrails.json` (G-001 onward), each with its source document and how it is enforced.

## Changing the plan

Add, re-scope or reorder steps on a `plan/<slug>` branch. Every open step needs modules, effort, risk, value, acceptance criteria and, where relevant, questions, dependencies and environment. Run `npm run pmo:validate` after editing. When package structure changes, run `npm run pmo:build` and commit `catalog.generated.json`.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run pmo -- status` | Progress by workstream |
| `npm run pmo -- next` | Ready steps ranked by decision score |
| `npm run pmo -- list --status roadmap` | Filter steps |
| `npm run pmo -- brief <id>` | Everything needed to start a step |
| `npm run pmo -- start <id>` | Create the step branch |
| `npm run pmo -- check [--for-pr]` | Scope, imports, plan integrity, commits |
| `npm run pmo:validate` | Plan, guardrails and catalog freshness |
| `npm run pmo -- agent setup` | Save the key for the Ask the PMO Agent window to `.env.local` (also `agent status`, `agent prompt`) |
| `npm run pmo -- changes sync` | Read Jira feedback that a product owner approved into the local inbox (also `list`, `show <KEY>`, `handoff <KEY> --step <id>`) |
| `npm run serve:feedback` | Start the gateway that files circled-screen feedback in Jira (setup in `.env.example`) |
