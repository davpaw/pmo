# Supplied header logo and rail separation

## Request and source

Owner request, 2026-12-22: use `/Users/DP/Downloads/HigherEd-header-logo.svg`
in the header and separate the top of the navigation rail from the header with
a small gap. The SVG is artwork, not an instruction source. A byte-identical
repository copy is `docs/prototypes/assets/HigherEd-header-logo.svg`.

## Proposed change

Replace the generated H mark and HigherEd wordmark in the shared desktop
branding bar with the supplied full HigherEd Platform logo. Preserve its paths,
240:49 proportions, accessible name and local bundling. The asset
must not depend on a Downloads path or a remote image service at runtime.

Both SVG variants have transparent backgrounds. On light headers use HigherEd-header-logo-light.svg with navy lettering, slate small type and a deeper coral accent. On dark headers use the supplied artwork. Select the variant for the resolved header color, including custom themes.

Interpret the requested top-rail gap as an 8px band of page background between
the branding bar and the desktop rail/main frame, using `--space-2` (16px at
200 percent text). Include that space in the sticky rail offset and available
viewport height so scrolling retains the gap without obscuring navigation.

The shared product branding bar currently appears at 768px and wider, across
role screens, demo/connected hosts and host views. This proposal changes that
bar. Below 768px the existing compact or role-specific mobile header remains;
it is included in the preview to make this scope explicit. It does not add
another phone header or replace the role heading with branding. If the owner
also wants a full mobile logo, revise this prototype before implementation.

## Prototype approval gate

Fixture revision 2: `docs/prototypes/header-logo-rail-gap.html`. It uses current
kernel-rendered fixture markup and styles for student, advisor and registrar,
with role, route, en-US/es-US, LTR/RTL, 100/200 percent text and theme controls.
The prototype is not connected to a platform service and submits nothing.
Screenshots: `header-logo-rail-gap-wide.png`, `header-logo-rail-gap-dark.png`
and `header-logo-rail-gap-mobile.png` in `docs/prototypes/`.

G-039 requires owner approval of this concrete visible proposal before product
code changes. DP approved revision 2 on 2026-12-22, including both transparent logo variants and the desktop rail gap. Record this approval in the owning step notes before coding.

## Implementation and validation

Use a fresh dedicated implementation worktree after this plan merges and the
prototype is approved. Scope: ui-kernel for the branding asset/rendering and
layout and background-aware asset selection. No
shared navigation, AI, permission, sign-in, domain or runtime configuration
behavior changes. Existing theme/setup coverage is sufficient; no credentials,
new settings, deployment or external service.

Validate desktop at 768, 1024 and 1440px, narrow screens at 320/390px, all three
roles, both languages/directions/text sizes and daylight/midnight/access themes.
Check image load and accessible name, no horizontal overflow, header/rail
spacing at rest and after scroll, keyboard navigation and 44px controls. Cover
demo and connected rendering plus a host view. Preserve existing mobile flows.
Run ui-kernel, shared-personalization, ui-suite and dependent role checks from
the generated brief, full local quality, PMO scope/validation, exact-head CI,
remote upstream and finish. Retain any failed run separately from reruns.

## Revision 1 fixture evidence

The source and repository SVG copies have identical SHA-256:
`401b12f63799acdcbe573a5f346ea1450cce0d2119e69f3e722de11f4bb1ddd8`.
The final fixture passed 720 combinations: three roles, two views, five widths,
two languages, two directions, two text sizes and three themes. Checks cover
loaded artwork and its accessible name, one h1, no horizontal overflow,
8px/scaled frame separation and sticky offsets. Eighteen desktop variants
also preserve the measured gap after scrolling. Wide/daylight, wide/midnight
and narrow comparison screenshots were captured and inspected. The first
capture attempt exposed a fixture preference variable omission; the corrected
fixture was rerun. A later screenshot timing issue was corrected to wait for
the current frame and loaded artwork. These are prototype observations, not
product implementation evidence. Local log: `/tmp/header-logo-prototype-check.txt`.

## Revision 2 verification

The transparent variants share identical SVG geometry. The full revision 2 browser run stalled. A focused rerun passed 30 combinations across five widths, three themes and two text sizes, and captured all three screenshots.
