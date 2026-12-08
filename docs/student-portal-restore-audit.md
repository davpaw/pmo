# Student portal restore audit (step 7.10.59)

`packages/student-portal` was removed by 7.10.17 (PR #705, d8c11c8, 2026-12-07) and restored by 7.10.59, which supersedes that retirement. This audit compares the portal's `FEATURES.md` with the packages that remained. It is a search of the current source, not a behavioural comparison; "present elsewhere" means a comparable capability exists, not that it is equivalent.

| Portal capability (FEATURES.md) | Elsewhere today | Status |
| --- | --- | --- |
| Lazy-loaded widgets (`widget-loader.js`, `widgets/*`) | No lazy loader found in ui-student, ui-suite, shared-ui or the root app | Restored here only |
| Widget registry / vocabulary (`constants.js`) | `ui-student/src/widget-vocabulary.js` (moved by 7.10.17) | Both kept; ui-student is the source |
| Accessibility audit (`a11y.js`, WCAG checks) | Some ARIA use in the root app; no audit module | Restored here only |
| Internationalisation, 12 locales, RTL (`i18n.js`) | `shared-ui/src/locale.js` formats and picks messages by preference; it has no RTL handling or portal catalogues | Partly present; catalogues and RTL restored here only |
| Mobile-first responsive styles (`responsive.css`) | Root app `style.css` and `landing.css` have media queries; no shared portal layer | Restored here only |
| Lifecycle status model (`lifecycle-status.js`) | Moved by 7.10.17 (see `ui-student` and root `lifecycle-render.js`) | Both kept |
| Dorm selection model (`dorm-selection.js`) | Root app mentions dorms in state and the module panel; no selection model | Restored here only |
| Application status, hero, frozen banner | No equivalent found | Restored here only |

## Decisions recorded

- Three themes stay (7.10.53); the portal's two extra themes are not re-added (assumption Q1).
- The portal is a workspace package and dev server only, not mounted in `demo:suite` (assumption Q2).
- The portal reaches app-level modules through `src/contracts/student-portal-sources.js`. Step 7.10.60 relocates them and removes that file.
- The `demo-state` test that imported the portal by path was left in its current form to avoid a package dependency cycle.

## Not verified

The portal's own `main.js` was not run in a browser, and `npm run dev:student-portal` was not exercised.
