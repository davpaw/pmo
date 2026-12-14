# Provost demo: presenter guide

Generated from `src/provost-journeys.js` and the figures captured from a live demo server (`src/provost-pack.generated.json`). Do not edit by hand: run `npm run provost:build --workspace @highered/suite-showcase`.

## Before you start

1. Start the demo: `npm run demo:suite` (local only; it prints the suite address and the people you can sign in as).
2. Rehearse: `npm run provost:rehearse --workspace @highered/suite-showcase`. Every step should show a tick. It uses the same requests as the journeys below, so a failure here is a failure on stage, found early.
3. Sign in as each person in the browser as the journey asks (the simulated sign-in list is printed at startup). Use a separate browser profile or a private window per person if you want to keep several signed in at once.
4. To start clean at any time: stop the demo and run `npm run demo:suite -- --reset`.

The people: `exec` (Provost, role executive), `registrar` (Registrar, role registrar), `advisor` (Advisor, role advisor), `student` (Student, role student), `admin` (Institution administrator, role institution-admin).

## What is real and what is not

- Every figure comes from the platform server on the demonstration dataset. Each says whether it is observed or modeled; say so out loud.
- The suite screens may show fixture names (for example the student in the shell); the server session is the dataset record for that role.
- Proposals are real server proposals with real approval rules. Nothing is sent to another system.
- The applicants are four fixed demonstration records, one at each stage (submitted, in review, admitted with an open offer, enrolled). The server reads them; nobody here is a real person, and the steps only read, they do not move an applicant on.
- The scheduling agent that drafts the proposal is rule-based today; a model drives it after step 7.10.8. The approval rule is real.

## Journey 1: Program health and degree progress

One question, three views: how enrollment is trending, which curriculum changes are in flight, and what a student sees of their own path.

### 1.1 enrollment trend

- **Who:** sign in as `exec` (Provost).
- **Say:** Start where a provost starts: headcount by term. Each figure says whether it is observed or modeled, and how fresh the data is.
- **Show:** open `#/executive/forecast` in the suite.
- **You should see:** Headcount by term: 9 terms, 2022-fall (323, modeled) to 2026-spring (395, modeled); as of 2026-10-18. Each figure is labelled observed or modeled.
- **If it goes wrong:** If the figures do not load, check the demo is running (npm run demo:suite) and reload; the dashboard is read-only and safe to repeat.

### 1.2 curriculum changes

- **Who:** sign in as `registrar` (Registrar).
- **Say:** The registrar sees the curriculum changes in flight, who reviews each, and where each stands. Nothing changes until the committee decides.
- **Show:** ask in the suite: "Which curriculum changes are in review?".
- **You should see:** 4 curriculum changes in flight (3 in-review, 1 proposed); for example CR-100: Emergency Medicine, BS, in-review, reviewed by curriculum-committee.
- **If it goes wrong:** If the registrar view is empty, sign in again as the registrar (the sign-in list is printed when the demo starts).

### 1.3 degree progress

- **Who:** sign in as `student` (Student).
- **Say:** A student sees their own degree progress: credits earned, credits left, and the core courses still to take.
- **Show:** open `#/student/progress` in the suite.
- **You should see:** Gender, Sexuality, and Women's Studies, BA, cohort 2025: 22 credits earned, 98 left of 120; core courses 4 of 12 done.
- **If it goes wrong:** The student record is read-only. If it is missing, restart the demo with --reset to restore the demonstration data.

## Journey 2: Enrollment trend and a governed request

The provost asks for a standing report; the request is a proposal that waits for a person, and nothing is saved until that person decides.

### 2.1 enrollment trend

- **Who:** sign in as `exec` (Provost).
- **Say:** The same trend, now with a request: the provost wants it every week.
- **Show:** open `#/executive/forecast` in the suite.
- **You should see:** Headcount by term: 9 terms, 2022-fall (323, modeled) to 2026-spring (395, modeled); as of 2026-10-18. Each figure is labelled observed or modeled.
- **If it goes wrong:** If the figures do not load, reload; the dashboard is read-only and safe to repeat.

### 2.2 request subscription

- **Who:** sign in as `exec` (Provost).
- **Say:** Ask for the weekly report. This does not subscribe anyone: it creates a proposal that needs approval.
- **Show:** open `#/executive/report-subscriptions` in the suite.
- **You should see:** A proposal with status awaiting_approval; the policy outcome is require_approval (default.requires_approval).
- **If it goes wrong:** If the request is refused, check the provost signed in (not a student) and try once more; each attempt makes a new proposal.

### 2.3 see the request

- **Who:** sign in as `admin` (Institution administrator).
- **Say:** The institution administrator sees the request waiting, with what approving would do.
- **Show:** ask in the suite: "Show me what is waiting for my approval".
- **If it goes wrong:** If the administrator cannot see it, the request step did not run; start this journey again from the request.

### 2.4 approve the request

- **Who:** sign in as `admin` (Institution administrator).
- **Say:** Approve it, with a reason. The decision is recorded; the provost still has to confirm before anything runs.
- **Show:** stay on the same screen and use the action shown.
- **You should see:** The proposal's status becomes approved.
- **If it goes wrong:** If approval says the proposal changed, reopen it and approve the current version; if it says rationale is required, type a reason.

### 2.5 applicants by stage

- **Who:** sign in as `admin` (Institution administrator).
- **Say:** Application to enrolled, from the server: the admissions queue shows every applicant by stage, with no names.
- **Show:** ask in the suite: "Where are our applicants in the funnel?".
- **If it goes wrong:** If the queue is empty, the demo server is not on demonstration data; restart it with npm run demo:suite.

### 2.6 applicant file

- **Who:** sign in as `admin` (Institution administrator).
- **Say:** Open one applicant, with a stated reason: the status is admitted and the decision is an admit.
- **Show:** stay on the same screen and use the action shown.
- **If it goes wrong:** If the read asks for a reason, state one of at least a few words; the access is audited.

### 2.7 applicant offer

- **Who:** sign in as `admin` (Institution administrator).
- **Say:** The offer that followed the decision, with its deposit and deadline.
- **Show:** stay on the same screen and use the action shown.
- **If it goes wrong:** The offer is read-only; repeat the read.

### 2.8 applicant enrolled

- **Who:** sign in as `admin` (Institution administrator).
- **Say:** Enrolled: the offer is accepted, the deposit is recorded and the onboarding tasks are done.
- **Show:** stay on the same screen and use the action shown.
- **If it goes wrong:** The record is read-only; repeat the read.

## Journey 3: Schedule capacity, a proposal and an approver

See capacity now, test it under pressure, and put a plan in front of the person who must approve it, who cannot be the person who drafted it.

### 3.1 capacity now

- **Who:** sign in as `registrar` (Registrar).
- **Say:** Where the fall schedule stands today: sections, conflicts and how full the seats are.
- **Show:** open `#/registrar/scenario-gate` in the suite.
- **You should see:** 2026-fall: 723 sections, 723 assigned, 0 hard conflicts, seats 68.2% full (observed).
- **If it goes wrong:** If the scenario is empty, restart the demo with --reset; the baseline is computed from the demonstration schedule.

### 3.2 capacity under pressure

- **Who:** sign in as `registrar` (Registrar).
- **Say:** Now ask what happens if demand is 120 percent. This is a model, and it says so.
- **Show:** open `#/registrar/scenario-gate` in the suite.
- **You should see:** At 120% demand (modeled): seats 80% full, 115 sections over capacity, 1,067 seats short.
- **If it goes wrong:** The simulation never changes the schedule; repeat it freely.

### 3.3 propose the plan

- **Who:** sign in as `advisor` (Advisor).
- **Say:** The scheduling agent drafts a plan for that demand and sends it for approval. It cannot approve its own work.
- **Show:** ask in the suite: "Plan the fall schedule for 120 percent demand".
- **You should see:** A proposal with status awaiting_approval; the required approver is the registrar.
- **If it goes wrong:** If the plan is refused, check the person signed in; each attempt makes a new proposal.

### 3.4 self approval refused

- **Who:** sign in as `advisor` (Advisor).
- **Say:** Try to approve it as the same person: the platform refuses. Separation of duties is enforced by the server, not by the screen.
- **Show:** stay on the same screen and use the action shown.
- **You should see:** The server answers 403 NOT_AN_APPROVER.
- **If it goes wrong:** This step is meant to be refused. If it is approved instead, stop the demo and report it: that would be a defect.

### 3.5 registrar reads plan

- **Who:** sign in as `registrar` (Registrar).
- **Say:** The registrar opens the plan and sees exactly what is being asked.
- **Show:** open `#/registrar/scenario-gate` in the suite.
- **If it goes wrong:** If the plan is not found, run the propose step again.

### 3.6 registrar approves

- **Who:** sign in as `registrar` (Registrar).
- **Say:** The registrar approves with a reason. The decision is recorded against their name.
- **Show:** stay on the same screen and use the action shown.
- **You should see:** The proposal's status becomes approved.
- **If it goes wrong:** If approval says the plan changed, reopen it and approve the current version.

