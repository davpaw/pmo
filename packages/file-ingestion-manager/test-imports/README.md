# Test Import Files

These files are intended for manual upload in the standalone File Ingestion Manager.

## Files

- registrar-valid.csv
  - Target integration: registrar-student-status
  - Expected: clean import, no required-field errors

- registrar-errors.csv
  - Target integration: registrar-student-status
  - Contains:
    - duplicate student_id row
    - missing student_id
    - missing program_code
    - missing status
  - Expected:
    - Abort mode: run stops on first error
    - Continue mode: all rows processed with failed rows captured

- aid-valid.tsv
  - Target integration: aid-award-import
  - Expected: clean import, no required-field errors

- aid-errors.tsv
  - Target integration: aid-award-import
  - Contains:
    - duplicate student_id row
    - missing student_id
    - missing aid_year
    - missing fund_code
    - missing amount
  - Expected:
    - Abort mode: run stops on first error
    - Continue mode: all rows processed with failed rows captured

- bank-journals-valid.csv
  - Target integration: bank-daily-journals
  - Expected: clean import for bank provider schedule

- common-app-valid.tsv
  - Target integration: common-app-applications
  - Expected: clean import for Common App schedule

- common-app-errors.tsv
  - Target integration: common-app-applications
  - Contains missing applicant_id and missing submitted_at values
  - Expected: required-field failures are captured

- federal-aid-valid.csv
  - Target integration: federal-aid-isir
  - Expected: clean import for federal aid ISIR feed

- journal-requests-valid.json
  - Target integration: erp-journal-requests
  - Expected: JSON rows load and import successfully

- transcript-dip-manifest.csv
  - Utility fixture for reviewing expected DIP manifest columns

- transcript-dip-package/
  - Target integration: transcript-requests-dip
  - Contains a DIP-style manifest and two sample transcript documents
  - See transcript-dip-package/README.md for ZIP creation and test steps

## Suggested quick checks

1. Load registrar-valid.csv and run with Abort mode.
2. Load registrar-errors.csv and run with Continue mode.
3. Repeat with aid-valid.tsv and aid-errors.tsv.
4. Load bank-journals-valid.csv and common-app-valid.tsv.
5. Load federal-aid-valid.csv and journal-requests-valid.json.
6. Build and load transcript-dip-package/transcript-dip-sample.zip.
7. Export error report and duplicate report.
