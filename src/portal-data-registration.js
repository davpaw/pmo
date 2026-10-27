import { PORTAL_ACCESS_POLICIES, policyExplanations } from '@highered/policy-engine'

export const registrationWorkspaceModel = {
  registrationSummary: [
    {
      label: 'Schedules in flight',
      value: '312',
      note: 'AI-assisted add, drop, swap, and schedule-submission workflows currently in motion.',
    },
    {
      label: 'Rules-engine holds',
      value: '46',
      note: 'Preferred schedules blocked by prerequisite, restriction, or schedule-conflict checks.',
    },
    {
      label: 'Fallback plans ready',
      value: '129',
      note: 'Students with approved B or C schedules ready if the preferred option cannot be completed.',
    },
    {
      label: 'SMS progress notices',
      value: '184',
      note: 'Automated student notifications sent for submission, fallback, waitlist, and completion milestones.',
    },
  ],
  registrationModes: ['AI schedule builder', 'Add / drop', 'Swap section', 'Fallback submission', 'Override review'],
  registrationSignals: ['Inventory pressure', 'Waitlist depth', 'Time conflict', 'Restriction flag', 'Prerequisite status'],
  searchPrompts: [
    'Build me three schedule options that fit my work schedule',
    'Show online or hybrid options for this requirement',
    'Let me edit schedule B and re-check the rules before submission',
    'Explain why schedule A failed and submit B automatically',
  ],
  requestQueues: [
    'Students whose schedule A failed and need automatic fallback submission',
    'High-demand sections where inventory pressure requires waitlist or alternate-plan routing',
    'Override or exception requests awaiting registrar review after AI guidance',
    'Students needing enrollment verification or attendance confirmation',
  ],
  rulesOutcomes: [
    'Preferred schedule passes and is submitted on the student’s behalf',
    'Schedule A fails, so schedule B is validated and submitted automatically',
    'All candidate schedules fail, return guided edits and registrar escalation paths',
    'Capacity pressure counts against room or later seat inventory even before final downstream assignment completes',
  ],
  scheduleAutomationModes: [
    'Generate schedule options A, B, and C from learner goals, constraints, and program rules',
    'Let students edit AI-proposed schedules, then re-run rule checks instantly',
    'Submit schedules in preferred order until one succeeds or all fail',
    'Notify students over SMS as validation, fallback, and final outcomes change',
  ],
  inventoryBehavior: [
    'Successful submissions consume or reserve downstream instructional inventory even before final roster assignment settles',
    'Room pressure and section demand should update as schedules are submitted, swapped, or dropped',
    'Fallback plans should avoid overcommitting capacity while still protecting the student’s best viable path',
    'Waitlist logic should respond to demand pressure created by AI-assisted submission flows',
  ],
  aiRegistrationFlow: [
    {
      label: 'Option A',
      value: 'Best-fit schedule',
      note: 'AI proposes the strongest plan based on program requirements, timing, modality, and student preferences.',
    },
    {
      label: 'Option B',
      value: 'Fallback schedule',
      note: 'Alternative sections reduce conflict, waitlist risk, or inventory contention if the first plan fails.',
    },
    {
      label: 'Option C',
      value: 'Safety schedule',
      note: 'A conservative path protects progress when high-demand sections or restrictions limit preferred choices.',
    },
    {
      label: 'SMS loop',
      value: 'Progress updates',
      note: 'Students receive milestone updates as schedules validate, submit, fail over, or need intervention.',
    },
  ],
  studentRestrictions: [
    'No classes before 10:30 AM Monday through Thursday',
    'No classes after 6:30 PM',
    'No classes on Friday',
    'Prefer online or hybrid evening options when available',
    'Keep commute to one campus on any given day',
  ],
  restrictionEditorOptions: [
    {
      label: 'No class before',
      value: '10:30 AM',
      note: 'Treat early-morning sections as blocked unless the student overrides the constraint.',
    },
    {
      label: 'No class after',
      value: '6:30 PM',
      note: 'Prevent late sections from appearing in preferred schedules unless explicitly allowed.',
    },
    {
      label: 'No Friday classes',
      value: 'On',
      note: 'Remove Friday meeting patterns from preferred schedule generation.',
    },
    {
      label: 'Work blocks',
      value: 'Mon–Thu AM',
      note: 'Protected work windows stay hard-blocked during AI schedule generation and re-checks.',
    },
  ],
  restrictionHandling: [
    'Students can declare hard constraints like work, caregiving, athletics, or no-class days',
    'AI should treat hard constraints as non-negotiable unless the student explicitly edits them',
    'Soft preferences can influence A/B/C ranking without blocking every viable schedule',
    'Every student edit should trigger an immediate rule re-check before any submission occurs',
  ],
  ruleBuilderSummary: [
    {
      label: 'Active rules',
      value: '18',
      note: 'Ordered registration rules currently evaluating schedule candidates before submission.',
    },
    {
      label: 'Fallback ladders',
      value: '3 tiers',
      note: 'Preferred schedule chains define how A, B, and C are retried when conflicts or restrictions emerge.',
    },
    {
      label: 'SMS policies',
      value: '6',
      note: 'Notification rules govern validation, fallback, waitlist, and final-submission messages.',
    },
    {
      label: 'Trace coverage',
      value: '100%',
      note: 'Every automated schedule action preserves a rule trace with reasons, alternates, and notification history.',
    },
  ],
  overrideSummary: [
    {
      label: 'Override requests',
      value: '27',
      note: 'Schedules currently awaiting advisor or registrar review after the AI exhausted standard options.',
    },
    {
      label: 'Advisor decisions',
      value: '11',
      note: 'Advisors can approve guided exceptions within delegated policy limits before registrar escalation is needed.',
    },
    {
      label: 'Registrar escalations',
      value: '8',
      note: 'Higher-risk prerequisite, time-conflict, or capacity exceptions move into registrar-owned decision queues.',
    },
    {
      label: 'Calendar-impact notices',
      value: '15',
      note: 'Approved changes that alter published meetings should trigger downstream calendar update or cancellation steps.',
    },
  ],
  ruleTypes: ['Eligibility', 'Conflict', 'Fallback', 'Inventory', 'Notification', 'Approval'],
  ruleBuilderFields: ['Program status', 'Prerequisites', 'Meeting pattern', 'Work schedule', 'Campus', 'Section demand', 'SMS preference'],
  ruleBuilderOperators: ['Equals', 'Greater than', 'Less than', 'In set', 'Conflicts with', 'Missing'],
  overrideSignals: ['Advisor review', 'Registrar approval', 'Capacity exception', 'Prerequisite waiver', 'Calendar impact'],
  overrideQueues: [
    'Advisor queue for guided exceptions that preserve progress but need human confirmation',
    'Registrar queue for seat-cap, prerequisite, time-overlap, or policy-sensitive overrides',
    'Department queue when faculty consent or program-owner signoff is required before approval',
    'Student follow-up queue when documentation, acknowledgement, or schedule edits are still needed',
  ],
  overrideWorkflows: [
    'If all AI-generated schedules fail, route the student into the lightest appropriate human-review path instead of ending in a dead stop',
    'Advisors should see the failed A/B/C options, the decision trace, and recommended exception paths before approving anything',
    'Registrar approvals should record policy basis, expiration window, and who accepted calendar or attendance impact risk',
    'Approved overrides should resubmit the selected schedule and trigger calendar updates, SMS notices, and audit-safe history automatically',
  ],
  overrideScenarios: [
    {
      label: 'Prerequisite waiver',
      owner: 'Advisor → Registrar',
      status: 'Pending approval',
      note: 'Student needs a core section this term, equivalent transfer credit is under review, and the AI could not clear the rule automatically.',
      calendarImpact: 'No calendar change until the exception is approved and the winning schedule is resubmitted.',
    },
    {
      label: 'Work-conflict exception',
      owner: 'Advisor',
      status: 'Needs student confirmation',
      note: 'The student accepts a one-day early lab conflict for the first week only after reviewing AI guidance and alternatives.',
      calendarImpact: 'Publish the chosen section plus the approved one-off exception note in the delivery trace.',
    },
    {
      label: 'Capacity overage review',
      owner: 'Registrar',
      status: 'Escalated',
      note: 'A required section is full, but degree progress and graduation timing justify an exception if room and safety floors hold.',
      calendarImpact: 'Only create events after the over-cap approval is granted and the downstream roster accepts the student.',
    },
  ],
  workflowSummary: [
    {
      label: 'Active flow tasks',
      value: '94',
      note: 'Registration orchestration should run as explicit tasks with lifecycle, ownership, and execution windows rather than hidden background side effects.',
    },
    {
      label: 'Flow steps',
      value: '6 per request',
      note: 'A typical registration request chains AI generation, rules checks, student confirmation, approval routing, submission, and notification.',
    },
    {
      label: 'Branch logic',
      value: 'Rules + outcomes',
      note: 'Step connections should branch on validation results, waitlist pressure, approval decisions, and calendar sync state.',
    },
    {
      label: 'Execution history',
      value: 'Per step',
      note: 'Every flow step should capture status, trigger source, timestamps, and output so staff can reconstruct exactly what happened.',
    },
  ],
  workflowTaskFields: ['Owner', 'Execution window', 'Trigger source', 'Security level', 'Current status', 'Last run', 'Student channel preference'],
  workflowExecutionTypes: ['Conversational intake', 'Rules evaluation', 'Decision branch', 'Advisor approval', 'Registrar approval', 'SMS notice', 'Calendar sync', 'External API handoff'],
  workflowAuthoringSummary: [
    {
      label: 'Authoring style',
      value: 'Plain English',
      note: 'Staff should be able to describe the intended workflow naturally and let AI translate it into a structured flow draft.',
    },
    {
      label: 'AI output',
      value: 'Draft graph',
      note: 'The system should infer likely steps, branches, deadlines, channels, and exception paths for review in the flow designer.',
    },
    {
      label: 'Human role',
      value: 'Review + refine',
      note: 'People should confirm the generated flow, adjust edges or approvals, and test it before activation.',
    },
    {
      label: 'Fallback',
      value: 'Manual edit',
      note: 'If the prompt is ambiguous, the designer should still open with editable draft steps instead of blocking workflow construction.',
    },
  ],
  workflowAuthoringPrompts: [
    'When a student asks for a biology-heavy schedule with no Friday classes, build A, B, and C, submit the first valid option, then text the student the result.',
    'If every option fails because of prerequisites or seat pressure, route the case to an advisor first, then to the registrar if an override is needed.',
    'If the student accepts a waitlist recommendation, hold the alternate plan until 5 PM and send reminder texts two hours before expiry.',
    'After a final schedule is submitted, sync it to the student’s school calendar and fall back to ICS export if Google or Microsoft sync fails.',
  ],
  workflowAiInferences: [
    'Infer reusable step types such as intake, rules check, approval, notification, and calendar sync from natural-language descriptions',
    'Suggest branch conditions, due windows, retry behavior, and escalation paths when the author describes outcomes rather than explicit graph edges',
    'Resolve channel intent like SMS, voice, or portal notifications into concrete flow steps while preserving editable settings',
    'Highlight ambiguities and ask for only the missing details that materially affect policy or execution safety',
  ],
  workflowDesignerOutputs: [
    {
      label: 'Generated steps',
      value: '6 nodes',
      note: 'AI drafts the core path, names each step, and attaches likely execution types and handoff context.',
    },
    {
      label: 'Generated branches',
      value: '4 edges',
      note: 'Edges connect pass, fallback, waitlist, and approval paths with editable conditions.',
    },
    {
      label: 'Open questions',
      value: '2 prompts',
      note: 'Only unresolved policy details such as timeout windows or approver scope should come back as follow-up questions.',
    },
  ],
  workflowRefinementModes: [
    'Accept the draft flow as-is and save it as a reusable template',
    'Edit nodes, edges, conditions, and timing in the visual designer after AI creates the first pass',
    'Ask AI to revise only one part of the flow, such as approvals, notifications, or waitlist behavior',
    'Run a manual test execution before activation and compare the trace against the original plain-English intent',
  ],
  workflowPrinciples: [
    'A single conversational engine should power web, SMS, and voice registration assistance so prompts, memory, and branching stay aligned',
    'Registration flows should be composed from reusable step templates instead of hard-coded one-off sequences for every scenario',
    'Availability windows should control when a flow can execute, such as add/drop periods, overnight waitlist deadlines, or advisor office hours',
    'Undo, retry, and manual test runs should be first-class capabilities so staff can safely refine or replay complex workflows',
  ],
  workflowFlowSteps: [
    {
      label: 'Step 1 · Intake',
      type: 'Conversational intake',
      note: 'Capture student intent, restrictions, program goal, and preferred channels from UI, SMS, or voice.',
    },
    {
      label: 'Step 2 · Build options',
      type: 'Rules evaluation',
      note: 'Generate schedule A, B, and C, score them, and preserve structured reasons for fit and failure.',
    },
    {
      label: 'Step 3 · Student decision',
      type: 'Decision branch',
      note: 'Accept edits, ask for confirmation, or branch into waitlist and override paths when no compliant schedule is ready.',
    },
    {
      label: 'Step 4 · Human approval',
      type: 'Advisor / Registrar approval',
      note: 'Route exception cases through delegated approvers with due windows, rationale capture, and traceable outcomes.',
    },
    {
      label: 'Step 5 · Submit and publish',
      type: 'External API handoff',
      note: 'Commit the winning schedule to downstream registration systems and create any approved calendar events.',
    },
    {
      label: 'Step 6 · Notify and monitor',
      type: 'SMS notice',
      note: 'Send progress updates, watch for sync failures or expired approvals, and reopen the task if remediation is needed.',
    },
  ],
  workflowBranches: [
    'If schedule A passes, submit immediately and close the task with a published-history record',
    'If A fails but B passes, branch through automatic fallback and preserve both the rejection and final success trace',
    'If all options fail but an override path exists, branch into advisor or registrar review with response deadlines',
    'If calendar sync fails after successful registration, open a remediation branch without rolling back the academic transaction',
  ],
  workflowExecutionHistory: [
    {
      step: 'Build options',
      status: 'Success',
      trigger: 'Student self-service',
      detail: 'Generated three schedules and marked A as blocked by work-rule conflict.',
    },
    {
      step: 'Human approval',
      status: 'Pending',
      trigger: 'Automatic escalation',
      detail: 'Capacity exception routed to registrar with 24-hour response window.',
    },
    {
      step: 'Notify and monitor',
      status: 'Queued',
      trigger: 'Approval pending',
      detail: 'SMS prepared to notify the student when approval resolves or expires.',
    },
  ],
  waitlistSummary: [
    {
      label: 'Waitlist offers',
      value: '63 active',
      note: 'High-demand sections should manage timed offers instead of passive queue positions only.',
    },
    {
      label: 'Expiry windows',
      value: '2–24 hours',
      note: 'Offer deadlines should vary by add/drop period, course urgency, and time remaining before the class starts.',
    },
    {
      label: 'Fallback holds',
      value: 'Alternate protected',
      note: 'AI should protect viable backup schedules while a student decides on a waitlist opening.',
    },
    {
      label: 'Response channels',
      value: 'SMS + portal + voice',
      note: 'Students should be able to accept, decline, or ask questions through the same conversational channels used elsewhere.',
    },
  ],
  waitlistSignals: ['Offer pending', 'Expiry risk', 'Backup held', 'Seat released', 'Student responded'],
  waitlistAuthoringPrompts: [
    'When a seat opens in a required section, text the next eligible student, give them four hours to accept, and hold their best backup schedule until the window closes.',
    'If the student declines or times out, release the hold, offer the seat to the next student, and keep the advisor informed.',
    'If the student accepts by SMS, re-check rules immediately, submit the section swap, and update the final calendar only if the registration succeeds.',
    'During the last week of add/drop, shorten response windows and escalate unresolved offers faster.',
  ],
  waitlistAiInferences: [
    'Infer eligibility checks, queue order, timeout windows, reminder timing, and alternate-plan protection from plain-language descriptions',
    'Draft offer, reminder, acceptance, decline, timeout, and escalation steps without requiring the author to hand-build every edge',
    'Recognize when acceptance should trigger a section swap, a new rules check, advisor outreach, or calendar updates',
    'Ask only for missing policy details like window length, response keywords, or who gets notified on expiry',
  ],
  waitlistFlowSteps: [
    {
      label: 'Step 1 · Detect opening',
      type: 'Inventory event',
      note: 'A dropped seat, over-cap approval, or reserved-seat release creates a new offer opportunity.',
    },
    {
      label: 'Step 2 · Rank candidates',
      type: 'Rules evaluation',
      note: 'Re-score the waitlist using eligibility, priority policy, student restrictions, and schedule fit.',
    },
    {
      label: 'Step 3 · Send offer',
      type: 'SMS notice',
      note: 'Deliver the opening with a deadline, clear response choices, and any protected alternate-plan context.',
    },
    {
      label: 'Step 4 · Capture response',
      type: 'Decision branch',
      note: 'Accept, decline, timeout, or question handling should all branch from the same conversational response path.',
    },
    {
      label: 'Step 5 · Commit change',
      type: 'External API handoff',
      note: 'If accepted, re-check the rules, submit the section add or swap, and release any backup hold as appropriate.',
    },
    {
      label: 'Step 6 · Notify and continue',
      type: 'Calendar sync',
      note: 'Update downstream calendars, advisors, and the next waitlist candidate when the outcome resolves.',
    },
  ],
  waitlistBranches: [
    'If the student accepts before expiry and the section still passes rules, complete the add or swap and publish the change',
    'If the student accepts but the rules no longer pass, preserve the audit trace, explain the failure, and route to the next best path',
    'If the student declines or times out, release the offer, keep or restore the backup plan, and advance to the next eligible candidate',
    'If no candidate can take the seat, escalate to advisor or registrar review instead of leaving the opening unmanaged',
  ],
  waitlistTimers: [
    'Send a reminder halfway through the acceptance window when the student has not responded',
    'Shorten windows automatically as term start approaches or when institutional policy requires same-day seat turnover',
    'Freeze overnight expirations when the institution prefers business-hour handling for sensitive schedule changes',
    'Record all deadline calculations with time-zone awareness so students see the right local response cutoff',
  ],
  waitlistScenarios: [
    {
      label: 'Accepted by SMS',
      status: 'Ready to submit',
      note: 'The student replies YES within two hours, the system re-checks conflicts, and the section swap proceeds automatically.',
    },
    {
      label: 'Timeout with backup held',
      status: 'Offer expired',
      note: 'No response arrives before the deadline, so the current backup schedule remains active and the next candidate receives the seat.',
    },
    {
      label: 'Advisor-assisted decision',
      status: 'Escalated',
      note: 'The student asks whether accepting the seat will delay graduation elsewhere, so the advisor joins before the offer window closes.',
    },
  ],
  waitlistExecutionHistory: [
    {
      step: 'Send offer',
      status: 'Success',
      trigger: 'Seat opened',
      detail: 'Sent SMS offer with 4-hour response deadline and protected backup schedule.',
    },
    {
      step: 'Capture response',
      status: 'Pending',
      trigger: 'Awaiting student',
      detail: 'Monitoring SMS, portal, and voice channels for accept or decline response keywords.',
    },
    {
      step: 'Notify and continue',
      status: 'Queued',
      trigger: 'Expiry branch prepared',
      detail: 'Prepared next-candidate message and advisor notice if the current offer times out.',
    },
  ],
  approvalGuardrails: [
    ...policyExplanations(PORTAL_ACCESS_POLICIES, { ids: ['portal.sod.delegated-approval-limits'] }),
    'Every override should capture rationale, approver identity, student acknowledgement when required, and any expiration or term scope',
    'Calendar publication should wait for the actual approved schedule action, not the mere existence of an open override request',
    'If an override is revoked later, the system should unwind the schedule, notify the student, and cancel or patch calendar events consistently',
  ],
  authoredRules: [
    {
      priority: 10,
      name: 'Primary schedule validation',
      type: 'Eligibility',
      condition: 'All sections satisfy prerequisites, restrictions, and student status checks',
      outcome: 'Submit schedule A immediately',
      active: true,
    },
    {
      priority: 20,
      name: 'Work-schedule conflict fallback',
      type: 'Conflict',
      condition: 'Any section in schedule A overlaps a protected work block',
      outcome: 'Reject A, validate schedule B, and explain the conflict',
      active: true,
    },
    {
      priority: 30,
      name: 'Inventory pressure reroute',
      type: 'Inventory',
      condition: 'Projected room or downstream seat pressure exceeds threshold',
      outcome: 'Preserve demand count, skip the blocked section, and submit the next viable schedule',
      active: true,
    },
    {
      priority: 40,
      name: 'Fallback SMS notification',
      type: 'Notification',
      condition: 'Schedule A fails and schedule B is submitted',
      outcome: 'Send SMS progress update with revised schedule summary and next steps',
      active: true,
    },
    {
      priority: 50,
      name: 'Human approval routing',
      type: 'Approval',
      condition: 'All candidate schedules fail but an allowed exception path exists',
      outcome: 'Route to advisor or registrar queue with trace, recommended action, and calendar-impact warning',
      active: true,
    },
  ],
  sampleDecisionTrace: {
    applicant: 'Jordan Patel · Spring 2027 registration',
    matchedRules: [
      'Primary schedule validation',
      'Work-schedule conflict fallback',
      'Fallback SMS notification',
    ],
    finalOutcome: 'Schedule B submitted + SMS sent',
    explanation: [
      'Schedule A failed because one lab overlapped the student’s locked work availability',
      'Schedule B satisfied the same academic requirements without violating timing constraints',
      'An SMS progress message confirmed the fallback submission and highlighted the updated section lineup',
    ],
  },
  sampleOverrideTrace: {
    student: 'Jordan Patel · BIO-220 registration exception',
    requestedBy: 'Student with advisor guidance',
    approvers: ['Advisor review complete', 'Registrar approval pending'],
    finalOutcome: 'Awaiting registrar decision before schedule publish',
    explanation: [
      'Schedule A, B, and C all failed because the remaining required section exceeded capacity and conflicted with a protected work block',
      'The advisor confirmed the student’s graduation timeline and attached a recommended exception path with documented alternatives reviewed',
      'The registrar must approve the capacity exception before registration submits and before any calendar event is created or updated',
    ],
  },
  scheduleComparison: [
    {
      label: 'Schedule A',
      fit: 'Best fit',
      risk: 'High conflict risk',
      status: 'Failed validation',
      classes: ['BIO-220 Tue/Thu 9:00', 'CHEM-201 Mon/Wed 13:00', 'STAT-210 Tue 18:00'],
      notes: ['Strong major alignment', 'One lab starts before the allowed time window', 'Highest preference instructors'],
      fallbackOrder: '1st preference',
      restrictionOutcome: 'Violates no-class-before restriction',
    },
    {
      label: 'Schedule B',
      fit: 'Balanced fit',
      risk: 'Low rule risk',
      status: 'Submitted',
      classes: ['BIO-220 Tue/Thu 11:00', 'CHEM-201 Mon/Wed 13:00', 'STAT-210 Online async'],
      notes: ['Same progress outcome as A', 'Stays within before/after limits', 'Lower waitlist pressure'],
      fallbackOrder: '2nd preference',
      restrictionOutcome: 'Satisfies no-class-before, no-class-after, and no-Friday restrictions',
    },
    {
      label: 'Schedule C',
      fit: 'Safety fit',
      risk: 'Lowest inventory risk',
      status: 'Standby',
      classes: ['BIO-220 Tue/Thu 14:00', 'SCI-205 Mon/Wed 15:00', 'STAT-210 Online async'],
      notes: ['Protects full-time load', 'Uses more open sections', 'Less ideal sequencing but viable'],
      fallbackOrder: '3rd preference',
      restrictionOutcome: 'Satisfies all hard restrictions with weaker preference fit',
    },
  ],
  comparisonSignals: ['Requirement coverage', 'Time conflict risk', 'Inventory pressure', 'Waitlist exposure', 'Student restriction fit'],
  calendarSyncSummary: [
    {
      label: 'Final schedule exports',
      value: 'ICS + deep links',
      note: 'Students can download a confirmed schedule or open it directly in a supported personal or school calendar account.',
    },
    {
      label: 'Supported accounts',
      value: 'Google + Microsoft',
      note: 'Primary delivery targets include personal Gmail calendars and institution-managed Office 365 accounts.',
    },
    {
      label: 'Sync trigger',
      value: 'On confirmation',
      note: 'Only the final submitted schedule should be exportable so drafts A, B, and C do not create noisy calendar clutter.',
    },
    {
      label: 'Change notices',
      value: 'SMS + calendar update',
      note: 'Adds, drops, and section swaps should notify the student and refresh subscribed calendar entries when supported.',
    },
  ],
  calendarDestinations: ['Personal Google Calendar', 'School Google Workspace account', 'Personal Outlook', 'School Office 365 account', 'Download ICS file'],
  calendarDeliveryModes: [
    'Download the final confirmed schedule as an ICS file for any personal calendar tool',
    'Open a prefilled Google Calendar flow for personal Gmail or institution-managed Google Workspace accounts',
    'Open a Microsoft calendar handoff for Outlook or school Office 365 accounts',
    'Subscribe to schedule updates so adds, drops, and approved swaps can refresh future meetings',
  ],
  calendarDeliveryFlow: [
    'Keep A, B, and C internal until one option is fully validated and submitted',
    'Publish only the winning schedule with class meetings, rooms, modality, and instructor context',
    'Let the student choose personal or school account delivery at confirmation time',
    'Preserve an export trace so staff can see when the student downloaded or synced the final schedule',
  ],
  calendarProviderStates: [
    {
      provider: 'Google Calendar',
      accountType: 'Personal Gmail',
      status: 'Connected',
      action: 'Push final schedule now',
      note: 'The student can send the confirmed schedule into a personal Google Calendar and keep update sync enabled for adds, drops, and swaps.',
    },
    {
      provider: 'Google Workspace',
      accountType: 'School account',
      status: 'Needs consent',
      action: 'Authenticate with campus identity',
      note: 'Institution-managed Google tenants may require the student to choose the school account explicitly and grant calendar-write access.',
    },
    {
      provider: 'Microsoft Outlook',
      accountType: 'Personal Microsoft account',
      status: 'Available',
      action: 'Open Microsoft handoff',
      note: 'A deep link or Microsoft calendar handoff can place the final schedule into a personal Outlook calendar without exposing draft options.',
    },
    {
      provider: 'Office 365',
      accountType: 'School account',
      status: 'Admin policy check',
      action: 'Respect tenant policy',
      note: 'School-managed Office 365 sync should honor institutional tenant controls, advisor visibility rules, and approved calendar scopes.',
    },
    {
      provider: 'ICS export',
      accountType: 'Any calendar app',
      status: 'Always available',
      action: 'Download file',
      note: 'An ICS export remains the lowest-friction fallback when live sync is unavailable or the student prefers manual import.',
    },
  ],
  calendarSyncStates: [
    'Connected accounts should show last sync time, next refresh expectation, and last successful calendar update',
    'Expired tokens or revoked consent should pause updates and offer reconnect guidance without losing the final schedule record',
    'Students should be able to disable live sync while still keeping a one-time exported copy of the final schedule',
    'Institution staff should see delivery status and failure reason without directly accessing the student’s personal calendar contents',
  ],
  calendarAuthSignals: ['Connected', 'Needs consent', 'Expired token', 'Policy blocked', 'Manual export fallback'],
  calendarPayloadSummary: [
    {
      label: 'Meeting model',
      value: 'Recurring + exceptions',
      note: 'Calendar payloads should represent normal repeating meetings as well as one-off changes such as room swaps, holiday skips, and special exams.',
    },
    {
      label: 'Source of truth',
      value: 'Section meeting pattern',
      note: 'Published calendar events should derive from the confirmed section schedule, not from student draft planning artifacts.',
    },
    {
      label: 'Update actions',
      value: 'Create, modify, cancel',
      note: 'Every add, drop, section swap, or instructor-approved change should map cleanly to an event lifecycle action.',
    },
    {
      label: 'Student notice',
      value: 'SMS + sync trace',
      note: 'Material changes should notify the student and preserve an audit-safe trail of what changed in downstream calendars.',
    },
  ],
  calendarPayloadFields: ['Course and section code', 'Meeting days and times', 'Time zone', 'Building and room', 'Instructor display name', 'Delivery mode', 'Term boundaries', 'Event status'],
  calendarRecurringPatterns: [
    'Weekly lecture, lab, or seminar meetings should publish as recurring events bounded by the term or section date range',
    'Compressed, weekend, evening, or modular classes should support nonstandard recurrence patterns without forcing fake weekly meetings',
    'Asynchronous sections should avoid misleading meeting events and publish only meaningful milestones when the institution enables them',
    'Cross-listed or linked components should preserve student clarity while still reflecting the correct instructional pattern',
  ],
  calendarExceptionScenarios: [
    {
      label: 'Room change',
      trigger: 'A Tuesday lecture moves from Science 220 to Library 104',
      calendarAction: 'Patch the affected occurrence with the new location and keep the recurring series intact',
    },
    {
      label: 'Holiday skip',
      trigger: 'A Monday class is canceled for a campus closure',
      calendarAction: 'Suppress that single occurrence and preserve the remaining series without rewriting the whole term',
    },
    {
      label: 'Make-up session',
      trigger: 'Faculty adds a replacement meeting on Saturday afternoon',
      calendarAction: 'Append a one-off event linked to the section so students see the extra meeting clearly',
    },
    {
      label: 'Final exam',
      trigger: 'The exam occurs outside the normal lecture pattern',
      calendarAction: 'Create a distinct exam event with its own time, room, and delivery instructions',
    },
  ],
  calendarResyncRules: [
    'A section swap should cancel events tied to the dropped section and create events for the replacement section in one traceable workflow',
    'A course drop should mark future meetings canceled or remove them according to the target provider capability and student preference',
    'A room or time change should patch only the impacted occurrences whenever the provider supports occurrence-level updates',
    'If provider sync fails, preserve the pending delta and retry or fall back to a fresh ICS export without losing registration truth',
  ],
  sampleCalendarPayloads: [
    {
      label: 'BIO-220 lecture series',
      pattern: 'Recurring Tue/Thu 11:00 AM–12:15 PM · Jan 13 to May 1',
      status: 'Synced',
      details: ['America/New_York', 'Science Hall 210', 'In person', 'Instructor: Dr. Rivera'],
    },
    {
      label: 'BIO-220 lab room exception',
      pattern: 'Single occurrence · Feb 17 · 11:00 AM–12:15 PM',
      status: 'Pending update',
      details: ['Room changed to Library 104', 'Original recurring series preserved', 'SMS notice queued'],
    },
    {
      label: 'CHEM-201 final exam',
      pattern: 'Standalone event · May 6 · 1:00 PM–3:00 PM',
      status: 'Ready to publish',
      details: ['Exam block', 'Testing Center B', 'Separate from lecture recurrence'],
    },
  ],
}

export const lifecycleWorkflowModel = {
  workflowStates: ['Draft', 'Simulating', 'Ready to activate', 'Active'],
  statusStates: [
    'Prospect',
    'Applicant',
    'In review',
    'More info needed',
    'Waitlisted',
    'Offered',
    'Denied',
    'Offer accepted',
    'Offer declined',
    'Enrolling',
    'Enrolled',
    'Registering',
    'Registered',
    'Active student',
  ],
  branchRules: [
    'If more information is needed, the student stays in the admissions workflow until the missing items are received and re-reviewed.',
    'If the student is waitlisted, the application remains active and can move forward later without starting over.',
    'If the institution denies the application or the student rejects the offer, the current journey closes while preserving history for future recruiting.',
    'Registration begins only after the student has accepted the offer and is fully enrolled for the term.',
  ],
  orchestrationRules: [
    'Each lifecycle step is its own child workflow with owners, rules, messages, and downstream handoffs.',
    'A parent journey should promote a child workflow to active only after every expected branch and failure path has been simulated.',
    'Simulation should cover automated paths, student-driven changes, manual-review escalations, and no-response or timeout outcomes.',
    'Publishing a new workflow version should preserve prior versions so in-flight students continue on the rules that were active when they entered.',
  ],
  simulationChecklist: [
    'Confirm the happy path, retry path, fallback path, and stop path for each child workflow.',
    'Verify owner transitions, queued notices, and rule-engine outcomes before activation.',
    'Test draft changes against term, program, seat, and policy variations without mutating live records.',
    'Require explicit promotion from draft to active after simulation coverage reaches the institution target.',
  ],
  stages: [
    {
      id: 'apply',
      label: 'Apply',
      owner: 'Student',
      outcome: 'Application started',
      note: 'The student responds to recruiting outreach or self-serves into an application path for a term or program.',
      module: 'Admissions',
      workflow: {
        label: 'Application intake workflow',
        state: 'Ready to activate',
        coverage: '12 of 12 paths pass in simulation',
        scenarios: [
          {
            label: 'Guided application start',
            path: 'Prospect responds to outreach and completes intake',
            result: 'Pass',
            note: 'Student profile, term, and program intent are captured and routed forward.',
          },
          {
            label: 'Abandoned start',
            path: 'Student stops before completion',
            result: 'Prompt again',
            note: 'Reminder workflow reopens the draft without duplicating the record.',
          },
        ],
      },
    },
    {
      id: 'recruit',
      label: 'Recruit',
      owner: 'Recruiting team',
      outcome: 'Fit and interest shaped',
      note: 'Recruiting campaigns, counselors, and AI guidance build intent before and during application submission.',
      module: 'Admissions',
      workflow: {
        label: 'Recruiting engagement workflow',
        state: 'Active',
        coverage: '9 of 9 paths pass in simulation',
        scenarios: [
          {
            label: 'Qualified prospect nurture',
            path: 'High-fit student receives tailored outreach',
            result: 'Pass',
            note: 'Campaign, counselor, and AI touchpoints stay synchronized.',
          },
          {
            label: 'No-response branch',
            path: 'Student does not engage after multiple touches',
            result: 'Recycle cohort',
            note: 'Prospect remains eligible for later campaigns without losing score history.',
          },
        ],
      },
    },
    {
      id: 'admissions_workflow',
      label: 'Admissions workflow',
      owner: 'Admissions',
      outcome: 'Application reviewed',
      note: 'Rules, readers, missing-item checks, and program gates determine whether the file can move to decision.',
      module: 'Admissions',
      workflow: {
        label: 'Admissions review workflow',
        state: 'Simulating',
        coverage: '14 of 16 paths pass in simulation',
        scenarios: [
          {
            label: 'Complete file review',
            path: 'Rules and readers clear the application for decisioning',
            result: 'Pass',
            note: 'Reader assignments, rubric scoring, and timing targets hold.',
          },
          {
            label: 'Missing transcript branch',
            path: 'File is incomplete and loops for more information',
            result: 'Pass',
            note: 'Student notice, counselor queue, and re-review loop all fire correctly.',
          },
          {
            label: 'Program gate conflict',
            path: 'Applicant misses a prerequisite or timing requirement',
            result: 'Needs review',
            note: 'Manual exception handling still needs sign-off before activation.',
          },
        ],
      },
    },
    {
      id: 'institution_decision',
      label: 'Institution decision',
      owner: 'Admissions',
      outcome: 'Offer, deny, waitlist, or more information needed',
      note: 'Decisioning returns the institutional outcome, which may continue the workflow or close it.',
      module: 'Admissions',
      workflow: {
        label: 'Decision release workflow',
        state: 'Draft',
        coverage: '6 of 10 paths modeled',
        scenarios: [
          {
            label: 'Offer release',
            path: 'Admit plus scholarship package goes out',
            result: 'Pass',
            note: 'Offer packet, acceptance window, and follow-up prompts are ready.',
          },
          {
            label: 'Waitlist release',
            path: 'Student receives hold status with next-step expectations',
            result: 'Pass',
            note: 'Re-entry path to later offer has been proven in simulation.',
          },
          {
            label: 'Denial and appeal path',
            path: 'Closed decision with preserved history',
            result: 'Build next',
            note: 'Appeal and counselor follow-up branches still need simulation.',
          },
        ],
      },
    },
    {
      id: 'student_decision',
      label: 'Student decision',
      owner: 'Student',
      outcome: 'Accept or reject offer',
      note: 'The student reviews the offer, scholarship, timing, and obligations before choosing whether to move forward.',
      module: 'Enrollment',
      workflow: {
        label: 'Offer response workflow',
        state: 'Ready to activate',
        coverage: '8 of 8 paths pass in simulation',
        scenarios: [
          {
            label: 'Offer accepted',
            path: 'Student commits within the response window',
            result: 'Pass',
            note: 'Deposit, identity, and welcome tasks are queued immediately.',
          },
          {
            label: 'Offer declined',
            path: 'Student rejects the offer',
            result: 'Pass',
            note: 'The record closes cleanly and future recruiting eligibility remains intact.',
          },
        ],
      },
    },
    {
      id: 'acknowledge',
      label: 'Acknowledge',
      owner: 'Institution',
      outcome: 'Congratulate or confirm outcome',
      note: 'The institution acknowledges the student’s choice, celebrates an acceptance, or confirms that the record is closed.',
      module: 'Enrollment',
      workflow: {
        label: 'Acknowledgement workflow',
        state: 'Active',
        coverage: '5 of 5 paths pass in simulation',
        scenarios: [
          {
            label: 'Congratulations branch',
            path: 'Accepted student receives next-step guidance',
            result: 'Pass',
            note: 'Tone, timing, and channel preferences are all validated.',
          },
          {
            label: 'Closed outcome branch',
            path: 'Declined student receives a respectful closure',
            result: 'Pass',
            note: 'No downstream enrollment tasks are created.',
          },
        ],
      },
    },
    {
      id: 'enroll',
      label: 'Enroll',
      owner: 'Registrar and student',
      outcome: 'Matriculation begins',
      note: 'Offer acceptance becomes term-specific matriculation with deposits, identity, readiness, and onboarding tasks.',
      module: 'Enrollment',
      workflow: {
        label: 'Matriculation workflow',
        state: 'Simulating',
        coverage: '11 of 13 paths pass in simulation',
        scenarios: [
          {
            label: 'Standard matriculation',
            path: 'Identity, deposit, and onboarding finish on time',
            result: 'Pass',
            note: 'Student moves to enrollment readiness without manual intervention.',
          },
          {
            label: 'Deposit waiver path',
            path: 'Waiver or sponsorship replaces payment',
            result: 'Pass',
            note: 'Finance and registrar records stay aligned.',
          },
          {
            label: 'Identity verification issue',
            path: 'Student cannot complete identity setup',
            result: 'Needs review',
            note: 'Exception queue and recovery timeline need one more simulation pass.',
          },
        ],
      },
    },
    {
      id: 'enrollment_workflow',
      label: 'Enrollment workflow',
      owner: 'Enrollment operations',
      outcome: 'Ready for class registration',
      note: 'Readiness checks determine whether the student is fully enrolled and permitted to move into registration.',
      module: 'Enrollment',
      workflow: {
        label: 'Enrollment readiness workflow',
        state: 'Ready to activate',
        coverage: '10 of 10 paths pass in simulation',
        scenarios: [
          {
            label: 'All-clear release',
            path: 'Student clears every required readiness item',
            result: 'Pass',
            note: 'Registration permission posts immediately.',
          },
          {
            label: 'Hold remains',
            path: 'Health, finance, or policy hold blocks release',
            result: 'Pass',
            note: 'Student sees the hold reason and guided next action.',
          },
        ],
      },
    },
    {
      id: 'register',
      label: 'Register',
      owner: 'Student',
      outcome: 'Schedule requested',
      note: 'The student selects classes directly or works with AI to generate and adjust schedule options.',
      module: 'Registration',
      workflow: {
        label: 'Schedule request workflow',
        state: 'Active',
        coverage: '10 of 10 paths pass in simulation',
        scenarios: [
          {
            label: 'AI schedule draft accepted',
            path: 'Student chooses option A, B, or C',
            result: 'Pass',
            note: 'Selections feed directly into rules validation.',
          },
          {
            label: 'Student edits restrictions',
            path: 'No Friday or no early classes updates the request',
            result: 'Pass',
            note: 'Restrictions persist and the new draft re-enters validation.',
          },
        ],
      },
    },
    {
      id: 'registration_workflow',
      label: 'Registration workflow',
      owner: 'Registration rules engine',
      outcome: 'Seat checks and submission',
      note: 'Rules, schedule fit, seats, waitlists, restrictions, and approvals determine whether the schedule can be finalized.',
      module: 'Registration',
      workflow: {
        label: 'Rules and submission workflow',
        state: 'Simulating',
        coverage: '15 of 17 paths pass in simulation',
        scenarios: [
          {
            label: 'Primary schedule succeeds',
            path: 'Option A passes rules and seat checks',
            result: 'Pass',
            note: 'Submission, notices, and schedule confirmation are ready.',
          },
          {
            label: 'Fallback schedule succeeds',
            path: 'Option A fails and option B is submitted instead',
            result: 'Pass',
            note: 'Student receives SMS progress and the fallback trace is preserved.',
          },
          {
            label: 'No valid schedule remains',
            path: 'A, B, and C all fail or waitlist',
            result: 'Needs review',
            note: 'Advisor escalation and multi-waitlist balancing still need final simulation.',
          },
        ],
      },
    },
    {
      id: 'student_status',
      label: 'Student status',
      owner: 'Student system',
      outcome: 'Registered and active status shown',
      note: 'The platform publishes the resulting state so the student and staff can see whether the learner is enrolled, registered, waitlisted, or blocked.',
      module: 'Registration',
      workflow: {
        label: 'Status publication workflow',
        state: 'Ready to activate',
        coverage: '7 of 7 paths pass in simulation',
        scenarios: [
          {
            label: 'Registered student update',
            path: 'Confirmed schedule posts to portals and calendars',
            result: 'Pass',
            note: 'Student, advisor, and staff views stay synchronized.',
          },
          {
            label: 'Blocked status update',
            path: 'Hold or waitlist prevents final registration',
            result: 'Pass',
            note: 'The status page shows the next best action instead of a dead end.',
          },
        ],
      },
    },
  ],
}

export const recordsWorkspaceModel = {
  recordSummary: [
    {
      label: 'Transcript requests',
      value: '74',
      note: 'Official and unofficial transcript actions currently in progress or awaiting release.',
    },
    {
      label: 'Grade review cases',
      value: '18',
      note: 'Learner or faculty record questions requiring registrar or academic follow-up.',
    },
    {
      label: 'Attendance exceptions',
      value: '42',
      note: 'Protected attendance or participation records needing correction or verification.',
    },
    {
      label: 'Disclosure checks',
      value: '11',
      note: 'Requests currently waiting on FERPA-aware review before release or sharing.',
    },
  ],
  recordViews: ['Transcript history', 'Attendance timeline', 'Grade review workflow', 'Document release', 'Audit trace'],
  disclosureSignals: ['FERPA restriction', 'Consent status', 'Hold or sanction', 'Manual review flag', 'Access trace required'],
  recordQueues: [
    'Students requesting transcript delivery or credential verification',
    'Grade disputes or correction requests awaiting review',
    'Attendance exceptions needing faculty or registrar confirmation',
    'Protected-record disclosures requiring policy validation before release',
  ],
  auditControls: [
    'Every protected-record view and change is audit logged',
    'Disclosure decisions preserve consent and purpose context',
    'Historical versions remain traceable without exposing unauthorized edits',
    'Release workflows separate self-service visibility from controlled institutional disclosure',
  ],
}

export const studentHealthWorkspaceModel = {
  careSummary: [
    {
      label: 'Open triage cases',
      value: '18',
      note: 'Students awaiting intake review, follow-up, or escalation.',
    },
    {
      label: 'Today appointments',
      value: '42',
      note: 'Virtual and in-person visits scheduled across clinical staff.',
    },
    {
      label: 'Care-plan follow-ups',
      value: '27',
      note: 'Students needing outreach, refill review, or care continuity check-ins.',
    },
    {
      label: 'Privacy flags',
      value: '6',
      note: 'Records or disclosures requiring additional HIPAA/FERPA handling.',
    },
  ],
  visitModes: ['In-person visit', 'Virtual visit', 'Secure message', 'SMS reminder', 'Care escalation'],
  careQueues: [
    'Students with unresolved health intake forms',
    'Students needing nurse follow-up after class absence or intervention',
    'Students with medication or accommodation coordination tasks',
    'Students requiring protected-record review before sharing information',
  ],
  careSignals: [
    'Urgency level',
    'Continuity-of-care status',
    'Appointment adherence',
    'Accommodation coordination',
    'Disclosure sensitivity',
  ],
  privacyControls: [
    'Protected health record segregation',
    'Purpose-based disclosure checks',
    'Session transcript controls',
    'Audited access history',
  ],
}

export const safetyWorkspaceModel = {
  responseSummary: [
    {
      label: 'Open incidents',
      value: '14',
      note: 'Active safety, conduct, or welfare incidents requiring monitoring or response.',
    },
    {
      label: 'Dispatches today',
      value: '27',
      note: 'Calls, escorts, wellness checks, and event-related field responses.',
    },
    {
      label: 'Access alerts',
      value: '9',
      note: 'Badge, door, or building-access anomalies needing review.',
    },
    {
      label: 'Escalations',
      value: '5',
      note: 'Cases requiring leadership, health, residence, or external coordination.',
    },
  ],
  incidentQueues: [
    'Open student conduct or welfare incidents',
    'Pending follow-up after patrol or dispatch response',
    'Facilities or access-control issues impacting safety coverage',
    'Cross-functional cases needing residence, health, or academic coordination',
  ],
  responseModes: ['Dispatch', 'Patrol', 'Escort', 'Wellness check', 'Mass notification', 'Case follow-up'],
  safetySignals: [
    'Severity level',
    'Location risk',
    'Repeat incident pattern',
    'After-hours coverage',
    'Cross-team dependency',
  ],
  privacyControls: [
    'Need-to-know access control',
    'Protected incident note segregation',
    'Audited disclosure history',
    'Role-scoped cross-team coordination',
  ],
}

export const dormWorkspaceModel = {
  housingSummary: [
    {
      label: 'Occupied beds',
      value: '1,842',
      note: 'Students currently assigned across residence halls and themed housing.',
    },
    {
      label: 'Open assignments',
      value: '73',
      note: 'Students awaiting placement, reassignment, or roommate resolution.',
    },
    {
      label: 'Maintenance issues',
      value: '29',
      note: 'Housing-related facilities issues affecting student experience or capacity.',
    },
    {
      label: 'Conduct / care cases',
      value: '11',
      note: 'Resident support or escalation items involving residence life staff.',
    },
  ],
  housingQueues: [
    'Students needing assignment before move-in deadline',
    'Room change requests and roommate conflict follow-up',
    'Maintenance or safety issues affecting occupancy',
    'Resident care cases needing housing, health, or conduct coordination',
  ],
  housingSignals: [
    'Occupancy rate',
    'Roommate fit',
    'Meal-plan attachment',
    'Move-in readiness',
    'Resident support risk',
  ],
  housingModes: ['Self-service room selection', 'Housing assignment', 'Resident support', 'RA intervention', 'Move-in coordination'],
  connectedServices: ['Meal plans', 'Student ID access', 'Campus Safety', 'Facilities', 'Student Health'],
  housingQuestionCards: [
    {
      label: 'Maintenance',
      audience: 'Resident / housing operations',
      prompts: [
        'What maintenance issues are open for this room, floor, or building and what is the ETA?',
      ],
    },
    {
      label: 'Roommate pairing',
      audience: 'Resident / housing operations',
      prompts: [
        'How strong is this roommate match based on habits, schedules, and preferences?',
      ],
    },
    {
      label: 'Floor and neighbor issues',
      audience: 'Resident / residence life',
      prompts: [
        'What active floor or neighbor concerns need mediation, follow-up, or reassignment?',
      ],
    },
    {
      label: 'Security',
      audience: 'Resident / campus safety',
      prompts: [
        'What security signals or incidents should influence this housing decision?',
      ],
    },
    {
      label: 'Lock outs',
      audience: 'Resident / residence life',
      prompts: [
        'How often are lock outs happening and what actions are available right now?',
      ],
    },
    {
      label: 'Room selection',
      audience: 'Incoming or returning resident',
      prompts: [
        'Which rooms are available that satisfy the student profile and housing rules?',
      ],
    },
    {
      label: 'Cost',
      audience: 'Resident / finance-aware',
      prompts: [
        'What is the true housing cost by option after aid, meal plans, and fees?',
      ],
    },
    {
      label: 'Building amenities',
      audience: 'Resident / family decision support',
      prompts: [
        'Which amenities are included in this building and what is currently unavailable?',
      ],
    },
    {
      label: 'Location on campus',
      audience: 'Resident / navigation aware',
      prompts: [
        'How does this building location compare for class access, dining, and daily travel?',
      ],
    },
    {
      label: 'Class mix',
      audience: 'Resident / academic fit',
      prompts: [
        'What class-year or student mix is typical in this building, floor, or wing?',
      ],
    },
    {
      label: 'School, athletics, or other affiliation',
      audience: 'Resident / program fit',
      prompts: [
        'Which affiliations (school, athletics, learning community, special program) are represented here?',
      ],
    },
    {
      label: 'Building age',
      audience: 'Resident / facilities aware',
      prompts: [
        'How old is the building and what renovation history should be considered?',
      ],
    },
    {
      label: 'Reviews',
      audience: 'Resident / decision support',
      prompts: [
        'What do resident reviews and satisfaction trends say about this location?',
      ],
    },
    {
      label: 'Transportation access',
      audience: 'Resident / commuter-aware',
      prompts: [
        'How easy is access to buses, shuttles, parking, and off-campus transit from here?',
      ],
    },
    {
      label: 'Room size',
      audience: 'Resident / assignment support',
      prompts: [
        'How does room size compare across available options and occupancy types?',
      ],
    },
    {
      label: 'Room layout',
      audience: 'Resident / assignment support',
      prompts: [
        'What layout options are available and how do they affect fit for the resident profile?',
      ],
    },
  ],
}
