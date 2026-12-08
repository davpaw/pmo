# Workflow Voice Skill Spec

Date: 2026-12-08
Status: Draft for implementation
Scope: Workflow designer voice interaction for create and edit operations with human-in-the-loop safeguards

## 1) Objective

Add a voice-capable agent skill to the workflow designer that lets authorized staff create and edit workflow drafts using spoken instructions, while preserving existing review and activation controls.

This skill must:
- Reuse the current workflow proposal and diff pipeline.
- Require explicit confirmation before applying structural edits.
- Preserve independent review and approval gates before activation.
- Keep an auditable transcript and action trace.

## 2) Existing Integration Points

- Workflow authoring actions and proposal flow:
  - packages/ui-workflow/src/index.js
- User-facing workflow language and error catalog:
  - packages/ui-workflow/src/messages.js
- Assistant entry pattern in workflow designer:
  - packages/ui-workflow/src/index.js
- Channel model (web/sms/voice) in shell:
  - packages/ui-kernel/src/shell.js
- Voice consent and speech routing in platform API:
  - packages/platform-server/src/api.js
- Step-up model for sensitive approve flows in SMS/voice:
  - packages/intent-experience/src/desk.js

## 3) User Stories

1. As an institution admin, I can speak an edit request and preview the exact proposed workflow diff before any change is applied.
2. As an institution admin, I can confirm apply by voice or click, and the draft updates only after explicit confirmation.
3. As a registrar reviewer, I can trust that voice edits still route through independent review.
4. As an auditor, I can trace transcript, parsed intent, proposed diff, confirmation, and resulting mutation.

## 4) Non-goals

- No direct publish or execute from voice.
- No bypass of review gates, policy checks, or activation step-up.
- No free-form model-driven mutation of workflow graph without deterministic validation.

## 5) Skill Contract

Skill name: workflow.voice.authoring

Primary intents:
- create_workflow
- edit_workflow_step
- link_workflow_steps
- unlink_workflow_steps
- run_workflow_checks
- simulate_workflow
- submit_workflow_review
- activate_workflow

Required intent envelope:
- intentId: string
- actorId: string
- role: string
- channel: web | voice
- utterance: string
- workflowId: string | null
- draftRevision: number | null
- parsedAt: ISO timestamp
- confidence: 0.0-1.0

Intent payload examples:
- create_workflow: title, seedTemplate(optional)
- edit_workflow_step: stepRef, operation(rename|kind|owner|description|add_after|remove), values
- link_workflow_steps: sourceRef, targetRef, condition(optional)
- unlink_workflow_steps: sourceRef, targetRef
- run_workflow_checks: no extra fields
- simulate_workflow: outcome(approved|declined)
- submit_workflow_review: rationale(optional)
- activate_workflow: approvedRevision

## 6) Safety and Confirmation Rules

Rule A: Mutating operations must be preview-first.
- Any add/remove/edit/link action produces a proposed diff first.
- No graph mutation occurs until explicit apply confirmation.

Rule B: Confirmation language required for apply.
- Accepted confirmations:
  - Apply this change
  - Confirm apply
  - Yes, apply

Rule C: Review and activation remain gated.
- Submit for review requires explicit confirmation.
- Activate requires approved exact revision and step-up verification.

Rule D: Ambiguity must fail safe.
- If step references resolve to multiple nodes, system asks a disambiguation question.
- If confidence below threshold, system asks for restatement.

Rule E: Full trace logging.
- Log raw transcript, parsed intent, confidence, normalized command, diff summary, user confirmation, and final action result.

## 7) Voice UX Flow

Stage 1: Capture
- User taps microphone in workflow change section.
- Browser records short utterance and sends audio only when voice consent is present.

Stage 2: Parse
- Speech to text and intent parse return a normalized request.
- If parse is unsupported, show grammar examples and no-op.

Stage 3: Preview
- Show Proposed change card with human-readable bullets.
- Include optional technical detail section for IDs and link rewires.

Stage 4: Confirm
- Prompt: Apply this proposal?
- User confirms by voice or click.

Stage 5: Apply and verify
- Apply via existing proposal path.
- Trigger checks summary and show next recommended action.

## 8) Grammar v1 (Deterministic)

Supported command patterns:
- Add [step label] after [step label]
- Remove [step label]
- Rename [old label] to [new label]
- Change [step label] owner to [owner]
- Connect [source label] to [target label]
- Disconnect [source label] from [target label]
- Check workflow
- Simulate approved or Simulate declined
- Send for review
- Activate approved version

Unsupported requests:
- Multi-operation commands that combine unrelated graph edits in one utterance.
- Commands that imply bypassing an approval gate.

## 9) UI Changes

In workflow designer (Ask for a change section):
- Add microphone button next to text request field.
- Add status line: Listening, Transcribing, Parsed, Needs confirmation, Applied, Failed.
- Add confirmation CTA pair: Apply and Cancel.
- Add disambiguation chips when multiple step matches exist.

In review and activation section:
- Add concise state chip and singular next-step CTA.
- Add reason-required helper for reviewer decisions.

## 10) API and Domain Wiring

Reuse existing workflow endpoints and domain actions where possible.

New adapter surface (UI-side):
- startVoiceCapture()
- stopVoiceCapture()
- parseVoiceCommand(transcript, context)
- confirmVoiceProposal(proposalId)

Domain usage mapping:
- Voice edit intents route to requestWorkflowChange first.
- Confirm apply routes to applyWorkflowChange.
- Check routes to checkWorkflow.
- Simulate routes to startWorkflowSimulation.
- Submit routes to submitWorkflowForReview.
- Activate routes to activateWorkflow.

## 11) Audit Fields

Add to workflow voice event payload:
- transcript
- normalizedCommand
- intentName
- confidence
- draftRevisionAtParse
- proposalSummary
- confirmationMode (voice|click)
- result (applied|rejected|ambiguous|blocked)
- resultCode

## 12) Accessibility

- Microphone control must be keyboard reachable.
- All voice state changes must announce through ARIA live regions.
- Manual text entry remains first-class fallback.
- No voice-only required path for any operation.

## 13) Rollout Plan

Phase 1: Voice-to-text assist only
- Capture audio, fill request textbox, user clicks existing submit.

Phase 2: Voice proposal and confirmation
- Parse voice into proposal, add explicit apply confirmation.

Phase 3: Full intent set and disambiguation
- Deterministic grammar with disambiguation prompts and audit detail.

Phase 4: Reviewer voice actions with step-up
- Approve/decline by voice in inbox with one-time verification.

## 14) Acceptance Criteria

1. Spoken create/edit commands produce deterministic proposal previews.
2. No structural edit is applied without explicit confirmation.
3. Submit and activate remain policy-gated and auditable.
4. Ambiguous references trigger a clarification prompt and no mutation.
5. Accessibility checks pass for keyboard and screen-reader flows.
6. Existing workflow tests still pass; new tests cover voice parse, confirm, and fail-safe behavior.

## 15) Test Matrix

Functional:
- Parse success for each grammar command.
- Ambiguous step labels trigger disambiguation.
- Proposal apply succeeds only after confirmation.
- Review and activation commands honor role and state gates.

Security and policy:
- No bypass of approval checks through voice commands.
- Voice consent required for audio submission.
- Step-up enforced for sensitive approval channels.

Resilience:
- Transcription failure degrades to manual text entry with clear guidance.
- Unsupported commands return examples and no mutation.

## 16) Suggested First Implementation Step

Start with Phase 1 in ui-workflow:
- Add microphone control and transcript-to-text fill in the existing workflow-change form.
- Keep apply path unchanged by reusing current requestWorkflowChange and applyWorkflowChange actions.

This keeps risk low and immediately validates user value before deeper intent automation.
