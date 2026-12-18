# HigherEd: agent and developer guide

The plan of record is `packages/pmo/data/plan.json`; the planning tool is `npm run pmo -- status`. Read the plan before changing anything.
The one front door of the app is the login page printed by `./start.sh`; `./stop.sh` ends what it started.

## "Implement step X.Y.Z"

1. `npm run pmo -- brief X.Y.Z` prints what the step needs: prerequisites, questions, git commands, the files you may change, guardrails,
   tasks, acceptance criteria and the commands that verify it.
2. Ask the questions marked **blocking**, all in one message. Use each non-blocking question's default and record it as an assumption.
3. `npm run pmo -- start X.Y.Z` creates `step/X.Y.Z-<slug>` from an up-to-date `main`. It refuses if a prerequisite is incomplete, the tree
   is dirty or the step is already claimed.
4. Work inside the step's scope. Commit as `[X.Y.Z] summary`.
5. Finish: set the step to `complete` in `plan.json` with `evidence` (paths that exist) and `completedAt`, run
   `npm run pmo -- check --for-pr`, run the verification commands from the brief, push and open a pull request.
6. Any task, with or without a step, ends with the plan updated. Work with no step gets one, added on a `plan/<slug>` branch.

## Rules

- One step per branch: `step/<id>-<slug>` for work, `plan/<slug>` for plan and docs only. Never commit directly to `main`.
- A step may change the packages it lists, its `scope.extra`, `scope.contracts` and `scope.docs`, and its own completion fields in
  `plan.json`. Import another package only as `@highered/<name>` and declare it; a relative import may not leave its package (except
  `src/contracts/**`).
- No secrets in the repository: `.env`, `.env.local` and `dist` are never committed. New functionality that needs configuration is added to
  `packages/setup-orchestrator` in the same change, recording secret references and how each is rotated.
- Deploy only after the owner confirms that deployment. Merging or pushing never deploys.
- Who may sign in or act is decided by rules and the audit ledger, never by a model.
- User-facing text goes through the data dictionary, locale and preferences; a UI change needs an agreed design first.
- Foundational rules are in `packages/pmo/data/guardrails.json`, each with its source and how it is enforced.

## Commands

| Command | Purpose |
| --- | --- |
| `./start.sh` / `./stop.sh` | Start everything and print the login page address; stop it |
| `npm run pmo -- status` | Progress |
| `npm run pmo -- next` | Ready steps ranked |
| `npm run pmo -- brief <id>` | Everything needed to start a step |
| `npm run pmo -- check [--for-pr]` | Scope, imports, plan integrity, commits |
| `npm run pmo:validate` | Plan, guardrails and catalog freshness |
| `npm test` | Every test group, then the coverage check |

Node 24 is the minimum (`.nvmrc`).
