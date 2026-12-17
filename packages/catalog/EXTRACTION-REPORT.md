# Step 4.5.11: CCAC catalog extraction and synthetic scenario

The local tool acquires website or downloadable catalogs, retains immutable raw source snapshots and maps course facts through canonical import staging. It keeps dated offerings separate and generates a distinct continuing-education scenario using the existing population manifest. There is no new UI, service, deployment or automatic release publication.

## First live CCAC test

Capture date: 2026-12-17 UTC (2026-12-16 in America/New_York).

| Measure | Result |
| --- | ---: |
| Requested categories | 19 |
| Successfully parsed categories | 19 |
| Empty / failed categories | 0 / 0 |
| Course-link memberships / distinct detail URLs | 163 / 163 |
| Detail pages fetched / failed | 163 / 0 |
| Accepted canonical courses | 163 |
| Invalid / conflicting courses | 0 / 0 |
| Source sections / unique staged offerings | 249 / 249 |
| Category-to-detail section-count mismatches | 0 |
| Prices parsed / missing | 249 / 0 |
| Schedules requiring review | 18 |
| Offerings with undisclosed capacity | 249 |
| Preserved HTTP responses | 184 |
| Download links found on the fetched entry/category pages | 0 |

All offerings require review and remain non-purchasable. Inventory and fee inclusion are unknown. The eighteen schedule exceptions have mismatched source day/time lines; raw schedules are retained and the synthetic scenario uses visibly generated arranged schedules for these cases. Other weekly expansions still require calendar-exception review. Source academic periods are year spans, not invented institutional term codes. Zero academic credits are a declared continuing-education profile assumption; contact hours/CEUs are not inferred.

The source removes full or begun offerings, so this is a complete acquisition of the nineteen visible category listings at capture time, not a complete historical CCAC catalog. No suitable official download was found on these fetched pages; this does not assert that none exists elsewhere. Configured suitable JSON/CSV/TSV downloads take precedence over crawling; unsupported documents retain a review-required handoff.

The initial planning prose incorrectly totaled the category links as 193. Its table and the live capture both total 163; the requirements now correct that arithmetic explicitly.

## Reproducible evidence

- [Tool commands and source-profile setup](EXTRACTION.md).
- [Run report](test-data/ccac-2026-12-17/report.md), [manifest](test-data/ccac-2026-12-17/manifest.json), [canonical staging and offering details](test-data/ccac-2026-12-17/normalized.json) and [public fact artifact](test-data/ccac-2026-12-17/catalog-facts.json).
- `packages/catalog/test-data/ccac-2026-12-17/raw/*.bin.gz` contains losslessly compressed original response bytes. All 184 response hashes/byte counts and both normalized artifact hashes were verified locally.
- [Synthetic fact fixture](../synthetic-data/data/ccac-catalog-facts.json) retains the fact artifact hash and capture-manifest hash. Real faculty attribution remains in raw source evidence; the fixture does not import real faculty identities.

Offline replay reproduces `normalized.json` and `catalog-facts.json` exactly. The CSV example produces one canonical course and two separate offerings. Invalid sources produce nonzero exits with usable snapshots retained; PDF-only input produces an explicit document-review exit.

Course foreign keys use canonical release course identities (course codes scoped to a release); source and offering identities retain their source namespace. An integration check applies the staged courses to a reviewed draft and verifies that the staged offering points to the resulting course id. The capture manifest records the prior derived-artifact hashes for the identity-mapping correction; all original HTTP bytes, hashes and retrieval timestamps remain unchanged.

The default synthetic scenario contains 163 source courses, 500 generated learners, 30 generated instructor names bound to synthetic population professor IDs, 249 generated sections, 500 generated enrollments and 500 planning-charge estimates. Source prices and usable source schedules remain labeled source facts; generated identities, capacity, enrollment and fee assumptions are labeled separately. The existing Pitt dataset and population targets remain unchanged.

## Verification

Affected package tests pass: Catalog 118, setup-orchestrator 173 and synthetic-data 24. Source acquisition/mapping/replay tests, synthetic relationship/determinism checks, test coverage and PMO scope/validation checks pass locally. Catalog and root production builds pass. The full run passed pmo-entity, release-tools, pmo, platform-server, ui and domain. Its root and e2e exceptions were resolved by the targeted reruns below; the original `npm test` command therefore has a nonzero exit, while every test group has been verified across these runs.

During the first full run, the root inspector's no-write assertion overlapped the live capture adding raw evidence files. It passed when rerun after acquisition: all 709 root tests passed. The extractor itself never invokes catalog draft creation, reviewed application, publication, registration or billing.

The final e2e smoke file initially failed the opening-portal and inbox 500-node floors: this machine's private platform URL selects the signed-out connected inbox (362 nodes) instead of the fixture inbox. A clean checkout of the exact base commit `091529d5` rendered 543 nodes. Without changing any environment file, the complete smoke file passed all 33 tests with process-only fixture settings:

```sh
VITE_PLATFORM_API_URL= VITE_CATALOG_RETRIEVAL_ENABLED=false VITE_AIROUTER_ENABLED=false node --test test/smoke.test.js
```

All other e2e files passed in the full run. No opening-portal source or test floor was changed. The clean temporary base checkout was owned solely by step 4.5.11 for this comparison. Worktree inspection also identified unrelated work owned by step 8.2.18 and 19 pre-existing stashes; those remain with their existing owners and are not part of this step's cleanup.

GitHub CI for implementation PR #1331 is externally blocked. The guard, root-test and secret-scan job annotations say the jobs did not start because recent account payments failed or the spending limit needs to be increased. Those jobs have no executed steps. Repository changes cannot resolve this account billing/spending setting; successful CI and review/merge remain outstanding.

## Assumptions and review boundary

The approved defaults are a reusable local CLI and direct HTML/JSON/CSV/TSV parsing. PDFs and other unsupported documents use the existing ingestion-manager review handoff. Refresh is manual, CCAC uses America/New_York and USD, and public extraction accepts no credentials. This step changes no visible UI; setup is a programmatic profile validator and descriptor for the CLI, so no UI prototype is required. Implementation delivery remains awaiting PR review and merge until verified on main.
