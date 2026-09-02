# File Ingestion Manager (Infrastructure Tool)

Standalone infrastructure console for file-based data ingestion.

## Capabilities

- Directory profile model: inbound, stage, errors, archive
- Scheduler profile model with process-date handling
- Named, versioned integration definitions + template metadata
- Multi-provider matrix with schedule + transport metadata:
  - Bank partners
  - Common App
  - Federal Financial Aid
  - Transcript exchanges
  - Finance journals
- Structured source formats by integration:
  - Delimited (`.csv`, `.tsv`, `.tab`, `.txt`)
  - JSON (`.json` array/object rows)
  - Slate-style DIP document package (`.zip` manifest + documents)
- Mapping preview before execution
- Large-file handling:
  - Detects files above configurable row threshold
  - Splits into configurable chunks for sequential processing
  - Optional worker-thread processing path for long runs
- Heartbeat telemetry:
  - Dashboard ping updates every few seconds during runs
  - Progress and heartbeat lag indicators to detect hung processing
- Recovery workflow:
  - Run forensic analysis on failures
  - Mark identified cause as addressed
  - Retry only after forensic remediation is acknowledged
  - Reset run state to clear volatile ingestion context
- Error strategy:
  - Abort on first error
  - Save errors and continue
- Staged record inspection:
  - Search
  - Duplicate filtering
  - Processed/unprocessed flags
  - Imported timestamp and process date
- Export reports:
  - Error report CSV
  - Duplicate report CSV
- Archive governance:
  - Search archive entries
  - Retention-based purge

## Slate/DIP alignment

- Structured data feeds can be configured per integration using expected extensions in the template metadata.
- Transcript/document batch imports support DIP packages by accepting a ZIP archive that includes:
  - A manifest/index delimited file (`manifest.csv`, `index.tsv`, etc.)
  - Document files referenced by manifest rows
- During load, the tool validates required mapping headers and reports missing document references from the manifest.

## Run

From repository root:

- `npm run dev:ingestor`
- `npm run build:ingestor`
- `npm run preview:ingestor`

Or directly by workspace package:

- `npm --workspace @highered/file-ingestion-manager run dev`
- `npm --workspace @highered/file-ingestion-manager run build`

## Notes

- State is persisted in browser localStorage under `highered-file-ingestion-manager`.
- This project is intentionally ops-focused and separate from the HigherEd portal UI.
- This browser-based implementation validates and stages feeds; direct SFTP polling/orchestration would typically be implemented by a server-side worker using the same integration definitions.

## Ingestion limits

Uploads are bounded **before** anything is decompressed or parsed. Without this
a small archive can exhaust the tab's memory, so these are a security control
rather than a UX preference. See `DEFAULT_INGESTION_LIMITS` in `src/index.js`:

| Key | Default | Guards |
| --- | --- | --- |
| `maxFileBytes` | 64MB | Any upload. |
| `maxArchiveBytes` | 16MB | Checked before `JSZip.loadAsync` buffers the file. |
| `maxArchiveEntries` | 5000 | Entry count inside one archive. |
| `maxArchiveEntryBytes` | 32MB | One decompressed entry, which bounds the compression ratio. |
| `maxRows` | 250000 | Rows accepted from one source. |
| `maxTextLength` | 64MB | Characters accepted before parsing. |

Override with `resolveIngestionLimits({ ... })`; non-positive values and unknown
keys are rejected. A test asserts the archive check precedes `loadAsync` — a
limit checked afterwards is decoration.

## Header resolution (auto-service)

Provider exports rarely match a template's header names exactly: the same column
arrives as `student_id`, `Student ID`, `StudentId` or `Student Number` depending
on who produced the file. Matching used to be exact-after-lowercase, so any
variant failed the import and the operator was told which headers were
"missing" — leaving them to rename columns by hand in a file they may not own.

`src/header-mapping.js` now resolves what can be resolved deterministically:

1. exact match
2. same identity once case and separators are ignored (`Student ID` → `student_id`)
3. a known cross-provider alias (`Student Number` → `student_id`)

Rows are rewritten onto the template's canonical header names, the run log
records every automatic match, and a load only stops for a column that genuinely
is not in the file. Extend `HEADER_ALIASES` rather than special-casing a caller.

## Security

The console renders staged rows, error messages, archived file names and the
status line — all of which carry file-derived content. Every interpolation goes
through the auto-escaping `html`` ` template from `@highered/shared-ui`.

This was a real stored XSS: nothing was escaped. An uploaded file named
`<img src=x onerror=…>.csv` executed, as did content from a CSV cell, and the
archive search box could be broken out of its attribute to inject `autofocus`.
Five fields were exploitable.
