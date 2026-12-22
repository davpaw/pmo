# Connected student Next class answer provenance

Planning finding from 8.9.21 on 2026-12-21. The original student application-status
browser test failed after its own-status GET because its peer marker, Chemistry,
also matched the unrelated Next class answer. A bounded DOM diagnostic identified
only a BDI in the Next class answer: `CHEM 201 · General Chemistry`. Its ancestors
were the Class value and an Answer / Next class article, not the application-status
card. The server fixture had returned the own Theatre Arts application only; its
peer application, private IDs and document references were not rendered.

The privacy repair uses a unique peer canary and positive controls; it must not
silently fix or hide this separate provenance defect. In `ui-student/src/asks.js`,
`nextBox` calls `nextItem`, which uses `itemsOn` from `schedule-model.js`.
`itemsOn` enumerates the demonstration `ENROLLED_CLASSES` independently of the
connected registration schedule resource. On 2026-12-21 its next class was the
Tuesday Chemistry fixture. This can present a seeded answer in a connected host
whose schedule read is unavailable. It is not proof of another person's record
being returned, but the displayed answer lacks connected provenance.

## Proposed implementation

Keep the existing common-ask answer component and assistant-first interaction.
Use the signed-in student's existing authorized schedule model/read for the
connected Next class answer, including its time-zone and saved preferences.
No new screen, aggregation service, endpoint, permission, storage key or model
configuration. Missing, failed, partial, stale and denied schedule evidence must
never become demonstration class data. Preserve the existing identity refresh,
refusal, offline and reconciliation boundaries. Demonstration mode keeps an
explicit demonstration provenance label. Broader answer-box provenance findings
need an evidenced scope extension before unrelated boxes are changed.

Before visible UI implementation, create a labelled fixture prototype for the
existing answer in available/unavailable/withheld states, show it to the owner,
and record approval in the owning step notes (G-039). This document is a proposed
follow-up only; no product fix or prototype approval is claimed.

## Verification

Prove that a connected host with no usable schedule cannot show any seeded course
name, including General Chemistry, at the date that exposed this collision.
Prove the valid connected answer derives only from the own returned meetings,
uses shared formatting, and clears on identity change. Preserve the page-wide
application-status privacy canaries, positive controls and original own/refusal/
failed-read checks. Verify English/Spanish, RTL/LTR, 200% text, phone/desktop,
keyboard access and the existing demo answer. Run the refreshed brief, relevant
package/composed tests, full quality, PMO scope, upstream and exact-head finish.
No deployment is authorized.
