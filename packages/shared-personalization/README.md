# Shared Personalization

The design-token contract, accessibility floor, and personalization
capabilities that every HigherEd surface inherits.

## Why this file is checked, not just written

This package used to declare an aspirational token vocabulary — `color.primary`,
`spacing.compact`, `typography.heading`, `motion.fast` — that matched nothing in
any implementation, while student-portal's `portal-branding.json` named it as
its `sharedConfigPackage`. Nothing imported it. The declaration was decorative,
so it drifted from reality without anyone noticing.

It now describes the contract the surfaces actually implement, and
`src/contract.test.js` asserts the two agree. This file is either true or the
build fails.

## What it declares

| Export | Contract |
| --- | --- |
| `THEME_TOKENS` | The 44 tokens every theme must define. A theme is a complete set. |
| `SCALE_TOKENS` | Theme-independent scales: size, leading, weight, space, radius, motion, typography. |
| `TOKEN_NAMESPACES` | What each prefix means. `--size-*` is type size; `--text-*` is ink colour. |
| `ACCESSIBILITY_DEFAULTS` | The floor: 4.5:1 contrast, 1.1 surface separation, 44px touch target. |
| `PERSONALIZATION_CAPABILITIES` | What a surface may let a user override, and how. |
| `auditThemeTokens(declared)` | Diff a surface's tokens against the contract. |

## What the tests enforce

- Every theme in `shared-personalization/src/tokens.css` defines **exactly** the
  contract — no missing token, no extra one.
- Every theme defines the **same** set as every other, so switching themes
  cannot leave a value unset.
- Every declared scale token exists in the implementation.
- `--size-*` and `--text-*` stay separate namespaces. They shared the `--text-`
  prefix once, which made `--text-sm` (a size) and `--text-muted` (a colour)
  read as related.
- Every text/surface, muted/surface, accent/surface, `*-text`/`*-soft` and
  on-status/status pair in all five themes clears `minContrastRatio`, and every
  card surface clears `minSurfaceSeparation` against the page ground.
- The touch-target floor is honoured by the shared `--tap-min` token.

```
npm --workspace @highered/shared-personalization test
```

## Language and display preferences

`readPreferences({ storage, institution, browser })` returns one frozen object:
`language`, `locale`, `timeZone`, `dir`, `theme`, `textSize`, `reducedMotion`.
Valid saved choices win over institution defaults, then browser settings, then
English (`en-US`), UTC, daylight, normal size (`1`) and full motion. Missing locale
follows the highest-priority language choice. Direction follows that language
unless explicitly selected at the same or higher priority. Browser defaults use
`navigator.language`, the Intl time zone and the reduced-motion media query.
BCP 47 tags and IANA time zones are validated/canonicalized. Text sizes are 1,
1.25, 1.5 or 2. English and Spanish are the initial message catalogs; other valid
locales can format data and catalogs fall back to source English when unavailable.

`storePreferences(patch, options)` rejects invalid/unknown fields atomically and
returns `{ ok, persisted, preferences }`. Storage denial returns usable session
preferences with `persisted: false`. Only explicit choices are saved under
`highered-preferences-v1`; defaults are never accidentally frozen as overrides.
The registered preference key survives demo resets and is cleared by
`resetPreferences`. Reading is side-effect free. The first save preserves a
legacy global theme; both theme APIs mirror the legacy key so existing surfaces
continue to agree, including switching back to daylight. A bounded internal legacyTheme mirror marker detects later direct writes/removals by older portal code without mutating storage during reads.

`applyPreferences(preferences, documentRoot)` sets validated `lang`, `dir`, theme,
text-size and motion attributes. Shared tokens apply bounded text scaling and
reduced motion. It introduces no identity, network request, secret or domain data.
