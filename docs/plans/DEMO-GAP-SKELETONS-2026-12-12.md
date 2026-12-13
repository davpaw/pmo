# Skeleton UIs for the demo-surface gaps, 2026-12-12

Decision record for epic 8.78. Step 8.77.3 found that several surfaces the interactive demo proposes have no screen in the role modules. Before building any of them, the owner wants to **see** each one the way the demo shows proposed work: the workflow it needs, and a simulation of how much of it is already covered.

## Finding that changes the plan

The gaps are mostly **screen** gaps, not contract gaps. The work-unit registry (`src/contracts/gw-mcp-work-units.js`) already has units for course search, seat and registration changes, waitlist, attendance, deposit, dining, ID, parking, health and housing requests. Only a few capabilities have no unit at all. The skeletons make that visible per surface.

## What a skeleton is

A labelled **Proposed, not built** workspace in the demo app (`root-app`, the `/demo` page), in the demo's own shape: eyebrow, plain-question title, the ask box, then four panels.

1. **Workflow needed:** numbered steps, each with who acts (student, staff, AI, system), what happens, and where approval, policy and audit apply.
2. **Coverage:** one row per capability the workflow needs, the registry work unit that serves it (or none), and its effect (read or propose). Status is **derived from the registry at render time**, never typed in: Registered, Partial or Missing. A summary line counts them.
3. **Simulated run:** fixture data walking one example through the workflow. Where a registered work unit proposes a change, the ask box prepares a real demo proposal through `demo-proposals.js` (policy check, approver decision, audit log); nothing is persisted outside the demo's session.
4. **What it needs next:** missing units, contracts and policies, and the role module and route that would host the real screen (from `DEMO-SURFACE-MAP-2026-12-12.md`).

Skeletons are fixtures only, carry the demo's "fixture data" label, and are not imported by any `ui-*` package. They use tokens and shared-ui patterns; wording is in the demo's existing copy style.

## Coverage by gap (from the registry on 2026-12-12)

| Gap | Registered work units | Missing | Host (from the map) |
| --- | --- | --- | --- |
| Course search | registration.course-search, catalog.course-search, catalog.course-detail, academics.course-fit (read) | none | student `registration` |
| Seat requests | registration.registration-change, override-request, hold-clearance (propose) | seat-specific reason codes (check) | student `requests` |
| Waitlist actions | registration.waitlist (propose) | waitlist position read | student `registration` |
| Scholarship intake | student-aid.aid-document (propose) | a scholarship application unit | applicant |
| Deposit and intent | enrollment.deposit, acceptance (propose); matriculation (read) | none; a student route may exist in `acceptance` (verify) | applicant `journey` |
| Attendance records | records.attendance (read) | none | student `progress` |
| Work-study compliance | none | hours, eligibility and compliance units | student `money` |
| Resident support | housing.ra-message, maintenance-request, resident-assistant | a case view read | student `housing` |
| Student dining | dining.* (7 units) | none | student (new route or `housing`) |
| Student ID | identity.* (8 units) | none | student `profile` |
| Parking | parking.* (9 units) | none | student (new route) |
| Student Health | student-health.* (5 units) | privacy classification, owner (decision 8.77.12) | student (new route) |
| Add or drop a class | registration.registration-change (propose); academics.degree-progress, aid-eligibility.eligibility and renewal, finances.account-balance and refund (read) | academic calendar and deadline read, drop-versus-withdrawal rule, combined policy, progress and aid impact preview | student `registration` |
| Org chart | people.directory, profile (read) | hierarchy read | access-admin / department-admin |
| Accreditation | programs.program-review (propose) | accreditation standard and evidence units | curriculum-lead |
| Faculty workload | reports.metric (read) | workload metric definition | institutional-research |

## Work Floor: click through every unit of work (added 2026-12-12, owner request)

Before the gap skeletons, the owner wants to **click through domain-specific units of work for every role type and workspace**, shaped more than the current demo, to refine the prototypical UI and then fill in the back end. The foundations exist: the registry holds 179 units across 25 workspaces, each with a label, an effect (read or propose), example utterances and an API status; `demo-proposals.js` runs a real proposal, policy and audit loop.

The **Work Floor** is a new demo page (`#floor`), different from the module pages in feel:

- **Pick a badge:** every role (33 role modules) is a badge; picking one lights up the workspaces it works in.
- **Walk the districts:** the 25 workspaces are tiles on a map, each showing its unit count and an API ring (mounted, planned, missing) read from the registry, so coverage is visible at a glance.
- **Run a unit of work:** each unit is a card with its plain-language label and example asks as chips. Clicking opens a run: Ask, Route, Policy, Approve, Execute, Audit lights up stage by stage. Reads answer from fixtures; proposals go through the real demo proposal service, so approving, declining and the audit entry are real. A "surprise me" button runs a random unit for the current badge.
- **Keep score, lightly:** a coverage meter per role and workspace (units run, approved, still planned), plus a "what this role can do today" strip. It is a review aid, not a game that hides gaps.
- **Shape it:** every card and run has a "this should be different" note box that stores a comment in session storage and can be copied as a list, so the owner's review turns directly into step input.
- Fixture data only, labelled; tokens, logical properties, keyboard and screen-reader paths, text size and reduced motion respected; wording from one table (G-036). The AI ask box leads (G-037).

Because it reads the registry, a new unit appears on the floor without extra code, and the gap skeletons below plug in as cards flagged Proposed.

## Steps (epic 8.78)

- **8.78.1** The Work Floor: every role, workspace and unit of work, clickable, with real proposal runs and review notes.
- **8.78.6** The skeleton renderer plugged into the Work Floor, with the three Registration skeletons (Course search, Seat requests, Waitlist actions).
- **8.78.2** Student-section skeletons: Scholarship intake, Deposit and intent, Attendance records, Work-study compliance.
- **8.78.3** Campus-life and health skeletons: Resident support, student Dining, Student ID, Parking, Student Health.
- **8.78.4** Institution skeletons: Org chart, Accreditation, Faculty workload.
- **8.78.9** Add or drop a class: a Proposed skeleton that shows the policy window and the academic-progress and financial-aid impact together before the student approves one proposal (owner feedback 2026-12-13).
- **8.78.10** Fix: Run on a workspace card shows no answer while a Proposed skeleton is open (owner report 2026-12-13).
- **8.78.11** Skeleton steps answer the question they show, and people's names open an About card (owner feedback 2026-12-13).
- **8.78.5** Owner review: decide which skeletons become real screens, in what order, and add those build steps.

8.78.2 to 8.78.4, 8.78.9, 8.78.10 and 8.78.11 share one definitions file and run serially after 8.78.6.

## Assumption

The skeletons live in the demo (`root-app`) because that is where the owner reviews proposed work today. If you want them as a hidden "proposed" route inside the role modules instead, say so before 8.78.1 starts; the framework would move to `shared-ui` and the first step would grow.

## Roles on the Work Floor (epic 8.79, owner feedback 2026-12-13)

The Work Floor badges and the skeleton hosts use the demo's sign-in personas (Student, Staff, Educator). Those are not roles. The real list is the Module Atlas: 39 roles in 6 families.

- **Provost and CFO** are executive roles. The CFO stays in the financial world. The Provost cannot see financials except figures directly shared with them (roles have workspaces; a workspace's services are reached under policy; the data dictionary decides the fields; a role may be granted a service in another workspace, never a one-off share; see 8.79.4 and 8.79.5).
- **Parent or guardian** is the platform's existing `proxy` role (a parent, guardian or sponsor a student authorized; reads only what that authorization covers). It is relabelled, not rebuilt.
- 8.79.1 adds the roles and their access rules; 8.79.2 rebuilds the badges from the Atlas; 8.79.3 names skeleton hosts by role; 8.79.4 adds a skeleton showing who can call a service, by workspace and by policy; 8.79.5 lets a policy grant name a service in another workspace and has the data dictionary decide the fields returned. 8.79.2 to 8.79.4 join the `demo-skeletons` serial group after 8.78.11.
