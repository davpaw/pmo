# UI design audit against the demo reference

Written for step 8.1.11 on 2026-12-08. It compares the `ui-*` packages with `docs/DEMO-DESIGN-REFERENCE.md`, the design the owner chose from the root demo, and says which open step could carry each fix.

## How this was done, and what it cannot tell you

- A script read every non-test source file in each of the 26 `ui-*` packages and counted: hard-coded hex colours, literal font families, uses of the kernel's `.btn` class, custom chip or pill classes, and Approve or Decline markup. It also read the open steps in `plan.json`. The counts are in the table; they show where to look, not how a screen looks.
- `packages/ui-kernel/src/style.css` was read directly for the shell findings, because the modules render through the kernel shell (`ui-prototype` keeps its own copy of those styles).
- **No module was opened in a browser for this audit.** Visual details (alignment, spacing in a given screen, content wording) are not covered and need a per-module review.
- The extracted components in `packages/shared-ui/src/patterns.js` were rendered once with the real tokens in two themes and compared by eye with the demo.

## Findings that apply to every module (they come from the kernel)

| # | Finding | Demo reference | Kernel today |
| --- | --- | --- | --- |
| K1 | Layout | 340px rail beside a fluid main area, full width | `.layout` is a 200px rail inside a 1280px centred column; the student module uses a compact header with a menu and no rail |
| K2 | Button shape | Rectangular, 10px radius (`--radius-md`), secondary by default, Approve and Decline with coloured outlines | `.btn` is pill-shaped (`--radius-pill`); primary and quiet variants only |
| K3 | Eyebrow label | 12px, bold, 0.14em tracking, uppercase, muted | `.eyebrow` is 0.8rem, 0.06em tracking, normal weight |
| K4 | Status chips | Pill with words and five tones (neutral, info, ok, warn, danger) | `.chip` with ok, warn, danger and info tones (plus `.chip--consent`, a neutral button chip), at 0.78rem; `ui-suite` adds its own `atlas-chip`. Corrected by step 8.1.21: the first version of this finding said ok, warn and danger only. |
| K5 | Demo bar | Scenario and user pickers above the shell | No scenario or user picker bar found in the suite modules; they have a Reset demo link and a Demo path note |
| K6 | Ask box | Body ask box with suggested requests | The header field and a home-screen question list, shaped differently |

## Findings that are not departures

- **Typeface is consistent.** No module sets its own font family. The kernel body uses `var(--font-body)`, which is Inter in the tokens, and the only font literals are a monospace stack for code in `ui-kernel` and `ui-prototype`.
- **No hex colours.** The survey found none in any `ui-*` source file. Other colour functions (`rgb()`, named colours) were not searched.
- **The kernel's buttons and chips use tokens**, so moving them to the shared components changes shape and weight, not the theming.

## Decision and approval screens

Sixteen packages contain the words Approve or Decline in their source (a word count, not a count of screens, so some are copy and not controls). The reference implementation is the inbox and proposal card in `intent-experience` (`renderInbox`, `renderProposalCard`), which the demo shows. `decisionCard` in `shared-ui` is the extracted form: title, reference, status, summary, plan, reasons, policy and impact, a required reason, then the actions. Packages with the most approval markup are `ui-prototype` (frozen), `ui-requests` (6), `ui-scheduler` (5), `ui-applicant` (4) and `ui-governance`, `ui-money`, `ui-reports`, `ui-services` and `ui-catalog` (3 each).

## Per package

Counts are from the script. "Open steps that change its screens" lists only steps whose titles describe new or changed screens, an accessibility review or a UI review; 55 of the 74 open steps that touch a `ui-*` package are "Resolve Atlas gap" steps, which are data work and not listed.

| Package | Buttons (`.btn` uses) | Own chip classes | Approve or Decline UI | Open steps that change its screens | Recommendation |
| --- | --- | --- | --- | --- | --- |
| ui-admissions | 5 | none | none | 8.9.15 | cite the reference in the listed step; buttons and chips in a follow-up |
| ui-advisor | 0 | none | none | 7.4.5, 8.9.15, 8.21.9 | cite the reference in the listed step; buttons and chips in a follow-up |
| ui-aid | 6 | none | 1 | none | a new alignment step |
| ui-applicant | 12 | none | 4 | none | a new alignment step |
| ui-auditor | 4 | none | none | none | a new alignment step |
| ui-campus | 5 | none | 2 | none | a new alignment step |
| ui-catalog | 8 | none | 3 | 8.21.9 | cite the reference in the listed step; buttons and chips in a follow-up |
| ui-executive | 4 | none | none | none | a new alignment step |
| ui-governance | 32 | none | 3 | none | a new alignment step |
| ui-health | 0 | none | 2 | 8.17.2 | cite the reference in the listed step; buttons and chips in a follow-up |
| ui-kernel | 17 | none | none | 8.9.14, 8.9.15, 8.21.9 | needs its own step that lists it (see the shell findings) |
| ui-lifecycle | 3 | none | none | 8.9.14, 8.9.15 | cite the reference in the listed step; buttons and chips in a follow-up |
| ui-money | 11 | none | 3 | none | a new alignment step |
| ui-operations | 3 | none | none | none | a new alignment step |
| ui-policy | 0 | none | none | none | a new alignment step |
| ui-programs | 9 | none | 2 | 8.21.9 | cite the reference in the listed step; buttons and chips in a follow-up |
| ui-prototype | 56 | none | 6 | none | needs its own step that lists it (see the shell findings) |
| ui-recruiting | 11 | none | 2 | none | a new alignment step |
| ui-registrar | 5 | none | 1 | 7.4.5, 8.9.14, 8.21.9, 8.23.2 | cite the reference in the listed step; buttons and chips in a follow-up |
| ui-reports | 15 | none | 3 | none | a new alignment step |
| ui-requests | 11 | none | 6 | none | a new alignment step |
| ui-scheduler | 9 | none | 5 | 4.4.10 | cite the reference in the listed step; buttons and chips in a follow-up |
| ui-services | 12 | none | 3 | none | a new alignment step |
| ui-student | 18 | none | none | 7.4.5, 8.9.14, 8.21.9 | cite the reference in the listed step; buttons and chips in a follow-up |
| ui-suite | 4 | `atlas-chip` | none | none | needs its own step that lists it (see the shell findings) |
| ui-workflow | 26 | none | 1 | 8.74.1 | cite the reference in the listed step; buttons and chips in a follow-up |

## Synthetic population host view

Step 8.73.2 adds the institution-admin host view `#/population` to `ui-suite`. It is a synthetic-data tool, not a student or role module screen:

- It uses the shared suite header, host-view navigation, semantic tokens and kernel buttons.
- Its target cards, native role/cohort selects, threshold input and text-bearing preview/adjustment notices follow the guided-filter and status language in `docs/DEMO-DESIGN-REFERENCE.md`.
- It explicitly separates primary-role counts from overlapping cohort memberships and suppresses small protected slices below the selected threshold.
- Its 10% adjustment, reset and export controls are host-owned; no record mutation or real-person data path is added.

## What the open steps can and cannot carry

- No open step is about visual alignment. The nearest are 7.4.5 (accessibility audit of the student, advisor and registrar beta screens), 8.74.1 (UI review of `ui-workflow`) and the new-screen steps 8.9.14 and 8.9.15. New screens are the cheapest place to use the shared components, because nothing has to be migrated.
- Thirteen packages have none of those and need their own step: `ui-aid`, `ui-applicant`, `ui-auditor`, `ui-campus`, `ui-executive`, `ui-governance`, `ui-money`, `ui-operations`, `ui-policy`, `ui-recruiting`, `ui-reports`, `ui-requests` and `ui-services`.
- The shell findings K1 to K6 can only be fixed in `ui-kernel`, which is not in the scope of this step. They need one step that lists `ui-kernel`, and that step decides K1 (rail or menu) with the owner, because the student module's compact header is tested at a 320px width (`header-browser.test.js`), which suggests it was a deliberate mobile choice. I did not confirm that with the step history.

## What the follow-up steps delivered (added by step 8.1.21)

| Step | Delivered | Left open |
| --- | --- | --- |
| 8.1.12 | `.btn`, `.chip` and `.eyebrow` are aliases of the shared button, status pill and eyebrow in `patterns.css`, so K2, K3 and K4 are closed for every module | The plain `.btn` buttons in modules are aliases and were not rewritten to the `button` function |
| 8.1.13 | `ui-requests` approval screens are built from `decisionCard` | Policy outcome pills still use the kernel `chip()` helper |
| 8.1.14 to 8.1.18 | Money, aid, governance, policy, auditor, reports, executive, operations, campus, services, applicant and recruiting use `statusPill`, `eyebrow` and, where they had approval markup, `decisionCard` | Screens were checked in the default theme only; the live server cards were covered by tests |
| 8.1.19 | The `ui-governance` server policy review is a `decisionCard` | None |
| 8.1.20 | The recruiting funnel bars show | None |

Still open and owner decisions: K1 (rail width and the student compact header), K5 (a demo bar in the suite modules) and K6 (the ask box), and the wording of the frozen-studio banner (step 8.1.22).

## Recommended next steps (not added to the plan)

1. **Kernel alignment** (`ui-kernel`, `shared-ui`): move `.btn`, `.chip` and `.eyebrow` onto the shared button, status pill and eyebrow, and decide K1 and K5 with the owner. Everything else depends on it.
2. **Decision screens** (`ui-requests` first): replace the proposal card with `decisionCard`, then the other approval screens.
3. **Per-module alignment**, grouped by family, each citing `docs/DEMO-DESIGN-REFERENCE.md` and `shared-ui`'s patterns, with a browser check per module.
4. **Cite the reference** in 7.4.5, 8.74.1, 8.9.14 and 8.9.15 through a plan change.

These are recommendations only. Adding them is a plan change and needs the owner's decision.
