# Workflow PR #518 merge readiness — December 4, 2026

PR: https://github.com/davpaw/HigherEd/pull/518 . Inspected head: `371d91ad63d03c1900ff7e70ff917ba042dc4186`. Main baseline: `dc5fb62821bfd9a176e6132eb4cec84ac43caed6`.

The requested merge is blocked. No implementation or other worktree's uncommitted files were changed by this inspection.

| Finding | Evidence | Corrective owner |
| --- | --- | --- |
| Required quality fails because ui-workflow has no UI development epic | https://github.com/davpaw/HigherEd/actions/runs/47273495528/job/144841542731 ; assertion: `package ui-workflow has no UI development epic` | 6.1.65, then a reviewed UI-epic plan change and the already approved Atlas scope in 5.2.24 |
| Main declares unfinished prerequisite 6.1.65 | `npm run pmo -- brief 5.2.24` refuses readiness with `waiting on 6.1.65 (roadmap)` | 6.1.65 |
| Approved first acceptance criterion is not delivered | `packages/ui-workflow/src/api.js` in #518 exports WORKFLOW_API_GAPS for draft, edit, simulate, submit and activate; `workflowApi.allows` always returns false. The PR explicitly marks API-backed authoring/review only partly met. | Scope decision 5.2.30, then implementation or reviewed scope split |
| Dependency implementation is not yet delivered | Upstream davpaw/pmo #42 is an open plan PR; #43 targets that plan branch and is open. Their current checks pass. HigherEd's 6.1.65 worktree contains uncommitted implementation and has no delivery PR. | Preserve existing work; complete upstream ancestry/main integration, host receipts, tests and delivery under 6.1.65 |

Main already includes scope correction #520: 5.2.24 may register ui-workflow in `src/contracts/module-atlas.js` and regenerate `module-atlas.generated.json` once prerequisites are delivered. The snapshot-budget problem is resolved on main by 6.1.64 / PR #525; it is not the remaining blocker.

The owner was asked to choose between finishing the approved platform workflow scope before merge and splitting the demo editor from explicitly planned platform delivery. No answer has been assumed. AI-first G-037 governs either scope; missing screen coverage does not by itself justify another screen.

Existing 6.1.65 work remains untouched in `/Users/DP/HigherEd-step-6-1-65`. PR #518 remains open and unmerged. The follow-up decision is recorded as 5.2.30 rather than silently treating disabled platform operations as completed functionality.

## Owner decision — December 4, 2026

The owner chose “finish platform support.” PR #518 must meet the original platform-backed acceptance before merge. The proposed decision-only 5.2.30 is withdrawn before delivery; this plan change expands the existing 5.2.24 implementation scope instead. Server-backed definition authoring/review/activation remains in 5.2.24, with strict authorization, persistent revisions, independent digest-bound review and explicit step-up activation. Existing 6.1.65 work is preserved and completed first. AI-first G-037 and UI preferences/dictionary G-036 remain part of acceptance.

## Platform implementation and acceptance

The upstream pending-package change was delivered in davpaw/pmo #43 and HigherEd #527 (6.1.65). The UI epic 8.74 was delivered in #528. Step 5.2.24 now adds the service-owned workflow configuration contract, persistent revision-controlled drafts, bounded pure simulation evidence, immutable independent review snapshots in the existing decision inbox, and explicit recent-second-factor activation. Activation records a configuration version; it never runs work units or changes college records. Signed durable audit proofs bind review and activation to the exact SHA-256 definition digest. The client has no browser draft persistence, guessed write route, automatic write retry or automatic proposal adoption.

G-037 interaction: describe a change first, inspect every proposed difference, and explicitly apply it. The current deterministic grammar is clearly disclosed; no model is connected and unsupported intent is refused. Review uses the existing shared inbox. Detailed step/link controls are a structural and accessibility drill-down for inspecting approval paths, rather than an additional role shell. The three-panel demonstration remains available without an API address.

G-036 coverage: the shared workflow contract owns field labels and allowed values; whole-message catalogs support translation and English fallback, dates use the page locale, theme comes from the shared host, and text inherits shared tokens. This standalone host does not yet apply saved language/text-size/motion preferences; no animation is introduced. Setup and customer-onboarding metadata disclose this limitation and the existing storage, encryption, audit-key, identity-provider and step-up coverage. No new key, URL, environment setting or data import is introduced.

Validation includes the real platform client journey through author edits, explicit proposal adoption, simulation, the independent reviewer’s shared inbox, step-up activation and process restart. Server tests cover private drafts, mixed-role self-review refusal, revision and digest staleness, unsafe graph input, approval gates, audit authority and failed persistence. UI tests cover escaped server content, complete diff display, native keyboard controls, unique labels, route allowlists and unsupported contract refusal.
