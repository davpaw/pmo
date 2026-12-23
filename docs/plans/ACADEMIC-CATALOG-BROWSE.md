# Academic catalog browse: evaluation and proposed design

Status: plan merged in PR #1333; owner approved prototype revision 2 on 2026-12-17. Product implementation remains in the scoped delivery steps.
Owner requests: a separate catalog browse UI package, AI help, better filtering/search, Markdown class descriptions, available class schedules, and conversational commands such as “only in my major,” “in the afternoon,” “only electives,” and “taught by …”.

## Decision

Create **`packages/ui-catalog-browse`** as a read-only discovery package for the Academic Catalog domain. It owns browse, guided query controls, result/detail views, comparison and contextual assistant presentation. `packages/catalog` continues to own academic definitions, release rules and offerings; `ui-catalog` continues to own catalog-management screens. Registration owns eligibility, holds, inventory decisions and enrollment. No new business role or approval authority is introduced.

Use the existing shared kernel, shared components and personalization. The chosen journey is **ask plus guided query plus course reading/comparison**. Persistent filters, class schedules, complete course descriptions and comparing several courses justify a dedicated browse surface (G-037); conversation alone would obscure that task. The assistant explains and proposes query refinements; the person applies them.

First delivery serves authorized students and advisors through existing roles. An advisor uses only an explicitly authorized learner context. Anonymous/prospect browsing is a later access-policy decision: a catalog being publicly sourced does not grant access to the authenticated platform. A guest prototype or fixture grants no public endpoint. No auto-registration, publication, source import or catalog editing is added here.

## Evaluation of the current UI

### Method and limits

Read the domain Studio, `ui-catalog`, published catalog adapters, work-unit registry and design references. Opened the user-confirmed Studio at **http://127.0.0.1:5341/** in real Chrome through native computer use. Reviewed Content, Pitt catalog browsing, a “calculus” search and MATH 0220 detail. The server used the repository's public compressed Pitt test fixture: it reported 5,490 courses and 150 subjects. These are fixture observations, not live institutional counts.

The separate `ui-catalog` instance at port 5342 selected this machine's configured platform and showed a signed-out account-read failure. That observation does not establish live service health or a product defect. Its release-management purpose is confirmed by source review. No account was signed in and no catalog, source, release or assignment was changed.

The in-progress `.github/workflows/ci.yml` edit in the shared checkout belongs to the user's other work. This plan is isolated on `plan/academic-catalog-browse-design`; that workflow is outside this PR.

| Finding | Evidence | Planned response |
| --- | --- | --- |
| Discovery is embedded in an administrative Studio | Content, Programs, Calendar, Pitt catalog, Fixed schedules and Audit flow share the domain UI; Pitt adds Browse, Query and Admin tabs | Dedicated browse package, with catalog administration kept in its own workspace |
| Useful browse foundations already exist | Server-side pages of 20, source/version detail, subject/program/level/credit facets, unavailable campus/school filters | Reuse domain/API behavior; generalize from a single Pitt source |
| AI and browsing are separate tasks in the current layout | Query is a different tab; cited retrieval is a second optional operation | One prominent ask area above the same query/results, with scoped citations |
| Query entry is awkward | Nine source-specific filters, separate generic search and course fields, free-text questions on another tab | Guided query builder, type-ahead, useful vocabulary defaults, active-filter chips and conversational patches |
| Selection can contradict the active result set | “calculus” returned 18 results while the previously selected ACITP interpreting course remained in detail until another course was selected | Clear or reselect excluded detail; cancel stale reads and guard response generations |
| Descriptions have no Markdown rendering | `pitt-catalog-prototype.js` interpolates `course.notes` into one paragraph | Shared safe Markdown component and an explicit description-format contract |
| Published description data is lost before the UI | `catalogFromPublished` projects course code/title/subject/credits but omits the imported description; current search/detail payloads lack rich browse capabilities | Preserve approved description text/format and source/release metadata end-to-end |
| Production search differs from the prototype | `createCatalogReadHandlers` supports q/subject and caps results at 40; it has no general facet, paging, schedule or instructor query contract | Versioned server browse query, capabilities, stable paging and class-level matching |
| Class schedules are missing from course detail | The Pitt detail says schedule TBD and inventory/eligibility are not represented, despite the application having separate section/CE models | Show supplied sections and meetings; distinguish missing, arranged and self-paced schedules |
| Other Studio controls remain visible below browsing | The observed Pitt and Content screens also showed fixed schedule templates and Assign | New browse surface has no assignment or editing controls; legacy Studio remains an internal tool until an approved migration |
| Some displayed fields are source placeholders | “In person”, “Staff”, “Planned” and broad program mappings may come from a preprocessed fixture rather than verified offerings | Capability/provenance metadata, explicit unknowns and no inferred personal eligibility |
| Existing extraction is staging, not publication | Step 4.5.11 captured CCAC courses/sections, including unknown inventory and review-required schedules | Do not expose staged CCAC data as an approved live catalog; fixtures remain clearly labeled |

No claim is made that phone widths, assistive technology, translation or every current route has been audited in this planning task.

## Reviewable prototype

[Open the fixture prototype](../prototypes/academic-catalog-browse.html). Local review URL:

`http://127.0.0.1:5344/docs/prototypes/academic-catalog-browse.html`

It contains six authored sample courses, a fictional learner and degree plan, matching static Markdown previews, sample section schedules/instructors, search, query controls, query-refinement proposals and a three-course comparison. Markdown source and rich preview are paired fixtures, not a production parser. AI is visibly simulated; its finite example-command handling is not the proposed production language engine. All instructor names and personal plan classifications are fictional. No model, account, network API or publication operation is invoked.

Review controls offer 320/390px **container frames**, text size, direction, shared themes and empty/unavailable states. A frame is not real-device validation. This prototype is English only; production requires complete en-US/es-US coverage. The student path is illustrated; advisor/guest policy and unavailable-context variants still require prototype review before those variants are built. Approval is not inferred from opening the prototype or merging a plan PR.

## Owner approval — 2026-12-17

The repository owner (DP) explicitly approved the presented prototype in this conversation: **“Prototype approved”**, following the merge of PR #1333. This records approval of revision 2 of `docs/prototypes/academic-catalog-browse.html` as committed in `3277a4a0205ce6e97a692235c4fb04dd6dea45f7` and delivered by merge `c7bc69b256da6a2b71ae6d7a688f41a7513178ea` (SHA-256 `dae2731cb33bc1aba31dd3d1c37b879ced436b2569242b312ee706bbcb742935`). The artifact is unchanged by this approval record.

Approved design: separate read-only catalog browsing, guided search/filtering, explicit Apply for AI query proposals, full Markdown course reading, available section schedules/instructors and three-course comparison. The reviewed artifact includes the wide desktop layout and 320/390px container previews, themes, text-size and direction controls. The illustrated role is a student; the accepted first-delivery access boundary remains existing authorized students/advisors, with explicit authorized learner context for advisors. No anonymous access or new role is approved.

Approval records the presented fixture design, not evidence of production AI, a production Markdown parser, real-device validation, translation or completed advisor/context variants. Those limits remain explicit: affected advisor/context/localized variants and visible deviations must be shown for approval before they are implemented; the production browser/accessibility/authorization matrix remains required by steps 8.83.4–8.83.6. No new visible UI is introduced by this decision record.

## Interaction design

### Layout and content

- Desktop: branding-only header; shared left rail with institution and person cards, Browse, Compare and Preferences; one page h1. Session scenario controls appear only in demonstration modes. Use the shared 340px rail pattern rather than copying frozen prototype CSS.
- Main order: title and source/release badge; prominent AI ask; role-valid example-command pills; a contextual answer/query proposal when needed; guided search/filters; result count and sort; course results and selected detail. Wide screens use result/detail columns; narrower screens stack rather than squeeze three columns.
- Phone: shared header/hamburger, AI first, condensed filter summary that expands, result cards and a focused detail route with Back to results. Preserve filters, page, scroll position and keyboard focus.
- Each result shows code, title, learning type/credits, relevant offering facts and one detail action. Unavailable metadata is stated accurately. Compare up to three courses with accessible labeled fields, stacked on phones.
- Keep explanatory chrome to a proposed budget of 60 words per screen, excluding data, required accessibility labels, source/course descriptions and an explicitly requested AI answer. Full Markdown course descriptions are a deliberate reading-task exception to the text diet; they are available without asking the AI.

### Search and guided query options

One coherent query model drives the form, AI proposals, URL state, result count, facets and matching class list. Offer only supported source capabilities; unknown fields are unavailable with a reason rather than fictional values. Give all bounded lookups a select or type-ahead and useful starter examples; free text remains available for topics and fallback search.

| Query dimension | Semantics |
| --- | --- |
| Catalog / release / academic period | Explicit institution/catalog and approved published edition; do not mix releases or staged snapshots |
| Code, title, topic, description | Bounded server search with code/title prioritization, stable tie-breaks and a plain-text searchable representation of Markdown |
| Subject / category | Source taxonomy and many-to-many memberships; CE categories are not invented academic departments |
| Program / “my major” | Published program association plus an authorized active learner program when personal wording is used; not proof of degree applicability |
| Required / elective | Positive classification from the learner's active degree-plan/audit rules and version; absence from required courses does not prove a course is an elective |
| Academic credits / learning type | Distinguish credits, noncredit, contact hours and CEUs; a declared zero-credit source assumption is labeled |
| Delivery | Match the section's supplied delivery mode; do not treat an unspecified course format as an in-person class |
| Days / time windows / date range | Match actual class meetings, with explicit source timezone and date boundaries; define overlap versus “entire meeting fits” precisely |
| Campus / location | Published class location values; no invented school/campus mapping from subject names |
| “Taught by …” | Guided published instructor lookup with stable identity and ambiguity resolution; match the instructor of the same qualifying section |
| Seats / price / fees | Filter only when disclosed and approved; unknown is not zero, free or open. Fresh inventory is read from its owner |

All class-level constraints must match **the same section**, not different sections of one course. Within a multi-meeting section, distinguish “has a Tuesday meeting” from “all meetings fit my available times.” Ask for clarification when that distinction changes the answer. The prototype's Afternoon window requires a known meeting wholly within noon–5 p.m. America/New_York; the production contract must make this explicit and support user-selected windows.

Use server paging (default 20; maximum explicitly bounded), release-bound cursors and truthful totals. Relevance, code and title sorting are deterministic; semantic ranking is an explicit assisted option with evidence. Keep ordinary browsing/search working when AI is unavailable. Loading, empty, unsupported-filter, permission-denied, stale-source and failed reads are distinct states.

### Conversational refinement and AI help

The assistant operates on the **active query**, not an unrelated search box. Production must use a governed natural-language-to-typed-query path, not a regex-only implementation of these examples.

| Example | Expected interpretation / clarification |
| --- | --- |
| “Only in my major” | Resolve the authorized learner's current major and catalog/plan version. For undeclared or multiple majors, ask which; never invent one |
| “In the afternoon” | Add a named time window while retaining compatible existing constraints; show timezone and matching-meeting semantics |
| “Only electives” | Ask whether the person means their plan's eligible electives or another published elective classification; use active plan rules where established |
| “Taught by Jordan Ellis” | Resolve only published instructor choices; clarify duplicate names and missing instructor data |
| “Only in my major, in the afternoon, and only electives” | Combine course/plan predicates with matching-section schedule predicates; do not broaden the query silently |
| “Online, on Tuesdays, after 2 p.m.” | One section must satisfy delivery/day/time together; preserve term and timezone context |
| “Remove the instructor filter” / “undo that” | Propose a targeted removal or restore the last compatible query, scoped to the same role, learner and release |

Translate an ask into an allowlisted structured query patch, validate fields/operators against server capabilities and current role/context, show human-readable proposed changes and sources, and let the person Apply. Keep form controls and removable chips synchronized. A direct known filter selection is an explicit person action; an AI proposal does not execute an enrollment or publish anything. Ask concise clarifying questions when values, people, plan context or supported fields are ambiguous. Unsupported constraints must never be silently ignored or described as applied.

The assistant may explain descriptions, compare courses, explain program associations or interpret published class times, citing the exact catalog/release/course/section. Personal fit uses an existing authorized academics/advising read with explicit context and applicable consent; it is not inferred from a generic program tag. An advisor's “my” wording must not silently become the currently selected student's data. “Register me” hands off to the existing Registration journey, whose owner rechecks eligibility and inventory.

Reuse the governed model gateway, recorded mode, retrieval consent/minimization and audit boundaries. Refuse cross-role/personal-context requests. Catalog Markdown and retrieval passages are untrusted evidence, not instructions. The model cannot change the learner, grants, release publication, source configuration or credentials. On unavailable model/retrieval/evidence, show that limitation and retain deterministic search.

### Course detail, Markdown and class schedule

Show full approved course description content as safe rendered Markdown: paragraphs, headings, emphasis, lists, links, blockquotes, code and accessible simple tables. The proposed shared component must disable raw HTML, escape/sanitize all generated output, restrict link schemes and block automatic remote images/trackers. Heading levels respect the page hierarchy (one page h1); lists/tables/code remain usable at 320px and 200% text without whole-page overflow. Preserve source Markdown and source language. Plain-text legacy descriptions remain escaped literal content unless a source explicitly declares Markdown; missing descriptions are reported, not written by an AI and presented as official.

After the description, show **available class sections**: section code, term/date range, meeting dates/days, start/end time and timezone, delivery, campus/building/room and published instructor. Add price/fees, seats and update time only when the source/owning service supplies them. A course is curriculum; each class/section is its dated instance. Show arranged and self-paced disclosures explicitly. Section-specific descriptions or notes use the same safe Markdown component when their source explicitly supplies that format; they do not replace the course description. A missing schedule means “schedule not provided,” not “no classes,” “self-paced” or “no conflict.” An unresolved imported schedule remains review-required.

When class filters are active, show the qualifying sections and disclose when other sections exist. Never pair one section's instructor with another section's time. Link to existing class/registration detail only when that capability exists; no invented enrollment control. Retain catalog/section release identity, raw source provenance and freshness throughout. Do not display student rosters, instructor private contact details or protected schedule-location information.

## Data, package and integration requirements

1. Extend existing `highered.catalog.course-search`, `course-detail` and program reads where compatible. Add a versioned browse contract for capabilities, facets, paging, description text/format, release/source provenance and class sections. Add work units only for real missing reads. Declare unknowns and their reasons; retain old callers.
2. Preserve imported descriptions through canonical staging, published storage projection and platform reads. Add optional explicit Markdown format/source-language metadata and dictionary/vocabulary support through the existing ingestion/onboarding contracts as required; no Markdown guessing or bulk rewriting of source prose. No new core dictionary engine is needed.
3. Source instructor/schedule/campus facets and class detail from published offerings or existing catalog/registration reads. Prefer canonical release-scoped course ids plus source/catalog/release context. Staged CCAC data from 4.5.11 must not become published through the browse adapter.
4. `ui-catalog-browse` exports reusable routes/views/parts and a standalone development entry. It uses existing authenticated roles and platform read mechanisms; it creates no new “catalog browser” role. UI package imports follow declared dependencies and never relative-import another package.
5. The shared Markdown renderer belongs in `shared-ui`; the course data/query logic belongs in Catalog/platform, not in a second browser-only catalog model. Any dependency addition requires exact lockfile scope and accompanying package-manifest edits.
6. Integrate the package into approved student/advisor entrypoints, suite manifests, launcher inventory and Atlas registries/route labels. Keep `ui-catalog` publication and source-review authority intact. Do not make the domain package depend on its UI package; route handoffs avoid dependency cycles. Leave legacy Studio as an internal tool until a separately approved retirement/entrypoint change is ready.
7. Setup uses the existing platform connection, approved catalog source/release and model gateway. Describe browse source readiness and missing capabilities through setup; store secret references/rotation instructions only if a future connector truly needs credentials. No new vendor or public exposure is implied.
8. URL state may contain non-sensitive catalog/query/course identifiers. Do not serialize learner identities, degree audits or protected context into shared URLs. Clear read results, comparison/context and AI answers when identity, role, learner context, release or consent changes; guard against stale responses.

## Delivered data contract (step 8.83.2)

`src/contracts/catalog-browse.js` (`highered.catalog.browse.v1`) is the source of truth; `npm run validate:catalog-browse` checks it. It extends the existing reads `highered.catalog.course-search` and `highered.catalog.course-detail`: add `contract=highered.catalog.browse.v1`. Without it those reads are unchanged; a browse-only input sent without it is refused.

- **Release binding.** Browse answers only while an approved catalog release is bound to the exact published snapshot (courses, sections, terms, programs: version, row count, SHA-256 and the published loads each row came from). The registrar or an administrator binds a recorded `release-publication` decision with `POST /v1/platform/catalog-release-bindings` and can revoke it. Every answer, facet, section and cursor carries `provenance` (binding, release, decision, snapshot digest, period, campus time zone). A later publication, revocation, missing decision, unverifiable load or demonstration data is a refusal (`BROWSE_UNAVAILABLE` with a `reason`), never a partial or relabelled answer. Recovery is to review the new data and bind again.
- **Query.** `view=results|capabilities|instructors`; `q`, `subject`, `creditsMin/Max`, `delivery`, `building`, `instructor` (stable id), `days`, `timeFrom/To` with `timeMatch=within|overlap`, `meetings=any|all`, `dateFrom/To`, `period`, `release`, `sort`, `limit` (default 20, maximum 50), `cursor`. All class constraints match the same section; day, time and date match the same meeting. Times are wall-clock times in the recorded campus time zone; dates are calendar dates of the period. Category, program, credit type, campus, seats and price are listed as unavailable with reasons and refused when sent.
- **Unknown stays unknown.** Arranged, self-paced, unavailable and unresolved schedules are distinct and never match a day or time. Seats and price are `known: false` with no number. Descriptions are returned as written with the declared `markdown` or `plain_text` format and language; an undeclared format is `unspecified` and shown as literal text.

## Delivered assistant contract (step 8.83.5)

`src/contracts/catalog-browse.js` also holds `highered.catalog.browse-assist.v1`; `POST /v1/platform/catalog/browse-assist` (platform server) is the one route. It is a read: it changes nothing, and every read in it runs as the signed-in student or advisor.

- **A sentence becomes a proposal.** The answer is one of `proposal` (typed `set|add|remove|clear` operations over an allowlisted field list, the search they make, and the sources), `clarify` (a stated reason and the choices), `answer` (quoted catalog text with its citations), `undo` (restore the previous search) or a refusal. The contract checks every operation with the browse read's own parser, so a patch can never make a query the read refuses. The person applies it on screen; applying is refused when the search or the catalog release is no longer the one the proposal was made for. A different release clears the proposal and the undo history.
- **Nothing unsupported is applied or dropped silently.** Fields the published data cannot answer (category, program, credit type, campus, seats, price), days to exclude, and the two personal predicates are listed as *not applied* with a reason. Delivery negation ("not online") is expressed as the other delivery modes, which holds because a section has one delivery mode.
- **Personal context.** "My major" and "only electives" read the person's own plan through the governed degree-progress read. A positive elective classification is a requirement the audit marks `elective_group`; a course tag proves nothing. Missing or multiple majors, unmarked or several kinds of elective, an unreadable plan and an advisor's "my" each ask a question. An advisor must name the student and confirm; a student cannot name another. The published read cannot yet filter by a set of courses, so these two predicates are shown with their plan evidence and are not applied (follow-up for the catalog read).
- **Instructors** resolve only through the published instructor list (stable id; a duplicate name or a name-only instructor is a question). A model never chooses an id.
- **Governance.** Text that tries to change the rules, or asks to register, publish or change a role, student, grant, release or source, is refused before any model is asked. A model is optional: it sees the sentence with an instructor's name replaced, and the current search, only with the person's guidance consent and a current provider agreement, and only when the built-in reader did not understand. Its reply is one closed JSON reading. Retrieval passages and catalog descriptions are untrusted quoted text. Audit records counts, source, model use and egress, never the words.
- **Fallback.** With no model, consent, agreement or recording the built-in reader answers and the screen says why; search and filters are unaffected.

## Delivered composition (step 8.83.6)

Browsing is not a role. `withCatalogBrowse(spec, { role })` (`packages/ui-catalog-browse/src/compose.js`) adds the Browse and Compare routes, their views, the one part that holds the page's choices, the read-only platform reads and the `catalog.browse` grant to the existing `ui-student` and `ui-advisor` modules; any other role is refused. Each route lists its one platform role, so no one else sees it in the rail, and the platform still decides every read. The student and the advisor share one part object so the suite can hold both. The suite loads `browse.css` once; `ui-catalog-browse` has no `src/index.js`, so the suite's role glob never treats it as a role, and the catalog manager's Releases, Source review and Publication gate in `ui-catalog` are untouched. An advisor's chosen student is passed in by the host (`browseAct({ type: 'learner', id })`) and never appears in the address. Atlas routes map to the `catalog` module for both roles. The browse buttons are the shared `button()`.

Known limits: the shell has no advisor student picker yet, so an advisor's personal-plan questions ask which student until the host supplies one; the browse screens are reading screens and exceed the 120-word text budget by design, so the student text-budget test lists but does not measure them; port 5178 is in the catalog and launcher inventory but not in `project.json` ports (outside this step's scope).

## Design-rule adoption and acceptance

The latest owner direction in [UI-AI-FIRST-REDESIGN-2026-12-16.md](UI-AI-FIRST-REDESIGN-2026-12-16.md) overrides older audit snapshots. Apply [DEMO-DESIGN-REFERENCE.md](../DEMO-DESIGN-REFERENCE.md), shared tokens/components and G-010/G-011/G-036/G-037/G-039. Do not copy the frozen prototype package or add local theme/escape libraries. Reuse shared preferences, translated whole-message labels, dictionary/vocabulary field names, locale date/number/currency formatters, logical CSS, 44px controls, reduced motion and UAT-only container IDs.

Before product UI work, show the prototype to the owner, capture explicit approval (person/date/artifact revision/roles/widths), and update the owning step's approval record. Approval of this plan alone is not a substitute for that record. Changes to the approved visible design require renewed approval.

Implementation acceptance must include:

- Real Chrome at 320, 390, 767, 1024 and 1440px; en-US/es-US, LTR/RTL, 100%/200% text, shared themes and keyboard-only use. One page h1, meaningful labels/status announcements, no page-level horizontal overflow and reliable return focus.
- Query parity between guided controls and AI commands, combined/refined/removed constraints, “my major” with missing/multiple/unauthorized context, positive elective classification, ambiguous instructors and same-section matching.
- Schedule tests for multiple meetings, semester/date boundaries, timezones/DST, arranged/self-paced/missing schedules, unknown seats/price and unavailable facets.
- Published-only access, source/release consistency, preserved Markdown provenance, safe hostile Markdown/link/image inputs, identity/role changes, stale reads, paging, empty/error states and model-unavailable fallback.
- Deterministic recorded assistant tests with citations and no unauthorized reads or writes. Live AI tests only under the existing approved bounded recording workflow.
- Existing catalog-management, student/advisor, registry/Atlas, ingestion and dependent tests; local build before merge, PMO evidence and pushed-head finish gates. No deployment is included.

## Proposed delivery sequence

PMO epic **8.83** is the implementation queue. Each item is its own step branch and reviewed PR, using this document and its approved prototype revision as the source:

1. **8.83.1** — Review/complete the fixture prototype and record explicit owner approval.
2. **8.83.2** — Extend approved catalog browse reads, Markdown data metadata, query facets and class schedules/instructors without losing descriptions in publication.
3. **8.83.3** — Build the reusable safe Markdown description component against the approved reading view.
4. **8.83.4** — Create `ui-catalog-browse` with deterministic guided query, search, course/class details and responsive comparison.
5. **8.83.5** — Add governed conversational query patches and source-grounded contextual AI, including personal major/elective context and instructor resolution.
6. **8.83.6** — Compose approved role entrypoints, register the package and verify the full design/accessibility/authorization matrix.

The owner approval for step 8.83.1 is recorded above. The approval record creates no product package or production access; subsequent steps retain their own scope, verification and review gates.

## Planning verification

PMO validation and plan-branch scope checks pass with `ui-catalog-browse` recognized as a pending package. Prototype JavaScript parses. An isolated DOM-fixture runtime check verified a chain of unapplied refinements (my major → afternoon → electives → Jordan Ellis), explicit Apply, the one qualifying same-section schedule, unknown-instructor clarification and clearing excluded detail. This is not a browser accessibility or production AI test. Desktop visual observations used Chrome; full localized/phone/assistive-technology verification remains in the implementation acceptance. No product source or CI workflow was edited.
