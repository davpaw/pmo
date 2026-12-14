# ui-educator screen review (step 8.82.1, 2026-12-14)

Reviewed against the Teach Portal in the demo (`/demo#teacher-portal`, summarised in `EDUCATOR-TEACH-PORTAL-DISCOVERY-2026-12-14.md`), the suite design rules (rail layout, ask box first, design tokens) and the locale rules (G-036). The review reads the built screens and their tests (`packages/ui-educator/src/views.js`, `intake.js`, `api.js` and the browser test at 320px with large text and right-to-left). It is a code and test review: no one used the screens with a screen reader or on a phone.

## What matches the Teach Portal

| Teach Portal surface | ui-educator |
| --- | --- |
| Summary cards (roster, graded, average) | Gradebook summary, derived from stored grades |
| Lock status and finalize check | Lock badge; finalize check names every ungraded student |
| Guided entry (grade, comment, save and next) | Gradebook guided entry |
| Intake (spreadsheet, scan, voice, default with exceptions) | Gradebook intake, as reviewed proposals |
| Student grades list | Gradebook table |
| Audit trail | Grade history |
| Teacher and class setup | Class setup (names only; the roster belongs to the registrar, by decision 8.81.1) |
| Finalize and unlock alone | Deliberately different: both are registrar proposals (G-003) |

## Findings

| # | Screen | What is missing | Fix | Step |
| --- | --- | --- | --- | --- |
| 1 | Gradebook, guided entry | No Previous button (the Teach Portal has one); after Save and next, focus stays on the button instead of moving to the next student's grade field, so a keyboard user must tab back every time | Add Previous; move focus to the grade field after save, previous and next; test it | 8.82.2 |
| 2 | My classes | The list shows names only; the teacher cannot see which classes are fully graded, locked or waiting for the registrar | Show a graded count and a lock badge on each class, derived from stored grades and requests | 8.82.2 |
| 3 | Gradebook | One long page: summary, filters, guided entry, intake, table, finalize, history. At 320px with large text it is a long scroll and the finalize check sits far from the grades it checks | Split into routes (Gradebook, Intake, History), keep the summary and finalize check on the Gradebook route, and update the rail, tour and assistant | 8.82.3 |
| 4 | Gradebook | No assignment filter (Midterm Exam, Lab 3, Reading Reflection, Final project) | Needs an assignment model; follow-up with server-backed grade records | follow-up |
| 5 | Gradebook | No export of grades as CSV | Protected education record: export needs a server operation, a reason and an audit entry; follow-up with server-backed grade records | follow-up |
| 6 | All | No privacy panel (applicable frameworks and controls for the records workspace) | Follow-up once the grade records have a server owner | follow-up |
| 7 | Composed suite | The composed Educator shows the class list and the request forms only; roster, grade entry and intake are local to the standalone module because the server holds no grades | Server-backed grade records, then composed screens | follow-up |
| 8 | Registrar's inbox | A finalize request shows counts and the average but not which grades changed since the last decision | Include the grade summary and changes in the request once grades are server-backed | follow-up |

## Not pursued

- Student messaging (the hero text promises it; the page has no surface). No owner or channel decision exists; it needs its own decision step before any build.
- The demo source presets (AI interview, CSV, OCR, XLS samples): these are demo fixtures, not a teacher task. Voice is covered by the transcript intake, and any model reading of a scan or audio would need the platform server and a setup entry (G-023, G-031).
- Roster editing: decided against in 8.81.1; the roster stays with the registrar and a teacher reports a problem instead.

## Locale and preference check

- Every string in the Educator screens comes from the en-US and es-US catalogues (parity test), numbers and lists use `Intl`, and the browser test covers 320px, large text and right-to-left. No finding.
- Theme, text size and motion come from the shared preferences through the kernel; no hard-coded colours (token test). No finding.
