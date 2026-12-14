# Educator module: owner, data source and grade authority (step 8.81.1)

Decided 2026-12-14 on the defaults the step set for its three non-blocking questions. Input: `EDUCATOR-TEACH-PORTAL-DISCOVERY-2026-12-14.md`.

## Decisions

| # | Question | Decision | Reason |
| --- | --- | --- | --- |
| 1 | Who owns the Educator role? | A new `ui-educator` role module on the rail layout, ask box first. Not a route inside `ui-registrar`. | `MODULE-ATLAS-DESIGN.md` keeps educator distinct from advisor, registrar and general staff; a registrar route would hand instructors registrar scope (G-005, G-012). 8.81.2 creates the package under its declared `packages/ui-educator/**` scope. |
| 2 | Where do rosters and grades come from? | A synthetic registrar fixture, labelled synthetic on screen, behind functions with the shape a student-information-system connector will implement. No roster or grade is the source of truth in browser state. | Nothing in the packages holds rosters or grades today. Local first, then server (G-007), as the other modules did. |
| 3 | Who finalizes and unlocks? | The teacher finalizes the class view, which sends a proposal; the registrar approves the grade record. An unlock is a separate request that needs a reason. Both go through `ui-requests` (8.81.3 adds `grade-finalize` and `grade-unlock` to `APPROVER_FOR`, approver `registrar`). | Only the owning service executes (G-003). The demo lets a teacher finalize alone; that is not copied. |
| 4 | What may an instructor see? | Only the classes they teach and the rosters and grades of those classes. Another role gets `POLICY_DENIED`. A student's other records, health, conduct and finances are out of scope. Restricted fields never reach a model (G-006). The ask box answers from the same scoped reads. | Grades are protected education records (FERPA). |

## Beta scope of the Teach Portal

| Surface | Beta | Where |
| --- | --- | --- |
| Class list, roster, class setup, access badge | In | 8.81.2 |
| Summary cards (derived), filters, finalize check, guided entry, lock status, audit trail | In | 8.81.3 |
| Spreadsheet import, scanned sheet, voice transcript, default with exceptions | In, as reviewed proposals | 8.81.4 |
| Export grades as CSV | Deferred until the privacy panel is decided | follow-up |
| Privacy panel (frameworks and controls) | Deferred; the records workspace owns that content | follow-up |
| "Demo grade sources" presets | Out: demo scaffolding, replaced by the real intake methods | none |
| Student messaging | Out: the demo has no screen for it; needs an owner and consent rules | follow-up if requested |
| Faculty workload | Out: owned by 8.78.4 | 8.78.4 |

## Consequences for the build steps

- 8.81.2: no `platform-server` change. The fixture runs in the browser demo, as the earlier modules did. The kernel role list gains `educator` through the module's own role definition.
- 8.81.3: `ui-requests` gains the two request kinds; the registrar's inbox shows them.
- 8.81.4: uploaded files are escaped and size limited; no extracted row becomes a grade until the teacher confirms it.
- A live educator binding in `platform-server` (auth workspaces, subject checks) is not in this epic. It is a follow-up once a student-information-system connector exists.
