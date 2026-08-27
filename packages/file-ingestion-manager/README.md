# File Ingestion Manager (Infrastructure Tool)

Standalone infrastructure console for file-based data ingestion.

## Capabilities

- Directory profile model: inbound, stage, errors, archive
- Scheduler profile model with process-date handling
- Named, versioned integration definitions + template metadata
- CSV/TSV source-file loading for run-now ingestion
- Mapping preview before execution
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
