# Educator persona: Teach Portal discovery (2026-12-14)

Source: the interactive demo at `http://127.0.0.1:4180/demo#teacher-portal` (route `teacher-portal`; code in `src/app-routes.js`, `src/records-teacher-workspace.js`, `src/gradebook-controller.js`, `src/gradebook-demo.js`, `src/root-gradebook.js`). The owner named this as the design reference for the Educator persona (2026-12-13).

## What the Teach Portal shows

Hero: "Instructor gradebook. Manage class records, assignment scoring, and communication with students from a dedicated teacher workspace."

| Surface | What it does in the demo |
| --- | --- |
| Summary cards | Roster size, graded count, class average (from the letter scale) |
| Access badge | Edit access only for teacher or registrar personas; everyone else sees a read-only view with a reason |
| Filters | Assignment (Midterm Exam, Lab 3, Reading Reflection, Final project), section (A to C), student search |
| Lock status | Finalized or open; locked gradebooks must be unlocked before edits |
| Finalize check | Names students with no grade and blocks finalize until none is missing |
| Teacher and class setup | Teacher name, class, roster (one name per line), save, load roster, reset |
| Guided entry | One student at a time: grade (A to F, P, NP, I), optional comment, previous, save and next |
| Intake methods | Guided manual, spreadsheet (CSV/TSV), handwritten scan (OCR) with review, voice call-and-response transcript, default with exceptions, demo sources (AI interview, CSV, OCR, XLS) |
| Student grades | List of every student with grade and comment |
| Audit trail | Finalize and unlock entries |
| Export | Grades as CSV |
| Privacy panel | Applicable frameworks and control capabilities (records workspace) |

## What exists in the real packages

- No package owns rosters or grades. The demo keeps them in browser state (`root-gradebook.js`); `demo-state` records course rosters only when a student registers.
- There is no Educator role module (`MODULE-ATLAS-DESIGN.md`: educator is one of six roles with no pilot role). Step 8.1.4 decided the demo journey is synthetic and the educator is distinct from advisor, registrar and general staff.
- Faculty workload has a skeleton step (8.78.4) and no data source.
- The hero promises "communication with students"; the page has no messaging surface. Recorded as a gap, not built.

## Rules that shape the port

- Only the owning service executes; a teacher finalize or unlock is a proposal the registrar decides (G-003, G-005). The demo lets the teacher finalize alone, which must not be copied.
- Grades are protected education records: an instructor sees only their own classes and rosters (G-006).
- Scans, spreadsheets and voice are untrusted input; extracted rows are proposals the teacher confirms row by row.
- Derived values (counts, average) are computed, not stored (G-008). Every string goes through en-US and es-US catalogues, and the page must fit at 320px (G-036).

## Plan

Epic 8.81 "Educator persona: Teach Portal as a role module":

1. 8.81.1 Decide the module owner, data source and grade authority (decision; defaults recorded as assumptions).
2. 8.81.2 Add the `ui-educator` module with classes, roster and class setup on the rail layout.
3. 8.81.3 Add guided entry, finalize check, and finalize and unlock with the audit trail as registrar proposals.
4. 8.81.4 Add spreadsheet, OCR and voice intake as reviewed proposals.

Deferred, with no step yet: student messaging, the demo-source presets, export, and the privacy panel (the export and privacy panel should follow once 8.81.1 settles the FERPA boundary).
