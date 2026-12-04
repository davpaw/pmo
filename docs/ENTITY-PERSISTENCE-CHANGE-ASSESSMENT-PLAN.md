# Entity persistence discovery and change assessment — implementation plan for PR300

Requested 2026-11-08. **Planning only; awaiting review and merge.** Baseline:
HigherEd main `be053dd1b95adc50dc6f618ad6e2c43254d43773`. No entity fields,
database migrations, production connections, source implementation or deployments
are authorized. Approval of explorer tooling does not approve a proposed field.

## Domain, persona and workflow

Institutional people/student records; product owner, schema/service owner,
registrar/data steward and privacy reviewer. From PMO Entities, identify a scoped
entity variant, inspect persistence evidence, compare a proposed change, and prepare
a reviewed PMO plan proposal. Student self-service disclosure is a possible future
business workflow, not a capability granted to PMO or the People staff directory.

## Reviewed baseline and actual pronouns answer

| Source | What it establishes | What it does not establish |
| --- | --- | --- |
| [People facade](../packages/people/src/index.js) and [directory](../packages/people/src/service.js) | People is an institutional staff/access workspace; the default facade reads synthetic tables. Its own-profile projection separates email visibility and staff roles. | A canonical, complete persisted Person schema or permission to expose student identity/profile values. |
| [Identity matcher](../packages/platform-server/src/person-match.js) | Published Students/Staff import identities are separate `(kind, id)` records; exact verified-email matching refuses ambiguous matches. | A unified Person table, cross-role identity merge or ownership of profile attributes by the authentication provider. |
| [CSV templates](../packages/customer-onboarding/src/templates.js) | This Students import variant enumerates seven columns: student_id, first_name, last_name, email, program_code, term_code, status. It has no pronouns column. Staff is a separate import contract. | Absence in a production SIS, an identity provider, another payload, or a customer extension. |
| [Synthetic people shapes](../packages/synthetic-data/src/gen/people.js) | The inspected student literal has a preferred-name member and no pronouns member; staff construction has dynamic extra properties. | A complete production schema; staff spreads and unsupported nested expressions cannot prove global absence. Preferred name is not pronouns or gender. |
| [Customer declaration tests](../packages/customer-onboarding/src/pmo-declarations.test.js) | A positive optional-pronouns variant is test-only metadata; it leaves Students CSV unchanged. | A delivered field, installed customer declaration or deployed extension. |
| [Postgres migrations](../packages/platform-server/src/postgres-storage.js) and [store selection](../packages/platform-server/src/storage-select.js) | Repository DDL defines platform_kv with store/key/value/version/updated_at and a composite primary key; ledger, records and policy share the table. File storage is an alternative. Application startup does not automatically migrate. | Columns inside serialized value payloads, deployed migration state, row volume, live indexes, or production Person field coverage. |
| [Public entity contract](../src/contracts/pmo-entities.js), [producer](../packages/customer-onboarding/src/pmo-metadata.js), [setup](../packages/setup-orchestrator/src/entity-metadata.js) | Seven finite public source bindings; complete CSV, logical and partial demo variants; reviewed separate customer declarations and drift quarantine. | Automatic persistence/Person discovery or a customer schema extension execution API. |
| [Architecture evidence](../packages/pmo/docs/logical-architecture.md), [Agent authority](../packages/pmo/src/agent/entity-context.js), [evaluation follow-ups](reports/ENTITY-BROWSER-EVALUATION-FOLLOWUPS.md) | Syntax observations are not runtime audits; 6.1.47/48 correct freshness and unsupported universal answers. Current Agent renders facts from closed source-grounded claims, not unrestricted narrative. | Citation membership as entailment, live storage certification, or arbitrary freeform impact explanation already delivered. |

**Current answer:** pronouns is not defined in the inspected complete Students CSV
contract. A complete persisted Person schema was not established by these sources;
production and customer-extension support remain **unknown**. A missing SQL column
cannot prove absence inside serialized payloads. Do not answer “we do not capture
pronouns anywhere.” Do not publish personal values in the metadata or this plan.

Reviewed [published academic records](../packages/student-records/src/published.js),
[retention controls](../packages/platform-server/src/retention-storage.js),
[compliance service boundary](../packages/compliance/src/index.js) and
[Agent session service](../packages/pmo/src/agent/service.js) separately.
Storage, academic records, event/audit, consent and retention boundaries must be
traced to their owning serializers/readers and services, not inferred from table
names. Agent session history is not institutional memory or a person-profile store.
Review public contracts only; never inspect private runtime caches to fill gaps.

## Quick inspector experience

Reuse existing entity selection, variant grouping, provenance, refresh, static
fallback, non-canvas tables and versioned host binding. No new widget/plugin system.

1. **Persistence** in the selected entity inspector: scope/variant, schema owner,
   steward, evidence class, storage backend, table/collection or public logical
   storage key, serializer/payload path, migration chain and source links.
2. A field table shows type, optionality/nullability, constraints, keys, indexes,
   relationships and explicit known/unknown coverage. Distinguish physical DDL,
   persisted payload contract, validated logical schema, import, demo, reviewed
   customer declaration and deployment-unverified evidence. A type is not proof
   it is persisted. Every entity can show this panel, including “not recorded.”
3. Scope comparison keeps variants side by side rather than silently joining them.
   Pin artifact version/content/commit identity; display generation date and
   production verification separately. Report unsupported syntax, dynamic fields,
   truncation, missing dependencies and stale/conflicting declarations visibly.
4. **Assess change** accepts a proposed field name/type, optionality and intended
   purpose plus selected target variants. Compare current versus proposed metadata;
   collect no real-person examples/defaults and do not require gender/pronoun values.
5. Show a blast-radius table: dependency, owner, impact, direct source or reviewed
   declaration, evidence class, confidence, unresolved question and verification.
   One click opens provenance or a metadata-only **draft plan proposal** summary.
   Use the existing plan-review workflow; no new browser writer, schema execution,
   migration, approval bypass, automatic merge or deployment action.

Discovery and relative scoring work **without a model provider**. Arbitrary freeform
Agent questions (not only pronouns keywords) may explain alternatives and tradeoffs
through the existing provider. Upstream must extend the closed versioned answer
protocol: facts resolve server-side from supplied evidence; bounded recommendation
sections are clearly labelled planning advice, with assumptions and unknowns. Never
restore unrestricted model prose or certify entailment from valid citation ids.
Forged/global production assertions are withheld, including from retained history.
Pin delayed answers to their original entity/snapshot and clear stale context.

## Evidence-bearing impact assessment

Each result records assessment/rubric version, source identity, target variant,
proposed field, authoring mode, evidence ids, assumptions, confidence and unresolved
owners. Proposed structure is not present-source evidence. Dependencies must be
explicit observed/reviewed links; possible consumers stay hypotheses, not proven
blast radius. Missing coverage increases uncertainty, never becomes zero cost.

| Dimension | Relative rubric | Required basis |
| --- | --- | --- |
| Value | 1 low/local convenience; 3 documented workflow benefit; 5 strategic or required outcome | Beneficiary, workflow, measured or declared need and alternatives. Stakeholder validation is distinct from technical evidence. |
| Cost/effort | XS isolated metadata/docs; S one compatible owner; M several readers/interfaces or payload evolution; L coordinated migration/backfill/rollout; XL broad cross-system change | Named affected owners/artifacts, compatibility, verification and operations. No dollars, hours or deadlines without independently supplied estimates. |
| Risk | Low reversible/local; medium multi-consumer or privacy handling; high identity/access, irreversible history, mandatory fields, cross-system rollout or unresolved critical controls | Likelihood, consequence, mitigation and residual uncertainty, not an invented actuarial probability. |

Do not collapse the dimensions into one falsely precise score. Unknown is a valid
result; distinguish confidence in each fact from confidence in an estimate. Existing
PMO effort/risk/value vocabulary can summarize a draft step, but a decision score
is not implementation approval or a financial forecast. Changes to assumptions
invalidate/recompute the assessment; allow no-change and existing-field alternatives.

The impact checklist must cover:

- Field/schema/service/steward ownership and student versus staff identity boundary.
- Physical DDL versus payload evolution, migration ordering, compatibility,
  backfill (usually none for voluntary disclosure), missing/null/empty semantics,
  indexes, constraints, relationships and identity matching.
- APIs, readers/writers, imports/export mappings, UI and accessibility, reports,
  policies/access scopes, events and institutional memory consumers.
- Audit/disclosure boundaries, historical events, retention/deletion/holds, consent
  and purpose limitations. Do not place sensitive new values in immutable event or
  audit histories merely because they are available; determine suitable audit facts.
- Reviewed customer declarations/base drift and source-system synchronization.
- Tests, onboarding documentation, deployment ordering, rollback and data-loss
  implications. Rollback is not erasing immutable history or coercing disclosure.
- Unsupported integrations, deployment versions and operational facts as unknowns.

## Pronouns planning example, not an approved field addition

Compare **no change**, reuse an existing verified optional profile attribute (if
one is later established), a purpose-limited optional profile extension, and adding
a field across agreed canonical/import/persisted variants. First resolve the owner:
do not add a student attribute to People merely because of the workspace name or
put it in identity claims to avoid profile governance.

If stakeholders approve collection, pronouns are optional, self-described,
editable and withdrawable; never inferred from name/gender, automatically backfilled,
required for enrollment, restricted to a forced binary enum or copied to all
consumers. Review purpose, role access, display preference, consent/legal basis,
retention and disclosure independently. Do not assume HIPAA applies; consult
institutional privacy/records policy and applicable law rather than invent coverage.
PMO retains only public schema/decision metadata, no person values or secret URLs.

Provisional rubric: **value unscored pending stakeholder need**; optional single
profile payload change is an **S–M hypothesis**, not an estimate of an approved
scope. Cross-import/API/UI/policy rollout could be **L**; privacy/identity risk is
**medium–high pending review**. There is no verified row count, backfill requirement,
production schema/version, dollar cost or delivery time. Resolve these before
selecting a score for an implementation proposal.

## Actionable sequence and ownership

[Upstream proposal PR 24](https://github.com/davpaw/pmo/pull/24) adds **4.2.8**
(versioned persistence/impact contract and reader), **4.2.9** (provider-free
inspector/rubric) and **4.2.10** (structured arbitrary Agent recommendations).
It is unmerged and tracked by 6.1.51, not an implementation receipt. Generic
contract/reader, inspector/rubric and Agent protocol changes belong in davpaw/pmo;
host adapters/business evidence remain HigherEd. Merge each reviewed source plan
before implementation, and merge generic implementation before importing exact
content-bound receipts. No upstream project data/package-directory export.

| HigherEd proposed step | Deliverable | Dependencies |
| --- | --- | --- |
| 6.1.51 | External upstream planning/merged-delivery and narrow host-binding compatibility gate | 6.1.47, 6.1.48; linked upstream product steps |
| 6.1.52 | Host persistence provenance/impact metadata and onboarding, including explicit Person/production gaps | 6.1.51, 6.1.41, 6.1.43 |
| 6.1.53 | Exact upstream imports and approved narrow host binding to existing inspector/Agent | 6.1.52, 6.1.49 |
| 6.1.54 | Independent real-source assessment/browser/Agent evaluation and actual screen-reader release evidence | 6.1.53, 6.1.50 |

Do not edit 6.1.47/48 completion or the active 6.1.49 owner; preserve 6.1.50's
mandatory actual VoiceOver gate. New controls need their own actual screen-reader
evidence in 6.1.54; existing passing evidence cannot certify new controls. Separate
findings/corrections through their own reviewed steps, not duplicate existing fixes.
Generic widgets/extensions must extend the delivered versioned architecture.
The external gate requires an approved host scope amendment if exact delivered
binding needs additional host paths. Generic changes still require merged upstream
receipts; this plan grants no host-specific PMO source exception.

## Executable phases and scope ledger

This section is the implementation checklist for existing PR300, not a second
proposal or authorization to start. Both plan PRs must be explicitly approved and
merged before their owning implementation branches start. Re-run `brief` and
`start` against refreshed canonical main for each step; this document cannot
override the machine-generated allowed paths. Scope below names edit areas;
platform/domain source files in the baseline table are **read-only evidence**.
No changes to a Person field or a storage adapter are authorized by these steps.

| Phase / owning step | Exact implementation areas to review and constrain | Deliverables and exit gate |
| --- | --- | --- |
| A / upstream 4.2.8 | Upstream `pmo/src/entities.js`, `pmo/src/entities.test.js`, `pmo/src/entity-compat.test.js`, `pmo/src/node/entity-scan.js`, `pmo/src/node/entity-scan.test.js`, `pmo/src/node/entity-http.js`, `pmo/src/node/entity-worker.js` and existing reader tests | Closed persistence/impact extension, compatibility fixtures, bounded reader and immutable source manifest. Merge the owning implementation PR, not merely upstream plan PR24. |
| B / upstream 4.2.9 | Upstream existing `pmo/src/entities/**`, entity client in `pmo/src/entities.js`, existing `pmo/src/ui/**` inspector/Agent presentation and their tests | Pure deterministic impact graph/rubric; provider-free inspector, accessible comparison/dependency tables, review-only proposal summary. Exact added helper/test paths and test discovery are recorded in the upstream brief before edits. |
| C / upstream 4.2.10 | Upstream `pmo/src/agent/entity-context.js`, `pmo/src/agent/entity-context.test.js`, `pmo/src/agent/service.js`, existing prompt/history tests and UI rendering tests | Versioned closed answer extension separating facts from bounded recommendations; fake-provider authority/privacy/history/pinning tests. All generic helpers and tests stay upstream. |
| D / HigherEd 6.1.51 | Documentation only within `scope.docs`; no attached PMO executable changes | Record A–C merged PR numbers, merge commits, changed-path manifest, version/limit/reader compatibility and host mapping review. Record explicit external-dependency verification because cross-repository readiness cannot auto-clear. Amend approved host plan first if new glue paths are needed; never invent an exception. |
| E / HigherEd 6.1.52 | `src/contracts/pmo-entities.js`, its scoped test; customer-onboarding producer, syntax reader, declaration validator/tests, metadata scripts and `metadata/source-lock.json`; setup-orchestrator `src/entity-metadata.js` and its test; scoped root metadata test | Finite reviewed source registrations, physical/payload descriptors and dependency provenance, declaration drift/quarantine, source-lock reproducibility, both onboarding lifecycles. Do not broaden seven-source authority silently or execute domain source. Source-lock updates must include reviewed producer/tests, not hash-only approval. |
| F / HigherEd 6.1.53 | Only mapped generic PMO paths delivered by A–C, corresponding `packages/pmo/data/upstream.json` receipts and existing public entity binding/build pipeline; scoped host browser/Agent tests | Import minimal mapped source, preserve host routes/ports/UI/configuration/data. Generic UI adaptation must be covered by a real upstream changed-path receipt and semantic review, not a source exception. Inspect public host descriptors through existing Entities selection and server-owned Agent context. |
| G / HigherEd 6.1.54 | Scoped root persistence tests/fixtures, root package test discovery and required workflow, evaluation report and this document | Independent public-source oracle, exact-head required tests, adversarial browser/Agent report and actual new-control VoiceOver evidence. Findings receive separate corrective steps; this evaluation does not repair implementation source. |

Dependency order: upstream `4.2.7 → 4.2.8 → 4.2.9 → 4.2.10`, then
HigherEd `6.1.51 → 6.1.52 → 6.1.53 → 6.1.54`. Existing host gates remain:
6.1.47/48 before 6.1.51; 6.1.41/43 before 6.1.52; 6.1.49 before 6.1.53;
6.1.50 before 6.1.54. No prerequisite status is edited by this plan.

## Proposed public format and compatibility decision

**Design target, not an already supported wire format:** preserve public entity
v1 unchanged and introduce an optional, separately versioned closed persistence/
assessment extension bound to the entity snapshot identity. Upstream 4.2.8 must
finalize its exact JSON keys/version and negotiation in its reviewed contract
before host production. Do not add keys to v1 and hope old validators ignore them.
An extension-unaware client safely shows legacy metadata plus “persistence not
recorded”; unsupported extension versions fail closed without echoing input.
Static mode remains dated/unverified; a failed refresh cannot restore authority
from an older artifact. Extension identity participates in snapshot/answer pinning.

| Proposed descriptor section | Required public metadata and authority rule |
| --- | --- |
| Envelope | Format version, entity-format version, source snapshot identity, content identity, generation time, source revision where verified; extension reader capability. Schema semantic version, digest, generation date and deployed version are distinct. |
| Variant persistence | Entity/variant ID, schema owner/steward or explicit unknown, backend category, repository-public resource name or logical key **pattern**, storage evidence IDs, deployment `unverified`. Never tenant-specific keys, paths, connection strings or URLs. |
| Structure layers | Separate physical-DDL, persisted-payload-contract, logical, import, demo and reviewed-customer-declaration layers; each owns its own complete/partial/not-recorded coverage and limitations. Do not union fields into a canonical Person. |
| Field structure | Stable field ID/name, declared type, required/nullable tri-state, missing/null/empty policy where actually declared, constraints/key/index/relationship IDs, payload serializer/structural path, owning service and evidence references. Unknown nullability is not optionality. |
| Migration/storage | Ordered repository migration identifiers and source ranges; serializer/reader/writer bindings, storage key pattern and backend alternative. Repository DDL availability is not applied-migration evidence. `platform_kv.value` is text containing serialized application data, not a discovered JSON schema. |
| Evidence and coverage | Repository-relative allowlisted path, symbol/range, SHA-256, verified revision or null, evidence class, claim scope, extraction status/unsupported reason, freshness and per-layer completeness. Source-bound declaration is distinct from an observed runtime fact. |
| Dependency edge | Stable source/target IDs, direction, kind, owner or unknown, field/entity granularity, evidence IDs, discovery method, scope and coverage; relationship versus declared consumer versus possible consumer stays explicit. |
| Assessment | Assessment/rubric versions, pinned extension/snapshot and proposal identities, target variants, operation and field shape, alternatives, dependency paths, separate fact/estimate confidence, basis, assumptions, open questions, dimension ratings or unknown. No record values. |

Keep existing limits unless upstream explicitly approves bounded additions. Set
separate graph node/edge/depth/response limits in 4.2.8 with overflow tests;
bounded truncation marks coverage unknown, not a complete dependency inventory.
Review SQL evidence support upstream only: current JS embedded DDL can be cited
without permitting arbitrary SQL files. The plan does not require a new SQL parser.
Do not copy source snippets/comments into metadata, provider context or diagnostics.
Source provenance and structured public declarations must be validated against
producer-bound bytes; a client-supplied hash/citation is not authority.

## Deterministic impact discovery and transparent scoring

1. Normalize an explicit proposal: add/change/remove/rename, selected variant IDs,
   field/type, optionality/nullability, purpose/beneficiary, intended disclosure,
   compatibility intent and declared alternatives. Reject unknown IDs, unsafe text,
   samples/default values and ambiguous variant names; request clarification.
2. Freeze metadata/extension/proposal identity. Load only reviewed structural
   references and producer-bound declared consumer links. Existing `REFERENCES`,
   `BETA_UNIT_NEEDS` and module registry mappings are candidate **declared** edges,
   not proof that every mapped runtime consumer reads the proposed field.
3. Follow reverse consumers and structural references in explicitly defined
   directions, keeping provenance paths; sort by stable IDs, deduplicate identical
   edges, detect cycles and apply finite node/edge/depth limits. Enumerate direct
   and transitive results separately. Equal inputs yield byte-equivalent results
   apart from explicitly excluded observation timestamps. Input order must not
   change ratings, traversal, quarantine or explanations.
4. Assign impact: observed/reviewed dependency, possible affected consumer, or
   unresolved. Field-use claims require field-level evidence. An entity-wide
   dependency only establishes review scope. Missing reader/writer coverage,
   external system schemas and operational data become owner questions, not
   invented graph edges or evidence of non-use. Show each included path and why.
5. Evaluate each checklist dimension with cited facts or labelled stakeholder
   declarations. Use the rubric above: value 1/3/5 anchors, effort XS–XL,
   risk low/medium/high; intermediate value 2/4 requires a documented reason.
   No default middle score. Deterministic rule outcomes are provisional planning
   categories, never operational estimates. Unresolved critical ownership/privacy
   produces “unknown / review required” even if some structural impacts are known.
6. Display separate fact and estimate confidence: source-verified within scope,
   reviewed declaration, hypothesis, or unknown; estimate basis sufficient,
   provisional, or insufficient. Neither is a calibrated probability. Publish
   applicable rule IDs, rubric version, evidence/assumption IDs and rating reason.
   Missing evidence cannot lower risk or yield zero effort. Recompute on changed
   proposal, evidence, declaration base or assumptions and invalidate stale advice.

No score can approve a field, choose a migration, create a PMO step automatically
or grant staff access. A metadata-only draft summary names proposed owner, scope,
dependencies, onboarding, tests and unresolved blockers for the existing reviewed
plan workflow. It contains no executable migration or live plan-writing capability.

## Person.pronouns worked assessment: hypotheses only

**Input:** proposed `Person.pronouns`, voluntary self-described editable text,
withdrawable disclosure, target persisted profile variant **unresolved**; purpose,
owner, length/validation/access/retention policy **pending steward review**. No
actual person value or default is supplied. `Person` is a proposed conceptual
target here, not a verified repository production entity ID. The assessment must
stop canonical-target scoring and ask for the owned variant, while still showing
source-scoped comparisons and possible review areas.

| Comparison / possible impact | Current evidence and decision question | Assessment outcome |
| --- | --- | --- |
| Students CSV | Seven declared columns; no pronouns. Does an approved business workflow require import disclosure at all? | Absent in this complete import variant only. Adding an import column is a separate hypothesis, not necessary evidence of persistence change. |
| Synthetic students / customer fixture | Partial demo member names; optional-pronouns declaration is a test fixture only. | Neither supports a production Person claim. Do not publish fixture presence as installed customer support. |
| Platform persistence | `MIGRATIONS` declares platform_kv and separate store namespaces; serializer field coverage for canonical Person not established. | Production field presence, row count, migration/backfill and backend selection remain unknown. A missing pronouns SQL column says nothing about serialized values. |
| Identity/People | Students/Staff matching is scoped; People is staff/access, not canonical student-profile ownership. | Resolve profile service/steward and student/staff separation. Do not merge identities or add an authentication claim by convenience. |
| API/UI/import/report consumers | Entity consumer declarations can identify review owners; field-level use is not established. | Potential blast-radius rows are hypotheses pending specific readers/writers and disclosure approval; no fabricated affected-system count. |
| Policy/audit/retention | Existing boundaries require owning policy decisions. | Purpose-limited access; do not log pronoun values into immutable history. Determine permitted audit facts, withdrawal handling, holds and lawful retention separately. |

**Alternatives:** no change; reuse a verified optional attribute if later found;
purpose-limited owned profile extension; coordinated variants only if specifically
approved. **Value:** unknown until beneficiary/need is validated. **Effort:**
unknown; a single compatible payload extension might fit S–M, while coordinated
imports/API/UI/migration could fit L—these are conditional rubric illustrations,
not estimates. **Risk:** unresolved privacy/identity controls block a final rating;
medium/high are review hypotheses, not measured probabilities. No automatic
backfill, inference from preferred name/gender, forced binary enumeration or
enrollment requirement. Choosing “no change” remains a valid recommendation.

Before a later field implementation proposal, resolve: service/steward, target
contract, missing/null/empty semantics, purpose/access/disclosure, applicable law,
API compatibility, import/export synchronization, reports, audit/retention/holds,
customer overrides, verification, rollout and rollback. Withdrawing a disclosure
does not mean erasing immutable audit history; design audit content accordingly.

## UX and Agent acceptance contract

**Quick Persistence inspect:** selection retains scope/variant; panel is one action
away and available for every entity. Headline separates declared storage from
unverified deployment. Field/layer tables expose unknowns and direct provenance;
comparison never silently coalesces CSV/demo/payload/customer variants.

**Assess change:** open from inspector, select target variants, enter metadata-only
proposal and inspect current/proposed differences. Non-canvas dependency table
columns: consumer/edge/path, owner, impact, authority, evidence, confidence,
unknown/question, verification action. Show no-change/other alternatives and all
three rubric dimensions with reasons; do not color “unknown” as safe. No-provider
flows perform no model call and no storage/schema writes.

**Accessibility:** labelled controls, keyboard order/focus return, sortable table
headers, meaningful captions/row reading, status/error announcements, accessible
links, small-screen reading and reduced motion. Tables are primary, not an
inaccessible fallback to a graph. Preserve selected context when opening Agent;
switching variants invalidates incompatible pending assessment state.

**Arbitrary Agent input:** freeform questions can ask about any selected field,
rename, removal, compatibility or alternatives, not only pronouns. Server sends
stable IDs and pinned bounded public facts/assessment; no user-authored schema
authority, raw sources, records or retained unsafe text. Facts resolve through
closed server-owned selectors. Recommendations use a closed versioned set of
alternative/action/assumption/question/rubric-reference sections; only validated
bounded advice text may render, explicitly unapproved. Model-supplied field
presence, ratings or production claims cannot become facts merely by citing a
valid ID. Inexpressible or unsafe recommendations yield withheld/clarification
states, not unrestricted prose. Revalidate persisted history at display/send and
discard unsupported old protocol content. Pin delayed answers to original
snapshot/proposal/variant and label them; never apply to newly selected entities.

## Test matrix and implementation verification

These are future required checks, **not results from this planning task**. Existing
test filenames are baseline suites; new persistence files below are planned paths
whose creation/discovery is explicitly scoped in 6.1.52–54.

| Owner | Cases / independent oracle | Pass criterion and command |
| --- | --- | --- |
| 4.2.8 | v1/no-extension, supported extension, unknown versions/extra keys; physical columns vs payload; unsupported syntax; stale/conflict/truncation; path/symlink/ignored source, origin/worker bounds and privacy canaries | Existing upstream entity/compat/scan suites plus new tests discovered by `npm test`; `npm run build`; `npm run pmo:validate`; `npm run pmo -- check --for-pr`; exact-head required CI. No weakened v1 authority. |
| 4.2.9 | Direct/reverse/transitive edges, cycles, duplicate/order permutations, missing owner, bounds, declaration vs observed use; each rubric rule/unknown/recompute; add/change/remove/rename; no-change alternative | Pure fixture oracle reproduces dependency paths and dimension reasons. UI tests and browser keyboard/mobile/reduced-motion; zero provider calls for inspect/assess. Same upstream full checks. |
| 4.2.10 | Arbitrary unrelated field questions; ambiguity/stale proposal; citation-valid false universal claims; fabricated numeric costs; extra keys/injection/PII/history; delayed selection changes | Fake provider only; unsafe claims withheld before display/provider reuse, valid scoped alternatives remain useful. Existing Agent/context/history suites and full upstream checks. |
| 6.1.52 | Real public Students CSV/DDL/store selector/serializers versus manually asserted source oracle; dynamic spreads; payload vs column; drift/quarantine/customer fixtures | `npm test --workspace @highered/customer-onboarding`; `npm test --workspace @highered/setup-orchestrator`; `npm --workspace @highered/customer-onboarding run metadata:check`; `node --test src/contracts/pmo-entities.test.js test/pmo-persistence-metadata.test.mjs`. No production Person or universal absence assertions. |
| 6.1.53 | Real host producer → fixed binding → reader → inspector → Agent; no provider; arbitrary fake-provider HTTP; pin/history/static/refresh error; no schema/plan writes | `node --test test/pmo-persistence-browser.test.mjs test/pmo-persistence-agent.test.mjs`; `npm test --workspace @highered/pmo`; `npm run build --workspace @highered/pmo`; `npm run pmo:validate`; remote receipt verification. Test harness allows bounded temporary public fixtures, never private cache reads. |
| 6.1.54 | Independent public source evidence/ratings oracle; metadata/browser/Agent/evaluation adversarial cases; required CI discovery; actual VoiceOver reading/focus | `node --test test/pmo-persistence-metadata.test.mjs test/pmo-persistence-browser.test.mjs test/pmo-persistence-agent.test.mjs test/pmo-persistence-evaluation.test.mjs`; `npm test`; `npm run test:packages`; `npm run pmo:validate`; `npm run pmo -- check --for-pr`; required exact-head CI and dated actual screen-reader report, zero mandatory unresolved failures. |

For every implementation owner: update only own completion/evidence after actual
verification, commit/push/open owning PR, fetch refs, verify upstream receipts and
run `npm run pmo -- finish`. Report awaiting review/merge, not delivered, until
main delivery is verified. PMO build outputs remain generated; no `dist`, private
cache, lockfile, environment or dependency edits are authorized by this proposal.

## Rollout, feature availability and risk gates

As inspected on 2026-11-08 from fetched HigherEd `origin/main`, **6.1.49 and
6.1.50 are both roadmap**; no completion evidence is recorded for either. PR300
does not complete, implement or amend them. Verify again before each owning step.

1. Planning availability: this document and both open plan PRs only. No feature
   release promise; no automatic merge on successful checks.
2. Generic delivery: approved upstream plan, merged A–C implementations with exact
   CI/source manifests and truthful upstream accessibility release evidence.
   If upstream manual evidence is unavailable, record the blocker; never substitute
   DOM/ARIA for actual speech. 6.1.51 cannot certify undelivered source.
3. Host metadata: verified contract capability and E's reviewed public source map,
   unknown coverage, onboarding and privacy tests. No runtime connector. Existing
   setup/Agent secret-reference rotation coverage remains; any future connector,
   credential, URL, location or service needs separate scoped onboarding approval.
4. Review integration: F's remotely verified receipts, compatible producer/binding,
   provider-free and Agent regression results. This is review availability only,
   not general release; keep unsupported extensions unavailable with explicit
   explanation. Any new runtime feature flag requires approved setup/scope first.
5. Release readiness: both existing 6.1.49/50 gates plus independent G checks and
   **new-control** actual VoiceOver evidence (date, macOS/browser/VoiceOver versions,
   exact build, navigation, announced text, focus/errors and unresolved failures).
   Earlier entity evidence cannot certify new tables/controls. Missing human evidence
   blocks release and 6.1.54 completion; never fabricate it.

Rollback of tooling means reviewed revert of mapped source/binding with valid
receipts, or negotiated legacy metadata-only fallback; quarantine invalid/stale
extensions and clear pinned assessments/history authority. It is not a live DB
rollback, deletion of user data/audit history, automatic cleanup or deployment.
Actual profile collection, migration/backfill, customer sync and production rollout
each require a separate approved business implementation plan after this tooling.

Primary risks: generic/host source divergence; conflating payload and physical
coverage; inferred Person ownership; graph false completeness; precise-looking
estimates without basis; sensitive descriptions/provider history; and automated
accessibility misreported as VoiceOver. Gates and tests above explicitly address
each. Defaults remain no live introspection, no new credentials/provider/ports,
no field addition, no customer data export and no automatic writer.

## Verification and assumptions

Plan checks: PMO validate/check, upstream remote receipt verification, clean pushed
head and open PR tracking. No package structure/dependency change, so catalog
regeneration is not required solely for this proposal. Existing generated catalogs
are validated; never commit private caches or fabricated completion evidence.

Implementation acceptance includes persisted/import/logical/demo distinctions,
serialized-field versus SQL-column tests, unsupported/partial/stale/conflict gaps,
no-provider inspection/assessment, arbitrary freeform fake-provider questions,
valid-citation false assertions, PII/injection canaries, no writes, snapshot pinning,
review-only plan handoff, keyboard/mobile/reduced-motion and truthful actual
screen-reader results. New required test discovery must be explicitly scoped.

Defaults: repository-only public sources, no new credentials/ports/providers or
live database introspection; reuse existing Agent setup/rotation references and
customer declaration review. Public persistence descriptors extend onboarding in
6.1.52. Any future live connector, credential, URL, schema change or deployment
needs separate approved scope and setup/rotation coverage. **Next decision:** review
the linked plans; resolve Person attribute ownership/privacy only when proposing
actual collection. This plan must not merge without explicit current approval.
## 6.1.51 upstream delivery verification — 2026-12-02

Verified with `gh` against davpaw/pmo `main` at `df4376c5b32675c90f7887afd4c71a0ab48f7bb6`. The proposal (plan PR 24) is not the receipt; these merged implementation PRs are.

| Phase | Upstream step | Implementation PR | Merge commit | Changed paths |
| --- | --- | --- | --- | --- |
| A | 4.2.8 contract and reader | [#30](https://github.com/davpaw/pmo/pull/30), merged 2026-11-13 | `7664e05` (merge record `13b72b9fa94a07d4a1db745bf525a3de4e32628e`) | `pmo/src/entities.js`, `pmo/src/entity-persistence.js`, `pmo/src/entity-persistence.test.js`, `pmo/src/node/entity-scan.js`, plan doc and PMO data |
| (A, later) | 4.2.13 local introspection, persistence extension version 2 | [#31](https://github.com/davpaw/pmo/pull/31) | `6dd4e8c` | last change to `entity-persistence.js`, `entity-persistence.test.js` and `node/entity-scan.js` (store evidence; reader accepts versions 1 and 2) |
| B | 4.2.9 Persistence inspector and Assess change | [#40](https://github.com/davpaw/pmo/pull/40), merged 2026-12-03 04:21 UTC | `f3e05a701dd6df71167fc023e115049431e512ff` | `pmo/src/entity-assessment.js`, `pmo/src/entity-assessment.test.js`, `pmo/src/entities/viewer.jsx`, `pmo/src/style.css`, plan doc and PMO data |
| C | 4.2.10 structured Agent change advice | [#41](https://github.com/davpaw/pmo/pull/41), merged 2026-12-03 04:40 UTC | `df4376c5b32675c90f7887afd4c71a0ab48f7bb6` | `pmo/src/agent/entity-context.js`, `pmo/src/agent/service.js`, `pmo/src/agent-panel.js`, `pmo/src/agent/entity-advice.test.js`, plan doc and PMO data |

All three implementation PRs passed upstream `guard`, `quality`, `secret-scan` and tests on Node 20.19.0, 22.13.0 and 24.x at their heads. Upstream 4.2.9 records real headless-browser keyboard, mobile and reduced-motion checks and states that no actual screen-reader session was performed. Release of the new controls stays blocked on that.

### Source manifest for 6.1.53 (SHA-256 of the file at `df4376c`)

| Host path (`packages/pmo/…`) | Upstream path | SHA-256 | Last changed by | Import kind |
| --- | --- | --- | --- | --- |
| `src/entities.js` | `pmo/src/entities.js` | `052b4b3b8a58829fd5711b8b3aea82f3dd7122fca3cd20f3b6ac0618e5d844a1` | 4.2.8 | generic, exact bytes |
| `src/entity-persistence.js` (new) | `pmo/src/entity-persistence.js` | `16dfc876c62054834267dc343cbd3a35f0ddb3252a9eaf130373eec97bd50e6b` | 4.2.13 | generic, exact bytes |
| `src/entity-persistence.test.js` (new) | `pmo/src/entity-persistence.test.js` | `0331d36d52707e2c32a07106e78a90f1dc10fda4ee410a33cc16386aa07b06d9` | 4.2.13 | generic, exact bytes |
| `src/node/entity-scan.js` | `pmo/src/node/entity-scan.js` | `f30bb6cf6c65201c6956efe1a1f915770610bd3ab6b05dedaaa208f23dc62c64` | 4.2.13 | generic, exact bytes |
| `src/entity-assessment.js` (new) | `pmo/src/entity-assessment.js` | `c05a54c9c4e4d8b832e8942587d915c3b80b5f94d8fe29ee07433233cf6680a2` | 4.2.9 | generic, exact bytes |
| `src/entity-assessment.test.js` (new) | `pmo/src/entity-assessment.test.js` | `7c0f3a4e8b2fcc0a975975ae3ba0cd2c9e394ac10f83fdfe74240d25f7ad7991` | 4.2.9 | generic, exact bytes |
| `src/entities/viewer.jsx` | `pmo/src/entities/viewer.jsx` | `b7d24094b60f6786e54bcfb7ca2dde348f9d888beab01d20e7184daa4f34aadf` | 4.2.9 | generic, exact bytes |
| `src/style.css` | `pmo/src/style.css` | `029a83dcf7f875db38e8c23abde98c8120f4cd218ef15fbb410d6d2ba9dbd74a` | 4.2.9 | generic, exact bytes; also carries earlier upstream style changes made after the host's base revision, to be reviewed in 6.1.53 |
| `src/agent/entity-context.js` | `pmo/src/agent/entity-context.js` | `518328e6ed8f53f0854a72e383e75f5c98757b56c035e4fbfeba0243d2fbe1a7` | 4.2.10 | generic, exact bytes |
| `src/agent/entity-advice.test.js` (new) | `pmo/src/agent/entity-advice.test.js` | `7a957f4d9ceaffa5fc461bac2d75e87ccf964e27dd69a47671a986f3c8117715` | 4.2.10 | generic, exact bytes |
| `src/agent/service.js` | `pmo/src/agent/service.js` | `5c6eb813cbed178bc80b2511d75c60a20de13cace9cc9138fa83b968946f3aca` (upstream) | 4.2.10 | **host-specific**: apply only the 4.2.10 delta, see below |
| `src/agent-panel.js` | `pmo/src/agent-panel.js` | `747d15ad56317fd2abcd968f738a59068ceaca348eae43bd56c0602c0b8c639b` (upstream) | 4.2.10 | **host-specific**: apply only the 4.2.10 delta, see below |

Comparison with the attached copy on HigherEd main `a80fb2d`: the differences in `entities.js`, `node/entity-scan.js`, `entities/viewer.jsx` and `agent/entity-context.js` are exactly the upstream deliveries. `entity-persistence.js` and `entity-assessment.js` are new. Their imports resolve inside the mapped set: `entity-assessment.js` needs `entities.js` and `entity-persistence.js`, and the scanner needs only `entity-persistence.js`. None of the 4.2.13 introspection or CLI modules is needed.

### Compatibility and version policy

- Entity v1 is unchanged. The persistence extension is a separate closed document. The reader accepts versions 1 and 2; anything else is `unsupported-version`, and invalid, stale-base or unsupported documents contribute no facts.
- **HigherEd produces version 1 only.** Version 2 is the store-evidence format of local introspection (upstream 4.2.12/4.2.13). HigherEd configures no `entityStores` and runs no introspection; any use would need its own approved step.
- Limits are the upstream ones: 200 variants, 6 layers, 100 fields, 50 indexes, 100 migrations, 20 serializers, 20 evidence items per variant, 500 dependencies, 512 KiB, text at most 240 characters. The assessment rules are `entity-assessment-1`; the Agent reply protocol is versions 1 and 2.
- The extension identity joins the snapshot identity, so Agent pins and retained history change when the persistence document changes.

### Host producer boundary and the binding exceptions 6.1.53 needs

- 6.1.52 owns the business extraction. `@highered/customer-onboarding` produces the version 1 persistence document from finite public sources with source-lock drift checks, as it does for entity v1. PMO generates nothing and reads no database.
- **Binding.** The host binding `packages/pmo/src/node/highered-entities.js` (host-specific, approved in 6.1.42) passes producer metadata to `scanEntities` and stamps verified revisions onto evidence before scanning. The persistence document's `base.metadataIdentity` must equal the identity of exactly that metadata, so it can only be bound at scan time. A committed `data/entities.persistence.json` would be `stale-base` after every commit. 6.1.53 therefore needs an **approved host-specific change to `highered-entities.js`**: run the reviewed producer's persistence output and pass it as `scanEntities({ persistence })`. Identity is rebound only after the same producer run supplied both documents. No other generic exception is needed.
- **Agent files.** `src/agent/service.js` and `src/agent-panel.js` are host-specific under the 6.1.44 exception (HigherEd transport and focused plan context). Copying the upstream bytes would drop that, so 6.1.53 needs **approved host-specific updates** that add only the 4.2.10 delta:
  - `service.js`: tag retained history with its context key, reuse a turn only under the same key, and send only role and content;
  - `agent-panel.js`: show the proposal identity in the answer pin.
- These three exceptions are recorded as a plan change to 6.1.53, merged before 6.1.53 starts. This document grants no exception by itself.

### Safeguards kept

Existing gates are unchanged: 6.1.49 is complete (automated re-evaluation) and 6.1.50 remains the mandatory VoiceOver gate. The following stay out of scope: no live introspection, records, schema or plan writes, new credentials, ports or providers, field additions or deployments. Plan approval does not imply field or schema approval. `npm run pmo -- upstream check --verify-remote` passes on HigherEd main with the current receipts; the new receipts are written by 6.1.53 when it imports the bytes above.

## 6.1.52 host persistence provenance — 2026-12-03

`@highered/customer-onboarding` produces the version 1 persistence document; PMO generates nothing.

- **Sources.** The producer adds a second finite list to the contract, `PMO_PERSISTENCE_SOURCES` in `src/contracts/pmo-entities.js`. It holds five platform-server files: the `platform_kv` migration, the storage selector, the import store, the record envelope store and the API wiring. They are read as syntax only. The entity-source authority is unchanged.
- **Reviewed facts.** The reviewed facts are exact token sequences inside named declarations. Any change to one, a dynamic spread, or an interpolated or unparsable DDL makes the whole document unknown. It is never partly true.
- **Variants and layers.** There are 22 variants, one per delivered CSV entity (`highered.<id>.csv`), each with four layers:
  - `logical` (dictionary): complete.
  - `import` (template): complete, for that template only.
  - `payload`: partial. Rows are serialized under `dataset-<entity>-v1` in the records store.
  - `physical-ddl`: partial. The `platform_kv(store, key, value, version, updated_at)` columns hold no entity field, so they prove nothing present or absent.
- **Owners and edges.** The owner is `@highered/platform-server` and the steward is the dictionary owner. Edges are the dictionary relationships, as 31 `references` edges with the `reviewed` basis. Consumer modules are recorded as review scope only.
- **Gaps.** The report and the assessment unknowns list:
  - no Person entity;
  - unverified deployment;
  - non-dictionary entities;
  - customer, export and student information system schemas.
- **Binding.** `base.metadataIdentity` is SHA-256 of the entity metadata JSON. The document is not committed: 6.1.53 binds it at scan time, after revisions are stamped (approved in plan PR 426).
- **Upstream check.** The output was checked locally against upstream `df4376c`. `negotiatePersistence` returns `current` and `scanEntities` reports 0 stale variants. `persistedFieldPresence` for Students and pronouns gives `absent-in-layer` for import and `unknown` for payload and physical-ddl. `assessChange` accepts it.
- **Drift.** `metadata:check` compares a semantic lock: the reviewed facts without line ranges, hashes or revisions. Exact hashes are verified at scan time.
- **Setup.** `entityMetadataSetup().persistence` carries the lifecycle (register, refresh, review, upgrade, remove) and freshness. It adds no credentials, services or ports.
- **Tests:**
  - `packages/customer-onboarding/src/pmo-persistence.test.js`: drift, unknown, canaries, bounds, pronouns fixture and customer variant;
  - `src/contracts/pmo-entities.test.js`: closed document and presence;
  - `packages/setup-orchestrator/src/entity-metadata.test.js`;
  - `test/pmo-persistence-metadata.test.mjs`: hand-read source oracle, CLI and lock.
- **Discovery.** The root test file runs through the explicit command. Adding it to `npm test` is 6.1.54's required-discovery task.
- **Excluded.** Live introspection, pronoun fields, database reads, new credentials and writes are all excluded (the default assumption).

## 6.1.53 binding and imports — 2026-12-03

- **Exact imports.** 6.1.53 imports these files with generic receipts in `packages/pmo/data/upstream.json`:

  | Upstream PR | Merge commit | Files |
  | --- | --- | --- |
  | #30 | `13b72b9` | `entities.js` |
  | #31 | `4dce472` | `entity-persistence.js`, its test, `node/entity-scan.js` |
  | #40 | `f3e05a7` | `entities/viewer.jsx`, `entity-assessment.js`, its test |
  | #41 | `df4376c` | `agent/entity-context.js`, `agent/entity-advice.test.js` |
  | #15 | `8f4ba3f` | `entities.test.js` |

  Before import, the bytes at each merge commit were checked against `df4376c`.
- **Corrections to the 6.1.51 manifest:**
  - #31's merge commit is `4dce472`; `6dd4e8c` is the PR's own commit.
  - `src/entities.test.js` (upstream 4.2.2) was missing. The mapped 4.2.8 and 4.2.10 tests import its `fixture`.
- **Host-specific exceptions.** Approved in plan PR 429 as `scope.upstreamExceptions`:
  - `node/highered-entities.js`: runs the 6.1.52 producer's `persistence` mode, uses the document only when it is bound to the exact metadata printed, rebinds its metadata identity after revisions are stamped, and passes it to `scanEntities({ persistence })`. A failed or drifted run leaves persistence absent and unknown.
  - `agent/service.js` and `agent-panel.js`: only the 4.2.10 delta.
  - `style.css`: found while importing. Its first line keeps the `@highered/shared-personalization` token import (G-011); every other line is upstream's.
- **Fixtures.** Two existing entity tests empty `entities`; they now also drop the persistence document (scope added in plan PR 429).
- **Evidence:**
  - The real scan reports persistence `current`, with 22 fresh variants and an unchanged snapshot identity across observation times.
  - Assess change runs for every entity with no provider. The 22 CSV variants are recorded. Every other variant stays unrecorded and asks where it is stored.
  - Freeform fake-provider questions get the server assessment with every persistence layer. Forged production, cost, rating or injection advice is withheld. History is keyed by proposal, and delayed answers keep their pin.
  - Test files: `test/pmo-persistence-browser.test.mjs` (5 tests) and `test/pmo-persistence-agent.test.mjs` (5 tests).
  - Real Chromium, desktop and 390-pixel mobile, reduced motion:
    - the Persistence layers and Assess change work by keyboard;
    - focus moves to the result heading;
    - there is no horizontal overflow and no page errors;
    - the only Agent requests are status checks, with no model calls.
  - The 6.1.49 Chromium evaluation still passes.
  - No actual screen reader was used. VoiceOver for the new controls remains the 6.1.50 and 6.1.54 human gate.
- **Finding (upstream generic code):** "What would it take to rename X to Y?" takes `rename` as the new name, because "take to" is read as the rename target. "Rename X to Y" and "Should we rename X to Y?" work. The fix belongs in davpaw/pmo `entity-context.js` and is recorded as a follow-up step.
- **Remote check.** With plan PR 429 merged, `pmo upstream check --verify-remote` verifies all 14 changed PMO source files.
