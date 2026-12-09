# Multi-channel campaign governance implementation plan

Planning date: 2026-12-09
Scope: recruiting and shared campaign orchestration across people-types, channels, content repository, cohort-bound delivery, and hierarchical ownership.

## Objective

Deliver a governed campaign platform where every send:

- targets a cohort
- uses approved reusable sections and approved media
- supports multiple channels (including Instagram)
- enforces organization ownership and inheritance from institution to department
- preserves approval, audit, and replay evidence

## Architecture summary

1. Campaign package model
- Immutable package version at send time
- Channel-specific payload variants
- References reusable section versions and media asset versions

2. Content repository
- Reusable approved text sections
- Reusable media assets (image, video, audio/voice)
- Versioning, validity windows, and ownership scope

3. Governance and policy
- Scope-aware section usage rules
- Channel constraint rules
- Cohort staleness and approval-expiry send gates
- Separation of duties for high-impact campaigns

4. Delivery orchestration
- Cohort snapshot resolution required for send
- Adapter dispatch per channel (email, SMS, Instagram)
- Unified delivery outcome tracking

## PMO proposal structure

Suggested workstream: 5.2 (pilot integrations) or dedicated campaign workstream if preferred.
Suggested epic title: Governed multi-channel campaign composition and delivery.

### Step 1: Domain contracts and versioning

Title: Define governed campaign package contracts

Purpose:
- Define canonical schemas for campaign packages, reusable sections, media assets, channel profiles, and cohort snapshot binding.

Deliverables:
- Contract definitions for package, section, media, channel profile, dispatch result, and approval state.
- Contract versioning and compatibility rules.

Acceptance criteria:
- Schemas validate required channel and cohort fields.
- Package schema supports multi-people-type targeting.
- Backward compatibility strategy documented with version tests.

Dependencies:
- None

### Step 2: Reusable section governance

Title: Implement reusable text section registry with hierarchical ownership

Purpose:
- Enable approved text blocks reused across campaigns with institution to department ownership inheritance.

Deliverables:
- Section registry model and API.
- Ownership, inheritance, and sharing controls.
- Approval lifecycle and expiration support.

Acceptance criteria:
- Institution-owned sections are reusable by descendants.
- Department-owned sections remain restricted unless shared.
- Expired/unapproved sections are blocked in composition.

Dependencies:
- Step 1

### Step 3: Media repository and compatibility validation

Title: Add governed media asset repository for campaign reuse

Purpose:
- Support image/video/audio reuse with channel compatibility and compliance metadata.

Deliverables:
- Media asset registry with metadata and versioning.
- Channel compatibility checks (aspect ratio, duration, format, size).
- Accessibility metadata fields (alt text/transcript references).

Acceptance criteria:
- Incompatible media is rejected before approval submission.
- Accessibility metadata requirements are enforceable by channel.
- Asset versions used in package freeze are auditable.

Dependencies:
- Step 1

### Step 4: Campaign composer using approved sections

Title: Build campaign composer with approved section assembly

Purpose:
- Assemble campaign text from approved sections with optional governed custom text policy.

Deliverables:
- Composer data model and UI workflow.
- Section selection, ordering, and per-channel variant support.
- Mandatory section enforcement by campaign type.

Acceptance criteria:
- Policy-required sections cannot be omitted.
- Composition fails when section scope is unauthorized.
- Multi-channel variant payloads build from one package source.

Dependencies:
- Steps 2 and 3

### Step 5: Cohort-bound send prerequisites

Title: Enforce cohort snapshot requirement for all campaign sends

Purpose:
- Ensure every send references a cohort and immutable snapshot context.

Deliverables:
- Cohort reference and snapshot binding in package freeze.
- Staleness and mismatch checks prior to dispatch.

Acceptance criteria:
- Send is blocked without valid cohort snapshot.
- Snapshot identity is persisted in send audit records.
- Cohort/people-type mismatch is rejected before approval.

Dependencies:
- Step 1

### Step 6: Approval and separation-of-duties workflow

Title: Add multi-org campaign approval routing and SoD controls

Purpose:
- Route campaign approvals based on ownership scope, channel risk, and people-type impact.

Deliverables:
- Approval routing rules and review packet generation.
- Independent reviewer and SoD enforcement.
- Approval expiry and revalidation on send.

Acceptance criteria:
- Author cannot unilaterally approve restricted campaigns.
- Cross-org campaigns request all required approvers.
- Expired approvals block send until renewed.

Dependencies:
- Steps 2, 4, and 5

### Step 7: Channel adapters and dispatch outcomes

Title: Implement channel dispatch adapters (email, SMS, Instagram)

Purpose:
- Dispatch frozen packages per channel and normalize outcome events.

Deliverables:
- Adapter contracts and dispatch handlers.
- Normalized delivery status model.
- Retry and failure reason handling.

Acceptance criteria:
- Package sends produce per-channel traceable outcomes.
- Instagram payload rules are validated pre-send.
- Delivery logs correlate to package version and cohort snapshot.

Dependencies:
- Steps 1, 5, and 6

### Step 8: Reuse library UX and cloning

Title: Provide reusable campaign package library and clone workflow

Purpose:
- Reuse previously approved/sent package variants for faster campaign creation.

Deliverables:
- Search and filter for reusable package versions.
- Clone with selective edits (cohort, schedule, allowed sections).
- Change-diff summary for approvals.

Acceptance criteria:
- Cloned package preserves source references and diff metadata.
- Disallowed edits trigger required re-approval.
- Reuse history is visible in audit trace.

Dependencies:
- Steps 4, 6, and 7

### Step 9: Reporting and audit closure

Title: Add campaign governance and delivery evidence reporting

Purpose:
- Provide compliance and operational visibility across ownership, approval, and delivery.

Deliverables:
- Reports by channel, people-type, organization scope, and approval state.
- Replay view for what content/media was sent to which cohort snapshot.

Acceptance criteria:
- Any send can be reconstructed from package version and snapshot.
- Reports distinguish approved, rejected, expired, and executed states.
- Export supports governance and audit review.

Dependencies:
- Steps 6, 7, and 8

## Risk checklist

1. Media rights and reuse policy conflicts across org scopes
2. Instagram publish constraints and rate limits
3. Cohort drift between draft and send
4. Section ownership conflicts between institution and departments
5. Accessibility evidence completeness for media campaigns

## Suggested implementation sequence

1. Steps 1, 2, and 3
2. Steps 4 and 5
3. Step 6
4. Step 7
5. Steps 8 and 9

## PMO command examples

1. Create epic (plan branch):

npm run pmo -- plan epic --workstream <WORKSTREAM_ID> --json '{"title":"Governed multi-channel campaign composition and delivery","summary":"Campaign packages, approved section assembly, multi-channel dispatch, cohort-bound send, and hierarchical ownership controls."}'

2. Add first step via file:

npm run pmo -- plan add --epic <EPIC_ID> --file <STEP_JSON_FILE> --dry-run
npm run pmo -- plan add --epic <EPIC_ID> --file <STEP_JSON_FILE>

3. Validate:

npm run pmo:validate

## Step template starter

Use this lightweight starter when authoring each step file:

{
  "title": "<step title>",
  "status": "roadmap",
  "summary": "<step outcome>",
  "modules": ["recruiting", "shared-personalization"],
  "effort": 2,
  "risk": 2,
  "value": 3,
  "dependsOn": [],
  "acceptance": [
    "<criterion 1>",
    "<criterion 2>"
  ]
}
