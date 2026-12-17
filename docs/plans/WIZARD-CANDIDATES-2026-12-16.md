# Long forms and their wizard conversions (step 8.2.26)

Audited 2026-12-16 from the source on `main` (every `<form>` and every form-like control group in the role packages `ui-*`, plus the older packages that still render forms). Read only: no screen is changed. Follows `UI-AI-FIRST-REDESIGN-2026-12-16.md` and the shared wizard pattern from step 8.2.24.

## Rule used

A form is a wizard candidate when it asks for 4 or more inputs at once, or mixes selects, checkboxes and free text with a consent or required data. Field count is the number of inputs, selects, textareas and checkboxes the person fills in (hidden values are not counted; a checkbox group counts as one input per box rendered, so the counts are minimums for data-driven lists). Forms with 1 to 3 plain fields stay as they are: a wizard adds clicks without removing effort.

## Candidates (convert)

| Package | Screen (data-form) | Fields | Consent | Required data | Step |
| --- | --- | --- | --- | --- | --- |
| ui-student | Profile: names, pronouns, visibility (`student-profile`, profile.js) | 6 (2 text, 1 select, pronoun-set checkboxes, 1 own-pronoun text, proxy checkbox) | Yes: visibility choices and share with proxy | No | 8.2.27 |
| ui-applicant | Recommender request (`recommender-request`, views.js) | 4 (name, email, language, message) | Contacts a third party; Review shows what is sent | Yes (3) | 8.2.28 |
| ui-recruiting | Package compose (`package-compose`, package-view.js) | 4+ groups (cohort, channels, sections, media per channel) | Governed approval follows | Yes (1) | 8.2.29 |
| ui-recruiting | Target configure (`target-configure`, targets-view.js) | 4 (label, summary, channels, notices) | Governed approval follows | Yes (1) | 8.2.29 |
| ui-recruiting | Campaign create (`campaign-create`, views.js) | 4 (name, channel, subject, body) | Governed approval follows | Yes (all 4) | 8.2.29 |
| ui-reports | Metric proposal (`metric-propose`, views.js) | 4 (measure, table, dimensions, rationale) | Governed approval follows | Yes (3) | 8.2.30 |
| ui-executive | Subscription (`executive-subscription`, api.js) | 4 (report, operation, channel, rationale) | Execute confirmation follows | Yes (2) | 8.2.31 |
| ui-lifecycle | Lifecycle proposal (`lifecycle-proposal`, api.js) | 5 (generated fields, rationale; revision hidden) | Governed approval follows | Yes (4) | 8.2.32 |
| ui-catalog | Source-review decision (`source-decision`, source-review-view.js, two views) | 5 (conflict hidden, choice radios, reason, confirm) | Yes: confirm checkbox | Yes (4) | 8.2.33 |
| ui-workflow | Workflow step (`workflow-step`, views.js) | 4 (label, kind, owner, description) | No | Yes (1) | 8.2.34 |

Already planned: ui-student Housing preferences (sleep, guests, tidiness, smoking, accessible room, consent, three residence choices) is step 8.2.25.

## Near the threshold (stay as forms for now)

These have 2 or 3 fields. Consent or required data is noted so they can be revisited if they grow.

| Package | Form | Fields | Consent | Required |
| --- | --- | --- | --- | --- |
| ui-student | support-request (support-view.js) | 3 | Yes (checkbox) | No |
| ui-student | sms-settings (preferences-view.js) | 2 | Yes (checkbox) | No |
| ui-applicant | applicant-proposal (api.js) | 3 | No | Yes (2) |
| ui-money | disbursement-reminder | 3 | Yes (confirm) | No |
| ui-money | plan-terms, plan-check, eligibility-rule, money-rule | 2 to 3 | No | Some |
| ui-campus | announcement, dining-reminder | 3, 2 | dining-reminder confirm | Some |
| ui-services | role-request, services-request | 3 | No | No |
| ui-educator | intake-stage (3), grade-entry, class-setup | 2 to 3 | No | No |
| ui-recruiting | package-clone (3 groups), cohort-publish, cohort-preview | 2 to 3 | cohort-publish confirm | No |
| ui-scheduler | scheduler-simulate | 3 | No | No |
| ui-catalog | source-review api, gate-exception | 2 to 3 | gate-exception confirm | Some |
| ui-money, ui-programs, ui-registrar, ui-review, ui-requests, ui-governance, ui-operations, ui-admissions, ui-aid, ui-auditor, ui-health, ui-advisor, ui-policy, ui-suite | decision, filter, lookup and search forms | 1 to 2 | Some confirm checkboxes | Some |

## Not role packages (listed, not planned here)

| Package | Where | Fields | Note |
| --- | --- | --- | --- |
| student-portal | support ticket draft (7), brand controls (5), class message | 22 inputs in the file | Legacy portal rendering that the role shell replaces; convert or retire with it. |
| catalog | create template (6), create release course (6), create metadata field (5) | 5 to 6 | Domain admin tools, not a role screen. |
| campus-life | create event (7) | 7 | Domain package demo UI. |
| setup-orchestrator | plan inputs (6, 2 checkboxes) | 6 | Operator tool; its own steps own it. |
| file-ingestion-manager, module-atlas login | | 16 inputs, 3 | Operator and sign-in tools. |

## Notes

- The preferences panel (language, text size, motion, debug, UAT, theme) in `ui-kernel` and `shared-ui` is a set of independent switches that apply immediately, not a form; it moves to the rail in 8.2.16 and is not converted.
- Every converted form keeps the same submitted data, validation and approval or consent boundary; a wizard adds no authority (G-037). The consent step cannot be passed by Next, and Review shows what will be saved or sent.
- Field counts are from source markup, not a rendered count; the conversion steps re-count when they start.
