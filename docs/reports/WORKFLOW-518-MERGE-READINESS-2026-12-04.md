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
