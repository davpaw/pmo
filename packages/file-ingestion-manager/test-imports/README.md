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

## Suggested quick checks

1. Load registrar-valid.csv and run with Abort mode.
2. Load registrar-errors.csv and run with Continue mode.
3. Export error report and duplicate report.
4. Repeat with aid-valid.tsv and aid-errors.tsv.
