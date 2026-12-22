# Scheduler steps 8.25.8–8.25.13

Status: revision 1 was approved on 2026-12-20; 8.25.8, 8.25.9, 8.25.10 and 8.25.11 are delivered. Owner DP approved route-aware Home fixture revision 2 on 2026-12-21. Home prerequisite 8.25.14 is in delivery; 8.25.12 awaits its merged prerequisites, and 8.25.13 still waits for 8.23.16.
Requested by the owner on 2026-12-20. This is the planning-first implementation
source for the existing steps, not authorization to bypass their prerequisites.
Prototype: `docs/prototypes/scheduler-8.25.8-13.html`, revision 1.
Delivered changes remain owned by their individual PMO steps. Prototype approval is recorded in the owning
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

Wait for 8.14.33 and new route prerequisite 8.25.14. Use the existing shared mobile shell, with the AI section first
and at most three initial cards: Decisions, Scenario and Scenario gate. Cards
open existing route ids only; use the same authorized models/reads as those
screens. Summaries show missing/stale evidence and label demo data. Suggested
questions explain or draft; they never submit a scenario or change a gate.
Do not create a new role shell, route or permission inside 8.25.12. The separate
8.25.14 prerequisite owns the necessary Atlas-declared Home route.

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


## 8.25.14 — preserve Scenario before declaring mobile cards

Read-only inspection after Housing implementation found the same landing-route
constraint in the scheduler: `schedulerModule` lands on `scenario`, and the
kernel renders declared mobile cards in place of the landing body below 768px.
A Scenario card on that landing would navigate back to itself instead of opening
the structured controls. Per 8.25.12's existing stop condition, add the route in
this separate prerequisite with explicit Atlas-contract scope first.

Fixture revision 2: `docs/prototypes/scheduler-home-8.25.14.html`. It adds a
separate Home/Inicio navigation destination, a minimal Open Scenario entry at
wide widths and before cards, and working later card-to-existing-target links.
It includes populated/empty/unavailable/denied phone states and preference
controls. The existing Scheduler role header and existing target route labels
remain English until their own translation steps. Target panels illustrate
navigation only; revision 1 still governs the unchanged Scenario, Decisions,
Scenario gate and standalone registrar bodies. No target redesign is proposed.
The prototype uses fixture data and does not send or change anything.

Revision 1 approval remains valid for its original scope. Owner DP explicitly approved revision 2 on 2026-12-21 in response to the
prototype review question. This covers the new navigation, minimal wide and
intermediate Home entry, later card-to-target navigation and the fixture
preference/state matrix. The approval was recorded and committed in 8.25.14
notes before UI code; record it in 8.25.12 notes before that implementation.
Revision 1 continues to govern the unchanged target bodies.

8.25.14 adds `scheduler-home` only for scheduler, with Home/Inicio whole messages,
existing shared assistant first and an Open Scenario/Abrir Scenario entry. Keep
Scenario, Decisions and Scenario gate reachable with their existing controls,
grants, reads and intents; standalone registrar landing remains unchanged.
Home quietly loads the existing summaries' authorized reads without changing
resource discovery priority. No mobile declaration until 8.25.12. The Atlas
map adds Home under existing schedule-optimizer ownership and its registry is
regenerated by the existing script; eligibility and authority stay the same.
Reuse existing setup: no new key, URL, endpoint, location, service or deployment.

Implement 8.25.14 and 8.25.12 in separate worktrees after their respective gates.
Exercise real demo and connected hosts at 320/390/767/1024/1440px, en/es,
LTR/RTL, 100/200 percent text and saved themes; prove one h1, AI first, named
controls, native keyboard Home/target navigation and no document overflow.
Retain existing governed target regressions, run dependent suite/Atlas and full
quality, and use PMO/upstream/exact-head finish before reporting delivery.

Revision 2 fixture validation: isolated headless Chrome passes 960 combinations
(eight fixture states, five widths, two languages/directions/text sizes and three
themes) for one h1, named controls, AI first, expected card counts and no overflow.
Native Enter opens all three targets and returns Home. Mobile and wide screenshots
are `docs/prototypes/scheduler-home-8.25.14.png` and
`docs/prototypes/scheduler-home-8.25.14-wide.png`. These are fixture results only;
real-host implementation tests and owner approval remain required.


## 8.25.14 implementation evidence

Home adds only a local `scheduler-home` entry for the scheduler, under existing
schedule-optimizer Atlas ownership. It opens Scenario and retains all three
structured targets. The standalone registrar is unchanged; there are no cards
until 8.25.12. Existing resource map order remains Scenario, Decisions, gate,
then Home so generic review discovery still reaches the existing target.
Home quietly loads the five existing GET resources, including the own-proposal
read used by the existing Scenario assistant. It shows no returned record values.
The common Ask input reuses the kernel's existing translated controls; the
fixture's query is an example, with no new per-role input capability.

New Home copy is whole en/es messages, with current target labels resolved by
the existing kernel label helper so later route translation stays consistent.
The Atlas registry is generated by `scripts/build-module-atlas.mjs`.
Home/authority/locale/privacy and existing scenario/gate/client model checks pass
59 tests, and the existing Atlas model checks pass 5. The old target-specific
fixtures now explicitly navigate to Scenario, retaining all policy, malformed
read, confirmation and ledger assertions. Initial old-landing failures are
retained in diagnostic logs; no product behavior was changed to satisfy them.
Isolated real-host Chrome now passes 960 Home/Scenario/Decisions/gate surfaces
across both hosts and all stated preferences/widths with complete populated
scenario evidence, plus native Enter target/return navigation. All four Home
checks pass with the complete fixture. Required package/dependent/full local
quality and exact-head CI gates will run on the refreshed main base before
delivery. No deployment.
