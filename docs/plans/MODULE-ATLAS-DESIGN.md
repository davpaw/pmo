# Module atlas: every module for every role

Current gap backlog: [Atlas gap coverage, December 4, 2026](ATLAS-GAP-COVERAGE-2026-12-04.md) maps every current no-screen cell to an individual step, plus missing suite roles and demo navigation findings. G-037 requires AI-first assessment of user intent, conversation, governed proposals and shared views before justifying a dedicated screen. Historical screen counts below are registry facts, not a requirement to build one screen per cell.

Status: the screen is delivered by 5.2.27 as the suite host view `#/atlas`. Step 8.80.1 extracts its implementation to `packages/module-atlas/src/atlas.js`, reused by the suite, with host views in `packages/ui-kernel`. The data contract is delivered by 5.2.26 as `src/contracts/module-atlas.generated.json` (built by `node scripts/build-module-atlas.mjs`, checked by `node scripts/build-module-atlas.mjs --check`; `npm test` runs the registry check through `test/module-atlas.test.js`). Mockup: [docs/design/module-atlas/mockup.html](../design/module-atlas/mockup.html) (open the file directly; it is static and has the contract's data inlined). Steps: 5.2.26 (data), 5.2.27 (screen), 5.2.28 (role vocabulary), 7.4.7 (least privilege) and 5.2.29 (uncovered cells).

Run Atlas directly with `npm run dev:atlas` at `http://localhost:5200/`. The workspace `@highered/module-atlas` also has `dev`, `build`, `preview` and `test` scripts; root aliases are `build:atlas` and `preview:atlas` (port 4200). Local demo mode needs no platform or suite server. Screen links open the existing suite at `http://localhost:5180/`; set `VITE_ATLAS_SUITE_URL` to change that location. Setup records these public locations in `packages/setup-orchestrator/src/atlas-setup.js`. With the existing `VITE_PLATFORM_API_URL` configured, platform sign-in and the existing institution-admin audience restriction apply, and delivery details remain hidden. This entry loads no suite role modules and grants no role or domain capability.

If shared local configuration already sets a platform URL, explicitly choose local demonstration mode with `VITE_PLATFORM_API_URL= npm run dev:atlas`. This does not change the saved platform configuration.

The platform URL may be the server origin (for example `http://127.0.0.1:8787`) or its `/v1/platform` endpoint. The shared client normalizes that endpoint before adding session and sign-in paths, so the prefix is never duplicated.

Local development uses `localhost:5200` as the canonical browser origin; entering `127.0.0.1:5200` redirects there. For a configured loopback platform, the dev server proxies API calls and local simulated sign-in. It keeps cookies on the Atlas origin, preserving `Secure`, `HttpOnly` and `SameSite`, and routes the backend-advertised local callback back through Atlas without changing its registered OIDC parameters. The local sign-in form shows Ian Admin by default and one Sign in button; it does not list the other simulated accounts. Platform authentication, audience checks and published access policy remain enforced. Real provider sign-in is unchanged.

To exercise the actual local simulated provider as well as the isolated browser fixture, leave Atlas running and run `ATLAS_TEST_SIMULATED_SIGN_IN=1 npm --workspace @highered/module-atlas test`. The test refuses a non-simulated login page, uses a fresh browser profile, and verifies the return to Atlas.

The counts in sections 3 and 5 come from the generated contract built in 5.2.26 against plan commit 4493789 (381 steps: 294 complete, 87 roadmap). The contract is the authoritative list; where step text (for example 5.2.29's summary, written from the first mockup) differs, read the contract.

The contract classifies every pilot route explicitly. Compared with the first mockup it therefore: treats the student's Requests and Privacy pages as cross-module; credits the demo's institution admin to Operations (`admin`) only; gives Operations the `institution-admin` platform scope that `src/contracts/pilot-roles.js` says it acts with; and gives Admissions the admissions director's scope.

## 1. The two surfaces today

| | Pilot suite (highered-one.vercel.app, `packages/ui-suite`) | Local demo (`demo.html`, root app `src/`) |
| --- | --- | --- |
| Who you are | **View as**: 33 job roles (`ROLE_DIRECTORY`, `packages/ui-kernel/src/roles.js`) | **Current user**: 8 personas (`sampleUsers`, `ROLE_PROFILES` in `policy-engine`) |
| What you see | Only that role's pages, 1 to 7 per role (`#/<role>/<page>`) | 2 sections, 19 modules and 57 subpages filtered by `access[]` (`#<section>/<module>[/<n>]`), plus inbox, work portal, aid finder and teacher portal |
| Size | 88 role pages in total | 83 unique routes; 295 persona-route screens (captured with Playwright, 0 page errors) |
| Look | Daylight; calm; one next move, Ask, Today | Midnight; dense; scenario bar, theme editor, decision cards with plan, why and impact |
| Data | Fixtures; 14 of 33 roles already run on the platform API (5.2.1, 5.2.8–5.2.16, 7.6.1) | Local demo state and narratives |
| All roles at once? | No. Only the switcher and the footer "Demo path" | No. The overview shows one persona's modules |

Neither surface answers "which role can do what in which module, and how far along is it". The pilot hides every other role; the demo shows modules but only through eight coarse personas. Decision 5.2.28 now maps those personas to source-qualified canonical roles in code; the mapping describes identity and does not grant runtime access.

## 2. Sources joined

The atlas adds no new facts. It joins five registries that already exist:

| Source | Gives |
| --- | --- |
| `src/contracts/module-designs.js` `MODULE_DESIGNS` | The 24 modules (rows), their family, pilot package and design personas (primary and also) |
| `packages/ui-suite/src/suite.js` `suiteModules` | The 33 pilot roles and their routes (screens) |
| `packages/platform-server/src/auth.js` | `WORKSPACE_ACCESS_BY_ROLE`, `READ_ONLY_WORKSPACE_ACCESS_BY_ROLE` and `READ_ONLY_ROLES`: who may read or propose in each workspace |
| `src/portal-data-platform.js` `projectTree` and `getVisibleProjectTree` | The demo's modules per persona |
| `packages/pmo/data/plan.json` | The steps per module (complete with `completedAt`, or roadmap), and the platform API step for each pilot package (5.2.x, 7.6.1) |

The atlas has 39 columns: the 33 pilot roles plus six roles that exist elsewhere but have no pilot role (prospect, educator, health staff, compliance officer, proxy and general staff). Columns are grouped into Learners, Academic, Front door, Money, Services and campus, and Institution and governance. The rows are the 24 designed modules, grouped by design family.

## 3. Cell states

Each cell takes exactly one state, from best to worst:

| Glyph | State | Rule | Count |
| --- | --- | --- | --- |
| ● | Live on platform API | The role has a pilot screen for the module and its package's API step is complete | 20 |
| ◐ | Pilot screen, fixture data | The role has a pilot screen, but its API step (5.2.11, 5.2.12, 5.2.15, 5.2.17 to 5.2.22) is open | 22 |
| ◇ | Demo only | No pilot screen, but a demo persona sees the module through the persona role mapped to this role | 34 |
| ○ | Access, no screen, open steps | Platform scope or design intent says the role belongs here, there is no screen, and the module still has open steps | 80 |
| ! | Gap | As above, but no open step covers the module | 16 |

"Open steps" is a module-level signal. It does not promise that the open step builds this role's screen. 5.2.29 turns each ○ and ! into an explicit outcome.

Delivery state comes from the plan, so the atlas moves as steps complete. When 5.2.17 completes, for example, the three recruiting cells (recruiter, enrollment manager, talent acquisition) change from ◐ to ●. The 5.2.26 generator has a `--check` mode that fails when the snapshot is stale against `plan.json`.

## 4. The surface

The atlas is a host destination in the pilot suite, not a role. **View as** gains a first entry, *All roles · Module atlas* (`#/atlas`); choosing any role returns to that role's view unchanged.

1. **Summary tiles**: the counts for modules, roles and each state; pilot roles on the platform API (14 of 33); plan steps complete.
2. **Layouts**: *Matrix* (modules by roles, with headers that stay visible while scrolling), *By role* (a card per role listing its modules) and *By module* (a card per module listing its roles).
3. **Filters**: text; legend chips that switch each state on or off; *Only cells that still need work*.
4. **Column marker**: a dot under each role. Green means the role's pilot runs on the platform API, grey means its API step is open, and dashed means the role has no pilot yet.
5. **Row marker**: the module's completed and open steps as a segmented bar, with the pilot package (and a note if the suite does not compose it).
6. **Cell panel**: pilot screens as deep links (`#/<role>/<page>`), the data source step, demo routes for each persona, the platform scope (`highered:workspace:<module>:read|propose`), design intent, and the module's open and completed steps.
7. **Accessibility**: each state has a glyph and a text label as well as a colour; every cell is a button that can be reached by keyboard; Escape closes the panel; WCAG 2.2 AA in Daylight, Midnight and High contrast.

Delivery status (step ids and dates) is program data. By default it appears only in pilot and demo builds. When a platform URL is configured, the atlas shows screens and access only, and only institution admins and access administrators can open it (non-blocking questions on 5.2.27).

The surface grants nothing. It reads one generated contract, `src/contracts/module-atlas.generated.json` (5.2.26), and neither the suite nor the kernel imports `packages/pmo`.

## 5. Findings

1. **Four role vocabularies** (5.2.28):
   - Designs and pilot use different names for the same roles: `housing-staff`, `dining-staff`, `parking-office`, `safety-officer` and `operations-manager` in the designs are `housing-coordinator`, `dining-manager`, `parking-manager`, `safety-responder` and `admin` in the pilot.
   - Admissions has three names: `admissions-reader` and `admissions-director` in the designs and on the platform, and `admissions` in the pilot.
   - Aid has three names: `financial_aid_reviewer` on the platform, and `aid` and `aid-reviewer` in the pilot.
   - The demo's eight personas now carry canonical-role metadata under decision 5.2.28 (section 8). `src/contracts/module-atlas.js` retains its existing display projections; those are not permission equivalences.
2. **Least privilege** (7.4.7): the pilot's access administrator and Operations roles map to the platform's `institution-admin`. That role holds propose scope on 23 of the 24 workspaces, but their screens cover only People and Operations.
3. **Roles with no pilot role** (5.2.29): prospect (guest), educator, health staff, compliance officer, proxy (3.4.8 covers the invitation, not a screen) and general staff.
4. **Module with no screen**: `student-health`. Its pilot package `ui-health` exists but the suite does not compose it.
5. **Sixteen gap cells**, where a role holds platform scope with no screen and no open step:
   - safety for student and access administrator;
   - campus-life for student, general staff, Operations, access administrator and proxy;
   - dorms and parking for Operations, access administrator and proxy;
   - parking for student affairs;
   - operations for access administrator;
   - student-health for health staff.

   Eight of the sixteen belong to Operations and the access administrator through `institution-admin`, so 7.4.7 may remove them rather than 5.2.29 building screens.
6. **Demo structure**: catalog, schedule-optimizer, student-aid, aid-eligibility and campus-life are designed modules, but in the demo they are only subpages or absent.

## 6. Relation to other steps

- 5.2.2 (verify all pilots on the platform API) can use the atlas's ● count as its progress measure.
- 7.4.3 (authorization test matrix from the work-unit registry) should use the same role aliases as 5.2.26. Neither step should invent its own.
- 7.9.10 (one person across roles) will need the canonical role list from 5.2.28.

## 7. Planning UI work per package (workstream 8)

Workstream 8, *UI development*, has one epic per catalog package (73), and each epic holds that package's UI development and modification steps.

- **The 40 packages that render UI** start with *UI review and backlog for <package>*. The review checks the package's screens against its module design, the design tokens (G-011), render safety (G-010) and WCAG 2.2 AA, and records each task as a step in the epic.
- **The 33 packages that render no screens** (domain and shared services) start with *Decide the UI surface for <package>*. The decision names where the package's UI lives, usually its pilot package from the module design.

The atlas is where those steps are planned:

1. **Data, step 8.4.2:** the generated contract gains every package, the modules it serves, its UI epic, and that epic's steps with status.
2. **Screen, step 8.1.2:** a *Packages* layout, and a *Plan UI work* panel for the selected package.
   - The panel shows the epic and its steps.
   - It has a short form: UI development or UI modification, title, summary, size and acceptance lines.
   - The form generates `npm run pmo -- plan add --epic <epic> --json '…'`, or the step as a `.json` download.

The browser never changes the plan. The command is run on a `plan/<slug>` branch, checked by `pmo plan add --dry-run`, and merged through a reviewed PR like any plan change. The panel appears in demo and pilot mode only.

### 7.1 Package data (delivered by 8.4.2)

`scripts/build-module-atlas.mjs` now also reads `packages/pmo/data/catalog.generated.json` and the *UI development* workstream:

- **`packages[]`** (registry part): every catalog package once (72), except local-only tooling, with `id`, `title`, `kind`, `rendersUi`, `modules` (the designed modules it serves) and `uiEpic { id, title }`. `rendersUi` comes from `UI_RENDERING_PACKAGES` in `src/contracts/module-atlas.js`, the list the 8.x.1 reviews recorded. 38 packages render UI. student-shell was reviewed but renders no screen of its own. Local-only tooling (`isLocalOnlyPackage`: kind `tooling` with no dev surface) is never built or deployed, and the atlas ships in the suite, so it is left out; its UI epic still counts as a known package.
- **`modules[].packages`**: the packages that serve each designed module, its domain package (the catalog package whose gateway domain is the module) followed by its pilot package.
- **`plan.packages`** (plan snapshot): each package's UI steps with `id`, `title`, `status` and `completedAt`.

An epic's package is the single module of its first step. The build fails when a catalog package has no UI epic or more than one, or when an epic names an unknown package. A step changing status moves only `plan.packages`, so the registry check in `npm test` still passes. No product package imports `packages/pmo`; the builder reads the PMO data files at build time.


## 8. Role vocabulary decision

Decision 5.2.28, recorded 2026-12-04. The vocabulary is versioned descriptive data in `src/contracts/pilot-roles.js`: `CANONICAL_ROLE_DEFINITIONS`, `ROLE_SOURCE_MAPPINGS` and `canonicalRoleIdsFor(source, name)`. Policy-engine exports the data, and each of its eight `ROLE_PROFILES` carries a frozen `canonicalRoles` list. The persona's existing id, lifecycle/study status, portal visibility and policy behavior remain unchanged.

Use a source-qualified name. A **canonical role** identifies a job or permission responsibility. A **pilot experience** identifies a route and can support several separately assigned roles. A **demo persona** illustrates a person at a lifecycle or study-load state. An **Atlas column** is a presentation group. Only existing authenticated assignments, policy checks and `PILOT_PLATFORM_ROLES` determine runtime reach. The descriptive lookup must never be passed to token issuance or used to union an actor's grants.

### 8.1 Complete source inventory

The table lists every structured design persona (primary/also and journey persona) and `actsAs` role, every pilot directory id, every known platform role, and all eight demo profile ids. A dash means that source has no name for the responsibility. Separate rows preserve responsibilities that the Atlas currently groups into one column. Platform `service` is intentionally a non-person identity.

| Canonical role ids | Design names | Pilot experience ids | Platform role ids | Demo persona ids | Purpose or reason to stay distinct |
| --- | --- | --- | --- | --- | --- |
| `access-admin` | — | `access-admin` | — | — | Access administration function; permission narrowing is decided in 7.4.7. |
| `admissions-director` | `admissions-director` | — | `admissions-director` | — | Directs admissions with additional enrollment/report access. |
| `admissions-reader` | `admissions-reader` | — | `admissions-reader` | — | Reviews applications; distinct from director authority. |
| `admissions-reader`, `admissions-director` | — | `admissions` | — | — | Reviews applications; distinct from director authority. Directs admissions with additional enrollment/report access. |
| `advisor` | `advisor` | `advisor` | `advisor` | — | Academic advisor. |
| `aid-director` | `aid-director` | `aid-director` | `aid-director` | — | Financial aid director; separate approval responsibility. |
| `applicant` | `applicant`, `admitted-student` | `applicant` | — | `enrollee` | Applicant, including an admitted applicant before matriculation. |
| `auditor` | — | `auditor` | `auditor` | — | Reads audit evidence; distinct from managing compliance work. |
| `catalog-manager` | `catalog-manager` | `catalog-manager` | `catalog-manager` | — | Course catalog management. |
| `compliance-officer` | `compliance-officer` | — | — | — | Owns compliance work; does not inherit auditor authority. |
| `curriculum-committee` | `curriculum-committee` | `curriculum-committee` | `curriculum-committee` | — | Reviews curriculum revisions. |
| `curriculum-lead` | `curriculum-lead` | `curriculum-lead` | `curriculum-lead` | — | Authors curriculum revisions. |
| `data-steward` | `data-steward` | `data-steward` | `data-steward` | — | Data stewardship and governed data publication. |
| `dean` | `dean` | `dean` | `dean` | — | School or college dean. |
| `department-admin` | `department-admin` | `department-admin` | `department-admin` | — | Department administration. |
| `dining-manager` | `dining-manager`, `dining-staff` | `dining-manager` | `dining-manager` | — | Dining office function described as dining-staff in designs. |
| `educator` | — | — | — | `educator` | Faculty or instructor; distinct from an advisor and general staff. |
| `enrollment-manager` | `enrollment-manager` | `enrollment-manager` | `enrollment-manager` | — | Enrollment management. |
| `events-moderator` | `events-moderator` | `events-moderator` | `events-moderator` | — | Campus event moderation. |
| `executive` | `executive` | `executive` | `executive` | — | Institution leadership. |
| `financial_aid_reviewer` | `financial_aid_reviewer` | `aid`, `aid-reviewer` | `financial_aid_reviewer` | — | Financial aid review; retain the deployed identifier and its underscore spelling. |
| `guest` | — | — | — | `guest` | Unauthenticated public visitor; no authenticated student or staff authority. |
| `health-staff` | `health-staff` | — | `health-staff` | — | Authorized health staff; not general staff. |
| `housing-coordinator` | `housing-coordinator`, `housing-staff` | `housing-coordinator` | `housing-coordinator` | — | Housing office function described as housing-staff in designs. |
| `id-office` | `id-office` | `id-office` | `id-office` | — | Student identity credential office. |
| `institution-admin` | `institution-admin` | — | `institution-admin` | `institution-admin` | Institution-wide administrative permission; distinct from an operations or access job. |
| `institutional-research` | `institutional-research` | `institutional-research` | `institutional-research` | — | Institutional research analysis. |
| `operations-manager` | `operations-manager` | `admin` | — | — | Operations function; not an alias granting institution-wide administration. |
| `parking-manager` | `parking-manager`, `parking-office` | `parking-manager` | `parking-manager` | — | Parking office function described as parking-office in designs. |
| `policy-author` | — | `policy` | `policy-author` | — | Authors policy proposals; cannot approve their own change. |
| `policy-reviewer` | — | — | `policy-reviewer` | — | Independently reviews policy changes; distinct from registrar authority. |
| `prospect` | — | — | — | `recruit` | Prospective learner before an application; distinct from an applicant. |
| `proxy` | — | — | `proxy` | — | Delegated person with explicit consent-bound access; not a student alias. |
| `recruiter` | `recruiter` | `recruiter` | `recruiter` | — | Recruiting work. |
| `registrar` | `registrar` | — | `registrar` | — | Registrar; policy review requires a separate assignment. |
| `registrar`, `policy-reviewer` | — | `registrar` | — | — | Registrar; policy review requires a separate assignment. Independently reviews policy changes; distinct from registrar authority. |
| `safety-lead` | — | — | `safety-lead` | — | Safety leadership and review responsibility. |
| `safety-responder` | `safety-responder`, `safety-officer` | `safety-responder` | `safety-responder` | — | Safety response; distinct from safety-lead approval responsibility. |
| `scheduler` | `scheduler` | `scheduler` | `scheduler` | — | Schedule planning. |
| `service` | — | — | `service` | — | Non-person domain service; never a demo human persona. |
| `staff` | `employee` | — | `staff` | `staff` | General staff; employment alone does not imply a specialist office role. |
| `student` | `student` | `student` | `student` | `student-full`, `student-part` | Matriculated learner; study load is a status, not a separate permission role. |
| `student-accounts` | `student-accounts` | `student-accounts` | `student-accounts` | — | Student accounts office. |
| `student-affairs` | `student-affairs` | `student-affairs` | `student-affairs` | — | Student affairs office. |
| `support-coach` | `support-coach` | `support-coach` | `support-coach` | — | Assigned student support. |
| `talent-lead` | `talent-lead` | `talent-lead` | `talent-lead` | — | Talent acquisition lead. |

### 8.2 Aliases and retained distinctions

- Accepted design naming aliases: `housing-staff → housing-coordinator`, `dining-staff → dining-manager`, `parking-office → parking-manager`, `safety-officer → safety-responder`, and `employee → staff`. These describe the function in the current designs; they are not a general assertion that every employee holds office-manager privileges.
- `admitted-student → applicant` retains admitted lifecycle status before matriculation. It never becomes `student` merely through name normalization.
- Retain the deployed platform spelling `financial_aid_reviewer`. The pilot's `aid` and `aid-reviewer` are two experiences of that responsibility, while `aid-director` remains distinct. No token or identity-provider migration is required by this decision.
- The pilot `admissions` experience supports `admissions-reader` and `admissions-director`; neither permission implies the other. `safety-lead` remains distinct from `safety-responder`. A registrar fixture also performing policy review is explicitly mapped to both responsibilities; the platform `registrar` name alone maps only to itself.
- `policy` is retained as an experience id for `policy-author`. Author and reviewer authority remain separate, including when one person holds both roles.
- `admin` describes the Operations experience and maps descriptively to `operations-manager`. `access-admin` is its own function. Neither is a synonym for the `institution-admin` permission. Their existing broad runtime mapping is unchanged here and is decided separately by 7.4.7.
- `guest` stays a public visitor; `recruit` describes a `prospect`; `enrollee` describes an admitted `applicant`. Full-time and part-time personas both describe `student` with distinct study-load state. Staff does not imply educator, advisor or a specialist office. Educator does not imply advisor. A proxy remains consent-bound and distinct from the student.
- Existing Atlas demo projections (guest into the prospect column, recruit into applicant, institution admin into Operations) remain display-only historical groupings. Consumers needing canonical identity must use the source-qualified vocabulary, not infer permission equivalence from those projections.

### 8.3 Migration and delivery

Build step **5.2.30** applies all six accepted design-name changes to structured personas, asks, acceptance tasks and generated Atlas metadata. Enrollment records `applicant` with `lifecycleStatus: admitted` in its persona context and each applicant journey. Validators reject legacy names in active design metadata and missing admission context. The source-qualified design map retains historical aliases, including the admitted lifecycle context; those aliases cannot resolve as runtime platform or pilot roles. Runtime role grants, pilot routes and persona identities remain unchanged. Existing Atlas and contextual explanations expose this metadata; no dedicated screen is added. This naming change adds no configuration, credentials or locale-formatted values; existing UI labels, translation and saved-preference paths remain in use.

7.4.7 still owns least privilege for Operations/access administration. 5.2.29 still owns uncovered role/module outcomes. 7.9.10 can reference these source-qualified identities while preserving each role's independent authority on a shared person record.

The interaction remains existing AI/contextual explanations, governed work and the Atlas's current presentation. A naming decision needs no new screen or navigation shell. A missing screen alone supplies no reason to build one.

Verification compares the complete structured design inventory, pilot directory, platform registry and demo profiles to the vocabulary; checks known targets and documented interpretations; and verifies independent permission roles, immutable persona metadata, detached lookups and rejection of unknown/prototype names. Existing authorization and policy regressions must also pass. No new configuration or deployment is introduced.

## 9. Aggregate beta gap outcomes (5.2.29)

The dated gap ledger now records a deliberate outcome for every one of the 96 no-screen cells and six absent suite roles. It accepts existing authorized contextual/API reads or explicit beta UI exclusions. Missing screens are not new feature requirements or permission grants. Proxy remains consent-bound and read-only; general staff/educator/office roles remain distinct; broad Operations/access-administration inheritance is held for 7.4.7. Individual decision steps remain roadmap owners and have not been bulk-completed.

Five demo navigation findings are handed to 8.4.3–8.4.7 to name existing reachable drill-downs or exclusions; 8.4.8 publishes the merged snapshot. No navigation registry change or new screen is accepted by 5.2.29. Existing demo-only and pilot-fixture cells retain their delivery classifications and API owners. See the ledger's “Aggregate reconciliation” for read/tool paths, policy/consent/approval/audit boundaries, intent-to-outcome scenarios and G-036 ownership.

## Operator identity and policy-defined access — 7.4.7

Decision (December 4, 2026): separate the `access-admin` job and the Operations `admin` experience (canonical `operations-manager`) from the `institution-admin` privilege. Access is defined by institution policy after identities and user journeys exist. Neither a display alias nor an Atlas cell is an entitlement. This selects narrower job identities and policy-assigned authority, rather than retaining automatic institution-wide authority as a property of those jobs.

The access-administration intent is “review this person's permitted access” in People; the operations intent is “inspect service health and route an operational exception” in Operations. These are initial journey contexts, not permanent workspace allowlists. A published, effective-dated institutional policy may later grant or deny particular work units, operations and subject contexts. Any separately assigned institution-wide administration remains explicit and auditable. A policy author must not obtain domain access merely by authoring a grant. Subject/relationship checks, protected-data consent, statutory floors and independent approval remain mandatory.

Current implementation evidence: `src/contracts/pilot-roles.js` explicitly maps pilot `access-admin` to `institution-admin`; its descriptive vocabulary separately identifies Operations `admin` as `operations-manager`. `packages/ui-operations/src/index.js` binds the live Operations experience to `institution-admin` (and policy review to `policy-reviewer`). `packages/platform-server/src/auth.js` supplies the broad workspace scopes; `access-scope.js` still restricts protected cross-subject reads. Broad workspace reach does not imply that a protected student record or every handler is available. The existing mapping and enforcement are unchanged by this decision.

Implementation handoff: **7.4.8**, “Enforce policy-defined platform access independent of role identity,” linked to the independent authorization matrix **7.4.3**. That build must replace implicit broad inheritance with explicit published policy evaluated at the owning-service boundary, including absent/denied/revoked policy, stale identity, mixed roles, policy publication audit and setup. The policy can be configured after role creation; this decision does not encode a new immutable role/workspace matrix. Until 7.4.8 is delivered, the selected correction is a decision, not a claim that runtime authority has narrowed.

Campus implication: 8.14 decisions may specify intents and preferred shared interactions without granting access or building unnecessary job-specific screens. For an operator asking for a campus record, the expected outcome is an authorized answer only if current service checks permit it; otherwise an explicit refusal or referral to the owning office. Any later policy-based access expansion requires its own reviewed policy and existing consent/approval boundaries, not a new role alias or edited navigation hash.

Verification scenario: an access administrator reviews access through the People service, an operations person checks operational health, and each asks for an unrelated protected housing record. The intended policy-driven build must allow the explicitly granted task and refuse the ungranted record; publishing/revoking a scoped grant changes the result without changing role identity. 7.4.3/7.4.8 own executable matrix and served-handler proof. This decision is verified against the current mapping, workspace, subject and handler boundaries, with no runtime change.

## Published access enforcement — 7.4.8

Implementation (December 7, 2026): Operations uses `operations-manager` and access administration uses `access-admin`. Neither pilot mapping supplies `institution-admin`. The historical mapping described in the 7.4.7 decision above is superseded by this implementation. Static role/workspace tables remain migration and regression references; the platform API derives access from the published institutional access policy. Atlas describes available journeys and registry evidence, never a live authorization decision.

`src/contracts/access-policy.js` defines bounded explicit allow/deny rules over roles or actors, workspaces/work units, read/inspect/propose/approve/execute, subject context, effective dates and optional authenticated `identityNotBefore`. Explicit deny wins across mixed roles. Missing, invalid, expired or revoked policy denies access without reviving an earlier grant. A later reviewed policy can authorize a new task for an existing identity without changing a screen or role alias.

The existing platform/policy-engine boundary evaluates current policy and trusted current roles on reads, proposal creation, proposal metadata/detail, approvals, owner execution and event delivery. It rechecks after awaited facts and before returning a read, persisting a proposal, approving or dispatching execution. Inspect covers proposal/event metadata; read remains necessary for proposal detail or domain records. Workspace event metadata requires an explicit workspace grant; personal events without classified workspaces use the reserved `platform.events-unclassified` inspect resource. Operational audit verification uses the reserved `platform.audit-verify` read resource. A grant to a single domain work unit never grants an entire event feed. Existing assignment/purpose, protected-role, consent, non-proxy, self-approval, required approver and owning-service restrictions remain mandatory.

An explicitly assigned institution administrator can bootstrap the control plane with no workspace policy. `POST /v1/platform/access-policy/drafts` creates a versioned proposal; `PUT /drafts/:id` revises it, invalidating reviews. A different authenticated institution administrator or policy reviewer reviews its exact revision through `POST /drafts/:id/review`; an institution administrator publishes through `POST /drafts/:id/publish`. These suffixes share `/v1/platform/access-policy`. Current reviewer authority and publication baseline are checked again at publication. Signed audit facts bind the policy and immutable publication evidence; tampering or a rolled-back grant store fails closed. `POST /v1/platform/access-policy/revoke` withdraws a version immediately. Listing remains restricted to explicit administrator/reviewer/auditor control-plane identities. Authoring policy never supplies domain authority.

Setup's access-policy adapter exports an unapproved proposal and migration instructions; it never activates access. Existing identity-provider, session, durable-store and audit-signing setup retains credential references and rotation ownership. Review each legacy operator administrator assignment, revoke ambiguous credentials through existing identity/session controls and reissue the correct identities before activation. Preserve deliberately assigned institution-wide administration; do not infer a person's job from a display label. No new credential, deployment or screen is introduced.

Evidence: `institution-access.test.js` exercises actual API publication, independent review, missing/revoked policy, changed grants with unchanged identities, mixed-role deny, stale identities, protected subjects, approval/execution races and subscription revocation. `access-policy-expectations.js` records independent policy-state expectations alongside the unchanged 7.4.3 authorization baseline. Real served UI/OIDC tests explicitly publish synthetic reviewed policies; the production launcher has no fixture policy or legacy fallback.


### Admin key challenge delivery (8.80.2)

The current entry supersedes the earlier passwordless simulated-Ian flow: requesting Atlas opens a native, labeled secret-key dialog immediately. Ian Admin is a local presentation default, never an identity claim. Only a person-bound credential verified at POST `/v1/platform/atlas/session` can establish an Atlas session; GET on that path rechecks key proof, expiry, revocation, current institution-admin role and policy integrity. Ordinary demo cookies and frontend development tokens cannot silently open Atlas. Missing service, failed policy checks, cancellation and offline state keep the destination closed.

For a running **local demo** with platform session signing and the seeded Ian person, issue a key with `npm --workspace @highered/platform-server run atlas:key -- --local-demo --data-dir <running platform data directory> --out <new private file>`. The issuer writes an owner-only file and a hash-only registry entry, never prints the value, and rotates previous Ian registry credentials and their Atlas sessions. Read the file locally and enter the key only in the dialog. It expires after eight hours by default. Local credentials are refused in production or off-loopback mode. Never use the file issuer against production or a store protected by production encryption.

For an institution, use its configured person-bound bearer authority and platform session signing. The authority must support revocation and bounded credentials; setup keeps only a vault reference. Rotate at the authority, revoke the person through POST `/v1/platform/auth/revoke` with `credential-rotation`, update the reference, and verify both the old key and old Atlas cookie fail. The setup `atlas-access` adapter and customer-onboarding activation checklist require authority, role, signing, healthy policy, transport and rotation verification before activation. The adapter emits configuration for review and performs no activation or grants.

The registry contains only SHA-256 credential hashes, person identifiers, roles, issuance/expiry and revocation metadata; it uses the existing protected records store. It is authentication infrastructure like access-sessions, rather than a domain entity. Existing record-envelope encryption seals the person identifier outside local mode; no dictionary bypass is added to business data paths. The password field is immediately cleared after submission and is excluded from draft storage; no secret enters URL, public environment, browser storage, UI state or audit payload.

### Named services in the demonstration policy

The role view and Work Floor list demonstration service grants alongside workspaces. The Student room-information grant and the Provost and CFO metric grants each name one registered read. A college grants a service by publishing an independently reviewed access-policy rule with that work unit in its scope. Live access is evaluated again before returning data. The delivered result-field dictionary controls room details and the aggregate metric fields visible to each executive role.
