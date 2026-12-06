# Project assessment and higher-ed demo readiness: 2026-12-05

Basis: four read-only reviews (front-end duplication, security, architecture and code, agents and functionality) of `main` at `cfa5529`. Security was a sampled review, not a penetration test. I did not run the full test suite (the root portion alone ran longer than three minutes) or any server; `npm run pmo:validate` passes and `npm audit --omit=dev` reports 0 vulnerabilities across 242 production dependencies. Figures are approximate (`wc` over source files).

Each recommendation below is a roadmap step in epic 7.10 ("Industry demo readiness") or an addition to an existing step; ids are listed in section 9.

## 1. Summary

The platform is stronger than the surface suggests and the surface is more fragmented than it needs to be.

- **Strong:** the server-side trust layer (authentication, authorization matrix, consent, field-level encryption, signed audit log, proposal and approval pipeline with step-up), the model gateway, 100+ platform-server test files, a threat model, clean dependency graph (73 packages, 205 edges, no cycles).
- **Weak:** four-to-five overlapping front ends, fixture-only experiences presented beside API-backed ones, "AI agents" that are deterministic rules with no model in the loop, no evals, no one-command server-backed demo, and no buyer-facing trust evidence (pen test, HECVAT, DPA, retention statement).
- **Process weight:** 600 steps, 160 roadmap, a 21k-line `plan.json`, branch+PR+finish per step. For one developer this protects scope but a large share of the repository is governance and tooling.

## 2. UI: the duplication is real

Your instinct is right. The words portal, suite, demo, prototype, showcase, shell and pilot name overlapping things, and the code overlaps with them.

| Surface | What it is | Size | Data | Verdict |
| --- | --- | --- | --- | --- |
| `ui-suite` + `ui-kernel` + 23 `ui-*` modules | Composed product; role modules over the platform API | ~16k | API, fixture fallback | **Keep. This is the product and the demo surface.** |
| `ui-prototype` | Frozen one-shell design study | 4.5k | Fixtures | Freeze, retire after parity (step 5.2.3) |
| `packages/student-portal` | Learner portal, 5 themes, i18n | 11.4k | Fixtures only | Freeze, port themes/i18n/accessibility, then retire |
| Root `src/` ("Opening Portal") | Legacy role shell, studios, marketing pages | ~35k | Fixtures | Keep marketing pages only; freeze studios; migrate over time |
| `suite-showcase` | Sales stories, four role apps | 1.1k | Synthetic | Keep as the sales layer; rebuild on the shared persona seed |
| `student-shell` | A visit observer with no UI | 133 | demo-state | Merge into `demo-state`; the name misleads |
| `module-launcher` | Localhost dev launcher | 0.8k | N/A | Keep, label as developer tool |

Clearest duplicates: ui-prototype journeys (student, staff, lifecycle) against ui-student and ui-suite; root `student-domain.js`/`portal-data-*` against student-portal; suite-showcase, ui-suite and the root app all presenting role views of the same domains.

Smaller duplications that matter:

- Two different `tokens.css` (root 206 lines, `shared-personalization` 542 lines).
- About eight private copies of `escapeHtml`, although `shared-ui` is the canonical home (rule G-010).
- Persona fixtures (Priya Shah, Mateo Brooks) hard-coded in several places; `demo-state` is meant to be the one seed but only some surfaces use it.
- `student-portal/src/main.js` (4.7k lines, 2 test files) and root `style.css` (8.7k lines).

Proposed vocabulary (recorded in the decision step):

- **Portal:** the signed-in product for one audience (student portal).
- **Suite:** the composed product (`ui-suite`).
- **Module:** one `ui-*` package.
- **Shell / kernel:** chrome and state only.
- **Demo:** scripted, seeded, resettable sales material with no production logic.
- **Showcase:** sales narrative with synthetic metrics only.
- **Prototype:** frozen fixture-only design study.
- **Pilot:** a customer trial only; never a package prefix.

## 3. Security

No critical or high findings in what was reviewed. Medium findings:

1. `student-portal/src/main.js:3253-3258` interpolates student name and branding into `innerHTML` unescaped; a roster import is a stored-XSS path. Also check `suite-showcase/src/main.js:51,97`, `auto-demo.js:85`, `student-portal/src/main.js:3976`.
2. No CSP or security headers on static front ends (`ui-suite/vercel.json` has no `headers`).
3. No explicit Origin / `Sec-Fetch-Site` check on mutating routes (defence in depth; SameSite=Lax and JSON-only already help).
4. Rate limits are in memory and per IP; `trustProxy` takes the last forwarded hop, correct only behind exactly one proxy.
5. Local-mode fallback leaves protected columns unencrypted; correctly gated to loopback and non-production, but demo and staging must never run as local mode.

Low: container images pinned by tag not digest (`deploy/authentik`), GitHub Actions pinned by tag not SHA, feedback screenshots may capture student PII (confirm retention), confirm LLM redaction covers student IDs, SSNs, aid and health text.

Done well: fail-closed request ordering, timing-safe comparisons, AES-256-GCM field encryption with key rotation, HMAC-signed audit checkpoints, authorization-matrix tests, secret references only in setup, Gitleaks in CI, dev tokens refused outside local mode.

What a buyer's IT/security reviewer will ask for that does not exist yet: penetration test, accessibility audit (VPAT/ACR), HECVAT or SOC 2 roadmap, DPA and FERPA school-official terms, retention and deletion policy, an LLM vendor data-handling statement. Steps 7.4.x already list pen test, accessibility audit and legal review; this report adds a consolidated "trust pack" step so they are assembled into one artifact.

## 4. Architecture and codebase

- 73 packages. 33 are `ui-*`. Ten are under 270 source lines (`ui-health` 59, `student-shell` 62, `admissions` 89, `enrollment` 110, `programs` 162, `business-operations` 189, `food-plans` 203, `student-health` 227, `parking` 255, `shared-personalization` 267) and about 20 more are under 500.
- Likely overlapping domain concepts (judged from names and sizes, not diffed): aid (`student-aid`, `aid-eligibility`, `finance-operations`); identity and records (`people`, `student-records`, `student-id`, `student-academics`); rules (`policy-engine`, `compliance`); demo data (`demo-state`, `synthetic-data`, `institution-twin`); intents (`proposals`, `intent-experience`).
- `platform-server`: 93 source files, 105 test files, but a flat `src/` of about 200 files, `api.js` at 1,742 lines, and persistence as JSON file stores (Postgres is planned in 7.2/7.5, not the default).
- Tests are plentiful where it matters; weak spots are `student-portal`, `ui-prototype`, `file-ingestion-manager` (`main.js` 1.7k lines, 4 tests), `synthetic-data` and `institution-twin` (1 test file each). Full `npm test` is too slow to run routinely.
- Zero TODO/FIXME markers. No `dist` tracked in git. The working directory is about 9.8 GB against a 172 MB `.git` and 117 MB `node_modules`; the remainder is unexplained and should be found.

## 5. Agents and AI

- The governance around AI is real and well tested: model gateway (fallback, minimization, restricted topics, canary tests), proposal pipeline (step-up, consent re-check at execution, outbox, audit).
- The agents are not. The 16 agents in `agent-runtime` are rule code; `docs/AI-NATIVE-ALIGNMENT-PLAN.md` itself says "No model drives them yet". Only the PMO Q&A agent calls a model, and it has no tools.
- Three parallel routes originate proposals: the server work-unit route, the browser-side desk (agent-runtime plus a regex `interpret.js`), and the `/ai/route` classifier. The server never imports `agent-runtime`, so server-recorded proposals carry no agent rationale.
- No eval harness: no golden sets, no accuracy measurement, no red-team suite beyond the PMO canary.
- For an "AI-native" claim to survive a technical buyer: one real model-driven agent end to end, rationale and citations recorded on the proposal, one proposal-origination path, an eval suite with a CI gate, and a key-free recorded mode so the demo works offline.

## 6. Functionality by lifecycle stage

| Stage | Maturity | Note |
| --- | --- | --- |
| Identity, audit, policy, retention, tenancy | Real | Strongest area |
| Register and schedule | Partial, strongest | Executors and API-backed scheduler; real-term data waits on a registrar extract (4.4.10) |
| Apply and admit | Partial | API-backed applicant and admissions modules |
| Aid | Partial | Readers and executors; aid provider client is a stub |
| Enroll | Partial | Executors; 7.3.10 still roadmap |
| Bill | Partial | Office decisions on the API; no live payment rails |
| Support, graduate and records | Partial | Proposals and certificate documents exist |
| Recruit | Modeled to partial | No CRM connector |
| Teach and grade | Modeled | Educator journey is demo-only; LTI works against a simulated platform; no grade passback |

Integrations: Ed-Fi is the one real SIS path and is proven only against an in-memory mock; CSV/Ed-Fi import works; there is no live LMS roster/grade, ERP, billing or aid connector.

## 7. What is needed to demonstrate to the higher-ed industry

Ordered so each stage unlocks a demonstrable result.

**Stage 1: One front door (about 2 weeks).** Declare `ui-suite` the demo surface; freeze `ui-prototype`, `student-portal` and the root studios with a banner; fix the portal XSS; one persona seed; one command that starts platform-server (demonstration data), `ui-suite` and the showcase together.

**Stage 2: A story that survives scrutiny (about 2 to 3 weeks).** Three scripted provost journeys on the API: program health and degree progress; enrollment and yield from application to enrolled; schedule capacity with an AI-built schedule and approver. Leave-behind built from `suite-showcase` using the same seed so numbers match what the buyer sees.

**Stage 3: AI you can defend (about 3 to 4 weeks).** One model-driven agent with server-recorded rationale and citations, one proposal-origination path, eval suite with a CI gate, recorded mode for offline demos, an explainable trace view of "what the agent saw, proposed, who approved".

**Stage 4: Trust pack (about 2 weeks of work plus external lead time).** Security headers and CSP, Origin checks, shared-store rate limiting, penetration test, accessibility audit and VPAT, HECVAT answers, DPA and FERPA school-official terms, retention and deletion policy, LLM vendor data statement.

**Stage 5: Credibility with real data.** The SIS partner supplies an Ed-Fi or CSV extract and the financial-aid partner supplies aid awards and eligibility (step 7.10.22); run the dry run (7.7.1) and show their own data in the suite. This is what converts interest to a pilot. A real LMS grade passback would be the next-most-asked-for capability.

**Stage 6: Sustainability (in parallel).** Split `api.js`, put persistence behind one store interface, merge the micro-packages, speed up `npm test`, archive completed plan steps, and decide the root app's future.

## 7a. The module atlas

Examined from the repository source, because the deployed page (`https://highered-one.vercel.app/#/atlas`) is a client-rendered shell: a plain fetch returns only the title "HigherEd - Pilot suite" and none of the atlas content. I did not run the app or open it in a browser, so the on-screen layout is unreviewed; the review below is of the contract and design documents behind it (`src/contracts/module-atlas.generated.json`, `packages/ui-suite/src/atlas.js`, `docs/plans/MODULE-ATLAS-DESIGN.md`, `docs/plans/ATLAS-GAP-COVERAGE-2026-12-04.md`). It does not establish that the deployed site matches `main`.

- **The atlas is the right artifact to show an industry audience**: 24 modules by 39 roles, 172 applicable cells, with each cell's state from the registry. It is generated from the code, so it cannot silently overstate coverage.
- **Coverage is honest and thin**: by the contract on 2026-12-06, 43 of 172 cells are live on the API (about 25 percent), 34 are demo-only, none are fixture-only and 95 have no screen (83 with open work, 12 gaps). An earlier version of this report said 21 live (about 12 percent); that came from an older snapshot and the atlas has since moved. A buyer who opens the atlas will see this at once, so the demo script should lead with the live cells.
- **Correction (2026-12-05)**: an earlier version of this report said the atlas registry test fails on `main`. That was wrong. I ran it in a worktree whose `node_modules` symlink resolved workspace packages to an older checkout, so routes such as `student/profile` looked missing. CI passed on a clean tree, and step 7.10.18 was removed.
- **Process cost**: each of the 96 no-screen cells has its own decision step and pull request (open pull requests 626 to 630 are single cells such as one role for one module). Most outcomes repeat three rules: contextual read, exclude proxy, exclude admin by least privilege. A rule table applied in one reviewed change would replace dozens of pull requests (step 7.10.19).
- **AI-first rule (G-037)** is a sound stance, and it links to the agents finding: the "shared Ask/read result" that replaces dedicated screens is only convincing if a model drives it (step 7.10.8).
- **Vocabulary and labelling**: the deployed suite is titled "Pilot suite", which conflicts with the owner's rule that pilot means a customer trial. The suite should label each screen live, sample-data or demo-only from the contract (step 7.10.20).
- **Not verified**: whether the deployed build is current, and whether the atlas screen is usable on mobile or accessible.

## 7b. Owner decisions recorded 2026-12-05

- Demo surface: **ui-suite**, confirmed (step 7.10.1).
- Lead buyer: **provost**. Journeys are program health and degree progress, enrollment and yield, and schedule capacity with an AI-built schedule (step 7.10.11).
- Design partners: an **SIS partner** and a **financial-aid partner** (step 7.10.22). Stage 5 no longer waits on finding a partner; it waits on agreeing each extract.
- Atlas batching: **recommendation is to batch** (step 7.10.19). Of the 96 no-screen cells, 43 resolve to exclusion or least privilege, 36 to a contextual read and 16 to a proxy exclusion (one other). Record those three rules, apply each in one reviewed change, and keep individual steps only for cells that need a real screen. Batching grants no entitlement; every outcome remains a recorded exclusion or read-only rule.
- Test suite: **split into smaller pieces** (step 7.10.16). Finding while scoping it: the `test` script passes an unquoted `src/**/*.test.js` to `sh`, which expands one directory deep, so 27 top-level `src/*.test.js` files are skipped and nothing else in `package.json` or the workflows references them (step 7.10.21 fixes this first). Not yet run to see how many of them pass.

## 8. Decisions still open

1. Review pull requests 636 (7.10.12) and 637 (7.10.14), which record these decisions. 7.10.12: of seven proposed package groups only institution-twin into demo-state is accepted (after the archive migration); the others are kept because merging mixes student, institution and shared scopes (G-018) or the packages do not overlap. The diff found three real defects instead, now steps 7.10.26 to 7.10.28. 7.10.14: archive completed steps as hash-verified stubs (a prerequisite for any package merge, because validation checks every historical step for existing modules and evidence) and run lighter checks on plan-only pull requests; the generic part goes upstream first (7.10.23).
2. For the partners: what each will supply, in what format, and whether staging data may be real or must be de-identified (step 7.10.22).

## 9. Steps added

| Step | Title |
| --- | --- |
| 7.10.1 | Decide the single demo surface, freeze list and UI vocabulary |
| 7.10.2 | Escape student-portal shell output and ban raw `innerHTML` |
| 7.10.3 | Consolidate duplicate HTML-escape helpers into shared-ui |
| 7.10.4 | Add security headers to front ends and Origin checks to mutating routes |
| 7.10.5 | Reconcile the two design-token files |
| 7.10.6 | One persona seed for every surface |
| 7.10.7 | One command for a server-backed buyer demo |
| 7.10.8 | Model-driven agent on the server with recorded rationale |
| 7.10.9 | Agent and classifier eval harness with a CI gate |
| 7.10.10 | Buyer trust pack |
| 7.10.11 | Scripted provost journeys and leave-behind |
| 7.10.12 | Decide micro-package consolidation |
| 7.10.13 | Split platform-server routes and put persistence behind one store interface |
| 7.10.14 | Decide plan archiving and lighter plan-only checks |
| 7.10.15 | Shared-store rate limiting and trusted-proxy documentation |
| 7.10.16 | Split the test suite into smaller pieces |
| 7.10.17 | Port student-portal capabilities and retire it |
| 7.10.18 | (removed: based on a false finding) |
| 7.10.19 | Settle the remaining atlas cell decisions by rule instead of one pull request per cell |
| 7.10.20 | Show buyers what is live: label live, fixture and demo-only screens |
| 7.10.21 | Run the root src tests that npm test skips |
| 7.10.22 | Partner-shaped synthetic SIS and financial-aid data path |
| 7.10.23 | Upstream PMO: archived-step schema, loader and pmo archive command |
| 7.10.24 | Migrate completed steps to the plan archive and update plan readers |
| 7.10.25 | Lighter CI checks for plan-only and docs-only pull requests |
| 7.10.26 | Remove cross-package relative imports from aid-eligibility |
| 7.10.27 | One exact-money module for student-aid and finance-operations |
| 7.10.28 | (removed: the two published.js files share only an import, a memo helper and one line; a shared module is not justified) |
| 7.10.29 | Merge institution-twin into demo-state as a sub-export |
| 7.10.30 | Banner and freeze the superseded front ends |
| 7.10.31 | ui-suite role modules read the persona seed |
| 7.10.32 | Catalog demo reads the persona seed |
| 7.10.33 | Persona figures match between ui-suite and suite-showcase |
| 7.10.34 | Fix the stale module-split tests and stop skipping them |
| 7.10.35 | Parity test for the aid-eligibility local readers |
| 7.10.36 | Declare the policy-engine dependency of aid-eligibility and fix its test import |
| 7.10.37 | Delete the exact-money re-export wrappers once the plan archive lands |
| 7.10.38 | ui-kernel: remove the shell brand pilot wording and show the state label in the shell |
| 7.10.39 | Build the ui-suite Content-Security-Policy from the API address |
| 7.10.40 | Seed personas for the remaining suite roles |
| 7.10.41 | Demonstration applications and offers, so application to enrolled runs from the server |
| 7.10.42 | ui-suite passes the state label to the shell |
| 7.10.43 | Refresh the module atlas plan snapshot |
| 7.10.44 | The suite's Ask drafts a schedule plan through the server agent |
| 7.10.45 | Fix the E06 test that fails with ECONNRESET |
| 7.10.46 | test:changed also selects packages whose tests read other packages by path |
| 7.10.47 | The approver sees what the agent read and why |
| 7.10.48 | Free-text masking and personal-data identification are rules in the data dictionary |

Not duplicated here: 5.2.3 (retire `ui-prototype` after parity), 7.4.x (pen test, accessibility audit, legal), 7.5.x (production operations), 7.6.2 (end-to-end tests on Postgres), 7.7.1 (dry run).

**Update 2026-12-06 (owner decision):** nothing waits on partner data or on lawyers. The demo and the partner data path use synthetic data (7.10.22); the trust pack (7.10.10) holds technical evidence only; every legal and contract item is collected in one later task, 7.8.4, with 7.4.6 and 7.8.2, and nothing depends on it. Masking and personal-data identification become rules owned by the data dictionary (7.10.48). Stage 5 above therefore starts on synthetic partner-shaped data and swaps in real extracts when a partner is ready.
