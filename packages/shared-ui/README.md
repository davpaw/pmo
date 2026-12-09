# Shared UI

DOM-safety and render primitives shared by every HigherEd web surface.

Every surface in this repo builds its DOM from template literals assigned to
`innerHTML`. That is fine, but it means any value originating outside the code —
a form field, an uploaded file's name, a parsed CSV cell, anything read back
from `localStorage` — is markup until it is escaped.

Two of the three surfaces had a stored XSS before this package existed:

- **campus-life** escaped its form *inputs* but not the rendered message cards,
  which is backwards. A payload in a message title executed on every load, for
  every viewer. Five fields were exploitable.
- **file-ingestion-manager** escaped nothing, while parsing uploaded files. An
  uploaded file named `<img src=x onerror=…>.csv` executed, and so did content
  from a CSV cell. Five fields were exploitable, one of them by breaking out of
  an attribute.

## Use `html`` `, not manual escaping

```js
import { html, toHtml } from '@highered/shared-ui'

element.innerHTML = toHtml(html`<td>${record.fileName}</td>`)
```

Values are escaped unless explicitly marked trusted. Nested templates compose
without double-escaping, arrays flatten so a list needs no `.join('')`, and
`null` / `undefined` / `false` render as nothing:

```js
html`<tbody>${rows.map((row) => html`<tr><td>${row.name}</td></tr>`)}</tbody>`
html`${record.duplicate && html`<span class="flag">duplicate</span>`}`
```

`toHtml` throws on a bare string, so an untagged template cannot be assigned by
accident. For markup you built yourself, opt out explicitly with `raw()` — never
for a value that came from a file, a form, or storage.

## API

| Export | Purpose |
| --- | --- |
| `html` | Auto-escaping tagged template. Returns trusted markup, not a string. |
| `toHtml(value)` | Unwrap an `html` result for `innerHTML`. Throws on a bare string. |
| `raw(value)` | Mark a string you built as trusted markup. |
| `isRaw(value)` | Whether a value is trusted markup. |
| `escapeHtml(value)` | Escape for content *or* attribute position (quotes included). |
| `escapeUrl(value)` | Escape a URL and reject script-bearing schemes. |
| `escapeRecord(record)` | Escape every field of an object one level deep. |
| `lookupInput({...})` | Lookup/type-ahead input (`datalist`) with optional AI-assist trigger (`ask-preset`). |

## Lookup Direction (Design Standard)

When a field is used to look up, filter or select data (for example majors,
territory, last name, selected fields), do not use a bare text box as the only
interaction. Use guided entry by default:

- dropdown, type-ahead suggestions, or both
- a useful default or starter suggestion when one is known
- optional AI-assisted value suggestions through `data-action="ask-preset"`

This aligns module forms with docs/DEMO-DESIGN-REFERENCE.md and keeps data-entry
flows consistent across surfaces.

## Tests

`src/escape.test.js` covers the primitives. `src/render-safety.test.js` is a
cross-package contract: it holds every web surface to one of two sanctioned
strategies (`html`` ` , or exhaustive per-value escaping), checks that no
untagged markup template survives in a converted app, and asserts that
file ingestion bounds an upload *before* decompressing it.

```
npm --workspace @highered/shared-ui test
```

## Locale formats and whole messages

`createFormatters(preferences)` accepts the shared preferences object's locale and
timeZone. Its date, time, dateTime, number, currency, list, relativeTime and
personName methods return escaped `html` fragments: compose them inside `html`
and render with `toHtml`, without `raw()` or double escaping. Invalid values
throw; invalid locale/zone preferences fall back to en-US/UTC. ISO calendar-date
strings retain their day; instants use the user's time zone. Name formatting
honors displayName first. Structured givenName/familyName uses a small documented
common-order convention derived from Intl.Locale (family first for zh/ja/ko/hu),
with an explicit order override; it is not a universal cultural name parser.

`createMessages(catalogs, preferences, { sourceLanguage: 'en-US' }).message(id, values)`
returns the same safely composable fragment. Catalogs are code-owned objects
keyed by BCP47 language and message id. A missing translation falls back to the
whole source message. The bounded ICU-style subset supports `{name}`, cardinal
`{count, plural, one {...} other {...}}`, exact `=n` branches, selectordinal,
nested plurals and `#`. Source-message plural rules follow the source language;
number digits follow the user's formatting locale. Apostrophes are literal;
offset, select, rich text and executable formatter functions are unsupported.
Values must be scalar; HTML in values or catalogs is escaped, never executed.
Messages are limited to 20,000 source characters, eight nesting levels and
100,000 output characters. Unknown ids render as escaped ids. Invalid syntax or
missing values fail explicitly. There are no remote catalog URLs, new keys or
runtime dependencies. Surfaces adopt the helpers in their own scoped steps.

The existing `themeMenu` also accepts a translated `themeLabel` (default “Theme”), alongside its existing disclosure `label`; both are escaped. Callers own their catalogs and option labels.
