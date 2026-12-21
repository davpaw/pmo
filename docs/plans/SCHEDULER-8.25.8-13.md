# Scheduler steps 8.25.8–8.25.13

Status: owner approved fixture prototype revision 1 on 2026-12-20 in this conversation; plan merge and implementation gates remain pending.
Requested by the owner on 2026-12-20. This is the planning-first implementation
source for the existing steps, not authorization to bypass their prerequisites.
Prototype: `docs/prototypes/scheduler-8.25.8-13.html`, revision 1.
No production UI has changed. Prototype approval must be recorded in the owning
step notes before implementation (G-039). The owner explicitly replied "approved" after reviewing the five-view prototype. Approval covers scheduler Decisions (populated, empty and missing evidence), Scenario gate, connected Scenario picker, mobile home, standalone registrar review, translated labels, and responsive English/Spanish, RTL and large-text presentation.

## Isolation and delivery

Use `pmo start <id> --worktree` for each open step, with a separate directory and
one step per branch. Work serially because these steps share ui-scheduler files.
Merge prerequisites before starting dependent work. Keep other agents' worktrees
and runtime services untouched. Do not reopen completed 8.25.10; its remaining
connected-data limitations belong to 8.25.11. Each implementation needs its own
local checks, commit, pushed PR and exact-head finish gates. No deployment.

## 8.25.11 — connected evidence first

Keep registrar authority and existing approval/audit rules. Add authorized gate
and room reads and persist a server-computed scenario result summary on proposals.
Never trust client-supplied metrics for a gate decision. Keep the summary bound to
the term, assumptions, proposal revision and applicable gate; later changes must
not silently replace what was reviewed. Record source/freshness when available.
Unavailable facts remain unavailable, including building, capacity, gate editor
and change date; never infer them. Read failures and stale/partial responses must
not enable submission. Test role denial, evidence mismatch and changed revisions.

Use a searchable server room list showing code, building and capacity. Preserve
the current single-room simulation contract; do not imply connected multi-room
simulation support. Missing room metadata is explicit. Registrar proposals show
recorded unassigned share, hard violations and applicable gate beside the decision.
New shared work-unit contracts must be declared in approved scope before code;
this plan adds registry and authorization expectation paths, not new authority.
No new configuration is intended; reuse existing platform identity and connection.

## 8.25.8 — decisions

Use the existing Decisions route and inbox models. Show authorized scheduling
requests with kind, reason, due time and scenario reference only when the server
supplies those fields. Distinguish a returned scenario, conflict and room request
only from a typed source value; fixture examples are not promises of new services.
An absent due time is 'Not supplied', never a guessed deadline. Detail shows the
recorded result and registrar comment when present. Opening Scenario is navigation;
a proposed assumption change is a local draft and needs Update before use and
explicit confirmation before Send. Reject malformed/out-of-role drafts and do
not execute text from a comment. Preserve the existing shared decision controls.
Use a scheduling-specific empty state and privacy notice with no claim of a
student-plan audit event that was not emitted. Never add a second decision inbox.

## 8.25.9 — explain the gate

Use the existing Scenario gate route for visual comparison of two rules with the
current server result: unassigned share and hard violations. Explain unassigned
as a section without an assignment, and a hard constraint with a room collision
example. Show who set the gate and when only if supplied. Match Scenario's
'Send to the registrar' wording. A contextual assistant answer cites the current
numbers and blockers. An exception request is an editable draft; no gate is
changed, and no sending affordance is enabled without an existing authorized
work unit. Surface unavailable capabilities explicitly, never simulate delivery.

## 8.25.10 — retain delivered work

Already complete on main, with scenario comparison, draft assumptions, room
search in demo mode and explicit send confirmation. Do not create a competing
branch or mark it incomplete. Exercise its regressions during 8.25.11.

## 8.25.12 — mobile home

Wait for 8.14.33. Use the existing shared mobile shell, with the AI section first
and at most three initial cards: Decisions, Scenario and Scenario gate. Cards
open existing route ids only; use the same authorized models/reads as those
screens. Summaries show missing/stale evidence and label demo data. Suggested
questions explain or draft; they never submit a scenario or change a gate.
Do not create a new role shell, route or permission.

## 8.25.13 — translated route labels

Wait for 8.23.16 and the Atlas registry serialization chain. Translate every route
in scheduler and standalone registrar modules using the kernel's existing label
message support and student pattern. Replace direct route.label consumption as
needed; regenerate the registry with its script. Preserve route ids and authority.

## Shared design and verification

AI provides contextual explanation and governed drafts. Retain existing routes
for structured scenario inputs, queue review and numeric gate comparison; no new
screen is needed. Use whole en-US/es-US messages with key parity, shared locale
formatters, dictionary vocabulary and saved themes/text/motion preferences.
Escape all external data and use existing shared design tokens.

The fixture prototype covers scheduler Decisions (populated/empty/missing),
Scenario gate, connected Scenario picker, mobile cards and standalone registrar
review. Its toolbar permits Spanish, RTL and 200% text with responsive widths.
Owner approval must cover all these roles/states and the proposed route labels.
Validate implementation in real Chrome at 320/390/767/1024/1440px in both languages,
LTR/RTL and 100%/200% text; one h1, named controls, keyboard operation and no
horizontal overflow. Verify shared themes, stale reads, denied roles, missing
fields, drafts, cancel and confirmation. Run each brief's package/dependent tests,
root quality checks, PMO validation and finish; record actual results, never claim
prototype checks as implementation evidence.

Prototype verification: local Google Chrome passed 200 combinations (five views,
five widths, two languages, two directions, two text sizes) for one h1, named
controls and no horizontal overflow. This verifies the fixture artifact only;
functional, authorization and real-host implementation acceptance remains pending.
