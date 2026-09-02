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

- Every theme in `student-portal/src/tokens.css` defines **exactly** the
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
