# PMO instructions and UI audit

Evaluated 2026-10-26. Verdict: a useful, tested planning and briefing foundation, with important gaps between the rules it states, the controls it enforces, and the readiness the UI presents. It is not yet a complete delivery-control system.

## Scope and evidence

Reviewed AGENTS.md, .rules.md, PMO project/guardrail/plan data, CLI, validators, git/preflight helpers, views, agent instructions and knowledge builder, Jira handoff, and GitHub Actions. The inspected workspace was at 1813525 on step/4.5.6-publish-sis-sync-results-to-the-platform with an existing uncommitted plan edit. That edit was left untouched. PMO code, AGENTS.md, project rules, guardrails and workflows had no differences from origin/main; the findings therefore also apply to the review branch's main-based implementation.

- All 154 PMO tests passed; `npm run pmo:validate` passed.
- All seven top-level routes, all 204 step detail pages on the audit branch, and all 72 module detail pages rendered through the actual view functions and shared HTML serializer.
- Additional behavior probes reproduced the failures below without changing application code. The start test used a disposable git repository, not the user's checkout. Results are in [pmo-audit-reproductions.json](pmo-audit-reproductions.json).
- Read-only GitHub API inspection returned `protected: false` for main. The rulesets endpoint returned HTTP 403 with an account-upgrade/private-repository limitation.
- Interactive visual, responsive and accessibility review was not completed: the available browser runtime failed to initialize because its `node:process` import was rejected. Render checks are not a substitute for that review. No model request or Jira write was made.

## Findings

### F01 — High: the repository does not enforce the promised main-branch gate

GitHub reports main as unprotected. AGENTS.md requires PRs and calls pmo-guard the check of record, but a workflow by itself cannot require a PR or prevent a direct push. The rulesets API also reported an account-plan limitation. The incomplete status of 6.1.5 accurately records this gap; the remaining problem is relying on an unenforced process as a hard gate.

Evidence: AGENTS.md:19; packages/pmo/data/project.json branching rules; step 6.1.5; read-only `gh api repos/davpaw/HigherEd/branches/main --jq '{name,protected}'`.

Action: complete 6.1.5 using a supported GitHub protection/ruleset configuration and verify direct-push rejection plus required checks. Resolve the account capability separately; do not change repository visibility as an incidental fix.

### F02 — High: test and secret-scan enforcement is incomplete

The only workflow, `.github/workflows/pmo-guard.yml`, runs PMO validation and scope/commit checks. It does not run `npm test`, builds or a secret scanner. G-025 nevertheless describes `npm test` as CI enforcement, and G-023's cited hook only freezes `.env`; it does not scan arbitrary source files for credentials. The workflow targets PRs to main, whereas the Git/rules UI says every PR. A PR targeting a plan branch receives no check from this workflow.

Evidence: .github/workflows/pmo-guard.yml:3; packages/pmo/data/guardrails.json G-023/G-025; packages/pmo/src/views.js Git enforcement text.

Action: complete existing 6.1.18. Document the actual branch coverage and required jobs. Treat tests, secret scanning, code-owner review and branch protection as separate controls.

### F03 — High: start can succeed with an incomplete prerequisite on its actual base

`commandStart` builds its plan/index and preflight from the current checkout, before fetching and switching to main. It does not reload the canonical-main plan after the switch. Fetch and fast-forward failures are explicitly tolerated. The disposable-repository probe completed a prerequisite only on a plan branch, then started its dependent step: start returned 0, but the new step branch contained that prerequisite as roadmap.

Evidence: packages/pmo/src/cli.js:173–214; packages/pmo/src/briefing.js preflightChecks; canonicalMainStart in the reproduction artifact.

Action: refresh refs first, fail on unsuccessful refresh/fast-forward, and make the final start decision against the exact ref from which the branch will be created. Existing PR-time checks are useful but occur too late to make the start promise true. Follow-up 6.1.19.

### F04 — High: code isolation and release semantics have verified holes

The import guard examines only the first import match on each added line. A line containing a permitted `node:fs` import followed by an undeclared `@highered/not-declared` import yields no violation; the same undeclared import alone is caught. Release checks permit package.json by path, without verifying that its only semantic change is a version. The frozen-lockfile exception tests scope.extra, not the promised accompanying dependency change.

Evidence: packages/pmo/src/isolation.js:103, 120–129, 153–170; imports and releaseManifestScope reproductions. These are guard limitations, not examples to apply to production code.

Action: inspect every relevant import declaration, validate manifest/lockfile semantic diffs, and add negative regression fixtures. Follow-up 6.1.20.

### F05 — High: plan integrity is weaker than the stated roadmap-only edit policy

The plan commands protect non-roadmap steps, but the PR guard does not: `checkPlanIntegrity` immediately accepts plan branches. Hand-editing completed history therefore escapes that policy if the resulting plan still validates. On step branches, flattening ignores hierarchy order and root metadata. Reversing another epic's steps and changing plan.updated returned no plan-integrity problems.

Evidence: packages/pmo/src/isolation.js:197–238; packages/pmo/src/plan-edit.js ensureRoadmap; completedPlanEdits and additionalProbes in the artifact.

Action: enforce the same history/edit policy in CI as in plan commands, and explicitly compare protected hierarchy order and metadata. Define a reviewed migration route for genuine corrections to completed history. Follow-up 6.1.20.

### F06 — Medium: schema validation accepts dates and environment shapes that violate the contract

`checkReadyForPr` accepts `completedAt: 'not-a-date'`; it checks only truthiness. General plan validation returns early for complete steps and never requires a completion date. Forty completed steps currently lack dates; the UI explicitly accommodates that legacy state, so any stronger rule needs a migration exception rather than invented historical dates. Separately, `env: { keys: 123 }` passes validation and crashes buildBrief with a non-iterable error.

Evidence: packages/pmo/src/isolation.js:247–253; packages/pmo/src/schema.js:132–138 and env validation; dates and malformedEnvironment reproductions.

Action: validate real calendar dates and typed nested environment fields. Preserve a deliberate legacy-date policy and prevent newly completed work from using it. Follow-up 6.1.20.

### F07 — Medium: the UI presents dependency readiness as verified start eligibility

Overview's “ready to start,” Decisions' “ready,” and step detail's “Can start: yes” use dependency-only readiness. Step detail does not pass live facts to buildBrief, even when its context contains a dirty tree and an existing claim. A fixture demonstrated UI yes versus CLI no for the same step. The current CLI also refuses 7.2.8 because it is claimed and the tree is dirty; the no-facts brief can say yes. The copy area does explain that the CLI adds live checks, but its stronger readiness label still conflicts with that limitation.

Evidence: packages/pmo/src/views.js:91, 204, 216, 235; packages/pmo/src/briefing.js:85–105; readiness reproduction.

Action: label dependency readiness precisely and show actual preflight as verified, blocked, stale or unavailable. Do not render an unqualified yes when facts are missing. Follow-up 6.1.21.

### F08 — Medium: claims and resume do not model the delivery lifecycle

`claimsFor` treats every matching local/remote-tracking branch as a claim, regardless of merge/completion. Sixty completed steps in this checkout still have branches shown as claims. The current branch is also considered a competing claim, while the documented implementation path always says to run start. There is no supported resume command or clear distinction between implemented-on-branch, awaiting review and complete-on-main. Marking a step complete before opening its PR makes those distinctions especially important.

Evidence: packages/pmo/src/node/git.js:24–35; packages/pmo/src/node/live.js branch generation; AGENTS.md:9–11.

Action: classify active versus historical claims, provide an owner-aware resume path, and display branch/PR/merge state separately from plan completion. Avoid adding a second independent source of plan truth. Follow-ups 6.1.19/6.1.21.

### F09 — Medium: several instructions contradict the effective policy

- AGENTS.md's “packages it lists, plus plan.json” omits the supported scope.extra/contracts/docs and generated catalog exceptions.
- Its broad “frozen without a step that names them” wording suggests an override for `.env` and integrity.lock.json; the actual policy never permits `.env` and permits the integrity lock only on a release branch.
- G-013 says never edit pilot-ui; project.json permits it for a step naming that module. A brief for 5.2.3 lists the same pilot-ui glob as both allowed and prohibited.
- The schema permits onboardingReason to explain missing onboarding modules, but briefing still says to include both modules. Step 3.4.1 is a concrete accepted exception reported as missing.
- The agent-instructions header says its source can change through a step or plan branch, although plan branches cannot change that source file.
- The charter requires a plan change to merge before implementation. AGENTS.md lacks that explicit rule, while checks allow an alternate --base. The supported route for scope corrections or stacked PRs is consequently unclear.
- G-032 applies to every task, but the guide does not give a clear evaluation/read-only workflow or define when such tasks need a new implementation step versus a recorded follow-up.

Evidence: AGENTS.md:16–30; packages/pmo/data/project.json frozenPaths; G-013; packages/pmo/src/briefing.js:237–245 and renderBriefMarkdown; packages/pmo/src/agent/instructions.js header and new-work route.

Action: state precedence and absolute versus conditional rules once, then generate effective brief restrictions. Document scope correction, resume, review and audit routes. Follow-up 6.1.21.

### F10 — Medium: freshness is timestamped but not actively managed

The UI bundles plan/catalog data and fetches live.json only once. It has no age threshold, identity/hash comparison with the bundled plan, refresh control or visible malformed-data/error state. plan.updated still reads 2026-10-20; that field is not automatically maintained and is not an assurance of freshness. Live snapshots come from the worktree/build where generated, not from the running platform's health or served work-unit coverage. Catalog and setup-orchestrator also have dev commands with null ports in the catalog and resulting briefs.

Evidence: packages/pmo/src/main.js:77–86; packages/pmo/src/node/live.js; packages/pmo/data/plan.json updated; catalog devWithoutPort reproduction.

Action: distinguish static catalog, worktree snapshot and live service status. Derive or consistently maintain revision metadata, detect mismatch/age, and label unknown ports rather than printing null. Follow-up 6.1.21.

### F11 — Medium: the agent snapshot omits information needed for its advertised advice

`planLines` includes titles, status, effort/risk/value, dependencies and modules, but omits step summary, scope, acceptance, questions, environment, tasks and evidence. The knowledge loader supplies no branch claims or preflight. The charter correctly admits it has no live tools, but also tells it to confirm readiness. The UI suggestion “How do I start step 2.3.1?” points to a completed step. CLI briefs include module gaps, while copied UI briefs omit them because the caller supplies no moduleGaps.

Evidence: packages/pmo/src/agent/prompt.js:21–41; packages/pmo/src/node/agent-sources.js loadKnowledge; packages/pmo/src/agent-panel.js:9–14; packages/pmo/src/views.js:216; agentHasStepAcceptance=false.

Action: provide complete context for the referenced step, explicitly mark unavailable git facts, select suggestions from open steps, and test UI/CLI brief parity where facts are equal. Follow-up 6.1.21.

### F12 — Medium: beta and delivery visibility remain incomplete, with existing plan coverage

There is no Beta view, tag/scope filter or beta-first ranking. Post-beta work whose summary calls it frozen can still appear as ready; rankOpenSteps uses score and dependencies, not a freeze or release gate. These are already recorded in 7.1.2. The UI is intentionally read-only, with plan editing in 6.1.7; that is an unfinished planned capability, not a regression. It also lacks visible Jira intake/handoff state, PR status and an acceptance-to-evidence readiness matrix, so users must leave the app to judge whether work is deliverable.

Evidence: packages/pmo/src/views.js NAV, DEFAULT_UI and Decisions; packages/pmo/src/plan.js rankOpenSteps; steps 7.1.2, 6.1.7 and 6.2.8.

Action: complete the existing beta view/ranking and close-loop steps. Decide deliberately whether richer delivery review belongs in the PMO UI before adding more controls. Keep existing read-only safety until plan editing is implemented through its review gate.

### F13 — Low: malformed route encoding can break initial rendering

`parseRoute('#/steps/%ZZ')` throws URIError because decodeURIComponent has no recovery. On an initial URL with that hash, rendering fails before the normal unknown-step state appears.

Evidence: packages/pmo/src/views.js:309–312; invalidRoute reproduction.

Action: catch decoding errors and show a recoverable route message. Follow-up 6.1.21.

### F14 — Medium: Jira handoff can report success after a failed transition

Handoff validates a step's existence in the cached plan, not whether its branch exists. It trusts the locally synced approval instead of re-reading current approval. It posts a comment and label before attempting the transition; after transition failure it still removes the inbox entry, prints “handed off,” and returns 0. A stale approval or transient Jira error can therefore leave the local and remote states inconsistent. This finding comes from the explicit failure branch in code; no live Jira issue was modified.

Evidence: packages/pmo/src/node/changes.js handoff, especially :105–113; AGENTS.md Jira workflow; agent charter's handoff route.

Action: recheck current approval and target branch, track partial operations, retain failed work and make retries safe. Follow-up 6.2.12.

## Correction order and plan record

1. Finish existing 6.1.5 and 6.1.18: actual main protection, required tests/builds/scans and review ownership.
2. Implement 6.1.19: authoritative start preflight and active claims/resume.
3. Implement 6.1.20: import/release/plan/schema enforcement with the negative fixtures above.
4. Implement 6.2.12: truthful and retryable Jira handoff.
5. Implement 6.1.21: effective instructions, honest UI readiness, freshness, agent context and route recovery. Complete existing 7.1.2 for beta visibility.

This evaluation adds these corrective roadmap steps and this evidence report on a plan branch. It does not claim the defects are fixed, change application code, enable a service, alter GitHub settings or touch the user's pending plan edit.

## Live URL follow-up

After the user supplied `http://localhost:5199/`, connection attempts from this workspace failed for localhost, 127.0.0.1 and ::1, including outside the sandbox. No TCP listener on 5199 was visible to the inspection command. Independently, browser runtime initialization again failed before navigation with `Importing module "node:process" is not allowed in node_repl`. These results describe this agent session's access; they do not establish whether a server is running in another host/session. The interactive UI, visual and accessibility checks remain unverified. No server was stopped or replaced, and no application files were changed.

## Corrective implementation record — 2026-10-27

Implementation and delivery are distinct: a completed step on a review branch still needs review and merge. The earlier enforcement PR #111 was merged into its old prerequisite branch after that branch had already reached main; replacement PR #131 delivers it to main.

| Finding | Corrective step and evidence | Delivery state |
| --- | --- | --- |
| F01 | 6.1.5; GitHub branch-protection API still returns HTTP 403 requiring an account capability or visibility change | Externally blocked; remains incomplete. No billing or visibility change made. |
| F02 | 6.1.18; `.github/workflows/ci.yml`, `secret-scan.yml`, and `.github/CODEOWNERS` | On main; full Node 24 checks and a Node 24.0.0 PMO minimum check (raised by 6.1.55). |
| F03, F08 | 6.1.19; authoritative base refresh, owner resume, historical-claim handling and regressions | On main. |
| F04, F05, F06 | 6.1.20; `import-specifiers.js`, `isolation.test.js`, `schema.test.js` | PR #131 targets main; review required. Historical undated completions have an explicit migration exception. |
| F07, F09, F10, F11, F13 | 6.1.21; shared gap records, effective briefs, complete focused agent context, route recovery, and `snapshot.test.js` / `snapshot-http.test.js` | Implemented on the step branch; review required. Missing, stale, malformed or mismatched facts cannot grant start eligibility. |
| F12 | 7.1.2; phase inheritance, beta-first ranking, filters and the nine-criterion evidence index | Implemented on its step branch; review required. The editor (6.1.7) and automatic Jira completion (6.2.8) remain explicitly planned capabilities. |
| F14 | 6.2.12; `changes.test.js` and feedback client tests for fresh approval, branch existence and retries at every write boundary | Implemented on its step branch; review required. No live Jira issue was changed during these tests. |

The browser connection was retried on 2026-10-27 and still fails during initialization with `Importing module "node:process" is not allowed in node_repl`. The changed PMO views have automated rendering, route, freshness and safe-HTML tests and a production build; interactive visual review remains unverified. Repository Chrome smoke tests run on separate demo ports to avoid existing servers.
