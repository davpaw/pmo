# Policy author workspace plan

The policy author workspace gives an authorized author one place to find policies, understand where they apply, draft changes, test their effects, and send them for independent review. Policies can govern any workspace or module. The initial implementation extends the existing policy studio and policy lifecycle.

This is a general product plan. Delivery proceeds through the linked PMO steps after this plan is reviewed and merged. Regulatory names below are classification examples; the institution assigns applicability and approves the corresponding obligations.

## Roles and responsibilities

- Policy author: creates and revises drafts within assigned organizational and subject areas, maintains sources and test cases, runs simulations, resolves findings, and submits changes.
- Policy reviewer: independently reviews wording, executable rules, applicability, simulations, and exceptions. An author cannot approve their own change, including when they also hold a reviewer role.
- Policy owner: accountable office or person for accuracy, periodic review, and remediation. Ownership does not itself grant authoring or publishing access.
- Publisher: uses the existing authorized publication gate after required reviews. Additional approval requirements are expressed as policy data.
- Auditor or reader: sees permitted published versions, decision explanations, and evidence; draft visibility requires an explicit grant.

Access is enforced by the server for institution, organizational scope, action, and data sensitivity. Filter choices and role switching cannot widen access.

## Organize policies with independent dimensions

A policy can have several categories and frameworks, several affected modules and workspaces, and explicit organizational and geographic applicability. These dimensions support combined filters and saved views.

| Dimension | Initial values or examples | Meaning |
| --- | --- | --- |
| Category | Security, privacy, internal operations, business rules, academic, finance, HR, research, accessibility, records retention, acceptable use, other | Subject of the policy; controlled vocabulary with governed additions |
| Organizational scope | Institution, campus, school or college, department, program, office | Where it applies; store organization identifiers and hierarchy relationships |
| Authority and jurisdiction | Statute or regulation, institutional authority, unit authority, practice; federal, state, local, international and named jurisdictions | Source of authority and applicable geography; classification alone does not determine precedence |
| Framework | FERPA, GDPR, HIPAA, institution-defined frameworks, other | Obligations explicitly mapped to a source and an applicability decision |
| Duration | Ongoing, temporary, emergency, seasonal | Effective start, end, timezone, review date, and renewal or expiry treatment |
| Operational reach | Workspace, module, work unit or action, role, population, data class | Which operations, people, and data the rule governs |
| Lifecycle and ownership | Draft, in review, approved, scheduled, active, superseded, expired, withdrawn; owner and reviewer | Authoring and effective-state views, with mappings to existing lifecycle states |

For example, one temporary department policy could be tagged privacy and internal operations, mapped to a FERPA-related obligation, and apply to both registrar and advising workspaces. It remains one policy with one version history.

## Workspace experience

Primary navigation: Overview, Policy library, My drafts, Simulation lab, Findings, Review queue, and History. Show only the sections and actions the actor may use.

The library opens with all authorized policies and can group by workspace, module, category, organization, jurisdiction, framework, status, or owner. Search titles, identifiers, summaries, and source references. Combine filters; retain them when returning from a detail page. Distinguish policies owned by an organization from policies inherited or otherwise applicable to it.

Each row shows title and identifier, version, state, owner, affected workspaces and modules, organizational reach, effective dates, review date, and unresolved finding counts. Group counts count distinct policies; explain when a policy appears in multiple groups. Include useful empty, loading, stale, error, and access-denied states. Keyboard and screen-reader users can operate all controls at the WCAG 2.2 AA floor.

Policy detail combines purpose and plain-language text, authoritative sources, executable rules where available, applicability, inheritance, exceptions, dependencies, version comparison, tests, findings, approvals, and audit history. A narrative policy may be listed before executable coverage exists, but its enforcement coverage is explicitly marked unmapped or partial.

## Authoring and governed publication

1. Create or revise a policy with an owner, objective, source references, categories, applicability, effective dates, and review date.
2. Map narrative obligations to executable rules, controls, and test cases. Preserve the source section and the person who approved the interpretation. Distinguish advisory language from enforceable rules.
3. Preview the effective policy set for an organization, workspace, module, role, action, and date. Explain each included or excluded rule.
4. Validate the draft and run required scenario suites. Compare both individual changes and a proposed release containing several policies.
5. Resolve blocking findings or record an authorized exception where the governing rule permits it. Submit a version-bound review packet with policy diff, sources, applicability changes, simulation results, and outstanding risks.
6. Obtain independent approvals, then publish or schedule through the existing lifecycle. Recheck freshness and authority at publication. A changed draft, baseline, source mapping, or applicability invalidates affected simulation evidence and approvals.
7. Preserve published history. Corrections and rollback create reviewed successor versions with new effective dates. Publication never rewrites past decisions.

An exception records the permitted deviation, subject or scope, authority, rationale, compensating controls, independent approver, start and expiry, and review history. No exception silently removes a non-overridable safeguard. Temporary and emergency policies require an end date and a visible expiry plan. Renewal requires review; expiry exposes the remaining effective rules and any resulting gaps.

Organizational inheritance is explicit and effective-dated. A department rule does not automatically replace an institution rule. The model records whether a parent permits refinement, a stricter local rule, or a scoped override. Compatible obligations accumulate; incompatible obligations produce a conflict with a trace. Any unresolved ambiguity affecting an action blocks publication or that action according to the governing safety policy. Labels such as federal, state, and temporary never supply a universal legal ranking.

## Simulation and consistency checks

The Simulation lab evaluates drafts without publishing policies, changing records, dispatching work, sending notifications to operational recipients, or invoking external action handlers. It uses the same decision point as runtime enforcement and pins the baseline and candidate policy versions, organization snapshot, fact snapshot, evaluator version, and evaluation time.

Support three inputs: authored scenarios with expected results; generated boundary and combination cases; and authorized replay of recorded decisions. Use synthetic cases by default. Retain the existing replay's historical interpretation and label it separately from prospective effective-date simulations.

Each scenario supplies organization, workspace, module, work unit, actor roles, relevant facts, consent, approvals, jurisdiction, and an as-of time. Missing or uncertain facts produce an explicit unknown or insufficient-evidence result according to the rule's semantics. Missing information never silently supplies authorization.

| Check | Examples of useful findings |
| --- | --- |
| Consistency | Incompatible outcomes or obligations for the same applicable case; impossible conditions; unreachable or shadowed rules; duplicate rules; dependency cycles; invalid references |
| Organizational applicability | Unauthorized local override, unexpected inheritance, a campus or department omitted from a policy, cross-institution leakage |
| Time and exceptions | Overlapping effective versions, expiry gaps, future activation changes, timezone boundary errors, exception scope or expiry problems |
| Safeguards | Loss of consent or required review, self-approval, widened access, disallowed weakening of a protected rule |
| Coverage | Required action, population, organization, data class, or obligation has no mapped rule or required test; expected deny or approval path is untested |
| Change impact | Decisions changed from baseline, new denials or approvals, affected roles, queues, modules, open cases, dependent artifacts, and aggregate population counts |

Coverage is measured against an institution-approved requirement matrix. Each entry names the obligation or required control, applicability, accountable owner, expected outcome, and linked policies and tests. A missing requirement definition is reported as unknown coverage. A framework tag, matching rule, successful simulation, or absence of findings does not establish complete compliance.

Reports distinguish a demonstrated conflict with a reproducible witness from a possible conflict, pre-existing defect, missing fact, missing test, or unassessed area. State the analysis bounds, unsupported rule constructs, sample sizes, and truncated cases. Generated tests and bounded enumeration do not claim exhaustive proof.

For each result, show before and after outcomes, matched rule identifiers and versions, applicability and precedence trace, expected versus observed result, and the smallest permitted synthetic witness. Classify multidimensional changes explicitly: an approval change and a consent change cannot always be summarized as simply stricter or looser. Reports show aggregate impact first and reveal protected case details only under a separate authorized grant.

## Findings and ongoing assurance

Every finding has a stable identifier, type, severity, detection evidence, affected policy versions and scope, accountable owner, due date, and status. Authors can assign, resolve, retest, and link a corrective draft. Dismissal needs authority and rationale; permitted risk acceptance is scoped and expires. New baseline versions reopen or invalidate affected findings and evidence.

Overview measures: overdue policy reviews, policies without owners or sources, temporary policies nearing expiry, unmapped obligations, untested requirements, open conflicts, stale simulations, and changed-decision counts. Coverage percentages always show the requirement denominator, exclusions, unknowns, and as-of date. Inherited and multi-tagged policies do not inflate totals.

Reassess when policies, organization structures, modules, work units, obligation mappings, or exceptions change. Scheduled review and expiry reminders are configured through setup. Reminder delivery failure remains visible; it does not change policy enforcement. Setup records configurable taxonomy, ownership and review routing, requirement-matrix responsibility, schedules, retention, and any external notification destination and credential rotation using secret references.

## Delivery sequence

| PMO step | Deliverable | Depends on |
| --- | --- | --- |
| 1.2.3 | Versioned policy inventory, taxonomy, applicability, requirement matrix, authorized catalog API, setup coverage | Existing policy contract and lifecycle |
| 8.20.2 | Policy-author workspace navigation, grouped library, combined filters, policy detail | 1.2.3 |
| 1.2.4 | Scoped drafting, independent review, effective dating, exceptions, and freshness gates | 1.2.3 |
| 1.2.5 | Reproducible policy simulation, consistency analysis, and requirement-based gap detection | 1.2.3, 1.2.4 |
| 8.20.3 | Authoring and review experience plus Simulation lab and actionable findings | 8.20.2, 1.2.4, 1.2.5 |
| 8.20.4 | Ongoing assurance, review and expiry reminders, configuration and end-to-end evidence | 8.20.3 |

First usable release: authorized library, policy detail, scoped drafts, independent review, deterministic scenarios, baseline comparison, and basic matrix-based gap checks. Follow with richer generated cases, multi-policy release comparison, and ongoing monitoring within the scoped steps. Existing replay and invariant checks remain part of the required regression baseline.

## Acceptance examples

- An author lists distinct policies by workspace and module, combines department, privacy, framework, and active-date filters, and sees why an inherited policy applies.
- A department draft that conflicts with a protected institution rule produces a reproducible finding and cannot bypass the publication gate.
- A required workflow with no mapped policy or test produces a gap; an undefined requirement universe produces an unknown coverage result.
- A temporary policy is tested immediately before, at, and after expiry; the report identifies any uncovered action after expiry.
- A change affecting both consent and approvals preserves both differences and their explanation.
- Editing a draft or publishing a competing policy makes prior review evidence stale and requires the relevant checks again.
- Repeating a simulation with pinned inputs returns the same decisions and changes no operational state.
- A policy author who also holds reviewer access cannot approve their own draft, and a campus-scoped author cannot read or change another institution's drafts through a direct API request.

## Existing foundation and boundaries

`packages/ui-policy/src/index.js` provides the policy-author module and imports its studio from `packages/ui-governance`. The shared governance UI is also used by other role modules, so its callers need regression coverage. `src/contracts/policy.js` already defines executable policy shape, authority, effective dates, and dependencies. `packages/platform-server/src/policy-lifecycle.js`, `policy-replay.js`, and `policy-assurance.js` already implement reviewed publication, historical replay, invariants, and requalification. `packages/policy-engine` remains the runtime decision point.

This plan extends those components. The general forecasting package is not assumed to provide policy consistency analysis. Automated legal interpretation, automatic regulatory updates, automated publication, and exhaustive formal verification require separate approved scope. AI-assisted wording or suggested rules, if added later, remain proposals with sources and human review.

## Inventory interface

The inventory extension uses optional, independently versioned `metadata` on the existing policy contract. Policies without it preserve their original executable behavior and are labeled incomplete/unmapped in the inventory. An explicitly unmapped narrative policy contributes no executable rule. Scoped policies require trusted institution and organizational context at the decision point; missing context cannot authorize an action.

An authenticated institution administrator approves catalog configuration at `POST /v1/platform/policy-catalog/configuration`: organizations and parent identifiers, explicit actor read/write/review assignments, category/framework vocabularies, catalog/requirement stewardship, and approved requirement mappings. Configuration uses the existing durable policy store and audit ledger. Requirement approval is attributed to the configuring administrator at server time. Organizational ancestry and all resource references are validated. Synthetic onboarding examples contain no actor assignments or approved requirements.

One deployment still serves one college. Catalog configuration accepts exactly one institution namespace and rejects a hierarchy spanning several institutions. These applicability identifiers do not partition domain records, change the identity provider, or switch a session between colleges. Foreign policy metadata remains inaccessible to an unassigned author; it is never a basis for hosting another college's records.

`GET /v1/platform/policy-catalog` accepts combined search, category, framework, organization, workspace, module, jurisdiction, owner, duration, state and as-of filters; `groupBy` selects a facet and group counts use distinct policy identities. `history=true` requests permitted versions. `/requirements` returns the authorized matrix and distinguishes defined requirements from unknown coverage. `/effective` explains inherited applicability using server-derived organization ancestry. The existing policy/history/draft and lifecycle routes enforce the same catalog scope, so a guessed draft id cannot bypass organizational access.

Setup's policy inventory option records accountable owners and the responsibility for approving organization, taxonomy and requirement mappings. It exports instructions and references to existing authenticated API/storage/credential setup, with no new credential or environment key. Selecting this optional setup module adds its guidance to the customer onboarding plan; other onboarding profiles retain their existing plan.

## Scoped authoring and assurance binding

Mapped policy drafts carry `metadata.ruleMappings` entries with the policy rule id, an existing source id and expected test ids. Source approval claims entered in a draft are provenance declarations; the server's published `publication.sourceInterpretations` records the actual independent reviewers who approved each source-to-rule interpretation. Narrative policies explicitly marked unmapped remain inventory items without executable enforcement.

`POST /v1/platform/policies/drafts/:id/revise` requires the author's current `expectedRevision`. It retains the policy/draft identities, advances the draft revision, preserves prior revision evidence and clears simulation and reviews. Simulation pins hashes of the candidate, published baseline and current catalog configuration. Submission, review and publication reject stale bindings; rerunning assurance clears old approvals and returns the draft for review. Publication reloads durable state and revalidates inside the same cross-process lock used for scope configuration changes.

Temporary, seasonal and emergency rules need an end date and an expiry plan. `metadata.exception` additionally names its permitted parent, organizational scope, optional subjects, authority, rationale, compensating controls and exact start/end window. It follows the same independent review workflow, with two reviewers for overrides and exceptions. Protected consent, separation-of-duties, deny and statute rules cannot be overridden. Parent relationships must stay within the parent's scope and time window; cycles and competing matching overrides deny rather than suppress all controls. Outside an exception's scope or window the parent continues to apply.

Rollback at `POST /v1/platform/policies/rollback` creates a new draft from a named historical version with new effective dates. It needs fresh simulation and review; it never restores an old approval or rewrites a past effective window. Published review evidence remains historical, while scheduled/active/expired display states are derived from effective dates.

Runtime organization facts come from administrator-approved `subjectOrganizations` mappings or a trusted domain facts provider referencing a configured organization. Institution identity and ancestry always come from the approved catalog, and request payload facts cannot replace them. Missing organization context denies scoped enforcement. The existing catalog setup owns these organizational mappings and existing provider/storage/identity configuration; this lifecycle extension introduces no service, credential or environment key.

## Reproducible simulation interface (1.2.5)

The existing draft simulation route accepts `scenarios`, an optional `at` (default: candidate start), and an explicit `replay: true`. Synthetic authored/generated cases are the default. Replay includes only records for which the authenticated caller has both proposal visibility and fact-detail access; a policy-author role alone grants neither. Reports retain aggregate replay changes, never protected proposal or subject identifiers. Existing operational retention controls govern the source records. Raw recorded facts are not copied into the policy registry.

An authored scenario uses `schemaVersion: "2026-12-04.policy-scenario.v1"`, a unique `id` (the `generated-` prefix is reserved), absolute `at`, `proposal.steps`, synthetic `context` (facts, roles, consent, approvals and organizational scope), and optional nonempty `expected` decision fields. For example:

```json
{
  "schemaVersion": "2026-12-04.policy-scenario.v1",
  "id": "consent-case",
  "at": "2026-12-10T00:00:00Z",
  "proposal": { "steps": [{ "workUnitId": "highered.records.disclosure", "payload": {} }] },
  "context": {
    "actor": { "id": "synthetic-author", "roles": ["registrar"] },
    "subject": { "id": "synthetic-subject" },
    "policyScope": { "institutionId": "college", "organizationId": "campus", "ancestorIds": ["college"] },
    "consent": { "scopes": [] },
    "approvals": []
  },
  "expected": { "outcome": "require_consent" }
}
```

`POST /v1/platform/policies/compare` takes `draftIds`, `scenarios` and an explicit `at`. It compares a proposed release of up to twenty distinct drafts without updating drafts, policies, audit records, operational records or dispatch state. Each candidate requires current write scope. Comparison does not approve or publish a release; each actual publication still needs its own fresh assurance and independent reviews. Publishing one candidate changes the baseline and invalidates the remaining review packets.

The versioned report (`2026-12-04.policy-simulation.v1`) pins hashes of baseline and candidate versions, authored scenarios, scopes, organization snapshot, approved requirement matrix, recorded replay inputs, registered work units, evaluator version and time. Retaining and resupplying the exact authorized input snapshots reproduces the same report id and decisions; hashes alone cannot reconstruct protected facts. The server takes organizational/requirement snapshots from the existing approved catalog configuration. Candidate/baseline/configuration freshness remains bound to lifecycle review evidence. The report includes rule/version and applicability traces, missing fact paths and independent changes to consent, approval, denial and execution controls. Literal fact values and person identities are removed from authored traces. All runtime baseline controls still participate, including legacy controls outside the author’s catalog read scope; restricted identifiers, details, literal boundary generation and witnesses are redacted. Reproducing those full baseline snapshots requires an authorized owner. Historical counterfactual replay replaces the named policy from the epoch; prospective evaluation keeps predecessors until the new version starts and uses half-open effective/expiry windows. Superseding an exception closes both its effective and exception windows. Finite exceptions are explicitly unassessed in epoch counterfactual replay, which would otherwise invalidate their reviewed dates; prospective cases assess their real windows.

Analysis is bounded to 100 total policy versions, 100 authored scenarios, 300 generated combinations, 500 replay records, 200 displayed findings, 400 displayed scenario results and one megabyte of input. Generated cases enumerate a small finite product or use deterministic axis probes/sampling; all truncation and unsupported derived/relative conditions are reported. Even a complete finite product is not exhaustive verification. Demonstrated autonomy conflicts include generated witnesses minimized by deleting unnecessary literal facts while preserving scope, roles, work unit and time. Dependency cycles, unknown policy/work-unit dependencies, overlapping versions, duplicates, unreachable numeric triggers, permitted shadowing, unauthorized overrides and expiry/dependency-window warnings are separate findings. Existing invariant assurance still checks human approval, self-approval and consent regressions.

Coverage uses only approved scoped requirements as its denominator. A test must be authored, have an expected result, match the requirement scope, exercise a linked active rule, and agree with the approved expected outcome. Rule metadata naming a test is not evidence that it ran. Reports separate missing policy, unmapped obligation, missing test, missing fact, excluded scope and uncovered action; an absent requirement universe stays unknown. Framework tags never increase coverage. New demonstrated conflicts, scenario failures and gaps in requirements linked to a candidate block submission and publication. Unrelated pre-existing defects and expiry warnings remain visible for review, with unassessed areas stated explicitly. This is bounded test evidence, not a legal compliance certification.

No new credentials, locations or external services are introduced. Organizational mappings and approved requirements use the setup-owned catalog configuration introduced in 1.2.3. Dedicated policy-author screens and richer external analysis remain separate scoped work; this step extends the governed API and existing assurance path.

## Workspace inventory delivery (8.20.2)

The policy role has Overview, Policy library, My drafts, Simulation lab, Findings, Review queue and History routes. Connected inventory comes from the authorized policy catalog; combined filters and as-of dates are evaluated there. Group totals are distinct-policy counts within each group and are explicitly non-additive. Details load only authorized version history, retain library filters, and offer a server effective-set query for direct/inherited scope explanations. Missing source, ownership, metadata and unassessed findings are explicit. Draft, simulation, finding and review views retain honest boundaries while the richer authoring and assurance steps are pending. The existing lifecycle API remains reachable; this inventory change does not evaluate policy in the browser or grant publication authority.

The kernel's opted-in ephemeral view state survives route navigation, is bounded, and clears when identity refreshes/expires or role changes. Dynamic read paths require the owning domain's GET allowlist. No browser storage or new configuration is introduced. Existing registrar and operations governance consumers retain their original interface. Standalone policy examples remain explicitly synthetic and cannot publish an institutional policy.

Presentation uses shared locale date/number formatters, dictionary/taxonomy codes, stable English/Spanish message keys, logical layout and the kernel's saved language/theme/text-size/motion/direction preferences. The dedicated workspace is justified by combined structured filters, source/version comparison and an accessible review task; it adds no private-data AI context. Browser and API-host tests cover keyboard submission, filter retention, scoped details, denied/stale reads and identity reset. Source mappings and framework tags are not claimed as executed assurance evidence or regulatory certification.

## Authoring, review and finding delivery (8.20.3)

The connected workspace now edits authorized versioned drafts, including source metadata, executable mappings, conditions, exception controls and effective dates. Server capabilities drive available actions. Review packets show the authorized predecessor and candidate, applicability, sources, required independent reviews, current simulation and related risks. A candidate cannot take over a broader predecessor merely by reusing its policy id. Native forms, English/Spanish messages, locale formatters and inherited preferences support the structured author and reviewer tasks. Canonical identifiers and JSON remain explicit in advanced inputs.

Authors manage revisioned synthetic scenario sets and explicitly choose replay of records they are already authorized to inspect. Original authored inputs are available only to their author with current write scope; general reports contain bounded, sanitized evidence. Scenario pins participate in assurance freshness, so changing cases invalidates prior review evidence. The comparison inspection path makes no policy, audit, proposal or operational writes. Reports expose scenario expectations, independent decision dimensions, time mode, hashes, bounds, truncation and unknown or unassessed coverage.

The versioned finding contract provides stable ids, scopes, affected versions, evidence, owners, due dates, optimistic revisions and action history. Current scope is checked on every read and action. Only actual reassessment against current saved inputs can resolve a finding; removing its original scenario or truncating evidence cannot prove resolution. Independent reviewers may dismiss or accept eligible nonblocking risks with rationale; acceptance is bounded to ninety days and expiry reopens it. Blocking findings cannot be waived. Baseline, catalog, candidate or scenario changes mark prior findings stale. Finding status never replaces lifecycle publication gates. Corrective editing opens the author's current candidate; links to another authorized draft must retain the policy lineage. A linked successor is not automatically evidence that an older published finding was resolved.

API tests verify durable findings, private scenario access, scoped denials, stale revisions, real retest, independent review and publication. Browser tests exercise create, saved cases, simulation, submission, reviewer identity change and publication, plus keyboard, narrow layout, locale, stale and denied inventory reads. Existing registrar, operations and suite consumers retain their governance interface. This step introduces no service, credential or configuration key; scheduled reassessment, retention and reminder configuration belong to 8.20.4. The evidence remains bounded testing rather than regulatory certification.

## Assurance monitoring delivery (8.20.4)

The connected Overview reads `/v1/platform/policy-assurance` and shows authorized distinct-policy/version counts, open and stale findings, conflict/gap findings, overdue reviews, approaching and actual expiry, missing owners/sources and stale simulations. Work queues identify policy/version and due date; the owner's queue also includes assigned findings. Requirement counts deduplicate the approved scoped matrix. Pinned reports retain their own denominator, bounds, exclusions and unassessed areas; overlapping denominators are never summed into a misleading current institution-wide percentage. An absent universe remains unknown. English/Spanish labels, locale number/date formats, escaped content, native keyboard controls and inherited preferences apply to this overview.

Freshness now also binds the work-unit/module registry and effective/expiry boundaries. Candidate, baseline, organization, source/requirement mapping and exception edits already participate in the existing content bindings. Checks invalidate immediately; the local monitor and explicit scoped reassessment persist reopening with revisioned finding history and audit. Repeated monitoring of the same invalidation does not generate another reopening. A rerun requires the author and current inputs; the monitor cannot approve interpretations or publish policies. Changed external source content is unassessed until an owner approves a new source/mapping revision. Published review evidence remains historical.

Setup's existing policy catalog module records disabled or configured reminder mode, IANA timezone, local hour, lead/repeat days, organization/recipient routing, delivered-inbox retention and retained finding/review audit history. It exports configuration for separate authenticated administrator approval at `/v1/platform/policy-assurance/configuration`; setup itself never activates it. Synthetic onboarding examples stay disabled and carry no assignments or approved requirement universe. Only `policy-workspace-inbox` is supported, so no external credential or delivery claim is introduced. Existing identity, storage and signing setup continues to own credential references and rotation; a future external destination requires its own approved setup integration.

The existing local server starts and stops the monitor with its report scheduler. Each minute it detects evidence changes; during the configured local hour it evaluates review/expiry queues. Explicit administrator run-now uses the same idempotence keys. A reminder is unique per policy/version, reason, due date, current recipient and configured repeat window. Scope is checked before delivery and again on inbox reads, so revoked access hides old notices. Each run processes at most 500 pending deliveries and reports deferral; subsequent ticks continue the queue. Failures retain a safe failure code and retry the same id, including after restart. Retention removes only delivered inbox copies; failed notices and finding/review audit evidence remain for accountable recovery. Monitor failure is visible, unreadable assurance records fail closed, and assurance corruption does not prevent existing policy enforcement from loading. Reminder delivery never renews, changes, approves or executes a policy.

### Local synthetic acceptance evidence

| Product example | Executable evidence |
| --- | --- |
| Combined grouping and inherited scope | `policy-assurance-monitor.test.js` synthetic institution API flow, `policy-catalog.test.js`, and `ui-policy/src/workspace-browser.test.js` keyboard filters/details |
| Protected institution conflicts and publication refusal | `policy-simulation.test.js` protected-parent exception/override cases and blocking publication; `policy-catalog.test.js` broader-lineage takeover refusal |
| Missing mapped policy/tests and unknown universe | `policy-assurance-monitor.test.js` approved scoped requirements and unknown overview, plus `policy-simulation.test.js` denominator and missing-fact/excluded-scope cases |
| Immediately before, at and after expiry | `policy-assurance-monitor.test.js` real comparison endpoint with three half-open boundary cases and uncovered-action finding |
| Independent consent and approval differences | `policy-simulation.test.js` mixed consent/approval historical comparison and sanitized trace evidence |
| Edited candidate, competing baseline and registry changes stale reviews | `policy-lifecycle.test.js`, `policy-findings.test.js` saved-input invalidation, and `policy-assurance-monitor.test.js` temporal/work-unit reopening and audit |
| Repeatable simulation with no operational writes | `policy-assurance-monitor.test.js` byte-identical comparisons with unchanged policy/proposal/audit snapshots; `policy-findings.test.js` comparison inspection |
| Mixed-role self-review and foreign scope refusal | `policy-findings.test.js` real author/reviewer/publication journey and private inputs, and `policy-catalog.test.js` direct foreign scope refusal |
| Monitoring, setup, failure, restart and UI | `policy-assurance-monitor.test.js`, `setup-orchestrator/src/policy-catalog-adapter.test.js`, `customer-onboarding/src/policy-inventory.test.js`, `ui-governance/src/policy-monitor.test.js` and the overview browser test |

These fixture paths are under `packages/platform-server/src` unless a package prefix is named. The acceptance suite connects UI actions, authorized API results, shared policy decisions and audit facts; it does not assert exhaustive state exploration, external legal interpretation, transport delivery outside the local inbox or regulatory certification.
