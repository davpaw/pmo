# Transcript DIP Package Fixture

This folder simulates a minimal DIP-style package for transcript imports.

## Build zip fixture

From this directory, run:

```bash
zip -r transcript-dip-sample.zip manifest.csv DOC-81001.pdf DOC-81002.pdf
```

Then load transcript-dip-sample.zip in the ingestion manager while using integration:
- Transcript request documents v2026.08.1

Expected:
- ZIP is accepted
- Manifest rows load into mapping preview/run-now
- Missing document count is 0
