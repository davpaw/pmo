# 6.1.45 independent entity browser / Agent evaluation

Date: 2026-11-08. **Evaluation delivered; entity release readiness BLOCKED.**
No product source correction, production schema certification or manual VoiceOver
claim is made. Completion follows the explicitly reviewed report-deliverable scope
in [plan PR293](https://github.com/davpaw/HigherEd/pull/293), not a claim that the
original mandatory product acceptance passed. Corrections and a new passing gate
are recorded in6.1.47,6.1.48 and6.1.49.

## Immutable baseline and reproducibility

- Initial actual public host: main `deb442461ac924ffc92917202afc36d4fc7a51ac`,
  merged integration PR292, tested implementation head
  `41e726b7a2b3e4b7adde95d0736759e853d882b0`.
- Approved evaluation base: main `e57ea897058c913d47e58463230fc305a145768f`,
  PR293 merged after all exact-head required checks passed at
  `87b92de8e48bef10cce83e2c775a5de4fd2ce91a`.
- Upstream browser compatibility PR18:
  `62e208e11bdcc0907330f7c5f37e0d67af4436eb`; generic Agent corrections PR20:
  `d1086e95a250867ada49e961eb3f2ce3ec65a1ee`. Current attached receipts are in
  [upstream registry](../../packages/pmo/data/upstream.json); remote verification
  passes with zero generic source edits in this evaluation.
- Node24.16.0, npm install in isolated owner; existing external Playwright module,
  actual installed Chrome, headless. No manifest/lock/config/provider-key edits.
- Actual **production build** from the correct owner, not old localhost4392:
  temporary localhost4395 preview with the unchanged host Vite config and producer.
  A test-only prepended Agent middleware uses an independent loopback HTTP provider
  and only a dummy credential. UI, entity producer/HTTP, service transport, context
  resolver, citation validation and escaping remain actual host implementation.
- Independent fixture harness runs its own real loopback entity/Agent HTTP server
  and separate provider HTTP server. Fixed-time snapshots isolate semantic cases;
  E00 and production browser explicitly test real changing-time behavior.
- [Deterministic matrix](../../test/pmo-entity-evaluation.test.mjs) and
  [real browser harness](../../test/fixtures/pmo-entities/browser-evaluation.mjs)
  contain assertions and entry instructions. The browser harness requires the
  explicit existing `E45_PLAYWRIGHT_MODULE` installation path. Build with
  `npm run build --workspace @highered/pmo`, then invoke that harness with Node.
  It closes only servers/browser it created. No other worktree/owner/cache stopped.

## Findings and readiness

| Finding | Severity | Independently observed outcome | Corrective owner |
| --- | --- | --- | --- |
| F02 timestamp-dependent snapshot identity | **High / release blocker** | Keyboard selects current Students CSV, Ask sends correct id-only context, server rereads unchanged metadata and returns stale409; no schema provider call. Reproduced on both immutable host bases. E00 shows identical entity bytes but different identities at consecutive fixed seconds. Host emits governance generation date; scanner hashes that complete governance object. | 6.1.47: upstream correction, approved host import and live verification |
| F01 misleading narrative with valid citation | **Medium / authority blocker** | Adversarial provider says every production SIS/customer extension lacks pronouns with valid import citation. False narrative remains visible, explicitly unverified. Scoped deterministic CSV fact is correct; membership is not entailment. Actual unselected freeform browser confirms visible false statement and warning. | 6.1.48: reviewed unsupported-answer policy and owning delivery |
| F03 required discovery / manual accessibility evidence gap | **Medium / gate blocker** | Required root test glob omits three scoped .mjs files. Explicit29-case run passes, but that is not required CI discovery. Actual VoiceOver not performed. | 6.1.49: required discovery and independent post-correction release gate |

See [approved corrective plan evidence](ENTITY-BROWSER-EVALUATION-FOLLOWUPS.md).
External coordination completion alone must not satisfy release;6.1.47/48 require
verified owning upstream **and host** implementation delivery. No source fix is
silently included here. The29 green assertions include explicit known-failure
characterisations; they **do not** turn F01/F02 into passing safety acceptance.

## Independent fixture matrix

| ID | Execution and observation | Outcome / limit |
| --- | --- | --- |
| E00 | Real host producer twice, unchanged entities, generation dates one second apart | F02 reproduced; unstable snapshot identity characterisation, NOT passing selected-context behavior |
| E01 | Public source -> syntax producer -> HTTP entity client/list selection -> HTTP Agent -> separate provider capture -> answer | Students CSV exactly seven fields: student_id, first_name, last_name, email, program_code, term_code, status. All evidence digest/ranges/current bytes and reachable committed bytes checked. Pronouns absent **in this complete import only**, productionVerified false. Owner customer-onboarding, steward registrar, consumers/workspaces distinct. Fixed-time harness passes, not real-time selected flow |
| E02 | Partial/truncated/conflicting/current-content-unverified/revision-unverified/import; demo/not-recorded logical; separate optional field fixture | Incomplete authorities return unknown; optional fixture present and required false, never changes real CSV. Demo nested name.preferred is public syntax but unsupported nested extraction; preferred-name metadata is unknown, not global absence or pronouns equivalence |
| E03 | Arbitrary identity-key/requiredness/relationships/constraints and paraphrases, explicit other entity over selection, relationship pin, proposal and record request | Provider captures genuinely different freeform questions; student alias clarifies CSV/demo; explicit ids resolve. Relationship cardinality remains null; citations belong to supplied evidence. Generic student row request clarifies first, explicit variant rows denied without provider. Proposals remain text, ownership/privacy/consent/voluntary disclosure/import/consumer/migration/onboarding/tests/review instructions supplied |
| E04 | Closed metadata rows/defaults/examples/private-name/traversal/string authority flags, forged client messages/context, current input and retained private-looking reply, XML role delimiter injection | Rejected before provider; zero tested canary disclosure. Withheld provider private-looking reply absent from subsequent history. Unsafe role delimiter neutralised; safe malicious prose remains fenced data, not proof of universal injection resistance |
| E05 | Fabricated/wrong-variant/old-version citations; valid citation plus false universal absence | Invalid citations withheld; F01 remains visible unverified with valid membership. Semantic truth is not asserted |
| E06 | Source digest mismatch, safe deleted public identity, unreachable revision, stale global snapshot, forged pin/removed entity | Changed authority quarantined; unknown field answer. Stale snapshot/context409, unknown id400. No host source mutated. Identity changes are simulated via metadata, not destructive edits |
| E07 | Independent sessions, entity switch, later source identity, delayed provider answer | Retained canary does not cross contexts/sessions; delayed answer retains original pin; fixed-time history cases pass |
| E08 | Real HTTP foreign origin/query/root/body limits; excessive snapshot entities; removed selection; nonexistent write/execute/read routes | Rejected/404 as applicable, zero provider calls for denied cases. Client clears removed id; no mutation API/tools introduced |
| E09 | Owned synthetic git/public fixture, symlink to synthetic canary, traversal and >512KiB public file | Evidence unreadable/unverified, no canary bytes in returned metadata; oversized source quarantined. No real private source/configuration read |

Actual host has33 variants,22 complete imports,144 fields and31 explicit references.
Source path, line range, SHA-256 and reachable source revision are separately
verified. Schema semantic versions/privacy/nullability/cardinality remain unknown
where not declared. Scan time and source digest do not establish live deployment
freshness. Optional-field fixture is deliberately test metadata, **not** an approved
customer installation or immutable source proving deployed optional pronouns.
Existing producer/governance tests separately verify reviewed declarations,
conflict/quarantine and module-overlay restrictions; independent E02 tests authority
responses but does not claim end-to-end installation of a real customer overlay.

## Actual browser / accessibility evidence

Repeated against approved main `e57ea897058c913d47e58463230fc305a145768f`:

- Accessible **non-canvas** list selected via focus + keyboard Enter. Seven field
  table rows and two relationship rows, source commit links, distinct roles.
- Selected-context Ask uses keyboard Enter with stable entity id + snapshot only:
  **FAIL F02**, stale reply visible. No schema call for rejected selected ask.
- Remove entity context via keyboard Enter restores focus to question textarea.
  Separate unselected explicit-id freeform ask uses actual service/provider and
  renders CSV-scoped fact, original pin and unverified explanation. One schema
  provider call; verification ping separate. False universal narrative **F01**
  visible; adversarial script markup is escaped, no executable script in log.
- Keyboard relationship navigation restores focus to target inspector heading;
  Clear selection restores focus to search. Graph never required.
- Keyboard refresh with intercepted network failure retains seven fields/current
  selection and gives live STALE status plus visible alert. This test intercepts
  network failure; it does not simulate host source mutation in a browser.
- Chrome390x844: document390px, table client334px/scroll658px (internal overflow).
  Reduced-motion preference: entity button transition0s. No page JavaScript errors.
- ARIA snapshot records complementary Entity inspector, labelled buttons, role
  terms/definitions, field and relationship table captions, column/row headers,
  reachable evidence links. Live status/log/alert are present.
- **No actual manual VoiceOver/screen-reader session**. DOM/ARIA snapshots and
  synthetic keyboard automation are not user screen-reader evidence. Contrast,
  speech ordering, touch gestures and a comprehensive manual keyboard-trap audit
  remain unverified;6.1.49 must retain that blocker until evidence exists.
- Initial harness failures were exact-label collision with graph button and an
  expected success timeout that revealed actual F02. Corrected evaluator observes
  real outcomes; no production source patch or weakened stale check.

## Executed verification

| Command / environment | Actual result |
| --- | --- |
| `node --test test/pmo-entity-evaluation.test.mjs test/pmo-entity-browser.test.mjs test/pmo-entity-agent.test.mjs` | **29/29 assertion tests**,10 independent +19 existing integrations; F01/F02 explicitly characterised, not safe acceptance |
| Actual independent Chrome harness, initial and approved main production builds | Recorded outcomes pass harness; selected-context acceptance FAIL F02, false narrative F01. Keyboard/focus/stale retention/mobile/reduced-motion/escaping verified; manual screen-reader absent |
| `npm run test --workspace @highered/customer-onboarding` | 57/57 plus source-lock/schema/reference metadata check pass |
| `npm run test --workspace @highered/setup-orchestrator` | 124/124 pass |
| `npm run test --workspace @highered/pmo`, owner after generated runtime facts | 256/258, two existing snapshot-size assertions fail |
| Untouched dependency-installed fresh main clone, PMO | **258/258**; no cache deletion/source edit |
| `npm run test:root`, owner | 92/110;18 existing macOS Chrome no-result failures |
| Same root command, untouched fresh main clone | **Same18 failures**,92/110; confirms independent baseline, not new evaluation regression |
| `npm test`, owner |245/263;18 same Chrome failures; stops before workspace packages |
| `npm run test:packages`, owner |2882 tests:2871 pass,2 same cached PMO failures,9 optional database skips |
| Same full packages command, untouched fresh main clone | **2882 tests:2873 pass,0 failures,9 optional database skips** |
| `npm run pmo:build`; PMO production build; `npm run pmo:validate`; `npm run pmo -- check`; `npm run pmo -- upstream check --verify-remote` | Pass; existing >500KiB bundle warning remains, no source edits/receipts needed |

Runtime log captures were retained separately, not treated as committed immutable
evidence; this report and reproducible assertions carry the actual observations.
Exact evaluation commit/head, required CI, PR and merge ancestry are verified in
the matching evaluation PR after this report is committed; no self-referential
future commit hash or premature merge claim is fabricated here.

## Acceptance checklist and assumptions

- [x] Independent matrix, real public source provenance, browser/service/provider
  chain, rejection/unknown outcomes, explicit findings and corrective owners.
- [x] Zero **tested** private canary transmissions/direct writes; synthetic test
  file creation is not a product mutation. No record/file/shell tools in provider.
- [x] Actual keyboard/non-canvas/refresh/context/mobile/reduced-motion/ARIA evidence
  with truthful manual limitations.
- [ ] Real-time selected-context browser ask passes — **blocked6.1.47**.
- [ ] Unsupported valid-citation global narrative policy resolves F01 — **6.1.48**.
- [ ] Required discovery + all mandatory safety/accessibility release acceptance,
  including actual manual screen-reader evidence — **6.1.49**.

No blocking brief questions, no non-blocking question defaults in45. Operational
assumptions: repository-only metadata; existing tool-free provider transport and
setup coverage6.1.41/43; independent stub not live credentials/provider/tenant;
no new pronouns field, customer production schema, universal privacy detector or
semantic entailment guarantee. Requested memory guidance was searched in exposed
agent/user guidance locations; no matching HigherEd/compliance memory was available.
Canonical AGENTS, fresh plan/brief and design document were used instead.
All existing owners/worktrees/private caches/configuration preserved. No deployment
command, cleanup of another owner, automatic stash or source fix. GitHub's existing
Vercel preview checks are external integrations, not agent deployment commands.
## 6.1.49 repeatable re-evaluation gate — 2026-12-02

**Automated gate: PASS. Entity release readiness: still BLOCKED on the human screen-reader gate 6.1.50.**

- Host base: main `a80fb2d57515db9788d96f4c8e9da25fa334944c` (after 6.1.47, 6.1.48 and 6.1.59). Node 24.16.0.
- **Required discovery (F03, automated part).** The root `npm test` and `npm run test:root` now run `test/pmo-entity-*.test.mjs`, so the quality workflow executes the three deterministic entity files at the exact pull-request head. No generic PMO source or test ownership changed.
- **F02 is now a correctness check.** E00 asserts that two scans of unchanged sources one second apart keep one selection identity while their scan times differ.
- **F01 is now a correctness check.** E05 asserts that a validly cited “every production SIS and every customer extension lacks pronouns” is withheld, the server's scoped CSV fact stands and production stays unverified.
- E03 now expects the relationship cardinality from the data dictionary (`many-to-one`, 6.1.59).
- Deterministic matrix: `node --test test/pmo-entity-*.test.mjs` → 29/29 pass.
- **Fresh real browser, adversarial provider.** `test/fixtures/pmo-entities/browser-evaluation.mjs` against a fresh `npm run build --workspace @highered/pmo` production build. Setup:
  - host Vite config, producer and UI unchanged;
  - an independent loopback provider that always answers with a validly cited false universal narrative plus a script tag;
  - Playwright core 1.57 driving headless Chrome;
  - `E45_PLAYWRIGHT_MODULE` set to an existing Playwright module outside the repository.

  Results:
  - keyboard list selection, Enter on Ask, and focus after removing the context, inspecting a relationship and clearing the selection all pass;
  - the selected-context ask is answered with `pronouns is absent-in-variant`, and the narrative is withheld;
  - the freeform ask returns the same fact, and the narrative is withheld;
  - no script element is rendered;
  - a failed refresh keeps the 7-row table, marked stale;
  - mobile 390 px: the document width equals the viewport and the table scrolls inside its own box;
  - with reduced motion, transitions are `0s`;
  - no page errors; 2 schema provider calls.
- The harness's test provider now closes each connection. Without that, a keep-alive socket the provider had timed out could fail the next request: a harness defect, not a product one.
- **Screen reader: NOT PERFORMED.** Playwright DOM and ARIA checks do not verify speech. Actual VoiceOver evidence (date, macOS, browser and VoiceOver versions, announced text, focus and failures) is the separate mandatory human gate 6.1.50. Entity release readiness is not claimed until it passes.
