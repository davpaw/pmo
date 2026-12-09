# UAT annotation intake SOP (Rubber-band -> Jira -> PMO)

Version: 2026-12-09
Owner: PMO + Product Owner

## Goal

Process all UI feedback for one page in one delivery unit by using Screen ID as the shared key from annotation capture through developer assignment.

## Source system assumptions

- Rubber-band annotation plugin writes comments to Jira.
- UAT mode is enabled while feedback is captured.
- A Rubber-band project name is set to the exact Screen ID.

## Canonical key

Use Screen ID as the canonical grouping key everywhere.

- Rubber-band project name: Screen ID
- Jira label: screen:<screen-id>
- PMO step title: implement UAT annotations for <screen-id>

This keeps all page comments grouped and assignable together.

## Required annotation payload

Each annotation must include:

- Screen ID
- Module ID
- Route ID
- Severity (blocker, high, medium, low)
- Requested change (short imperative text)
- Acceptance statement (what must be true when done)
- Anchor data (bounding box and/or selector)
- Evidence link (screenshot or capture id)

If any item is missing, keep the Jira issue in triage until corrected.

## Jira triage policy

1. New items enter New.
2. Product owner moves actionable items to Triage.
3. Normalize labels and fields:
- Ensure screen:<screen-id> label exists.
- Ensure Screen ID field matches label.
- Ensure acceptance statement is testable.
4. Approve only implementation-ready items into Approved for Build.
5. Do not hand off declined, duplicate, or ambiguous items.

## PMO intake workflow

Run this from repo root.

1. Pull approved Jira feedback into local PMO inbox.

npm run pmo -- changes sync

2. List synced items.

npm run pmo -- changes list

3. Inspect each candidate item.

npm run pmo -- changes show HEDFB-123

4. Group by Screen ID and create or select one PMO step per screen.

- One step handles all approved items for one Screen ID.
- If scope is too large, split by concern (layout, behavior, accessibility), but keep same Screen ID in title.

5. Hand off all approved Jira items for that screen to the same step.

npm run pmo -- changes handoff HEDFB-123 --step X.Y.Z
npm run pmo -- changes handoff HEDFB-124 --step X.Y.Z
npm run pmo -- changes handoff HEDFB-125 --step X.Y.Z

6. Assign the PMO step to a developer.

- This is the assignment unit, not individual Jira comments.

## PMO command examples (template-driven)

Use the template file to create the step on a plan branch.

1. Dry run first:

npm run pmo -- plan add --epic <EPIC_ID> --file docs/plans/UAT-SCREEN-STEP-TEMPLATE.json --dry-run

2. Create the step for real:

npm run pmo -- plan add --epic <EPIC_ID> --file docs/plans/UAT-SCREEN-STEP-TEMPLATE.json

3. Validate plan data:

npm run pmo:validate

4. Handoff grouped Jira items to the created step:

npm run pmo -- changes handoff HEDFB-123 --step X.Y.Z
npm run pmo -- changes handoff HEDFB-124 --step X.Y.Z

## PMO step definition guidance

A screen-batch step should include:

- Scope: exact packages/routes touched for that screen
- Acceptance:
- every attached annotation is implemented or explicitly declined with reason
- view works in desktop and mobile breakpoints
- accessibility checks pass for changed controls and labels
- Evidence:
- before/after screenshots
- test command output
- links to merged PR and Jira issues

Use this starter template when adding a screen-batch step:

- [docs/plans/UAT-SCREEN-STEP-TEMPLATE.json](docs/plans/UAT-SCREEN-STEP-TEMPLATE.json)

## Size and split rules

Use these defaults:

- 1 to 5 annotations on one screen: one PMO step
- 6 to 12 annotations: one step unless cross-module behavior changes are required
- 13+ annotations or multi-module dependency: split into multiple steps by concern

Always keep the same Screen ID in split-step titles for traceability.

## Developer execution contract

For each screen step:

1. Start branch with PMO tooling.
2. Implement all in-scope annotations.
3. Run targeted tests for touched modules.
4. Attach evidence paths in plan completion fields.
5. Open PR and sync PMO PR tracking.

Required commands after PR update:

npm run pmo -- prs sync
npm run pmo -- check --for-pr

## Closure policy

A Jira item is done only when all are true:

- linked PMO step is complete
- implementation PR is merged to main
- evidence is attached in PMO step completion fields
- Jira issue has resolution comment pointing to the merged PR

## Suggested Jira automation

- Auto-add label screen:<screen-id> from Screen ID field if missing.
- Auto-block transition to Approved for Build when acceptance statement is empty.
- Auto-comment on handoff with PMO step id and branch name.

## Jira to PMO field mapping

| Jira field | PMO target | Required | Notes |
| --- | --- | --- | --- |
| Issue key (for example HEDFB-123) | Step notes, PR body, evidence | Yes | Keep every mapped issue key in the step notes and final evidence. |
| Screen ID | Step title and scope | Yes | One PMO step per screen id when batching page comments. |
| Summary | Acceptance bullet | Yes | Reword as testable completion criterion. |
| Description | Scope/tasks | Yes | Keep technical detail and affected components. |
| Severity | Priority/risk notes | Yes | Use blocker/high to drive sequence and risk value. |
| Module ID | Scope.modules | Yes | Must map to actual package/module names in plan scope. |
| Route ID | Scope.docs or tasks | Yes | Include exact route to reproduce and verify. |
| Anchor coordinates or selector | Evidence notes | Yes | Keep for QA confirmation of exact UI location. |
| Attachment/screenshot | Evidence paths | Yes | Include before and after screenshot references. |
| Acceptance statement | Step acceptance list | Yes | No handoff to delivery without this. |
| Reporter and approver | Decision notes | Recommended | Helps resolve follow-up questions during implementation. |
| Labels (screen:<id>, uat, etc.) | Grouping/filtering | Recommended | Use for batch handoff and auditability. |

## PMO handoff batch checklist (per Screen ID)

1. Confirm all Jira items share one Screen ID and are Approved for Build.
2. Create or choose one PMO step for that Screen ID.
3. Handoff each Jira issue key to that step.
4. Verify all issue keys appear in the step notes/PR body.
5. Assign developer and start branch from PMO start flow.
6. On completion, include merged PR link and all screenshot evidence.

## Quick operator checklist

- Confirm UAT mode enabled during capture.
- Confirm Rubber-band project name exactly equals Screen ID.
- Sync Jira feedback into PMO.
- Group items by Screen ID.
- Hand off grouped items to one PMO step per screen.
- Assign developer by PMO step.
- Verify merge and evidence before closing Jira.
