/**
 * Fixture data for the requests domain: the consent vocabulary and the
 * proposals that wait for a person to decide them. The vocabulary mirrors the
 * real contracts so the pilot can be rebound to `packages/platform-server`
 * without renaming.
 */

import { ROLE_DIRECTORY } from '@highered/pilot-kernel'

/** Which role decides each kind of proposal. */
export const APPROVER_FOR = Object.freeze({ 'program-change': 'advisor', overload: 'advisor', capacity: 'registrar' })

export const CONSENT_SCOPES = Object.freeze([
  { id: 'ai-context:registration', label: 'Registration', releases: 'Enrolled courses, waitlist positions and registration holds.', hidden: 'Grades, health and conduct records.' },
  { id: 'ai-context:financial', label: 'Financial', releases: 'Balance owed, due dates and aid status.', hidden: 'Bank details, SSN and household income.' },
  { id: 'ai-context:schedule', label: 'Schedule', releases: 'Class times and the schedule preferences you set.', hidden: 'Where you live and who you meet.' },
  { id: 'ai-context:guidance', label: 'Guidance', releases: 'Your current task and past suggestions, used to rank next steps.', hidden: 'Free-text notes to your advisor.' },
  { id: 'records-release', label: 'Staff record access', releases: 'Lets your advisor open your academic plan to review a request you made.', hidden: 'Health records, which advisors can never open.' },
])

export const DEFAULT_CONSENT = Object.freeze({
  'ai-context:registration': true,
  'ai-context:financial': false,
  'ai-context:schedule': true,
  'ai-context:guidance': true,
  'records-release': true,
})

/** What each scope lets the AI see, and what stays withheld from it. */
export const SCOPE_FIELDS = Object.freeze({
  'ai-context:registration': { sent: ['enrolledCourses', 'waitlistPositions', 'registrationHolds'], withheld: ['grades', 'healthRecords', 'conductRecords'] },
  'ai-context:financial': { sent: ['balanceDue', 'dueDate', 'aidStatus'], withheld: ['bankDetails', 'ssn', 'householdIncome'] },
  'ai-context:schedule': { sent: ['classTimes', 'schedulePreferences'], withheld: ['housing', 'location'] },
  'ai-context:guidance': { sent: ['currentTask', 'priorSuggestions'], withheld: ['advisorNotes'] },
  'records-release': { sent: [], withheld: ['healthRecords'] },
})
export const ALWAYS_WITHHELD = Object.freeze(['name', 'studentId', 'email', 'dateOfBirth'])

/** Proposals already in the advisor's queue before the demo starts. */
export const seedProposals = (clock = () => new Date()) => {
  const ago = (minutes) => new Date(clock().getTime() - minutes * 60_000).toISOString()
  return [
    {
      id: 'prop-seed-1', kind: 'overload', title: 'Credit overload: 19 credits', subjectName: 'Jordan Lee', subjectIsYou: false,
      requestedAt: ago(95), due: '2h', status: 'pending', approverRole: 'advisor', scopes: ['records-release'],
      plan: ['Raise the Fall load from 15 to 19 credits', 'Add BIO 330 (Ecology) to the schedule'],
      rationale: ['On track with a 3.7 GPA', 'BIO 330 is only offered in Fall'],
      citations: ['Catalog §4.2 Credit limits', 'Degree map: Biology B.S.'],
      impact: { graduation: 'May 2028 (unchanged)', aid: 'No change', tuition: '+$0 (flat-rate band)', seats: 'BIO 330 · 6 seats left' },
      trace: [
        { rule: 'Overload above 18 credits needs advisor approval', outcome: 'needs-review' },
        { rule: 'Requester cannot approve their own request', outcome: 'pass' },
      ],
      decision: null, closedReason: null,
      timeline: [{ at: ago(95), label: 'Jordan Lee asked for a credit overload' }, { at: ago(94), label: 'Policy: advisor approval required' }],
    },
    {
      id: 'prop-seed-2', kind: 'program-change', title: 'Program change: Psychology to Neuroscience', subjectName: 'Sam Patel', subjectIsYou: false,
      requestedAt: ago(1500), due: '1d', status: 'pending', approverRole: 'advisor', scopes: ['records-release'],
      plan: ['Move Sam to Neuroscience B.S.', 'Apply 12 completed credits to the new degree map'],
      rationale: ['12 of 15 completed credits transfer', 'Graduation date moves from May 2028 to December 2028'],
      citations: ['Catalog §2.7 Program changes', 'Transfer rules: internal'],
      impact: { graduation: 'December 2028 (one term later)', aid: 'Aid remains eligible', tuition: '+$1,180 estimated', seats: 'NEUR 200 · 4 seats left' },
      trace: [
        { rule: 'Program change needs advisor approval', outcome: 'needs-review' },
        { rule: 'Graduation moves later: show simulation to the approver', outcome: 'info' },
        { rule: 'Requester cannot approve their own request', outcome: 'pass' },
      ],
      decision: null, closedReason: null,
      timeline: [{ at: ago(1500), label: 'Sam Patel asked to change program' }, { at: ago(1498), label: 'Policy: advisor approval required' }],
    },
  ]
}

export const buildProgramChange = ({ at, id }) => ({
  id, kind: 'program-change', title: 'Program change: Biology to Computer Science', subjectName: ROLE_DIRECTORY.student.person, subjectIsYou: true,
  requestedAt: at, due: '4h', status: 'pending', approverRole: 'advisor', scopes: ['records-release'],
  plan: [
    'Move to Computer Science B.S. for Fall 2026',
    'Apply 18 completed credits (MATH 220, ENG 150, 2 electives) to the new degree map',
    'Add CS 1100 and CS 1200 to the Spring schedule',
  ],
  rationale: ['Requested graduation by May 2029', 'Needs 6 terms; 6 are available', 'Credits that do not apply: BIO 310, CHEM 202'],
  citations: ['Catalog §2.7 Program changes', 'Degree map: Computer Science B.S.'],
  impact: { graduation: 'May 2029 (on time)', aid: 'No change to current aid', tuition: '+$0', seats: 'CS 1100 · 2 seats left' },
  trace: [
    { rule: 'Program change needs advisor approval', outcome: 'needs-review' },
    { rule: 'Graduation date is inside the stated limit (May 2029)', outcome: 'pass' },
    { rule: 'Requester cannot approve their own request', outcome: 'pass' },
  ],
  decision: null, closedReason: null,
  timeline: [{ at, label: 'Program change to Computer Science requested' }, { at, label: 'Policy: advisor approval required' }],
})

export const REQUEST_ERRORS = Object.freeze({
  CONSENT_REQUIRED: { title: 'Needs your permission', message: 'This answer uses information you have not shared with the assistant.', action: 'Turn on the missing permission, or ask something that does not need it.' },
  CONSENT_WITHDRAWN: { title: 'Closed: permission withdrawn', message: 'You turned off staff record access, so your advisor can no longer review this request.', action: 'Turn staff record access back on and send the request again.' },
})
