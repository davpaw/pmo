# Demo design reference

The root app at `/demo` (`demo.html`, source in `src/`) is the design reference for the `ui-*` modules. The owner judges its type, buttons, alignment, menu placement and content to be good and wants the modules to follow them. This page records what the demo does so a step can cite it. It describes the code as it is on 2026-12-08; where the stylesheet and this page disagree, the stylesheet wins and this page should be corrected.

The demo is frozen and reads fixtures only. It is a reference for look and structure, not a source to import. Anything a module reuses moves into `shared-ui` or `shared-personalization` first (see "How a module uses this").

## Foundations (already shared)

| Area | In the demo | Where it lives |
| --- | --- | --- |
| Typeface | `Inter, 'Segoe UI', sans-serif` | `shared-personalization/src/tokens.css` |
| Type scale | 1.20 ratio, 15px base: 12, 13, 15, 17, 20, 24, 30, 36px | `--size-2xs` to `--size-3xl` |
| Weights | 400, 500, 600, 700 | `--weight-*` |
| Spacing | 4px base with half steps (2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40) | `--space-*` |
| Radius | 6 (inputs, chips), 10 (cards, buttons), 14 (panels), pill | `--radius-*` |
| Colour | semantic tokens only, one `:root[data-theme]` block per theme | `tokens.css` |

Components reference semantic tokens, never a literal colour. The demo's own stylesheet (`src/style.css`) still carries older literal sizes, for example panel radius 20px and padding 20px. Treat the token values above as the target, not those literals.

## Layout and placement

- **Shell:** two columns, a fixed 340px left rail and a fluid main area (`.portal-shell`). The rail has an elevated background, a 1px right border and 28/22px padding.
- **Rail order, top to bottom:** brand block, the signed-in person with role badges, session scenario (who is signed in), theme editor, then navigation grouped by domain, with sub-items indented under each module.
- **Brand block:** a 46px square mark with a 14px radius and an accent gradient, beside the institution name.
- **Demo bar:** a full-width strip above the shell for simulation: scenario picker, user picker, Reset, and one line of help. Dashed border, muted background, 0.78rem text, uppercase label at 0.68rem.
- **Main area:** an eyebrow, the page title, one "what would you like to do?" ask box with suggested questions, then the queue of items that need a decision. The active role is chosen with "Acting as" at the right of the section heading.
- **Panels:** elevated background, 1px border, generous padding, one idea each.

## Controls

- **Eyebrow label:** 11px, uppercase, 0.14em tracking, weight 700, soft text colour. Used above titles and group headings.
- **Buttons:** one secondary style (`.secondary-button`: 1px border, 12px radius, elevated background, 10/14px padding, panel colour on hover, a disabled state) used for most actions. In a decision card the action row is Approve, Adjust, Decline, Carry out; in the screenshot of 2026-12-08 Approve and Decline carry their own outlines and Adjust and Carry out render muted. That emphasis is not verified in the stylesheet, so confirm it before a step relies on it. Buttons and selects inherit the page font.
- **Status pills:** small rounded labels for state and severity (for example "Needs decision", "high"), always with text, never colour alone.
- **Decision card:** plan, reasons, policy, simulated impact, then the action row, with a required Reason field before Approve.

## Content

- Titles are plain questions or nouns a person would say ("Needs your decision", "What needs my approval?").
- Every recommendation shows why: plan, reasons, policy, simulated impact.
- Role and state are always visible: who is signed in, which role they act as, which scenario is active.
- Fixture data is labelled as such.

## How a module uses this

1. Cite this page in the step and say which sections apply.
2. Use the shared tokens and `shared-ui` components. If the demo has a pattern `shared-ui` lacks (rail layout, demo bar, decision card, status pill, eyebrow, ask box), extract it to `shared-ui` in its own step first, with tests, instead of copying the demo's CSS.
3. Keep module-specific content in the module; keep type, spacing, button, rail and header placement the same as above.
4. Do not copy the frozen demo's literals or its markup.

## Open points

- The demo shows only two theme presets today; the nine-theme set is restored by step 7.10.61.
- The "Frozen studio / not shown to buyers" banner is not part of the design and should not be copied.
