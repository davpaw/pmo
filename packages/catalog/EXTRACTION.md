# Local catalog extraction

Run these commands from the repository root with Node 24. Each output directory/file must be new. No command publishes a release, registers a student or bills an account.

```sh
# Acquire all nineteen CCAC categories and their course detail pages.
node packages/catalog/scripts/extract-catalog.mjs --out /private/tmp/ccac-capture

# Map an explicit-field CSV export (two sections of one curriculum course).
node packages/catalog/scripts/extract-catalog.mjs --profile packages/catalog/test-data/extraction/download-profile.json --source packages/catalog/test-data/extraction/example-catalog.csv --out /private/tmp/catalog-file

# Replay only saved bytes, checking source SHA-256 hashes; no network calls.
node packages/catalog/scripts/extract-catalog.mjs --replay packages/catalog/test-data/ccac-2026-12-17 --out /private/tmp/ccac-replay

# Rebuild the compact public-facts fixture from a reviewed capture.
node packages/synthetic-data/scripts/build-ccac-fixture.mjs packages/catalog/test-data/ccac-2026-12-17

# Generate a separate 500-learner continuing-education scenario.
node packages/synthetic-data/scripts/generate-continuing-education.mjs --seed 2026 --out /private/tmp/ccac-synthetic.json
```

`npm --workspace @highered/catalog run extract -- --help` also describes the CLI. npm workspace commands resolve relative paths from the package directory, so use absolute paths for their inputs and outputs.

Exit codes: **0** acquired and staged for review, **1** invalid invocation/output/profile, **2** partial acquisition or invalid/conflicting mappings, **3** document-only review handoff. Exit zero does not mean a catalog release or a purchasable offering was created. Review gaps are counted separately from failed acquisition.

## Setup and source profiles

`packages/setup-orchestrator/src/catalog-extraction-setup.js` validates profiles; `data/catalog-sources/ccac.json` lists the nineteen CCAC seeds, allowed public host/paths, currency, IANA timezone, declared zero-credit assumption, manual refresh and bounded acquisition settings. This adds a programmatic source setup path for the local tool; it changes no visible UI. No credentials are required or accepted by the public extractor. Private authenticated sources need their own approved connector and secret-reference setup.

For a downloadable JSON/CSV/TSV source, copy the example profile, set `transport` to `download`, add explicit `allowedHosts`, `allowedPaths` and an `entryUrl`, and use `--source https://…`. For local files use `transport: file` and a local path. JSON accepts a row array or an object containing `rows` or `catalogCourses`. Without `fields`, canonical import aliases apply; with `fields`, each canonical target maps to one source header. Quoted delimiters and multiline CSV fields are supported. Section columns or JSON `sections`/`offerings` arrays create separate staged offering rows; curriculum rows deduplicate through canonical import. Times are source wall times, dates use M/D/YYYY, and unsupported formats remain review findings.

PDFs and unsupported documents use `format: document_package`. Bytes and their hash are retained with the existing ingestion-manager handoff; no document text extraction is claimed. Website-discovered downloads are preserved for term/content review rather than silently mixed into the visible registration snapshot. External-host downloads require their own allowlisted profile. A website profile may declare `preferredDownload: { url, format, fields }` after its term and mapping are reviewed: the tool uses that suitable export first and falls back to HTML with a reported finding if acquisition fails.

The extractor fetches sequentially, defaults to a 500ms delay, validates and pins public DNS addresses, bounds request count/bytes/timeouts/redirects/retries and honors robots and Retry-After. It does not follow cart, sign-in, registration or third-party provider links. Successful HTTP responses still require the expected source selectors or an explicit empty marker.

## Output and mapping review

- `raw/*.bin.gz`: original response bytes compressed losslessly; the filename hashes the uncompressed bytes.
- `manifest.json`: source profile, response timestamps/status/media type/hash/size, requests, failures, artifact hashes and accounting totals. A replay keeps original response provenance and capture date.
- `normalized.json`: parsed curriculum rows, separate staged offerings, category counts, canonical rejects/conflicts, per-offering review reasons and document handoffs.
- `catalog-facts.json`: accepted public curriculum facts and associated staged source offerings for fixture generation.
- `report.md`: readable counts, category coverage and limits.

CCAC section codes identify the registration curriculum: ATE-006-WH85 maps to ATE 006 even when its title mentions ATE 106. Category membership is many-to-many. Source observations and hashes survive canonical duplicate merging and explicitly reviewed application to a draft. The tool never calls the draft-creation or publication APIs.

Offering `courseId` matches the canonical release's course id (the course code, scoped to that release). Source metadata and offering ids remain namespaced by source profile. Keep the source/release context when combining institutions' catalogs.

Credits are zero only under the declared noncredit source-profile assumption. Contact hours and CEUs are not inferred from credits or a weekly schedule. Prices use integer minor units. Absent price, capacity, enrollment, holds and fees remain unknown. Source weekly patterns expand in America/New_York with DST validation; ambiguous/repeated/mismatched meeting lines retain raw values and require review. Calendar exceptions are not inferred, and academic period is the source year span rather than a guessed institutional term code.

CCAC removes full or begun courses from this registration site. A capture covers visible offerings at its timestamp, not every historical course. A broader official catalog or a different period must be acquired and reconciled explicitly.

## Synthetic scenario

`generateContinuingEducationScenario` and `CCAC_CATALOG_FACTS` are exported by `@highered/synthetic-data`. The scenario uses the existing population manifest's exact continuing-education membership (500 by default) and synthetic professor IDs. It generates learner/instructor names, section identities, capacity, enrollments and planning charges, retaining source price and usable source schedule facts with field-level provenance. Unresolved schedules become visibly synthetic arranged schedules. Charges are estimates, not ledger transactions. All offerings remain non-purchasable. Existing Pitt generators, their seeds and population targets are unchanged.

Regeneration verifies the source fact artifact's hash against the capture manifest and retains its manifest hash. Real faculty attribution stays in raw public-source evidence and is omitted from the synthetic fact fixture. Do not point this public-source tool at student records.
