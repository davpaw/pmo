# Scheduler mobile read gates — revision 3 supplement

This supplements `SCHEDULER-8.25.8-13.md` for 8.25.12. Owner DP approved
revision 2 on 2026-12-21 for Home/Inicio, the minimal wide/intermediate entry,
three later cards and their existing targets. That approval remains valid for
8.25.14. The card-denial fixture needs correction before 8.25.12 starts.

The existing `scenarioReady` model in `packages/ui-scheduler/src/api.js` needs
current scenario evidence, gate policy and rooms. Revision 2 hid Scenario when
its read was denied but still showed a ready Gate card with the scenario metric.
That fixture was inconsistent with its dependency and must not be implemented.

Revision 3: `docs/prototypes/scheduler-mobile-8.25.12.html`. It also illustrates
the existing shared translated Open/Ask controls, explicit demonstration-summary
prefix and AI question pills rather
than introducing module-specific control labels. The role-specific card titles,
questions, summary examples, existing route targets and Home foundation retain
their approved intent. Shared controls keep the current kernel copy. Existing
target bodies remain governed by revision 1; target route labels remain English
until 8.25.13. All data is fictional and no operation is sent.

## Required declarations and denied states

| Card | Existing route | Reads needed for its summary |
| --- | --- | --- |
| Decisions | inbox | scheduler-inbox |
| Scenario | scenario | scheduler-scenario |
| Scenario gate | scenario-gate | scheduler-gate, scheduler-scenario, scheduler-rooms |

- Denied Scenario: withhold Scenario and Gate; only Decisions remains.
- Denied Gate or rooms: withhold Gate; Decisions and Scenario remain.
- Denied inbox: withhold Decisions; Scenario and Gate remain.
- All required reads denied: withhold all three cards; retain the shared AI and
  generic withheld explanation, without a count or question from hidden cards.
- Failed/loading/stale/partial/missing evidence is unavailable, never demo data
  or invented zero; genuinely empty loaded evidence may show zero.

Reuse the existing kernel card read gates and shared controls. Declare every
read actually needed by a summary; no undeclared evidence bypass. Gate readiness
must use the current screen's model, including room evidence and existing draft,
identity, connection, refresh, policy and human-confirmation boundaries. Cards
and questions navigate/explain; they never submit, approve or change a gate.
Counts come from the existing authorized inbox/scenario/gate models, expose no
names or raw records and label demonstration data. Use existing whole en/es
messages/formatters and saved preferences; add no role shell, route or permission.

Revision 3 owner approval is pending. G-039 requires approval of the corrected
visible states before card implementation. Record both approval records in
8.25.12 notes before code. Merge this plan and prerequisite 8.25.14 first, and
start 8.25.12 in its own worktree from refreshed main. No deployment.

Fixture validation: final revision 3 passes 1,440 combinations in isolated Chrome
(12 states, five widths, en/es, LTR/RTL, 100/200 percent text, three themes), with
one h1, named controls, AI first, expected withheld-card counts and no overflow.
Native Enter opens all three targets and returns Home. The final corrected
Scenario-denied screenshot is `docs/prototypes/scheduler-mobile-8.25.12-denied.png`.
This validates the fixture only; production model/authorization/browser tests
remain required after approval and prerequisite delivery.
