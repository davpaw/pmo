# Persistence inspector and relative change assessment — proposal

2026-11-08. Plan only; awaiting review/merge. Generic PMO product requirements;
no host schemas, private metadata, source implementation, deployment or field
addition. Source baseline is configured origin/main after structured authority
step 4.2.7. Follow the existing Entities versioned metadata/client/reader/inspector
and server-owned Agent context rather than introducing a competing widget system.

## Product workflow

Product owner selects any entity variant, opens **Persistence**, sees known and
unknown structure/provenance, and uses **Assess change** to compare a proposed
field against scoped evidence. Discovery and relative assessment are provider-free.
Every entity supports the panel, including explicit not-recorded/unsupported states.
Arbitrary freeform Agent questions explain tradeoffs through the existing provider,
not a field-keyword menu. Findings are recommendations, never approved schema work.

## Contract and source safety

Extend the existing closed versioned contract with bounded persistence and impact
descriptors. Negotiate compatibility/version explicitly; preserve old snapshots,
dated static mode and fail-closed stale/conflicting behavior. Distinguish physical
DDL/migrations, serialized payload contracts, validated logical types, imports,
demo shapes, customer declarations and deployment-unverified evidence. SQL columns
cannot establish fields inside serialized values; types do not establish persistence.
Each relationship/field/index/constraint/migration/consumer carries reviewed source
identity, owner, completeness and confidence; unresolved mapping remains unknown.

The current reader permits JS/TS/JSON evidence paths, not SQL. Any SQL support needs
explicit upstream safe-path/reader/version design and finite bounds; never loosen
the path allowlist incidentally in a host. Supported literal embedded DDL or reviewed
descriptors with drift tests are acceptable; dynamic/runtime state stays unknown.
No source evaluation, arbitrary paths, database/record reads, values/examples/
defaults, credentials, secret URLs, schema writes or executable host plugins.
Preserve loopback/Host/Origin, worker/time/file/byte bounds, no symlinks/ignored
outputs/secrets and value-free errors. Host producers own business extraction.

## Inspector and assessment

Reuse selected-context provenance and accessible tables. Show backend/resource,
payload location, migration/version, fields/nullability/constraints/indexes/keys,
relationships and cited source scope. Compare explicitly selected variants.
Assess change accepts field/type/optionality/purpose metadata, not personal values.
Return current/proposed distinction, blast-radius dependency table, alternatives,
assumptions, confidence, unknowns and review-only draft plan handoff. No new writer.

Rubric version: value 1–5 with beneficiary/workflow evidence; effort XS/S/M/L/XL
with affected artifacts/owners and migration/verification basis; risk low/medium/high
with likelihood/consequence/mitigations. Unknown is allowed, not zero. Do not invent
money, hours, deadlines, production row counts or precise probabilities; do not
compress three dimensions into an approval score. Fact confidence and estimate
confidence are separate. Recompute on changed evidence/assumptions.

Checklist: ownership, migration/backfill/nullability/indexes/constraints/relationships,
APIs/imports/readers/writers/UI/reports/policies/events/audit, institutional memory,
retention/consent/purpose/access, customer extensions, deployment ordering/rollback,
tests and onboarding. Distinguish observed/reviewed dependencies from hypotheses;
unverified consumers and deployment versions remain explicit unknowns.

## Safe arbitrary Agent explanations

Extend 4.2.7's closed server-grounded authority, never restore unrestricted prose.
Facts select supplied ids and resolve server-side. Bounded typed recommendation
sections may express alternatives, rubric basis and assumptions as planning advice;
validate citations, reject fabricated/global production authority and extra/private
keys, and prevent unsafe retained-history reuse. Citation membership is not semantic
entailment. Resolve ambiguous variants, pin delayed answers and exclude PII/canaries
before provider transmission. No provider required for local exploration/scoring.

Optional personal profile attributes are a regression scenario, not a delivered
business feature: voluntary self-description, no inferred gender, coercive requiredness
or forced binary enumeration, no automatic backfill/record access. Privacy/legal
policy is host-owned; do not assume HIPAA or other applicability from a field name.

## Proposed steps

## Executable scope, protocol and delivery checklist

This is an in-place expansion of plan PR24 aligned with HigherEd plan PR300,
not another proposal or an implementation receipt. Both remain review-only;
do not merge without explicit current approval. Generic source/tests/fixtures
belong here; all host business schemas, producer registrations and privacy
decisions remain in the host. No new host source exception is granted.

### 4.2.8 — contract and reader

Review and extend `pmo/src/entities.js`, entity/compat tests, existing node
entity scan/HTTP/worker modules and their tests. Preserve entity v1 unchanged;
design an optional separately versioned closed extension bound to entity/snapshot
identity. Finalize exact JSON keys, accepted versions, size/graph limits and
negotiation before consumer implementation. Old consumers show legacy metadata
with persistence unknown; unknown extension versions fail closed, never silently
ignored as current authority. Extension identity participates in context pinning.

Required sections: per-variant owner/steward/backend/public resource or logical
key pattern; separate physical-DDL/payload/logical/import/demo/customer layers;
per-layer coverage; field tri-state required/nullable, missing/null semantics,
constraints/keys/indexes/relationships; ordered source migration IDs and
serializer/reader/writer evidence; scoped source digest/range/revision/version,
freshness/extraction limitations; typed directional dependency edges; assessment
and rubric versions, proposal identity, assumptions, confidence and unknowns.
Production verification remains unknown. No tenant key, record/sample/default,
raw source, private URL or execution capability belongs in this format.

Keep path/origin/worker/file bounds. Embedded literal DDL is supported evidence
without needing arbitrary SQL paths; any new SQL support needs an explicit
upstream safe-reader contract, not a host workaround. Test old/new versions,
extra keys, physical-versus-serialized field absence, dynamic/partial/stale/
conflict/truncation, symlinks/private paths, forged hashes and value-free errors.

### 4.2.9 — deterministic graph, rubric and inspector

Reuse entity client, existing `pmo/src/entities/**` and `pmo/src/ui/**` patterns.
Record exact new helper/test filenames and discovery in the owning brief before
editing; no competing widget/plugin framework. Normalize metadata-only add/change/
remove/rename proposals and explicit variant IDs, purpose, optionality/nullability,
compatibility and alternatives. Freeze proposal/extension/snapshot identity.
Traverse reviewed directional references and declared consumers with stable sorting,
deduplication, cycle detection and bounded depth/edges/nodes. Return direct and
transitive paths with rule/evidence IDs. Entity-level consumers are review scope,
not proven field readers; hypotheses and unknown external consumers are separate.
Permuting input order must not change output; overflow cannot claim complete coverage.

Use transparent value 1/3/5 anchors (2/4 require rationale), effort XS–XL and risk
low/medium/high. Unknown has no numeric default. Each provisional category carries
rule version/IDs, cited facts or labelled stakeholder declarations, assumptions
and reason. Separate scoped fact authority from estimate confidence; no probabilities,
money/time/row counts without independent evidence. Critical unknown ownership/
privacy requires review. Recompute and invalidate on identity/assumption changes.

Persistence is one inspector action away for every entity, including unknown.
Assess change shows layer/variant differences, accessible dependency table, dimension
reasons, alternatives/no-change, unresolved owner questions and a metadata-only
reviewed-plan summary. No model request or writer is needed. Test graph cycles/order/
bounds, rubric branches/unknowns/recompute, proposal operations, zero provider calls,
keyboard/focus/errors/table semantics/mobile/reduced motion. Actual new-control
screen-reader release evidence remains mandatory and must be truthful.

### 4.2.10 — structured arbitrary Agent guidance

Extend `pmo/src/agent/entity-context.js`, its tests, service/prompt/history boundaries
and existing UI rendering/tests. Facts remain closed server-resolved selectors;
advice uses versioned bounded alternative/action/assumption/question/rubric-reference
sections with explicit unapproved labels. Valid citation membership never licenses
a model-supplied production/field-presence/rating assertion. Invalid advice is
withheld or asks clarification; never fall back to unrestricted prose. Preserve
bounded safe input before provider, revalidate old history before display/reuse,
pin snapshot/proposal/variant and label delayed answers to original context.

Fake-provider cases cover unrelated arbitrary fields, rename/removal and ambiguous
variants; forged global claims with valid citations, fabricated numeric costs,
extra keys/injection/PII/history, stale/delayed answers and useful safe alternatives.
Optional self-described profile attributes remain hypothesis-only fixtures:
no production Person claim, gender inference, forced binary/coercion or backfill.

### Per-step gates, commands and consumer receipts

Sequence remains `4.2.7 → 4.2.8 → 4.2.9 → 4.2.10`. On approved refreshed base,
run `npm run pmo -- brief <id>` and `npm run pmo -- start <id>` for each owner.
Every phase runs `npm test`, `npm run build`, `npm run pmo:validate`,
`npm run pmo -- check --for-pr` and exact-head required CI. New tests must be
discovered by existing scripts or an explicitly scoped test-discovery amendment.
Document manual screen-reader date/environment/exact build/announced text/focus
and failures; missing evidence blocks release, not an excuse for fabricated passes.

Before reporting ready, update only own completion/evidence after real verification,
commit/push/open owning PR, fetch and run upstream remote verification and finish.
Record immutable merged PR/commit/changed-path manifest for consumers; plan PR24
is not that receipt. HigherEd 6.1.51 verifies actual delivery, 6.1.52 owns finite
public business producer/onboarding, 6.1.53 imports minimum mapped source with
current SHA-256 receipts and semantic review, and 6.1.54 owns independent host
evaluation/new-control VoiceOver after existing 6.1.49/50 gates. Do not copy host
plans, source-lock data, records, credentials or caches upstream. Tool rollback
is a reviewed compatible source/binding revert or legacy fallback, not DB writes.

## Step summary

- 4.2.8: versioned persistence/impact contract and bounded evidence reader, after
  4.2.7. Public standalone fixtures and compatibility/coverage/privacy regressions.
- 4.2.9: Persistence/Assess change inspector and provider-free rubric/plan handoff,
  after 4.2.8. Keyboard/table/mobile/reduced-motion and source/unknown tests.
- 4.2.10: arbitrary freeform structured assessment explanation and safety protocol,
  after 4.2.9. Fake-provider adversarial/history/pinning/unknown regressions, full CI.

All source implementation uses upstream owning step branches after plan approval.
Consumers import only merged mapped source bytes with current-content receipts;
no host plans/business data/credentials/caches are exported. No new provider/key/
port; preserve existing setup and credential rotation references. New descriptors
need host onboarding review. Actual new-control screen-reader release evidence
must be obtained honestly; automated DOM/ARIA does not replace it.

Plan proposal must be pushed, have its own PR and PMO checks/finish. Neither this
proposal nor a host request authorizes its merge without explicit current approval.
## Entity metadata generator (4.2.11)

`npm run pmo -- entities generate` writes the host binding `pmo/data/entities.json`; `--check` exits non-zero when the committed file is missing or out of date (for a hook or CI). The Entities scanner is unchanged and still reads only that file.

Configure the sources in `pmo/data/project.json`:

```json
{ "entitySources": ["apps/api/*.js", "packages/core/store.js"] }
```

Entries are exact repository-relative JS/TS paths or one-level `dir/*.ext` patterns (test files excluded). Every path must pass `safeEntityPath`; nothing is walked recursively. Files are read with the scanner's rules (no symlinks, no git-ignored files, 512 KiB per file, 200 files, 2 MiB aggregate, no evaluation). A skipped file is reported and counted.

Literal `CREATE TABLE [IF NOT EXISTS]` statements inside the source text become `schema`-class entities `table:<name>` with fields (type, requiredness, key, `unique(...)`), `many-to-one` relationships for `REFERENCES` between generated tables, and one evidence item (path, lines, whole-file SHA-256). Defaults and `CHECK` expressions are never copied. Coverage is `complete` only when the whole statement was read literally and no `ALTER TABLE` for that table appears in any configured source; interpolated names or columns, unparsable parts, duplicates, unresolvable references and rejected names become `partial`, `unresolved` or `skipped` and are never guessed. A `PRIMARY KEY` without `NOT NULL` keeps requiredness and nullability unknown. Physical columns say nothing about fields inside a serialized document column. Output is deterministic (stable order, no timestamps), so editing a configured source changes its evidence hash and `--check` fails until the file is regenerated.

## Live introspection decision (4.2.12)

Decided 2026-11-13 by the owner. This narrows the "no database reads" rule above for one case; it does not remove it.

- **Allowed environment:** local development only. A developer's own machine against a local or disposable store. Staging and production are not approved; each needs a later decision step. `introspect` refuses to run when `CI` is set, and a connection must name a loopback host or a local file.
- **Allowed content:** schema only: tables, columns, types, nullability, keys, foreign keys and indexes. No rows, counts, defaults, comments or values.
- **Credentials:** connection settings are named environment variables referenced from `project.json` by name, with secrets in `.env.local` (never `.env`, never plan or metadata). A dedicated read-only role is required for Postgres; SQLite opens read-only.
- **Trigger:** only an explicit host CLI command. The PMO server, browser and Agent never connect to a store and carry no database client.
- **Redis:** no schema exists, so only reviewed key-pattern declarations are recorded, marked declared and unverified; no `SCAN`, `KEYS` or value reads.
- **Provenance:** introspected facts say so (store kind, redacted label, time, catalog query identity); they never carry a source hash and are never presented as current deployment truth. A later source-DDL variant of the same table stays separate and disagreement is a visible conflict.
- **Still prohibited everywhere:** schema writes, row or value reads, production reach, executable host plugins.

Step 4.2.13 implements exactly this and must reject anything outside it.

## Persistence extension v1 — format and negotiation (4.2.8)

Implemented in `pmo/src/entity-persistence.js` (pure, browser-safe) and read by `pmo/src/node/entity-scan.js`. Entity v1 is unchanged: `entities.json` still rejects unknown keys, so an older consumer never sees the extension and shows legacy metadata with persistence unknown.

**Binding.** An optional host file `<pmo>/data/entities.persistence.json`, read by the same bounded reader (no symlinks, no ignored files, 512 KiB, evidence files shared with the 200-file and 2 MiB budgets). `base.metadataIdentity` is the SHA-256 of the declared entity v1 metadata; a different value yields `stale-base`.

**Negotiation (`negotiatePersistence`).** It never throws and the status carries no input text: `absent` (legacy, persistence unknown), `unsupported-version` (accepted versions: `[1]`), `invalid` (malformed, over limits, dangling references, symlinked or unreadable file), `stale-base`, `current`. Every status but `current` contributes no facts and adds a snapshot warning. A `current` extension joins the snapshot identity, so Agent context pinning changes when it changes; without an extension the v1 identity is byte-identical to before.

**Document keys (closed, all required).** `extension: "persistence"`, `version`, `base`, `variants`, `dependencies`, `assessment`.
- `variants[]` (per entity variant, one per `entityId`): `entityId`, `owner`, `steward`, `backend` (`sqlite|postgres|mysql|document|key-value|file|memory|api|unknown`), `resource` (public resource name or logical key pattern), `layers`, `fields`, `indexes`, `migrations`, `serializers`, `evidence`.
- `layers[]` (one per kind, `physical-ddl|payload|logical|import|demo|customer`): `kind`, `coverage` (`complete|partial|not-recorded`), `evidence`, `limitations`. Deployment is deliberately not a layer: production verification is always unknown.
- `fields[]`: `fieldId` (an entity v1 field id), `layer`, `required` and `nullable` (true, false or null = unknown), `missing` (`omitted|null|either|unknown`), `constraints`, `key`, `evidence`.
- `indexes[]`: `id`, `name`, `columns` (field ids declared in the same layer), `unique`, `layer`, `evidence`. `migrations[]`: `id`, `order` (strictly ascending, unique), `summary`, `evidence`. `serializers[]`: `id`, `role` (`serializer|reader|writer`), `symbol`, `evidence`.
- `evidence[]` is the entity v1 evidence record (safe JS/TS/JSON path, line range, SHA-256, optional revision, schema version). SQL files remain unsupported paths; literal DDL embedded in JS/TS is the supported source.
- `dependencies[]`: `id`, `from`, `to`, `kind` (`reads|writes|references|derives|imports|exports`), `basis` (`observed|reviewed|hypothesis`), `fieldId`, `evidence`. Observed and reviewed edges need scoped evidence in the `from` variant; a hypothesis may have none and is never proof. Entity-level edges are review scope, not proof that a field is read.
- `assessment`: `rubricVersion`, `confidence` (`low|medium|high|unknown`), `assumptions`, `unknowns`. Proposal identity and rubric results arrive with 4.2.9 as a later extension version.

**Finite limits.** 200 variants, 6 layers, 100 fields, 50 indexes, 100 migrations, 20 serializers, 20 evidence items and 20 notes per variant, 500 dependencies, 512 KiB, text 240 characters. Public text rejects credential markers, emails, URLs and control characters as in v1. No tenant key, record, sample, default, raw source, private URL or executable capability belongs in this format.

**Semantics.** `persistedFieldPresence(snapshot, entityId, layer, name)` answers `present`, `absent-in-layer` or `unknown`. Absence needs a `current` extension, a non-stale non-conflicting entity and variant, no truncation and a `complete` layer. Layers never vouch for each other: a complete physical-DDL layer says nothing about fields inside a serialized payload, and a type does not establish persistence. The v1 `fieldPresence` is unchanged.

**Snapshot.** The scan adds an optional `persistence` block: `{ status }`, or for `current` `{ status, identity, document, freshness }` where `freshness` records per variant whether each evidence hash still matches. `validateEntitySnapshot` accepts exactly that shape and re-validates the document against the entity metadata.

Host producers own the business extraction; PMO generates nothing here and reads no database (see the 4.2.12 decision for the separately approved, local-only introspection that 4.2.13 will add).

## Local introspection (4.2.13)

`npm run pmo -- entities introspect [--check]` implements exactly the 4.2.12 decision: local development only, schema only, run by the host from the CLI. The PMO server, browser and Agent import no database client and never call it (a test walks the source to enforce this).

Configure stores in `pmo/data/project.json` (project data, no secrets):

```json
{ "entityStores": [
  { "label": "dev", "kind": "sqlite", "source": "apps/db.js", "path": "var/dev.db" },
  { "label": "pg", "kind": "postgres", "source": "apps/pg.js", "urlEnv": "PMO_ENTITY_PG_URL" },
  { "label": "cache", "kind": "redis", "source": "apps/cache.js", "keyPatterns": [{ "pattern": "session:*", "type": "hash", "owner": "auth" }] }
] }
```

`label` is a short unique name (it appears in entity ids and provenance). `source` is the safe JS/TS file that declares the store; its hash is the v1 entity evidence, so editing it marks the entities stale. Unknown settings are refused.

- **Refusals.** Refused when `CI` is set. SQLite `path` must be a repository-relative regular file (no symlinks, no `..`, no `.git`/`.env*`), opened read-only with `query_only` on. Postgres reads the URL from the environment variable named by `urlEnv` (the process environment, then `.env.local`; never `.env` or project data), requires a loopback host, runs everything inside `BEGIN READ ONLY` with a 5 s statement timeout, and refuses a superuser role or a writable transaction before reading any catalog. Postgres needs the optional `pg` package, installed by the host; PMO adds no dependency. Redis is never contacted.
- **What is read.** SQLite `PRAGMA table_info/foreign_key_list/index_list/index_info`; Postgres `information_schema.columns`, `table_constraints`/`key_column_usage` and `pg_index` columns. No user table is selected from; defaults, comments, index predicates, row counts and values are never read into output. Names that the public format rejects are skipped and noted.
- **Output.** Entities `store:<label>:<table>` (`evidenceClass: deployment-unverified`, coverage `partial`, never `complete`) written to `entities.json`, plus persistence extension **version 2** variants in `entities.persistence.json`. Version 2 adds one evidence kind: `{ id, kind: "introspection"|"declaration", store, label, at, query }`: how, where (the label, never a host or URL) and when. A layer backed by store evidence may not be `complete`, so a local store can show a field is present but never that one is absent, and introspected evidence is reported as unverified content. Redis key patterns become `not-recorded` entities with a `declaration` evidence item.
- **Merging.** `entities generate` owns `table:*` entities and carries `store:*` entities and their persistence variants forward unchanged; `introspect` owns `store:*` and carries the rest forward. Both recompute the persistence `base.metadataIdentity`. When a store table has the same name as a literal-DDL table but different field names, the store entity gets a reviewed `override` against it, which the scanner shows as a conflict; the literal entity is never overwritten.
- **Failure.** Every error is a fixed value-free message (connection strings, hosts and credentials never appear); on any failure no file is changed. `--check` re-reads the stores and compares everything except the introspection timestamp.
- **Not approved.** Staging, production, CI, schema writes, row reads, superuser access and Redis key scans remain prohibited; each would need a new decision step.

## Persistence inspector and Assess change (4.2.9)

Implemented in `pmo/src/entity-assessment.js` (pure, browser-safe; tests in `pmo/src/entity-assessment.test.js`, discovered by the existing `pmo/src/*.test.js` pattern) and rendered by the existing inspector in `pmo/src/entities/viewer.jsx`. No new widget system, route, endpoint, writer or provider call.

**Persistence.** Every selected entity has a **Persistence** disclosure (`persistenceView`): backend, resource, owner, steward, all six layers with coverage and limitations, persisted fields per layer (required, nullable, when missing, key, constraints), indexes, ordered migrations and serializers. When the extension is absent, unsupported, invalid or stale-base, or the variant is not described, the panel says so and every layer is `not-recorded`; nothing is inferred.

**Proposal.** `normalizeProposal` accepts a closed, metadata-only proposal: `operation` (`add|change|remove|rename`), `entityId`, up to five explicitly selected `variants`, `field`, `newName` (rename only), `type`, `required`, `nullable`, `personal` (true, false or null = unknown), `purpose`, `value` (`anchor`, `beneficiaries`, `workflow`, `rationale`) and `assumptions`. Public text is checked as in v1. Errors are fixed codes that never echo input. The proposal identity is a content hash; assumption order does not change it.

**Dependency table.** `dependencyGraph` traverses three edge rules, sorted by edge id: `G1-declared-relationship` (entity v1 relationships, basis reviewed), `G2-persistence-dependency` (extension dependencies, their own basis) and `G3-declared-consumer` (entity-level consumers, basis `review-scope`, never proof that a field is read). `reverse` rows are what depends on the entity (blast radius); `direct` rows are what it depends on. Rows carry depth, transitive flag, path of edge ids, kinds, rules, the weakest basis on the path, fields and evidence. Shortest path wins; diamonds are deduplicated; a cycle is reported once by its edge set. Bounds: depth 4, 100 nodes, 500 edges; past a bound `overflow` is true and the unknowns say further dependencies are unknown. `complete` is always false: consumers outside the declared metadata are not recorded.

**Rubric `entity-assessment-1`.** Three separate dimensions, never combined into one score, each with rating or `null`, rule ids, reasons, basis and confidence.
- Value 1–5 from a labelled stakeholder declaration only: anchors 1, 3 and 5 are defined (`VALUE_ANCHORS`); 2 and 4 need a rationale. No declaration: not rated (`V0`). Confidence is at most medium.
- Effort XS–XL from points: operation (`E1`: add optional 0, add required 2, change 2, rename 3, remove 3), physical migration `E2` +1, serialized payload or serializers `E3` +1, dependents that touch the field `E4` +1 or +2, more than five entity dependents `E5` +1. Not rated when the variant's structure is unknown (`E0`).
- Risk low/medium/high: `R1` breaking change with field dependents (high), `R2` breaking change (medium), `R3` required value on existing records (high), `R4` personal or sensitive (medium), `R5` bounded traversal (medium); otherwise low (`R0`) within the recorded scope. `requiresReview` is set when ownership or privacy is unresolved or personal.
- Fact confidence (scoped facts) and estimate confidence (rubric) are separate. No money, time, row counts or probabilities.

**Checklist and handoff.** 23 areas (`CHECKLIST`): ownership, migration, backfill, nullability, indexes, constraints, relationships, APIs, imports, readers/writers, UI, reports, policies, events, audit, institutional memory, retention, consent, customer extensions, deployment, rollback, tests and onboarding. Each is `evidence`, `affected`, `review`, `not-indicated` (scoped) or `unknown`. Alternatives always start with **Make no change**, then operation-specific options. Owner questions list what only an owner can answer. The plan summary is text marked review-only; nothing writes the plan, a schema or a migration.

**Recompute.** `assessChange` is pure. `isAssessmentCurrent` compares the snapshot identity, the persistence identity, the proposal identity and the rule version; the inspector marks an assessment out of date when any changes.

**Accessibility evidence (2026-12-02).** Automated, real headless Chromium (Playwright core, build of this branch, stubbed `/api/pmo/entities` fixture), desktop 1280×900 and mobile 375×812 with reduced motion: Persistence and Assess change open from the keyboard; tables have captions and row headers; focus moves to the assessment heading after Assess and to the error list on an invalid proposal; no request is made to assess; no horizontal page overflow; reduced motion disables transitions; a not-recorded entity still has a Persistence view. **Actual screen-reader testing of the new controls has not been performed.** Release of these controls remains blocked on a truthful manual screen-reader session (date, environment, build, announced text, focus and failures); automated checks do not replace it.

## Structured change advice in the PMO Agent (4.2.10)

Implemented in `pmo/src/agent/entity-context.js` and `pmo/src/agent/service.js`; tests in `pmo/src/agent/entity-advice.test.js` (discovered by the existing `pmo/src/agent/*.test.js` pattern). The charter (`instructions.js`) is unchanged.

**Resolution before any model call.** A question about an entity that names a change (add, store, track, capture, collect, keep, change, retype, rename, remove, drop, delete) is resolved by the server: the entity and variant as before (ambiguous variants still ask which one), then the field (a quoted name, one recorded field mentioned, `<name> field`, `field <name>`, or the word after the verb, never a filler word) and for a rename the new name. Two recorded fields mentioned asks which one; no field asks for one with examples; an unrecorded field for change, rename or remove says so. Nothing is sent to the provider in those cases. A request to infer gender or pronouns from names or other data is refused locally: such a field can only be a voluntary self-description.

**Server assessment.** The resolved proposal is assessed with the 4.2.9 rules (`assessChange`, no provider). A compact summary (operation, field, presence per variant and layer, ratings with rule ids, alternative ids and titles, open checklist areas, owner questions, unknowns) is added to the bounded untrusted schema JSON. The reply always renders the server's own assessment: ratings, scoped presence, alternatives and owner questions; the model cannot change them.

**Reply protocol version 2.** `{"version":2,"claims":[...],"advice":{"alternatives":[{"id","reason"}],"actions":[{"kind","text"}],"assumptions":[text],"questions":[text],"rubric":[{"dimension","rule"}]}}`. Claims are verified exactly as in version 1. Advice must use only supplied alternative ids and rubric rule ids, action kinds `ask-owner|review-privacy|compare-variants|draft-plan|add-tests|check-consumers`, at most 5 items per list and 200 characters per text, closed keys. Any text that asserts production or deployment state, universal coverage, legal applicability (for example HIPAA, FERPA, GDPR), money or time, its own ratings, scores or approval, an inference, forced binary options, links, markup or an instruction override withholds **all** advice; private-looking text withholds the whole reply. Citation membership never licenses a claim. Valid advice is rendered under "Unapproved planning advice (model suggestions, not schema facts or approval)". Advice without a server assessment is withheld. Version 1 replies still work.

**Pinning and history.** The pin carries entity, variant, snapshot identity and, for a change question, the proposal identity. Retained history is tagged with that key and is reused only under the same key; only role and content reach the provider. A delayed answer keeps the pin it was asked under. The Agent panel shows the proposal identity with the pin.

**Not done here.** No record reads, schema or plan writes, live provider in tests, or fabricated costs or times. Actual screen-reader evidence for the Agent panel change (one added pin label) is covered by the host's manual gate; none is claimed here.
