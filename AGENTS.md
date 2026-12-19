# HigherEd: agent and developer guide

The plan of record is `packages/pmo/data/plan.json`; the app that shows it is `npm run dev:pmo` (port 5199). Read it before changing anything.

## "Implement step X.Y.Z"

Before implementation starts, the agent must have one of these explicit sources:

- a supplied pull request to implement against, or
- a supplied requirements markdown file to implement against.

If neither source is supplied, the request is planning-first: create or map a PMO roadmap step on a `plan/<slug>` branch, merge that plan change, then start implementation from the approved step branch.

1. Run `npm run pmo -- brief X.Y.Z`. It prints, for that step: whether it can start, prerequisites, questions, git commands, environment, ports, services, the exact files you may change, guardrails, tasks, acceptance criteria and the commands that verify it.
2. Ask the questions marked **blocking**, all in one message, and nothing else. Use each non-blocking question's default and list it as an assumption in the pull request.
3. Run `npm run pmo -- start X.Y.Z`. It refuses to start if a prerequisite is incomplete, the tree is dirty, the step is already claimed by another branch, or Node is too old. It creates `step/X.Y.Z-<slug>` from an up-to-date `main` (add `--worktree` for a separate directory).
4. Work inside the step's scope only. Commit as `[X.Y.Z] summary`.
5. Finish: set the step to `complete` in `plan.json` with `evidence` (paths that exist) and `completedAt`, run `npm run pmo -- check --for-pr`, run the verification commands from the brief, push, and open a pull request using the checklist. Do this before reporting the task done (G-032).
6. Any task, with or without a step: update the PMO before you say it is done. Work that has no step is not finished until a step exists; add it on a `plan/<slug>` branch (G-032).

## Rules that are enforced

- One step per branch. Branch names: `step/<id>-<slug>`, `plan/<slug>` (plan and docs only), `release/<slug>` (versions and `integrity.lock.json` only).
- Every new request starts on a fresh dedicated branch; never continue coding on an unrelated existing branch. Use `npm run pmo -- start <id>` for implementation branches, and switch to a new `plan/<slug>` or `release/<slug>` branch for plan-only or release-only work.
- Implementation source is mandatory: implementation work starts only from a supplied pull request or a supplied requirements markdown source.
- Every new request must map to an existing PMO step or create a new roadmap step first; implementation begins only after that step exists and its plan change is merged.
- A step may change the packages it lists, explicit `scope.extra`, `scope.contracts` and `scope.docs`, plus completion fields for its own step in `plan.json`. Importing another package needs a declared dependency; relative imports may not leave the package (except `src/contracts/**`).
- Conditional freezes: `packages/ui-prototype/**` requires module `ui-prototype`; `tokens.css` requires `shared-personalization`. `package-lock.json` requires explicit scope plus an accompanying package dependency edit. Absolute restrictions: `.env` and `**/dist/**` are prohibited; `integrity.lock.json` is release-only. Generated briefs show the restrictions effective for that step.
- Never commit directly to `main`. Hooks (`npm run pmo:hooks`) check locally and can be bypassed; the `pmo-guard` workflow is the check of record.
- New functionality that needs configuration, keys, tokens, URLs or locations is added to `packages/setup-orchestrator` in the same change or in a step it names. Setup records secret references, never values, and says how a credential is rotated (G-031). An accepted `scope.onboardingReason` must identify existing coverage when the onboarding modules are omitted.
- Every agent updates the PMO when a task ends: step status, `evidence` and `completedAt` in `plan.json`, or the follow-up added as a plan change, then `npm run pmo -- check` (G-032).
- Deploy to Vercel or to any environment other than the local machine (previews, staging, production, cloud hosts, deploy hooks, or any build or release step that deploys) only after the user confirms that deployment. Approval for one deployment does not carry to the next. Commits, pushes and merges never deploy: the Vercel Git integration is disconnected and `packages/ui-suite/vercel.json` sets `git.deploymentEnabled` to false. Test a change locally before merge (local builds, tests, dev servers and a local image are not deployments). Do not reconnect a Git integration or add a deploy step to CI without the user's decision (G-035, step 6.1.62).
- Foundational rules are in `packages/pmo/data/guardrails.json` (G-001 onward), each with its source document and how it is enforced.

## Changing the plan

Add, re-scope or reorder steps on a `plan/<slug>` branch. The `pmo plan` commands do this without hand-editing `plan.json`: they validate the result, change only the text they name, and run only on a plan branch (`--dry-run` checks anywhere). Only roadmap steps can be changed or removed; ids, status and completion fields are never set this way. Every open step needs modules, effort, risk, value, acceptance criteria and, where relevant, questions, dependencies and environment. Run `npm run pmo:validate` after editing. When package structure changes, run `npm run pmo:build` and commit `catalog.generated.json`.

## Resume, review and evaluation

Merge new or corrected plan scope before implementation. `pmo start` reads the refreshed canonical base, which defaults to `origin/main`. Dependent review-only PRs may use `--base origin/step/<id>-<slug>`; merge ancestors before retargeting to main, and use the same base for `pmo check`. Re-running start on the owner branch resumes it with existing work retained. Merged historical branches are not active claims. A step marked complete on a review branch is an implementation claim; it is delivered only after review and merge.

For read-only evaluations, inspect first and record findings and corrective steps on a `plan/<slug>` branch before reporting completion (G-032). Source fixes use their own step branches. Plan branches may edit PMO data and docs, but cannot edit this guide or the agent charter source. The UI shows cached plan data and separately dated worktree facts; neither proves live service health. Re-run brief/start for machine eligibility. Branch protection must be verified in GitHub; step 6.1.5 tracks activation.

## Runtime

Node 24 is the minimum: `.nvmrc` pins it, CI runs only Node 24, and `pmo start` refuses older versions (`node.min` in `packages/pmo/data/project.json`).

## Commands

| Command | Purpose |
| --- | --- |
| `npm run pmo -- status` | Progress by workstream |
| `npm run pmo -- next` | Ready steps ranked by decision score |
| `npm run pmo -- list --status roadmap` | Filter steps |
| `npm run pmo -- brief <id>` | Everything needed to start a step |
| `npm run pmo -- start <id>` | Create the step branch |
| `npm run pmo -- check [--for-pr]` | Scope, imports, plan integrity, commits |
| `npm run pmo -- plan template [step\|epic\|workstream]` | Print the skeleton of a new step, epic or workstream with the allowed values |
| `npm run pmo -- plan add --epic <id> (--file step.json \| --json '{...}') [--dry-run]` | Add a roadmap step to an epic; with no `--file` or `--json`, in a terminal, it asks for each field and confirms before writing |
| `npm run pmo -- plan set <id> (--file changes.json \| --json '{...}') [--dry-run]` | Change fields of a roadmap step; `null` removes a field |
| `npm run pmo -- plan remove <id> [--dry-run]` | Remove a roadmap step that nothing depends on |
| `npm run pmo -- plan epic --workstream <id> (--file epic.json \| --json '{...}') [--dry-run]` | Add an epic with its first step |
| `npm run pmo -- plan workstream (--file workstream.json \| --json '{...}') [--dry-run]` | Add a workstream with its first epic and step |
| `npm run start:app` / `npm run stop:app` | Run or stop the real app with sign-in as the entry, on one `127.0.0.1` origin (the demo stack: platform API with local simulated sign-in, ui-suite on 5181 and showcase on 5182); open `http://127.0.0.1:5181/` |
| `npm run pmo:validate` | Plan, guardrails and catalog freshness |
| `npm run pmo -- agent setup` | Save the key for the Ask the PMO Agent window to `.env.local` (also `agent status`, `agent prompt`) |
| `npm run pmo -- changes sync` | Read Jira feedback that a product owner approved into the local inbox (also `list`, `show <KEY>`, `handoff <KEY> --step <id>`) |
| `npm run serve:feedback` | Start the gateway that files circled-screen feedback in Jira (setup in `.env.example`) |

## Jira feedback workflow (HEDFB)

`packages/pmo/data/jira.json` is the specification; `npm run pmo:validate` checks it against the names the code uses. Building the workflow on the Jira site is part of setup: `packages/setup-orchestrator` (`src/feedback-workflow.js`, `src/feedback-adapter.js`) lists it, asks the Jira admin to confirm it, and does not treat the connection as configured until they do. A test fails if it differs from `jira.json`. Change the workflow in both, in one step.

| Transition | From | To | Moved by |
| --- | --- | --- | --- |
| Create | (start) | New | gateway |
| Start triage | New | Triage | product owner |
| Ask reviewer | Triage | Needs Info | product owner |
| Reviewer replied | Needs Info | Triage | product owner |
| Approve | Triage | Approved for Build | product owner |
| Decline | New, Triage, Needs Info, Approved for Build | Declined | product owner |
| Hand off | Approved for Build | In Delivery | PMO automation |
| Withdraw approval | Approved for Build | Triage | product owner |
| Complete | In Delivery | Done | PMO automation or product owner |
| Reopen | Done, Declined | Triage | product owner |

- New issues start in New. There is no To Do status.
- Approve needs the approval checklist and an approver who is not the reporter. Decline needs a comment giving the reason. Withdraw approval is blocked once the issue has the `pmo-handed-off` label.
- The PMO moves an issue only by Hand off (`pmo changes handoff`), which looks the transition up by its target status, so Approved for Build must lead to In Delivery. In Delivery must never lead back to Approved for Build.
- Nothing in Jira changes the repository; an approved change reaches `main` only through a plan step and a reviewed pull request.

## CI and required checks

Every pull request runs pmo-guard (`guard`), the Node 24 full quality run and a separate Node 24.0.0 PMO minimum check (`quality`), and the Gitleaks scan (`secret-scan`). Pushes to main also run quality and secret scanning. CI uses the compressed public catalog fixture in packages/pmo/test-data rather than requiring another local project.

Main has two repository rulesets (Settings > Rules); only `Protect main` is active. `Protect main` requires a pull request and the `guard`, `quality` and `secret-scan` checks, dismisses stale reviews on push, and blocks force pushes and deletion; repository admins can bypass it on a pull request only, never by pushing. It requires no approving review and no code-owner review today, because there is one developer and an author cannot approve their own pull request. `ProtectMain` (linear history and a required Production deployment) is disabled, so a merge needs no deployment; the owner merges with `gh pr merge <n> --squash --delete-branch --admin` once the checks pass. Pull requests get no Vercel check or preview. Because of that owner bypass, a direct push by the owner is not blocked by GitHub; the rule is to open a pull request anyway (steps 6.1.5 and 6.1.37). Verify with `gh api repos/davpaw/HigherEd/rules/branches/main`.

A second developer, a fork or a customer deployment must require approvals again. Set `required_approving_review_count` to 1 and `require_code_owner_review` to true in the `Protect main` ruleset (`gh api -X PUT repos/<owner>/<repo>/rulesets/<id> --input rules.json`, sending the full `rules` list with only the `pull_request` rule changed), and keep the `.github/CODEOWNERS` entries current.

## Pull requests in the PMO

After creating or updating a PR, run `npm run pmo -- prs sync`. The PMO also refreshes PR tracking when opening the local app and when running `brief`, `next`, `start`, or `build --git`. It uses the existing `gh auth` session and configured `origin`; never put GitHub tokens in plan files or public data.

Plan/scope PRs appear as pending decisions and block the steps whose scope or prerequisites they change. Proposed new steps remain proposals until the plan PR merges. Implementation PRs show review/merge delivery on their existing step; they do not create duplicate decision steps. New findings still need follow-up plan steps, linked with `dependsOn` where appropriate.

For a prerequisite not inferable from a plan diff, add `requiresPullRequests: [{ "number": 123 }]` to the affected roadmap step using `pmo plan set` on a plan branch. A reference can include `repository: "owner/repo"`; merge verification currently supports this project's repository only. A closed-unmerged PR does not clear a blocker. If it is intentionally withdrawn or superseded, record `dismissedPullRequests: [{ "number": 123, "reason": "The owner withdrew this scope change because ..." }]` through a reviewed plan PR. Do not use dismissal to bypass unapproved work.

`npm run pmo -- prs status` shows the last sync. Missing or stale required state remains unresolved; run `prs sync` to refresh it. A prerequisite clears only after its merge commit is verified on the configured main branch. Readiness on an explicit dependent step base remains subject to these blockers; merge ancestors before retargeting a dependent PR to main. CI uses offline fixtures and does not need GitHub credentials.

## PMO source and completion (G-033, G-034)

`packages/pmo` is an attached copy of **https://github.com/davpaw/pmo**, not an independent fork. Read `packages/pmo/data/upstream.json` and `packages/pmo/CONTRIBUTING.md` before editing its source. Generic requirements and reusable code belong in that source repo: contribute through its plan/step protocol, merge its PR to PMO main, then record a content-bound contribution receipt in HigherEd. Project plans, business integrations, credentials, runtime caches and recovery archives stay here. Source exceptions require a reason approved in the step's base plan. Never export the whole package directory.

Before reporting any implementation finished, commit and push all intended changes, open/update its PR, fetch refs, then run `npm run pmo -- upstream check --verify-remote` and `npm run pmo -- finish`. Finish checks the exact pushed head and PR; report **awaiting review / merge** until main delivery is verified. Run `npm run pmo -- worktrees --check` before cleanup and resolve each owner explicitly. Do not use automatic stashes, recovery bundles, deletion of unfinished work or private configuration as a completion workflow. Historical recovery evidence is retained; normal work must remain committed with an owning step and PR.
