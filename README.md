# HigherEd Portal

A skinable, scheme-driven opening portal scaffold for a multi-domain higher education platform.

## Goals

- Provide a single shell for the opening portal experience
- Support role-driven and status-aware navigation
- Separate Student and Institution domains cleanly
- Prepare for nested subprojects under each domain
- Model a layered security posture with multi-role and segregation-of-duties requirements
- Keep shared shell concepts lightweight while allowing each project area to use a purpose-built UI

## Role model

The portal currently illustrates the following roles:

- Guest
- Recruit
- Enrollee
- Full-time student
- Part-time student
- Staff
- Educator
- Institution admin

A user can carry more than one role at a time, and the visible menu updates automatically based on the combination.

The demo now includes switchable session scenarios so you can preview how the portal changes for guests, recruits, enrollees, students, staff, educators, and institution admins.

Navigation now supports domain-level, module-level, and subproject-level views, so each visible portal area can act as a placeholder for future nested subprojects.

## Security principles

- A user’s menu and content are generated from their effective roles and status.
- Separation of duties is enforced in the portal logic and described in the UI.
- The shell is designed to prevent self-service action conflicts, especially when a staff member is also a student.

## Experience model

- Shared shell concepts cover identity, navigation, policy context, theming, and role awareness.
- Each module can adopt a different workspace pattern such as journey, case, analytical, governance, or administration views.
- `Person` and `Organization` are first-class domain objects, each with hierarchy and subtype concerns that can shape UI and access rules.
- Organizational structure is soft-coupled: governance can be inherited, peer entities can share selected structures or people, and some entities can remain intentionally independent.
- At the simplest level, the institution acts as provider, the student as customer, and staff as employees operating the service model.
- Student-facing flows ultimately work toward rule-based outcomes such as degrees, certifications, grades, badges, or other credentials.
- Student finance must support mixed funding paths including cash, loans, financial aid, and grants.
- Payment operations should accommodate modern rails such as `ACH`, `Venmo`, `Cash App`, and other digital payment methods alongside institutional controls.
- Institutions must be able to offer multiple class types across time and place, constrained by room availability, instructor capacity, and the institutional calendar.
- Academic and enrollment workflows should treat the class schedule as supply that students consume through registration and program planning.
- The product should be designed from explicit points of view: applicants, new students, returning students, and employee roles such as advisors, registrars, nurses, residence staff, and executives.
- Each workspace should start from the questions that audience is trying to answer rather than from a one-size-fits-all screen layout.
- Student-facing systems should be UI-forward and AI-assisted, combining conventional screens with conversational flows.
- Conversational AI should support `SMS`, voice, and free-form NLP with memory, prompting, and learning across sessions.
- The institutional side needs strong revenue and yield management: recruit strong-fit students, manage offers against expected acceptance, fill seats, and distribute aid strategically.
- Academic and educator workflows should support instructional quality, progress measurement, lesson planning, pedagogy, grading, and student communications.
- Finance and operations should support `AR/AP`, cashiering, giving, physical plant, and asset management.
- Advising should work virtually or in person, support `SMS`, keep transcripts of sessions, assist advisors directly, and offer self-service paths to students when desired.
- `Admissions` is the first distinct workspace in the scaffold, with a pipeline, yield signals, offer levers, and applicant-focused questions instead of only generic module placeholders.
- `Finances` is now a distinct workspace too, centered on balances, aid, payment rails, queues, and finance-office operations rather than a generic module shell.
- `Academics` is now a distinct workspace too, centered on degree planning, advising, schedule fit, educator support, and AI/self-service guidance.
- A complete institutional management system likely spans roughly thirty modules across student lifecycle, academic delivery, campus life, and institutional operations.
- Integration of bespoke applications is critical, including areas like campus safety, dorm management, cafeteria plans, parking, student health, library, and student ID.
- The system must support worldwide use, including multi-language experiences, localization, time zones, regional calendars, and locale-specific formatting.
- Global readiness must extend to conversational AI, scheduling, notifications, payments, and compliance-aware institutional workflows.
- Student systems must support protected-data requirements including `FERPA`, `HIPAA`, and `DPR`/privacy-regime handling.
- Compliance features should include role-based access, consent and disclosure management, retention controls, auditability, and protected-record segregation.

## Run locally

```bash
npm install
npm run dev
```

Then use the `Session scenario` control in the left rail to change the active user persona, and the `Theme` control in the header to swap color schemes.

## Build

```bash
npm run build
```
