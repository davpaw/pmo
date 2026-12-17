# Website and download catalog extraction, with CCAC as the first test

Status: approved in merged PR #1327; implementation step 4.5.11.
Requested on: 2026-12-16. Source: the owner's request to reuse earlier synthetic-data work, acquire website or downloadable course catalogs, and map them into HigherEd.

## Existing work to extend

- `packages/synthetic-data/scripts/build-pitt-slice.mjs` and `src/catalog.js` retain public Pitt curriculum facts and generate people, sections and enrollments separately. Do not force continuing education into its undergraduate credit and prerequisite assumptions.
- Step 8.73.2 delivered the deterministic population tool: 30,000 students, 1,000 staff, 2,000 professors, 5,000 applicants and overlapping cohorts including 500 continuing-education students. Preserve its seed behavior, target counts and suppression rules.
- `packages/catalog/src/canonical-import.js` maps source rows, records provenance, merges identical rows and holds conflicts for review. `catalog-releases.js` owns reviewed draft application and immutable publication.
- `packages/catalog/src/continuing-education.js` distinguishes reusable courses from dated offerings and validates price, schedules, timezone and inventory. Missing source values must remain unknown in staging; its creation defaults must not turn unknown seats into zero seats or unknown prices into free classes.
- Setup already describes file, REST and Query sources and hands catalog imports to the ingestion manager for review. Extend that setup contract for website extraction and downloadable source profiles.

## Delivery and ownership

One implementation step adds a local extraction CLI and reusable source adapters in `packages/catalog`, setup descriptors and validation in `packages/setup-orchestrator`, and a separate CCAC fact fixture plus seeded continuing-education scenario in `packages/synthetic-data`. Use existing dependencies and Node 24; any new dependency or scope change requires a corrected plan first. No new UI, network service, live catalog publication or deployment is required.

The implementation must provide one documented local command for a complete CCAC run, one for a downloadable/local source, and one offline replay command. Commands accept a source profile and output directory; output is a new run directory and existing snapshots cannot be silently overwritten. Report partial failure with a nonzero exit status and retain the usable evidence.

## Acquisition

1. A versioned source profile specifies institution, catalog, transport, entry/category URLs, allowed hosts and paths, format, parser version, timezone and refresh behavior. Keep configuration in setup; no hardcoded machine locations or credentials. First-run default: one-time manual staging, America/New_York, USD, public access.
2. Prefer a suitable institution download when one exists; otherwise fetch category pages and follow course-detail links, including pagination. Deduplicate detail fetches but preserve every category membership. Never substitute search-engine cached content for a current capture without labeling it as cached and dated.
3. Support HTML through a source-specific adapter and downloadable/local JSON, CSV and TSV through explicit mappings. Detect PDF/document links and preserve their bytes and reference in a document-package handoff. Report unsupported or scanned document extraction as review-required; do not claim PDF text parsing is supported until an extraction adapter and fixture prove it.
4. Bound concurrency (default one request at a time), delay (default 500ms), timeouts, retries, pages, response sizes and redirects. Respect robots restrictions and Retry-After; do not enter carts, register, log in or follow third-party providers automatically. Validate redirect destinations and block non-HTTP(S), private-network and local-file targets in remote profiles.
5. Each run records fetched/final URL, retrieval timestamp, HTTP status, media type, SHA-256, byte count, parser version and errors. Preserve raw HTML/downloads for offline replay and reproducible mapping. Distinguish source content dates from retrieval dates.
6. Report categories requested/succeeded/empty/failed, unique detail URLs discovered/fetched/failed, duplicate memberships, source section counts, parsed courses/offerings, mapping rejects and conflicts. A layout change, inaccessible page or missing selector cannot be called an empty category. A reported section count mismatch is a finding.

## First source: all 19 requested CCAC categories

Base: https://shopcommunityed.ccac.edu/ . These are explicit seeds; do not infer a smaller subset from navigation.

| Category | Seed URL |
| --- | --- |
| Academic Skills | https://shopcommunityed.ccac.edu/Courses/Academic_Skills.aspx |
| Arts, Crafts & Music | https://shopcommunityed.ccac.edu/Courses/Arts_Crafts_and_Music.aspx |
| Business / Career | https://shopcommunityed.ccac.edu/Courses/Business___Career.aspx |
| Computers | https://shopcommunityed.ccac.edu/Courses/Computers.aspx |
| Dance & Music | https://shopcommunityed.ccac.edu/Courses/Dance_and_Music.aspx |
| Financial Management & Budgets | https://shopcommunityed.ccac.edu/Courses/Financial_Management_and_Budgets.aspx |
| Fitness, Health, Sports Rec | https://shopcommunityed.ccac.edu/Courses/Fitness_Health_Sports_Recrea.aspx |
| Food | https://shopcommunityed.ccac.edu/Courses/Food_and_Spirits.aspx |
| General Interest | https://shopcommunityed.ccac.edu/Courses/General_Interest.aspx |
| Health & Wellness | https://shopcommunityed.ccac.edu/Courses/Health_and_Wellness.aspx |
| Health Careers | https://shopcommunityed.ccac.edu/Courses/Health_Careers.aspx |
| House and Garden | https://shopcommunityed.ccac.edu/Courses/House_and_Garden.aspx |
| Languages | https://shopcommunityed.ccac.edu/Courses/Languages.aspx |
| Mind and Spirituality | https://shopcommunityed.ccac.edu/Courses/Mind_and_Spirituality.aspx |
| Music | https://shopcommunityed.ccac.edu/Courses/Music.aspx |
| Public Safety Institute | https://shopcommunityed.ccac.edu/Courses/Public_Safety_Institute.aspx |
| Sports and Recreations | https://shopcommunityed.ccac.edu/Courses/Sports_and_Recreations.aspx |
| Technical Skills Training | https://shopcommunityed.ccac.edu/Courses/Technical_Skills_Training.aspx |
| Writing | https://shopcommunityed.ccac.edu/Courses/Writing.aspx |

Initial inspection on 2026-12-16 found server-rendered category links and course-detail tables with section, location, dates, days, times, faculty and price. The home page advertises Spring 2027 and explicitly says courses disappear when full or started. Therefore a run is a snapshot of visible offerings, not a complete historical institutional catalog. An official downloadable catalog may improve coverage; report its term and reconcile differences instead of silently merging different periods.

A direct read-only discovery pass on 2026-12-16 loaded all 19 category pages: 163 course-link memberships and 163 distinct detail URLs (URL uniqueness alone does not verify distinct curriculum courses). The original planning prose said 193 memberships; summing its category table corrects that arithmetic to 163. Full extraction evidence is recorded in the step's run report.

| Category | Detail links observed |
| --- | ---: |
| Academic Skills | 2 |
| Arts, Crafts & Music | 20 |
| Business / Career | 6 |
| Computers | 9 |
| Dance & Music | 5 |
| Financial Management & Budgets | 12 |
| Fitness, Health, Sports Rec | 16 |
| Food | 4 |
| General Interest | 14 |
| Health & Wellness | 9 |
| Health Careers | 2 |
| House and Garden | 4 |
| Languages | 19 |
| Mind and Spirituality | 3 |
| Music | 7 |
| Public Safety Institute | 4 |
| Sports and Recreations | 15 |
| Technical Skills Training | 4 |
| Writing | 8 |

## Mapping contract

| Source fact | HigherEd destination and rule |
| --- | --- |
| Institution, source URL, capture/hash/parser | Namespaced source identity and source/run manifest; retain row-level provenance through canonical staging |
| Course title and description | `courseTitle`, `description`; decode entities, normalize whitespace, preserve instructional meaning |
| Course code | `courseCode`, `subject`; prefer the section's curriculum prefix/code over references in a title or description. A title mentioning ATE 106 does not prove its registration course is ATE 106. Missing/conflicting codes require review; a stable source identifier is not an invented institutional code |
| Category memberships | Tags and source category associations; many-to-many, never duplicate courses just for appearing under multiple categories |
| Credits/contact hours/CEUs | Distinct fields with provenance. Zero academic credit may be a declared continuing-education profile assumption, visibly derived; absent contact hours/CEUs stay unknown. Do not infer degree eligibility or prerequisites |
| Section code and term/dates | Offering/source section identity, course foreign key and explicit academic period; repeated section codes across terms/dates remain distinct |
| Meeting dates/days/times/location | Offering schedule and location, preserve raw values and source timezone; handle multiple meetings, date ranges, arranged and online formats. Hold ambiguous times/dates/DST cases for review |
| Price and disclosed fees | Integer minor units and currency; retain fee descriptions and whether inclusion is known. Missing is unknown, never zero |
| Seats, capacity, enrollment | Only map actual disclosed values. An available listing or number of sections is not capacity. Incomplete offerings remain staged and cannot become purchasable through defaults |
| Faculty | Public source attribution may remain in the source snapshot. Generated demo instructors use synthetic identities and do not create real faculty person records |

Extend canonical import only where necessary so source URLs/hashes, categories and source offering details survive staging and reviewed application. Course facts and section facts remain separate. Invalid rows and conflicting definitions retain source references for review. Acquisition and mapping must not auto-approve a release, overwrite existing Pitt facts, or mutate the platform store.

## Synthetic dataset integration

Produce a versioned CCAC catalog-facts fixture and manifest referencing the acquisition run and hashes. Use these facts for a separate deterministic continuing-education scenario with generated learners, instructor identities, sections/inventory where missing, enrollments and any financial rows supported by the existing generator contract. Every generated field is marked synthetic/derived; source prices and dates are not silently relabeled synthetic. Preserve foreign keys and exact population/cohort counts, including the existing 500 continuing-education membership target. Do not assign undergraduate degrees, earned credits or prerequisites to these offerings without an explicit catalog fact. Existing Pitt-based scenarios and seeds continue to pass unchanged.

## Verification and review evidence

- Offline fixtures cover category/detail HTML, multiple categories, empty categories, pagination, duplicate course links, reused section codes, multi-meeting schedules, missing credits/price/capacity, malformed pages, rejected URLs, redirects, retries and partial failure.
- File fixtures cover JSON, quoted CSV, TSV, invalid rows and a document-package handoff; unsupported formats produce actionable findings.
- Integration proves extracted rows enter canonical staging with traceable provenance, duplicate/conflict review remains intact, and unreviewed data cannot publish.
- A live CCAC run accounts for all 19 seeds and every discovered unique detail URL, records failures and mapping gaps, and saves a human-readable report with counts and coverage limitations. Do not assert fixed current course counts in tests.
- Replay saved bytes offline and verify equivalent normalized facts and hashes; timestamps in the run envelope may differ.
- Synthetic checks prove deterministic continuation, source-versus-generated separation, valid relationships and preserved Pitt and population behavior.
- Run affected package tests, `npm run pmo:validate`, `npm run pmo -- check --for-pr`, then the pushed-head upstream and finish gates. Record the real run report and fixture paths in PMO evidence; report awaiting review/merge until delivery is verified.

## Assumptions

The initial deliverable is a reusable local CLI, with CCAC as its first explicit HTML profile. JSON/CSV/TSV downloads are supported directly and PDFs use the existing review handoff until a separately tested extractor is available. Public curriculum facts may ground synthetic scenarios; real student data is never acquired. Extraction stages data only. Refresh is manual and no new UI or deployed service is included.
