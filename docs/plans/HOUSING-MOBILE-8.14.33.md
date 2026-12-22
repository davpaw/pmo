# Housing coordinator mobile home

Requested 2026-12-21: implement 8.14.33 in its own worktree under the existing
PMO, scope, prototype approval and verification rules. The preceding 8.14.13
request was corrected before implementation; it is not part of this work.

Status: owner DP approved fixture revision 1 on 2026-12-21 before UI implementation,
including the prerequisite Home and the later three-card mobile Home. Implementation
proceeds in separate 8.14.40 and 8.14.33 worktrees; no deployment is authorized.

## Evidence and interaction decision

Canonical `housingCoordinatorModule` has one route, `housing`, which is also its
landing route. The shared kernel displays declared mobile cards on the landing
route below 768px. A read-only host probe on 2026-12-21 found the existing
`housing-rule` form with the current module; adding a card pointing to `housing`
produced the mobile shell and removed that form. Navigating to the same landing
route cannot escape the shell. The admissions 8.9.18 regression records the same
structural limitation; its prerequisite is complete.

Housing has actual phone tasks: checking availability, reading proposed roommate
matches and opening requests assigned to the housing office. Declaring no cards
would leave that request undelivered. Add a separate Home route first in 8.14.40,
with explicit Atlas scope, as 8.14.33 requires. Then build the cards in 8.14.33.
AI remains the first interaction; the existing Housing screen remains the place
for structured review and the existing governed actions. No new role shell,
permission, write operation, model configuration or student-level summary.

## 8.14.40 prerequisite — make room for cards

Add `housing-home`, label Home/Inicio, to the housing coordinator only, preserving
`housing` and its existing controls. Make Home the landing route. Before cards
are added, Home must offer an obvious Open Housing link in the existing shell;
never create an inaccessible intermediate state. Keep other ui-campus roles and
shared kernel behavior unchanged. Preserve the existing Housing screen's copy
and controls; its broader redesign/translation is outside this request.

Declare the route's existing dorms workspace ownership in
`src/contracts/module-atlas.js` and regenerate
`src/contracts/module-atlas.generated.json` with
`node scripts/build-module-atlas.mjs`. Do not hand-edit generated data or change
role eligibility. Unit/Chrome tests must prove Home and Housing are reachable,
including returning through existing navigation, and existing Housing forms are
still reachable on phones. No mobile card declaration until 8.14.33.

## 8.14.33 — three condensed cards

Use the existing shared mobile shell and its ask/context handling. Declare at
most three cards, each opening the existing `housing` route after the prerequisite
merges. Suggested questions explain or read; they do not decide, dispatch a crew,
assign a bed, change a rule or send an announcement.

| Card | Existing resource | Authorized summary |
| --- | --- | --- |
| Housing availability | `campus-housing` (`highered.housing.available-rooms`) | `open` and `generalOpen` when supplied; do not derive accessible counts |
| Roommate matches | `campus-roommates` (`highered.housing.roommate-matches`) | `pairCount` and `unmatched`, with no names or pair members |
| Assigned reviews | `campus-inbox` | Awaiting-approval queue entries relevant to the housing office's existing review units; do not count unrelated/recent requests |

Home loads the same existing authorized reads quietly; no second inbox or
aggregation service. Reuse summary selectors with the corresponding screen/data
models where applicable. Demo summaries are explicitly demonstration data.
Connected missing, stale, partial, failed and not-loaded evidence must never
substitute fixture counts or claim zero. Show a translated unavailable state.
Denied, expired-session or step-up-required reads withhold their cards through
the existing kernel gates. Revalidate on identity change; keep offline and
reconciliation boundaries. Empty successful responses can show genuine zero.

Use whole en-US/es-US messages, key/placeholder parity, shared formatters and
saved preferences. Preserve the shared workspace header (currently the fixed
Housing coordinator label); this task does not modify global role labels. New
card and Home copy is translated. Use existing tokens and controls. No new
storage key or onboarding configuration.

## Prototype and approval

Fixture revision 1: `docs/prototypes/housing-mobile-8.14.33.html`. It covers the
populated, empty, unavailable and denied-read Home; the prerequisite Home with an Open Housing
link; and a limited preview of the unchanged Housing target. The workbench is
explicitly labelled prototype/fixture only and makes no network request or real
change. The existing shared role header and Housing target copy are retained.

Review at 320/390/767/1024/1440px, English/Spanish, LTR/RTL, 100%/200% text and the
three shared themes. At 768px and wider Home keeps the minimal Open Housing entry in the existing shell; the condensed card stack is mobile-only. Owner approval must be recorded in each owning step's notes
before implementation. A visible deviation needs renewed approval (G-039).

## Delivery and checks

One step per branch/worktree; merge 8.14.40 before starting 8.14.33. Merge this
plan before either implementation. Run each refreshed brief/start, package and
ui-suite tests, real Chrome (one h1, named controls, keyboard operation, no
horizontal overflow, AI before cards and navigation to Housing), root quality,
PMO scope/validation, upstream verification and exact-head finish. Commit, push
and open a PR per step. Retain initial failures and distinguish review claims
from verified main delivery. No deployment is authorized.

Fixture verification on 2026-12-21: real Chrome passed 720 combinations (six
states × five widths × two languages × two directions × two text sizes × three
themes), checking one h1, named controls, no horizontal overflow, AI before cards,
and the expected three/two/zero-card presentation. Keyboard focus and navigation
from Home to Housing and back passed. This verifies the fixture only; real-host,
authorization and implementation acceptance remains required after approval.

CI planning finding: PR #1507 exposes stale fixed host metadata counts (37/26
actual versus 35/24 expected). Requirements and preserved evidence are in
`docs/plans/HOST-METADATA-COUNT-FIXTURES.md`; separate step 6.1.109 repairs those
host fixtures before 8.14.40. No failed CI check is treated as a pass. The fixture
prototype and its approval scope are unchanged.


## Implementation evidence

Prerequisite 8.14.40 is delivered on main by #1516. The 8.14.33 implementation
uses exactly three declarations on the existing shared shell. Each opens Housing;
wide Home keeps the minimal entry. Its summaries use the existing demo models or
current authorized server fields, and the existing office review selector is
shared with the count. Missing review models are unavailable; an existing empty
queue is genuinely empty. No second inbox or synthetic connected count is added.

The common Ask input uses the kernel's existing localized default. New card and
read-navigation messages are whole English/Spanish messages, with shared number
and plural formatting. The existing Housing body, governed controls and fixed
shared role header are retained. Demo provenance follows the shared card-summary
pattern and is explicit; no names, pair members or inferred accessible counts
appear in summaries.

Before full-quality review: Campus passes 46 tests and the composed suite passes
184. The real-host Chrome journey passes 912 rendered Home/Housing surfaces,
including populated, empty, unavailable and denied evidence, both languages and
directions, two text sizes, three themes and five widths. It checks explicit
server totals, zero versus unavailable, exclusion of recent requests, no private
canaries on Home, one Home h1, AI first, named controls, no horizontal overflow
and native Enter navigation through the existing target. Full local quality,
exact pushed-head CI and main delivery remain required; no deployment is authorized.

Final boundary review: connected review states use the canonical proposal-status
contract; the existing legacy demo pending/withdrawn/closed states remain valid
only in demonstration mode. Unknown states cannot become a zero count. All ten
focused model checks pass after this refinement; final package/browser/full
quality will run on the refreshed head. The displayed unavailable message and
approved design remain the same.
