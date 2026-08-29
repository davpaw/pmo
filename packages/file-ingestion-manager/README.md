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
