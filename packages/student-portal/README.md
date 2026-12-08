# Student Portal Prototype

Runnable prototype for a student-facing portal experience.

This prototype is composed from existing HigherEd project artifacts, including shared student models and integration helpers from the main workspace.

## Included prototype surfaces

- Student identity and role context from existing `sampleUsers`
- Question-first cards from existing `studentDomainModel`
- Schedule and constraints from existing `schedulingModel`
- Funding and payment rails from existing `financeModel`
- Records/support queue context from existing workspace models
- AI handoff context and actions from existing `ai-router-client` helpers
- Expandable advanced sections for progressive disclosure
- Per-student brand controls (color, typography, motto) persisted locally
- Token-driven theming with five themes and a swatch picker
- Adaptive "what matters now" priorities based on academic phase and live student status (holds, waitlist, open tasks, aid state)
- Askable AI guidance panel with phase-specific prompts (finals/grades/library/registration and start-term schedule/location/peer/menu)
- Widget registry selector for per-student widget pin/unpin behavior (iPhone-style widget selection)
- Simplified, less-busy default layout with only high-priority widgets shown initially

## Run

From repository root:

- `npm --workspace @highered/student-portal run dev`
- `npm --workspace @highered/student-portal run build`

Or use root aliases when available:

- `npm run dev:student-portal`
- `npm run build:student-portal`

## Styling

Three stylesheets, loaded in this order by `src/main.js`:

| File | Owns |
| --- | --- |
| `src/tokens.css` | Every colour, type step, space step, radius and elevation. The five theme blocks. |
| `src/style.css` | Components. References tokens only — never a literal colour. |
| `src/responsive.css` | Breakpoints, tap targets, a11y, motion, print. |

### Rules

1. **No literal colours in `style.css`.** If you need a value that is not a
   token, add the token to `tokens.css` first — in *every* theme. A test
   (`components never hardcode a colour`) fails the build otherwise.
2. **One responsive strategy: mobile-first, `min-width` only.** Components
   carry their small-screen layout as the base; `responsive.css` only widens.
   Breakpoints are 640 / 1024 / 1280.
3. **Three radius steps** (`--radius-sm|md|lg` plus `--radius-pill`) and
   **three elevation steps** (`--shadow-1|2|3`). Nothing else.
4. **All spacing is a `--space-*` token.** The scale is 4px-based with explicit
   half-steps (2/4/6/8/10/12/16/20/24/32/40) because this UI is genuinely
   dense — before normalisation it used 52 distinct spacing values, 80% of them
   between 2px and 14px.
5. **`--size-*` is type size; `--text-*` is ink colour.** These used to share
   the `--text-` prefix, which made `--text-sm` and `--text-muted` look
   related.
6. **Cards compose from the shared primitive** at the top of `style.css`.
   A card variant should only declare what makes it different — padding,
   layout, its accent colour — never background/border/radius/shadow.

Tests enforce 1, 4 and 5, plus the theme contract and the module graph below —
`npm --workspace @highered/student-portal test`.

### Adding a theme

Two edits, and the tests will tell you if you missed one:

1. Append an entry to `THEME_REGISTRY` in `src/constants.js` — `id`, `label`,
   `mode` (`light`/`dark`), `description`, and a 3-colour `swatch`
   (page ground, card surface, accent) for the picker preview.
2. Copy any `:root[data-theme='…']` block in `src/tokens.css`, rename it to the
   new id, and set the values.

Themes are pure CSS: selecting one only swaps the `data-theme` attribute on
`<html>`. No JavaScript writes theme colours, so nothing can fight the
stylesheet.

Every colour pair in the shipped themes clears WCAG AA (the lowest pair across
all five is 4.92:1). Keep it that way — the generator and validator used to
build them check text/surface, muted/surface, accent/surface, on-accent/accent,
each `*-text`/`*-soft` pair, and the seven categorical channel colours.

### Widget identity colours

A widget's accent comes from `getWidgetRegistryProfile()` in `main.js` and must
be one of `var(--channel-1…7)`, so it adapts per theme. `--channel-4` is the
red one and is reserved — use it for alarm, not for a feature's identity.

## Modules

`index.html` loads `src/main.js`, which is still the monolith. Shared code has
been pulled out of it in the two places where duplication was actively costing
something:

| Module | Owns | Imported by |
| --- | --- | --- |
| `constants.js` | Registries, storage keys, phase config | `main.js`, `widget-loader.js`, `utils.js` |
| `utils.js` | Pure helpers (no app state) | `main.js` |

Nothing may redeclare what these export — a test fails otherwise. `main.js` used
to carry its own copy of every registry and 11 pure helpers, and two of those
copies had already drifted apart, so a fix applied to one had no effect on the
running app.

`main.modular.js`, `state.js` and `branding.js` were deleted: they formed a
closed import cycle that only referenced each other, duplicating 40 of
`main.js`'s functions with incompatible signatures. They are in git history if
that architecture is ever picked back up. A test now asserts every module is
reachable from `main.js` or a test file, so an unreachable branch cannot
silently accumulate again.

`application-status.js` is reachable only from tests — it is complete and not
duplicated anywhere, just not wired into the UI yet.

## Notes

- This is a standalone UI prototype intended for rapid iteration.
- The UI composes existing models from the repository rather than introducing a separate parallel data model.
