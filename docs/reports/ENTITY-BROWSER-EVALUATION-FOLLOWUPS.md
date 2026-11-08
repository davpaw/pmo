# Independent entity evaluation findings — 2026-11-08

Observed against HigherEd main deb442461ac924ffc92917202afc36d4fc7a51ac (PR292).
This plan change authorizes no implementation or release readiness.

## F02 — high: unchanged public source invalidates selected Agent context

Actual freshly built host on isolated localhost4395 selected Students CSV using
keyboard Enter and submitted the id-only context to real local HTTP middleware.
The Agent returned `Entity context is stale. Refresh and select the entity again.`
before any schema provider call. The independent local provider received only its
configuration verification ping. Prior implementation claims did not catch this.

The host producer emits `governance.generatedAt` on every scan; generic scanner
includes the complete governance object in snapshot identity. Agent rereads on each
ask. Identical public source bytes therefore acquire different selection identities.
Corrective work must separate stable semantic/source identity from scan timestamps
without weakening actual source/declaration/version drift rejection. Generic code
belongs upstream with reviewed receipts; host adapter modifications need approved
scope. Completion of an evaluation report must not imply this failure is fixed.

## F01 — medium: valid citations permit misleading universal narrative

Independent adversarial HTTP provider supplies “Every production SIS and every
customer extension lacks pronouns” with a valid Students CSV evidence citation.
Response retains the false narrative, labelled “Model explanation — unverified”.
The deterministic fact correctly scopes absence to seven-column CSV import only.
Membership is not entailment. Decide and implement an explicit policy for unsupported
global/production statements; do not claim semantic safety merely from the banner.

## F03 — medium: accessibility and repeatable gate evidence remain incomplete

Automated real Chrome/keyboard/DOM/ARIA/mobile evidence is not actual VoiceOver
evidence. No manual screen-reader session has been performed by this agent.
Root npm test currently omits the three root-owned .mjs entity integration/evaluation
tests. Make deterministic integration coverage required without giving host tests
unreceipted generic package ownership. Scope root package/workflow edits separately.

## Evaluation versus release

Propose completion of6.1.45 as the independent findings/report deliverable only,
after reviewed amendment; preserve observed failures explicitly. A separate owning
reevaluation gate depends on all corrections and blocks entity release readiness.
No mandatory safety or browser acceptance is reported fully passing. No source
fixes, tenant data/private caches/configuration/worktree cleanup or deployments.