/**
 * Fixture data for the pilot prototype. Vocabulary (consent scopes, error codes,
 * persona names, the program-change scenario) mirrors the real contracts so the
 * prototype can be rebound to `packages/platform-server` without renaming.
 */

import { GLOBAL_THEME_IDS } from '@highered/shared-personalization'

/**
 * Themes come from the shared token contract, so the pilot offers exactly what
 * the other surfaces do. `daylight` is the default and is not a stored choice.
 */
export const THEME_IDS = Object.freeze(['daylight', ...GLOBAL_THEME_IDS])
const THEME_LABELS = Object.freeze({ daylight: 'Daylight', midnight: 'Midnight', busmap: 'BusMap', forest: 'Forest', sunset: 'Sunset', access: 'High contrast' })
export const THEME_OPTIONS = Object.freeze(THEME_IDS.map((id) => ({ id, label: THEME_LABELS[id] || id })))

export const STUDENT = Object.freeze({ id: 'student-1', name: 'Alex Rivera', program: 'Biology B.S.', term: 'Fall 2026' })
export const ADVISOR = Object.freeze({ id: 'advisor-1', name: 'Dana Whitfield', role: 'Academic advisor' })

export const ROLES = Object.freeze({
  student: Object.freeze({ id: 'student', label: 'Student', person: STUDENT.name, title: `${STUDENT.program} · ${STUDENT.term}`, landing: 'home' }),
  advisor: Object.freeze({ id: 'advisor', label: 'Advisor', person: ADVISOR.name, title: ADVISOR.role, landing: 'inbox' }),
  policy: Object.freeze({ id: 'policy', label: 'Policy author', person: 'Priya Raman', title: 'Policy author', landing: 'studio' }),
  registrar: Object.freeze({ id: 'registrar', label: 'Registrar', person: 'Marcus Oyelaran', title: 'Registrar and policy reviewer', landing: 'inbox' }),
  auditor: Object.freeze({ id: 'auditor', label: 'Auditor', person: 'Hana Kobayashi', title: 'Internal auditor', landing: 'audit' }),
  admin: Object.freeze({ id: 'admin', label: 'Operations', person: 'Sam Okafor', title: 'Institution administrator', landing: 'ops' }),
  executive: Object.freeze({ id: 'executive', label: 'Executive', person: 'Elena Brooks', title: 'Provost', landing: 'forecast' }),
  applicant: Object.freeze({ id: 'applicant', label: 'Applicant', person: 'Jamie Okoye', title: 'Applying to Biology B.S. · Spring 2027', landing: 'journey' }),
  admissions: Object.freeze({ id: 'admissions', label: 'Admissions', person: 'Rosa Delgado', title: 'Admissions reviewer', landing: 'applications' }),
  aid: Object.freeze({ id: 'aid', label: 'Financial aid', person: 'Tomas Whitaker', title: 'Financial aid officer', landing: 'aid' }),
})

const DECISIONS = Object.freeze({ id: 'inbox', label: 'Decisions', icon: '✓' })
const STUDIO = Object.freeze({ id: 'studio', label: 'Policy studio', icon: '§' })

export const ROUTES = Object.freeze({
  student: Object.freeze([
    { id: 'home', label: 'Home', icon: '⌂' },
    { id: 'schedule', label: 'Schedule', icon: '▦' },
    { id: 'requests', label: 'Requests', icon: '⇄' },
    { id: 'progress', label: 'Degree progress', icon: '◔' },
    { id: 'money', label: 'Money', icon: '$' },
    { id: 'trust', label: 'Privacy', icon: '◐' },
  ]),
  advisor: Object.freeze([DECISIONS]),
  registrar: Object.freeze([DECISIONS, STUDIO, { id: 'enrollment', label: 'Enrollment', icon: '☷' }]),
  policy: Object.freeze([STUDIO]),
  auditor: Object.freeze([{ id: 'audit', label: 'Audit', icon: '⌕' }]),
  admin: Object.freeze([{ id: 'ops', label: 'Operations', icon: '⚙' }, STUDIO]),
  executive: Object.freeze([{ id: 'forecast', label: 'Forecast', icon: '↗' }]),
  applicant: Object.freeze([{ id: 'journey', label: 'My application', icon: '→' }, { id: 'notices', label: 'Notices', icon: '✉' }]),
  admissions: Object.freeze([{ id: 'applications', label: 'Applications', icon: '☰' }]),
  aid: Object.freeze([{ id: 'aid', label: 'Aid packages', icon: '$' }]),
})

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

export const ERRORS = Object.freeze({
  CONSENT_REQUIRED: { title: 'Needs your permission', message: 'This answer uses information you have not shared with the assistant.', action: 'Turn on the missing permission, or ask something that does not need it.' },
  CONSENT_WITHDRAWN: { title: 'Closed: permission withdrawn', message: 'You turned off staff record access, so your advisor can no longer review this request.', action: 'Turn staff record access back on and send the request again.' },
  ACCESS_REASON_REQUIRED: { title: 'Reason needed', message: 'Opening or deciding on a student record needs a reason, and the student can see it.', action: 'Add a short reason and continue.' },
  POLICY_DENIED: { title: 'Not allowed by policy', message: 'A rule blocks this action for your role.', action: 'Open the policy trace to see which rule applied.' },
  RATE_LIMITED: { title: 'Slow down for a moment', message: 'Too many requests were sent in a short time.', action: 'Wait a few seconds and try again.' },
  NOT_AVAILABLE: { title: 'Not available yet', message: 'This part of the platform is not connected in the pilot.', action: 'Use the inbox or ask in plain language instead.' },
  LEDGER_INTEGRITY: { title: 'Changes are paused', message: 'The audit record failed its integrity check, so nothing that needs to be recorded can be saved or opened.', action: 'Operations must recover the record. Viewing still works.' },
  SEPARATION_OF_DUTIES: { title: 'Someone else must do this', message: 'The person who wrote a change cannot review it, and nobody can review twice.', action: 'Ask a different reviewer.' },
  OUT_OF_RANGE: { title: 'Value out of range', message: 'The value must be a whole number inside the allowed range.', action: 'Pick a value inside the range.' },
  NO_CHANGE: { title: 'Nothing to change', message: 'The new value matches the current policy.', action: 'Pick a different value.' },
  DRAFT_EXISTS: { title: 'A draft is already open', message: 'Only one open draft is allowed for each policy.', action: 'Finish or reject the open draft first.' },
  NOT_SIMULATED: { title: 'Simulate first', message: 'A change must be replayed against past cases before it goes to review.', action: 'Run the simulation, then submit.' },
  INVARIANT_VIOLATION: { title: 'A safeguard check failed', message: 'This value breaks a hard limit on the policy, so it cannot go to review.', action: 'Change the value so every safeguard check passes, then simulate again.' },
  ALREADY_REVIEWED: { title: 'Already reviewed', message: 'You have already recorded a review on this draft.', action: 'Another reviewer is needed.' },
  STALE_DRAFT: { title: 'Policy has changed', message: 'The policy was updated after this draft was written.', action: 'Start a new draft from the current version.' },
  NOT_READY: { title: 'Not ready yet', message: 'This step is not available in the draft\u2019s current state.', action: 'Check the draft status.' },
  ALREADY_PROPOSED: { title: 'Already proposed', message: 'This recommendation is already waiting for a decision.', action: 'Open the registrar queue to see it.' },
  NO_SEATS: { title: 'No seats left', message: 'Every seat for this program and term is already offered.', action: 'Waitlist the applicant, or wait for an offer to be declined.' },
  NOT_ENROLLED: { title: 'Not ready to register', message: 'Registration opens after the matriculation checklist is complete.', action: 'Finish each item on the checklist.' },
  HOLD_BLOCKS_REGISTRATION: { title: 'A hold blocks registration', message: 'An open hold must be cleared by its owner before you can register.', action: 'Open the hold to see who clears it.' },
})

export const QUESTIONS = Object.freeze([
  { text: 'What should I do next?', needs: 'ai-context:guidance' },
  { text: 'Switch me to computer science and graduate by May 2029', needs: 'ai-context:registration' },
  { text: 'Where is my request?', needs: 'ai-context:registration' },
  { text: 'What is left to graduate?', needs: 'ai-context:registration' },
  { text: 'What do I owe?', needs: 'ai-context:financial' },
])

export const TODAY = Object.freeze([
  { time: '10:30', title: 'BIO 210 · Cell Biology', place: 'Hale 114' },
  { time: '13:00', title: 'Advising check-in', place: 'Virtual' },
  { time: '15:30', title: 'CHEM 201 · Lab', place: 'Science 2' },
])

export const SCHEDULE_OPTIONS = Object.freeze([
  {
    id: 'A', name: 'Mornings, light Fridays', credits: 15,
    courses: [
      { code: 'BIO 310', title: 'Genetics', time: 'MWF 9:00' },
      { code: 'CHEM 202', title: 'Organic Chemistry II', time: 'TR 9:30' },
      { code: 'MATH 220', title: 'Statistics', time: 'MWF 10:00' },
      { code: 'ENG 150', title: 'Scientific Writing', time: 'TR 11:00' },
    ],
    met: ['Hard: no class after 5pm', 'Hard: 12–18 credits', 'Soft: nothing before 9am'],
    tradeoffs: ['Soft: Friday off (not met)'],
    trace: [
      { rule: 'All prerequisites complete', outcome: 'pass' },
      { rule: 'No time conflicts', outcome: 'pass' },
      { rule: 'Seats available in every section', outcome: 'pass' },
    ],
  },
  {
    id: 'B', name: 'Fridays free', credits: 14,
    courses: [
      { code: 'BIO 310', title: 'Genetics', time: 'MTR 11:00' },
      { code: 'CHEM 202', title: 'Organic Chemistry II', time: 'TR 13:00' },
      { code: 'MATH 220', title: 'Statistics', time: 'MTR 14:00' },
      { code: 'ART 110', title: 'Drawing', time: 'MT 15:30' },
    ],
    met: ['Hard: no class after 5pm', 'Hard: 12–18 credits', 'Soft: Friday off'],
    tradeoffs: ['Soft: nothing before 9am (met)', 'Soft: 2 afternoon labs'],
    trace: [
      { rule: 'All prerequisites complete', outcome: 'pass' },
      { rule: 'No time conflicts', outcome: 'pass' },
      { rule: 'Seats available in every section', outcome: 'info', note: 'ART 110 has 2 seats left' },
    ],
  },
  {
    id: 'C', name: 'Fastest to graduate', credits: 18,
    courses: [
      { code: 'BIO 310', title: 'Genetics', time: 'MWF 9:00' },
      { code: 'BIO 330', title: 'Ecology', time: 'TR 9:30' },
      { code: 'CHEM 202', title: 'Organic Chemistry II', time: 'TR 13:00' },
      { code: 'MATH 220', title: 'Statistics', time: 'MWF 10:00' },
      { code: 'PHYS 150', title: 'Physics for Life Sciences', time: 'MWF 13:00' },
    ],
    met: ['Hard: 12–18 credits', 'Soft: finishes May 2028'],
    tradeoffs: ['Soft: Friday off (not met)', 'Heavy load: 18 credits'],
    trace: [
      { rule: 'All prerequisites complete', outcome: 'pass' },
      { rule: 'No time conflicts', outcome: 'pass' },
      { rule: 'Credit overload (18) needs no approval at your standing', outcome: 'info' },
    ],
  },
])

/**
 * Generated once an advisor approves the student's program change: the same
 * hard limits and preferences, re-solved against the Computer Science degree
 * map. CS 1100 and CS 1200 are the two classes the approved plan adds.
 */
export const CS_SCHEDULE_OPTIONS = Object.freeze([
  {
    id: 'CS-A', name: 'Mornings, light Fridays', credits: 15,
    courses: [
      { code: 'CS 1100', title: 'Introduction to Computing', time: 'MWF 9:00' },
      { code: 'CS 1200', title: 'Programming and Problem Solving', time: 'TR 9:30' },
      { code: 'MATH 230', title: 'Discrete Mathematics', time: 'MWF 10:00' },
      { code: 'PHIL 210', title: 'Ethics of Technology', time: 'TR 11:00' },
    ],
    met: ['Hard: no class after 5pm', 'Hard: 12–18 credits', 'Soft: nothing before 9am'],
    tradeoffs: ['Soft: Friday off (not met)'],
    trace: [
      { rule: 'CS 1100 and CS 1200 meet the Computer Science core', outcome: 'pass' },
      { rule: 'No time conflicts', outcome: 'pass' },
      { rule: 'Seats available in every section', outcome: 'info', note: 'CS 1100 has 2 seats left' },
    ],
  },
  {
    id: 'CS-B', name: 'Fridays free', credits: 14,
    courses: [
      { code: 'CS 1100', title: 'Introduction to Computing', time: 'MTR 11:00' },
      { code: 'CS 1200', title: 'Programming and Problem Solving', time: 'TR 13:00' },
      { code: 'MATH 230', title: 'Discrete Mathematics', time: 'MTR 14:00' },
      { code: 'PHIL 210', title: 'Ethics of Technology', time: 'MT 15:30' },
    ],
    met: ['Hard: no class after 5pm', 'Hard: 12–18 credits', 'Soft: Friday off'],
    tradeoffs: ['Soft: nothing before 9am (met)', 'Soft: 3 afternoon classes'],
    trace: [
      { rule: 'CS 1100 and CS 1200 meet the Computer Science core', outcome: 'pass' },
      { rule: 'No time conflicts', outcome: 'pass' },
      { rule: 'Seats available in every section', outcome: 'info', note: 'CS 1100 has 2 seats left' },
    ],
  },
  {
    id: 'CS-C', name: 'Fastest to graduate', credits: 18,
    courses: [
      { code: 'CS 1100', title: 'Introduction to Computing', time: 'MWF 9:00' },
      { code: 'CS 1200', title: 'Programming and Problem Solving', time: 'TR 9:30' },
      { code: 'CS 1250', title: 'Computer Organization', time: 'TR 13:00' },
      { code: 'MATH 230', title: 'Discrete Mathematics', time: 'MWF 10:00' },
      { code: 'PHIL 210', title: 'Ethics of Technology', time: 'MWF 13:00' },
    ],
    met: ['Hard: 12–18 credits', 'Soft: finishes May 2029'],
    tradeoffs: ['Soft: Friday off (not met)', 'Heavy load: 18 credits'],
    trace: [
      { rule: 'CS 1100 and CS 1200 meet the Computer Science core', outcome: 'pass' },
      { rule: 'No time conflicts', outcome: 'pass' },
      { rule: 'Credit overload (18) needs no approval at your standing', outcome: 'info' },
    ],
  },
])

const programChangeApproved = (state) => (state.proposals || [])
  .some((p) => p.subjectIsYou && p.kind === 'program-change' && p.status === 'approved')

/** The schedule options the student should see: the Computer Science group once the change is approved. */
export const scheduleGroupFor = (state) => (programChangeApproved(state)
  ? {
      id: 'computer-science', generated: true, title: 'Spring schedule options · Computer Science B.S.',
      intro: 'Your advisor approved the change, so these options were generated for the Computer Science degree map. Each meets your hard limits.',
      options: CS_SCHEDULE_OPTIONS,
    }
  : {
      id: 'current', generated: false, title: 'Fall schedule options',
      intro: 'Each option meets your hard limits. Soft preferences are shown as met or traded off.',
      options: SCHEDULE_OPTIONS,
    })

/** The saved choice, but only while it belongs to the group on screen. */
export const selectedOptionFor = (state) => (scheduleGroupFor(state).options.some((option) => option.id === state.selectedOption) ? state.selectedOption : null)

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
  id, kind: 'program-change', title: 'Program change: Biology to Computer Science', subjectName: STUDENT.name, subjectIsYou: true,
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

export const FINANCE = Object.freeze({ balance: '$1,240', due: 'Oct 30', aid: '$3,100 aid disbursed this term' })
export const DEGREE = Object.freeze({ remaining: '5 courses · 17 credits', finish: 'May 2028 on your current program' })

/** Itemised bill behind FINANCE: charges minus aid and payments equals the balance. */
export const BILL = Object.freeze({
  charges: Object.freeze([
    { label: 'Tuition, 15 credits', amount: 9200 },
    { label: 'Student fees', amount: 640 },
    { label: 'Dining plan, Fall', amount: 1800 },
  ]),
  credits: Object.freeze([
    { label: 'Federal grant', amount: 3100, kind: 'aid' },
    { label: 'Institutional scholarship', amount: 4800, kind: 'aid' },
    { label: 'Payment received Sep 12', amount: 2500, kind: 'payment' },
  ]),
  dueDate: 'Oct 30',
  late: 'A late fee of $50 applies after this date. A payment plan splits the balance into 3 parts.',
})

/** Degree requirements behind DEGREE. Remaining courses add up to the same 17 credits. */
export const DEGREE_PROGRESS = Object.freeze({
  groups: Object.freeze([
    { label: 'Major core', done: 28, total: 40 },
    { label: 'Quantitative', done: 3, total: 6 },
    { label: 'Writing', done: 2, total: 4 },
    { label: 'General education', done: 24, total: 24 },
    { label: 'Electives', done: 18, total: 18 },
  ]),
  remaining: Object.freeze([
    { code: 'BIO 310', title: 'Genetics', credits: 4, group: 'Major core', offered: 'Fall and Spring' },
    { code: 'BIO 330', title: 'Ecology', credits: 4, group: 'Major core', offered: 'Fall only' },
    { code: 'CHEM 202', title: 'Organic Chemistry II', credits: 4, group: 'Major core', offered: 'Fall and Spring' },
    { code: 'MATH 220', title: 'Statistics', credits: 3, group: 'Quantitative', offered: 'Every term' },
    { code: 'ENG 150', title: 'Scientific Writing', credits: 2, group: 'Writing', offered: 'Every term' },
  ]),
})

/**
 * Degree requirements for the Computer Science B.S., shown once the program
 * change is approved. The 18 credits the plan applies (MATH 220, ENG 150 and
 * two electives, plus general education) count as done; the rest are left.
 * Remaining courses add up to the same 33 credits.
 */
export const CS_DEGREE = Object.freeze({
  program: 'Computer Science B.S.',
  remainingLabel: '10 courses · 33 credits',
  finish: 'May 2029 on your new program',
  groups: Object.freeze([
    { label: 'Computer Science core', done: 0, total: 25 },
    { label: 'Quantitative', done: 3, total: 6 },
    { label: 'Writing', done: 2, total: 4 },
    { label: 'General education', done: 5, total: 8 },
    { label: 'Electives', done: 8, total: 8 },
  ]),
  remaining: Object.freeze([
    { code: 'CS 1100', title: 'Introduction to Computing', credits: 4, group: 'Computer Science core', offered: 'Fall and Spring' },
    { code: 'CS 1200', title: 'Programming and Problem Solving', credits: 4, group: 'Computer Science core', offered: 'Fall and Spring' },
    { code: 'CS 1250', title: 'Computer Organization', credits: 3, group: 'Computer Science core', offered: 'Spring only' },
    { code: 'CS 2100', title: 'Data Structures', credits: 4, group: 'Computer Science core', offered: 'Fall only' },
    { code: 'CS 2200', title: 'Algorithms', credits: 4, group: 'Computer Science core', offered: 'Spring only' },
    { code: 'CS 3100', title: 'Software Engineering', credits: 3, group: 'Computer Science core', offered: 'Fall only' },
    { code: 'CS 4900', title: 'Capstone', credits: 3, group: 'Computer Science core', offered: 'Spring only' },
    { code: 'MATH 230', title: 'Discrete Mathematics', credits: 3, group: 'Quantitative', offered: 'Every term' },
    { code: 'ENG 250', title: 'Technical Writing', credits: 2, group: 'Writing', offered: 'Every term' },
    { code: 'PHIL 210', title: 'Ethics of Technology', credits: 3, group: 'General education', offered: 'Every term' },
  ]),
})

/** The degree the student sees: the Computer Science map once the change is approved, otherwise the current one. */
export const degreeFor = (state) => (programChangeApproved(state)
  ? { changed: true, program: CS_DEGREE.program, remainingLabel: CS_DEGREE.remainingLabel, finish: CS_DEGREE.finish, groups: CS_DEGREE.groups, remaining: CS_DEGREE.remaining }
  : { changed: false, program: STUDENT.program, remainingLabel: DEGREE.remaining, finish: DEGREE.finish, groups: DEGREE_PROGRESS.groups, remaining: DEGREE_PROGRESS.remaining })
