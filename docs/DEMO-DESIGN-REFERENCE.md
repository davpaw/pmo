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
- **Buttons:** one secondary style (`.secondary-button`: 1px border, 12px radius, elevated background, 10/14px padding, panel colour on hover, a disabled state) for most actions. In the proposal card (`.ix-*` in `src/style.css`) Approve has a success-coloured outline, Decline a warning-coloured outline, and disabled buttons drop to half opacity. Buttons and selects inherit the page font.
- **Status pills:** small rounded labels for state and severity (for example "Needs decision", "high"), always with text, never colour alone.
- **Decision card:** plan, reasons, policy, simulated impact, then the action row, with a required Reason field before Approve.
- **Lookup/edit fields (required direction):** any field used to look up, filter or select data must offer guided entry. Do not ship a bare text box when a bounded set or common values exists.
	- Provide one of: dropdown, type-ahead suggestions, or both.
	- Provide a useful default or starter suggestion where a default can be inferred.
	- Keep free text only as a fallback, never as the only option for known vocabularies.
	- Use this for examples such as majors, territory, last name and selected fields, plus equivalent fields in every module.
	- Where available, include an AI-assist control that proposes valid values for the current screen; person review and submit remain explicit.

## Content

- Titles are plain questions or nouns a person would say ("Needs your decision", "What needs my approval?").
- Every recommendation shows why: plan, reasons, policy, simulated impact.
- Role and state are always visible: who is signed in, which role they act as, which scenario is active.
- Fixture data is labelled as such.

## Extracted components

All of these live in `packages/shared-ui` and are exported from `@highered/shared-ui`. They carry no wording of their own: the caller passes every label from its message catalogue (G-036). Slots take `html` or `raw` values, so a string passed to a slot is shown as text. Styles are in `packages/shared-ui/src/patterns.css`, which a surface imports as `@highered/shared-ui/patterns.css`; it is not loaded by the kernel yet.

| Pattern | Function | Notes |
| --- | --- | --- |
| Rail layout | `railLayout` | 340px rail, fluid main, stacks below 768px |
| Demo bar | `demoBar` | label, control slots and a note, dashed border |
| Eyebrow | `eyebrow` | 12px, bold, 0.14em tracking |
| Status pill | `statusPill` | five tones: neutral, info, ok, warn, danger; the words carry the meaning |
| Ask box | `askBox` | submits through `data-form`; suggestions use the kernel's `ask-preset` action |
| Lookup input | `lookupInput` | text input with native type-ahead suggestions (`datalist`) and optional AI-assist trigger |
| Decision card | `decisionCard` | plan, reasons, policy and impact sections, a reason field, actions through `data-decision-action` |
| Button | `button` | kinds: secondary, primary, approve, decline |

Source: `packages/shared-ui/src/patterns.js`. Tests: `patterns.test.js`, which also fails if the stylesheet uses a hex colour or a token that `tokens.css` does not define.

## Token names

The demo's own stylesheet still uses older token names (`--bg-elevated`, `--panel`, `--success`, `--warning`, `--text-soft`). The shared names are the target: `--bg-elev`, `--surface-1`, `--ok`, `--warn`, `--text-muted`. Do not copy the older names into a module.

## How a module uses this

1. Cite this page in the step and say which sections apply.
2. Use the shared tokens and the components above. If the demo has a pattern `shared-ui` still lacks, extract it to `shared-ui` in its own step first, with tests, instead of copying the demo's CSS.
3. Keep module-specific content in the module; keep type, spacing, button, rail and header placement the same as above.
4. Do not copy the frozen demo's literals or its markup.
5. For lookup/filter/select inputs, use guided entry by default (dropdown and/or type-ahead) and include AI-assist where available; document exceptions in the step if a field must remain free text.

## Open points

- Where each `ui-*` package departs from this reference, and which open step could carry the fix, is in `docs/UI-DESIGN-AUDIT-2026-12-08.md`.
- The demo shows only two theme presets today; the nine-theme set that existed before 7.10.53 is not coming back (the owner chose three).
- The "Frozen studio / not shown to buyers" banner is not part of the design and should not be copied.

## Synthetic population tool

The suite host view at `#/population` is a synthetic-only data-tool workspace for the institution administrator. It uses the seeded `@highered/synthetic-data` population manifest, not real person or institution records.

- Category counts are overlapping cohort targets. A person row may have multiple memberships, including work-study, continuing education, advanced degree and LGBTQ+/non-binary.
- The tool shows primary-role counts and category-membership targets separately. It must not present category counts as mutually exclusive unique-person totals.
- The first journey is a scenario preset, structured role/cohort filters, overlap analysis and reversible 10% adjustments. It uses bounded native controls, shared tokens and text-bearing status, not module-specific visual conventions.
- Small protected slices are suppressed below the configured threshold. Export includes only the synthetic manifest, seed and aggregate/fixture snapshot; it excludes credentials and real-person attributes.
