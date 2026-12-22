# Recruiting delivery

The owner approved the UI changes on 2026-12-22 and requested a separate worktree, commit and merge for each open step. Verify prerequisites against main before starting each branch.

## 8.22.5 Review and enrich the recruiter Campaigns screen

Screen review (observed 2026-12-10, recruiter > Campaigns in the suite prototype). Shows: the same kind tabs, a New Student campaign form (Name, Channel email or sms, Subject, Message, Includes: Unsubscribe link, button Send for approval), the note 356 can be contacted by email. 356 is at or above the 200 limit for Student campaigns., and No campaigns yet.

Purpose: clear: write a campaign for a kind and send it for approval when the audience is large.
Labels: Send for approval is shown even when the limit means the recruiter may send directly (the sms case), so the button label does not match the rule; the connected variant instead says Propose a campaign, Submit proposal and A proposal does not send a message, a third wording. Message does not state length or channel limits; Name versus Subject is unclear for sms.
Value: moderate: a real form with consent and notice wording, but plain text only, no preview, no schedule, no audience picker beyond the tab and no list of past campaigns until one exists. The connected variant has a goal field and no message editing or direct sending (api.js noSend).
Enrichment: (1) the button text from the rule: Send now or Send for approval; (2) preview per channel with the required notices applied and the character count; (3) schedule and quiet hours; (4) a status list per campaign: draft, awaiting named approver, approved, sent, with counts of delivered and opted out from the server; (5) save a draft.
AI (G-037): the assistant drafts subject and message from a one-sentence goal and the kind's tone and required notices, checks for missing notices and channel limits, and suggests a shorter sms version; the recruiter edits and confirms before it goes to approval. Audience, consent and the approval route stay server decisions, and approval and sending remain separate steps. AI suggests, a person confirms; the existing consent, approval and audit boundaries apply and nothing is sent or changed without that confirmation.
Locale and preferences (G-036): labels, dates and numbers from the data dictionary and the user's locale and language, text ready for translation, no sentences assembled from fragments, large text and right-to-left safe.

- The primary button states what will happen (send or send for approval) from the rule for that audience.
- A preview shows the message with the required notices and the length for the chosen channel.
- An AI draft is labelled as a suggestion, editable, and nothing is proposed until the recruiter confirms.
- Each campaign appears in a status list with who must decide, from the server's fields.
- The screen passes in English and Spanish, left to right and right to left, at 200% text, in real Chrome.

## 8.22.6 Review and enrich the recruiter Cohorts screen

Screen review (observed 2026-12-10, recruiter > Cohorts in the suite prototype). Shows: the Cohort builder: Describe a target cohort, the explanation Choose a domain and describe the subset in plain language. The request is translated into a governed filter before publish., Domain (Recruiting, Reports), Selected fields (comma list), AI suggest, Prompt, Preview cohort, and Published cohorts reading No cohort definitions published yet.

Purpose: clear: describe a group in words and have it turned into a governed filter. It is the same component as the lower half of the Targets screen, so the two screens overlap.
Labels: Cohort versus target kind versus audience are not distinguished; Domain and Selected fields are internal terms; the comma list field repeats the Targets problem. The button AI suggest does not say what it suggests (fields? the filter?). Preview cohort does not say what the preview shows (count, sample, filter).
Value: moderate: the right idea but, in the demo, it ends in an empty published list so the outcome of using it is not visible. There is no saved draft, no name for a cohort, no reuse in a campaign and no count.
Enrichment: (1) name, owner and purpose for each cohort; (2) preview that shows the plain-language filter, the count, consent exclusions and small-count bands, never names; (3) a Use in a campaign action; (4) publish with the approver shown; (5) list of published cohorts with last refreshed and who uses them; (6) one shared component with Targets, or remove the duplicate.
AI (G-037): AI is the point of the screen: the assistant turns the prompt into a governed filter and proposes the selected fields, explains each condition, and warns about narrow or sensitive filters; the recruiter confirms the filter and the publish request is approved through the existing governed proposal flow. It uses only authorized work units and server fields. AI suggests, a person confirms; the existing consent, approval and audit boundaries apply and nothing is sent or changed without that confirmation.
Locale and preferences (G-036): labels, dates and numbers from the data dictionary and the user's locale and language, text ready for translation, no sentences assembled from fragments, large text and right-to-left safe.

- Preview shows the translated filter in plain words, a count and consent exclusions from the server.
- The AI suggestion is labelled and is only saved after the recruiter confirms.
- A published cohort can be chosen when starting a campaign.
- The overlap with the Targets screen is removed or both use one shared component with the same wording.
- The screen passes in English and Spanish, left to right and right to left, at 200% text, in real Chrome.

## 8.22.9 Review and enrich the talent-lead Decisions screen

Screen review (observed 2026-12-10, talent-lead > Decisions in the suite prototype). Shows: the heading Needs your decision 0, Nothing is waiting. New requests appear here by due time., and Select a request to review it. Opening a student's plan is logged and the student can see it. (the demo queue was empty).

Purpose: clear that this is a queue of approvals owned by the talent acquisition lead, but the screen is empty in the demo so the actual request is not seen. The view is shared with other approval queues (the same heading is used in ui-requests); the footer sentence about a student's plan is about student plans, not campaigns, which is confusing here.
Labels: The nav says Decisions, the heading Needs your decision and the connected variant Campaign decisions and Recent decisions; settle on one. Select a request has nothing to select. In the connected variant the vocabulary is Approve request and Reject request with a Reason for decision.
Value: low in the demo; in the connected variant (ui-recruiting api.js inbox, campaign work unit) it lists campaign proposals for this office, rechecks the audience at approval and keeps approval separate from sending. What is missing from the text seen: the campaign, its audience size, consent exclusions and the limit that triggered review are not visible without a sample.
Enrichment: show a sample request in the demo; each row should give the campaign name, requester, channel, audience size against the limit, due time and the message preview, with Approve and Reject (reason required); show decided items with outcome; show that the requester cannot approve their own campaign.
AI (G-037): the assistant summarizes each campaign for the approver (audience, consent exclusions, required notices present, difference from earlier campaigns) and drafts the reason text; the approver decides. It cannot approve, and the approver's decision and audit are unchanged. AI suggests, a person confirms; the existing consent, approval and audit boundaries apply and nothing is sent or changed without that confirmation.
Locale and preferences (G-036): labels, dates and numbers from the data dictionary and the user's locale and language, text ready for translation, no sentences assembled from fragments, large text and right-to-left safe.

- The demo shows at least one sample campaign request with audience size, limit, due time and message.
- The footer sentence matches the kind of request shown, not a student plan.
- The nav label, heading and connected wording use one name for the queue.
- Approve and Reject require a reason and are recorded in the audit trail.
- The screen passes in English and Spanish, left to right and right to left, at 200% text, in real Chrome.

## 8.22.10 Review and enrich the talent-lead Targets screen

Screen review (observed 2026-12-10, talent-lead > Targets in the suite prototype). Shows: kind tabs and, for Student, the heading Student, Leave out territories: International - email, sms - approval from 200, and Decided by the enrollment manager. (the demo lead can only read).

Purpose: clear as a read-only summary of rules for each kind, but its purpose for a talent acquisition lead is not stated; the Student kind is owned by another office, which makes the screen look almost empty.
Labels: approval from 200 means people reached, but that is not said; Decided by the enrollment manager explains why nothing can be edited, but the page says nothing about the kinds this lead does own (Staff, Professor). The abbreviated filter line reads as code rather than a sentence.
Value: thin: three short lines, no controls. It should show each kind's audience, channels, approval limit and approver in one table, mark which ones this role decides, and let the lead set the limit for the kinds they own (the screen for the enrollment manager has such a field).
Enrichment: (1) a table of kinds with who decides; (2) for the lead's own kinds, the Send without approval below field; (3) plain-sentence filter descriptions; (4) link to Decisions with pending counts.
AI (G-037): the assistant can answer why a campaign for a kind needs approval and who must decide, and recommend a limit for the lead's kinds from past campaign sizes; the lead confirms. Limits not owned by this role stay read-only. AI suggests, a person confirms; the existing consent, approval and audit boundaries apply and nothing is sent or changed without that confirmation.
Locale and preferences (G-036): labels, dates and numbers from the data dictionary and the user's locale and language, text ready for translation, no sentences assembled from fragments, large text and right-to-left safe.

- Each kind shows who decides it, and kinds owned by this role are editable.
- The filter summary is a plain sentence, not a code-like line.
- Read-only kinds say why they are read-only.
- The text and numbers follow the user's locale and language.
- The screen passes in English and Spanish, left to right and right to left, at 200% text, in real Chrome.

## 8.22.12 Connect recruiter cohort describing and publishing, and serve published cohort definitions and approval due times

8.22.11 connected the Cohorts screen to the audience total and stage counts only. The platform has no read for published cohort definitions, so none are listed, and connected describe and publish are not built. 8.22.3 derived the approval due time as 24 hours after the request because the platform has no due-time field. Add a read of published cohort definitions, governed describe and publish requests with the cohort-publish approval, and a due time on approval requests, and draw them in the connected recruiter screens.

- Connected, published cohort definitions are listed from the server and a cohort can be described and sent for publish approval.
- Approval requests carry a due time from the platform, shown instead of the derived 24 hours.
- The screens pass in English and Spanish, left to right and right to left, at 200% text, in real Chrome.

## 8.22.13 Give the recruiter role a mobile home built from AI plus condensed cards

Follow the student pilot (8.27.28, decided in 8.27.29): ui-recruiting declares at most five mobile cards for the recruiter role (the first things this role does on a phone) with suggested questions, on the shared mobile shell. Each card opens a screen the role already has in the Atlas; a card that needs a new route stops this step and the route is added first by a step that lists the Atlas contract. Summaries come from the same models as the screens and say when they are demonstration data. If the role has no real phone task, record that and declare no cards (G-037). Wave 2; serial with other steps of ui-recruiting.

- The role declares at most five mobile cards, each opening an existing route and naming the reads of its screen, or the notes record why the role needs none (G-037)
- Card summaries use the same models as the screens, formatted with the shared formatters, and show when they are demonstration data
- Card and suggested-question text are whole en-US and es-US messages with a key-parity test (G-036)
- A real-Chrome test through the real host at 320, 390 and 767px, in en-US and es-US, left to right and right to left, at 100% and 200% text, finds one h1, no horizontal overflow, named controls and the AI section before the cards
- The assistant only explains and drafts; the person decides, with no new authority (G-037)
- npm run pmo -- check passes

## 8.22.14 Give the enrollment-manager role a mobile home built from AI plus condensed cards

Follow the student pilot (8.27.28, decided in 8.27.29): ui-recruiting declares at most five mobile cards for the enrollment-manager role (the first things this role does on a phone) with suggested questions, on the shared mobile shell. Each card opens a screen the role already has in the Atlas; a card that needs a new route stops this step and the route is added first by a step that lists the Atlas contract. Summaries come from the same models as the screens and say when they are demonstration data. If the role has no real phone task, record that and declare no cards (G-037). Wave 4; serial with other steps of ui-recruiting.

- The role declares at most five mobile cards, each opening an existing route and naming the reads of its screen, or the notes record why the role needs none (G-037)
- Card summaries use the same models as the screens, formatted with the shared formatters, and show when they are demonstration data
- Card and suggested-question text are whole en-US and es-US messages with a key-parity test (G-036)
- A real-Chrome test through the real host at 320, 390 and 767px, in en-US and es-US, left to right and right to left, at 100% and 200% text, finds one h1, no horizontal overflow, named controls and the AI section before the cards
- The assistant only explains and drafts; the person decides, with no new authority (G-037)
- npm run pmo -- check passes

## 8.22.15 Give the talent-lead role a mobile home built from AI plus condensed cards

Follow the student pilot (8.27.28, decided in 8.27.29): ui-recruiting declares at most five mobile cards for the talent-lead role (the first things this role does on a phone) with suggested questions, on the shared mobile shell. Each card opens a screen the role already has in the Atlas; a card that needs a new route stops this step and the route is added first by a step that lists the Atlas contract. Summaries come from the same models as the screens and say when they are demonstration data. If the role has no real phone task, record that and declare no cards (G-037). Wave 4; serial with other steps of ui-recruiting.

- The role declares at most five mobile cards, each opening an existing route and naming the reads of its screen, or the notes record why the role needs none (G-037)
- Card summaries use the same models as the screens, formatted with the shared formatters, and show when they are demonstration data
- Card and suggested-question text are whole en-US and es-US messages with a key-parity test (G-036)
- A real-Chrome test through the real host at 320, 390 and 767px, in en-US and es-US, left to right and right to left, at 100% and 200% text, finds one h1, no horizontal overflow, named controls and the AI section before the cards
- The assistant only explains and drafts; the person decides, with no new authority (G-037)
- npm run pmo -- check passes

## 8.22.16 Move the ui-recruiting screens to translated route labels

8.27.39 let a module give each route label as a translated message, and 8.27.47 did it for the student. Move every route label of ui-recruiting (all its roles) to translated messages (en-US and es-US, key parity test) using the student change as the pattern, and regenerate the Atlas registry so it records the message keys. Any view in the package that reads route.label directly is changed to use the kernel's translated label. Serial: every route-label step changes the committed Atlas registry, so they run one after another in this order.

- Every route label of the package is a translated message and the rail, the compact header, the mobile shell and the assistant show it in the person's language
- The Atlas registry records the message keys, is regenerated with its own script and its test passes without a hand edit
- The screens pass in English and Spanish, left to right and right to left, at 200% text, in real Chrome
- npm run pmo -- check passes
