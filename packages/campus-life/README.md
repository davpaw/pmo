# Campus Life

A lightweight Campus Life portal for publishing and approving campus messages.

## Features

- Create custom messages for campus communications
- Support message types and sources
- AI pre-screen for appropriateness
- Portal Admin review for suspect messages
- Auto-removal when the end date expires
- Message widget feed for active campus updates
- Configurable screening thresholds and trigger terms
- Automatic expiry, including a default window when the author sets no end date

## Run

From the repository root:

- `npm --workspace @highered/campus-life run dev`
- `npm --workspace @highered/campus-life run build`

## Configuration

Screening is configuration, not literals buried in the scan function, so an
institution can tune the review bar without editing render code. See
`DEFAULT_SCREENING_CONFIG` in `src/index.js`:

| Key | Meaning |
| --- | --- |
| `riskTerms` | Any hit routes a message to Portal Admin review. |
| `highRiskTermCount` | More hits than this escalates the risk label to `high`. |
| `alwaysReview` | source/type pairs that always need review, whatever the text says. |
| `defaultVisibilityDays` | Window applied when the author leaves the end date blank. |
| `maxTitleLength` / `maxBodyLength` | Composer caps, enforced on store and shown as `maxlength`. |

Override with `resolveScreeningConfig({ ... })`; unknown keys and non-positive
numbers are rejected rather than trusted.

## Auto-service

The AI pre-screen advises, it does not authorise — a suspect message always
needs a human decision before students see it. Everything that does not need a
human is handled without asking:

- A message with no end date used to live in the feed forever. It now defaults
  to `defaultVisibilityDays` instead of sending the author back to the form.
- Expired messages leave the feed on their own; nobody files a removal request.

## Security

Message content is author-supplied and renders in a student-facing feed. Every
interpolation goes through the auto-escaping `html`` ` template from
`@highered/shared-ui`.

This was a real stored XSS: `escapeHtml` was applied to the composer inputs but
not to the rendered cards, so a payload in a title or body executed on every
load for every viewer. Five fields were exploitable (`title`, `body`, `type`,
`audience`, `aiReview.summary`), plus two more in the approval queue. A
cross-package test now fails the build if an untagged template reappears.
