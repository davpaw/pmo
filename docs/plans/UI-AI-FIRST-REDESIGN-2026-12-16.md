# UI step back: answers and asks, a left rail, and themes you can shape

Recorded 2026-12-16 from owner direction while clicking through the running apps. This is the requirements source for the steps listed at the end. It builds on `docs/plans/DEMO-SHELL-ADOPTION-2026-12-12.md` (the demo is the desktop design target) and replaces its details where they differ.

## What the owner said

1. Not happy with the default themes. `/demo#student/registration` on the prototype server (port 5170) looks better.
2. Not happy with the screen design. `/demo#floor` is closer to what is wanted. There is far too much text. The UI should provide answers and asks.
3. The AI ask must be more prominent. A person asks "What can I do?" and the AI answers with pills of options that fit their role.
4. The left menu bar is the default on desktop. The header shows branding and nothing else.
5. In prototype or demo mode the session scenario drop-down appears in the left menu only.
6. More theme customization, and a "Get lucky" option that generates a random theme.
7. Keep the box rendering used for proposed surfaces: a box appears when it is relevant, pills show the common options.
8. In UAT mode, show the ID of each container at the bottom right, to use as a reference.
9. Prose goes to the page AI: the page shows titles, labels, values, pills and buttons; explanations are given by an AI answer when asked (page level and per box).
10. The institution card and the person card stay at the top of the left rail. Personal choices (theme, language, direction, text size, motion) live under a Preferences item in the left navigation.
11. Long forms, such as student Housing preferences, are wizard-driven: one question at a time, progress, a review step and finish later.

## Design rules that follow

- **Answers and asks first.** A screen is an ask box, a few pills, and the boxes that matter right now. Prose is the exception. Every screen has a text budget (see the audit step); anything over it becomes a pill, a value, a label or an answer the AI gives when asked.
- **Pills are common options, boxes are relevant things.** A pill sends a known ask. A box (answer, or change that needs approval) appears only when it applies to this person now, with its own example-ask pills and one primary action.
- **Role-specific options.** What the ask "What can I do?" returns is declared by each module (its asks), filtered by the person's role, grants and reads. A pill the person may not use is not shown.
- **The AI explains and suggests, the person decides** (G-037). Pills and boxes add no authority and no new screen.
- **Left rail on desktop.** The rail holds the brand, the person, navigation, the session scenario (prototype or demo mode only), theme and display choices. The header holds the brand only. Phones keep the mobile shell from 8.2.8 (header, hamburger, AI section, cards).
- **Themes are data.** A theme is a set of tokens (accent, background, panel, text, radius, density, type scale, contrast). Presets are shipped; a person can edit any token, save the result, and reset. "Get lucky" picks a random theme from the same tokens but never produces a theme that fails the contrast rules (text 4.5 to 1, large text and controls 3 to 1) and can always be undone.
- **UAT mode shows container IDs.** Each container (rail, ask box, each box, each pill group) carries a stable ID. In UAT mode the ID shows at the bottom right of the container and copies on click, extending the screen code badge from 8.2.3.
- **Everything stays G-036 compliant:** en-US and es-US, locale formatters, logical CSS, tokens only, 44px targets, 200% text, rtl, no overflow at 320px.

## Assumptions (change them in review)

- The design target is the shared kernel shell, so every role gets it. The prototype's `/demo` pages are the visual reference and stay frozen (`packages/ui-prototype` is not changed).
- "Prototype or demo mode" and "UAT mode" are the runtime modes the kernel already has (`demo`, `design`, `debug`, `uat`).
- Themes are saved per person in the existing preferences store, not on the server.
- Step 8.2.14 (menu widths) is narrowed: on desktop the display and scenario choices move into the rail, so only the phone menu width is still needed. Step 8.2.13 is unchanged and can run after the rail step.

## Prototype first (G-039)

Owner rule, 2026-12-16: for every pull request that asks for a UI change, create a prototype and show it for approval before continuing. This redesign is the first use. Step 8.2.15 builds one clickable prototype in the prototype package (fixture data only) and the owner approves it; steps 8.2.16 to 8.2.23 do not start until the approval is recorded in the 8.2.15 notes, and each one must match the approved prototype. Step 6.1.91 makes the PMO enforce the rule (AGENTS.md text, `pmo brief` wording, and a `uiApproval` record checked by `pmo check --for-pr`).

## Order

Prototype and approval first. Then rail and header, the scenario in the rail, and the ask and boxes. Themes run in parallel. The text audit and the UAT container IDs start once the rail and ask exist.

| Step | Title | Depends on |
| --- | --- | --- |
| 6.1.91 | Require an approved prototype before any UI change is built (G-039) | none |
| 8.2.15 | Prototype the AI-first shell for approval | 8.2.9 |
| 8.2.16 | Left rail is the only desktop navigation and the header shows branding only | 8.2.15 |
| 8.2.17 | Session scenario selector in the left rail, prototype and demo mode only | 8.2.16 |
| 8.2.18 | Theme editor and preset gallery in the rail | 8.2.16 |
| 8.2.19 | "Get lucky" random theme with a contrast guard | 8.2.18 |
| 8.2.20 | Ask-first home: "What can I do?" answers with role-specific pills | 8.2.16 |
| 8.2.21 | Answer and change boxes that appear when relevant, with example-ask pills | 8.2.20 |
| 8.2.22 | Show each container's ID at the bottom right in UAT mode | 8.2.3, 8.2.16 |
| 8.2.23 | Text diet: audit every role's screens against a text budget and plan the cuts | 8.2.20 |
| 8.2.24 | Shared wizard pattern | 8.2.15 |
| 8.2.25 | Student Housing preferences as a wizard | 8.2.24 |
| 8.2.26 | Find the long forms and plan their wizard conversions | 8.2.24 |

Steps 8.2.13 (move hand-written buttons and pills to the shared components) and 8.2.14 (menu widths) are not part of this list. 8.2.14 is mostly overtaken, because on desktop the display and scenario choices move into the rail; only the phone menu width is still needed. They stay on hold until the prototype is approved.
