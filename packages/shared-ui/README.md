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

## Tests

`src/escape.test.js` covers the primitives. `src/render-safety.test.js` is a
cross-package contract: it holds every web surface to one of two sanctioned
strategies (`html`` ` , or exhaustive per-value escaping), checks that no
untagged markup template survives in a converted app, and asserts that
file ingestion bounds an upload *before* decompressing it.

```
npm --workspace @highered/shared-ui test
```
