/**
 * Fixture data for the student module: the day, the schedule options, the
 * money and degree pages, and the questions the assistant offers.
 */

export const STUDENT = Object.freeze({ id: 'student-1', name: 'Alex Rivera', program: 'Biology B.S.', term: 'Fall 2026' })
/** The campus time zone. Class and appointment times are the campus wall clock; the screen shows them in the student's own zone. */
export const CAMPUS_TIME_ZONE = 'America/New_York'
export const STUDENT_AID_DISBURSEMENT_READ = 'highered.student-aid.disbursement'
export const GOVERNMENT_AID_CARD = Object.freeze({ postedCents: 310000, nextDepositCents: 310000, nextDepositOn: '2026-12-18' })

export const QUESTIONS = Object.freeze([
  { text: 'What should I do next?', needs: 'ai-context:guidance' },
  { text: 'Switch me to computer science and graduate by May 2029', needs: 'ai-context:registration' },
  { text: 'Where is my request?', needs: 'ai-context:registration' },
  { text: 'What is left to graduate?', needs: 'ai-context:registration' },
  { text: 'What do I owe?', needs: 'ai-context:financial' },
])

/**
 * The classes the student is enrolled in this term, as a weekly pattern. Days use the same tokens as the registration
 * schedule read (M Tu W Th F); times are the campus wall clock. Each class repeats every week of the term.
 */
export const ENROLLED_CLASSES = Object.freeze([
  { id: 'bio-210', code: 'BIO 210', title: 'Cell Biology', days: ['M', 'W', 'F'], start: '10:30', end: '11:20', place: 'Hale 114' },
  { id: 'chem-201', code: 'CHEM 201', title: 'General Chemistry', days: ['Tu', 'Th'], start: '09:30', end: '10:45', place: 'Science 1' },
  { id: 'chem-201-lab', code: 'CHEM 201', title: 'Lab', days: ['M', 'W'], start: '15:30', end: '17:20', place: 'Science 2' },
  { id: 'math-120', code: 'MATH 120', title: 'Calculus I', days: ['Tu', 'Th'], start: '13:00', end: '14:15', place: 'Gray 220' },
])

/**
 * Dated events in this module, as days from the student's today so the demo stays current. The registration window and
 * the payment deadline match the module's existing copy (registration closes in 12 days); the advising check-in is
 * today, as the old Today card showed. Labels live in schedule-copy.js. Open requests add their own decision
 * deadlines (schedule-model.js).
 */
export const DATED_EVENTS = Object.freeze([
  { id: 'registration-opens', kind: 'registration', offsetDays: -6 },
  { id: 'advising-check-in', kind: 'appointment', offsetDays: 0, start: '13:00', end: '13:30', place: 'virtual' },
  { id: 'registration-closes', kind: 'registration', offsetDays: 12 },
  { id: 'payment-due', kind: 'deadline', offsetDays: 12 },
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
    rules: [{ id: 'evening', level: 'must', met: true }, { id: 'credits', level: 'must', met: true }, { id: 'early', level: 'nice', met: true }, { id: 'friday', level: 'nice', met: false }],
    trace: [
      { id: 'prereq', outcome: 'pass' },
      { id: 'conflicts', outcome: 'pass' },
      { id: 'seats', outcome: 'pass' },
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
    rules: [{ id: 'evening', level: 'must', met: true }, { id: 'credits', level: 'must', met: true }, { id: 'friday', level: 'nice', met: true }, { id: 'early', level: 'nice', met: true }, { id: 'labs', level: 'note', met: false, count: 2 }],
    trace: [
      { id: 'prereq', outcome: 'pass' },
      { id: 'conflicts', outcome: 'pass' },
      { id: 'seats', outcome: 'info', seats: { code: 'ART 110', count: 2 } },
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
    rules: [{ id: 'credits', level: 'must', met: true }, { id: 'finish', level: 'nice', met: true, finish: '2028-05' }, { id: 'friday', level: 'nice', met: false }, { id: 'heavy', level: 'note', met: false, count: 18 }],
    trace: [
      { id: 'prereq', outcome: 'pass' },
      { id: 'conflicts', outcome: 'pass' },
      { id: 'overload', outcome: 'info' },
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
    rules: [{ id: 'evening', level: 'must', met: true }, { id: 'credits', level: 'must', met: true }, { id: 'early', level: 'nice', met: true }, { id: 'friday', level: 'nice', met: false }],
    trace: [
      { id: 'cs-core', outcome: 'pass' },
      { id: 'conflicts', outcome: 'pass' },
      { id: 'seats', outcome: 'info', seats: { code: 'CS 1100', count: 2 } },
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
    rules: [{ id: 'evening', level: 'must', met: true }, { id: 'credits', level: 'must', met: true }, { id: 'friday', level: 'nice', met: true }, { id: 'early', level: 'nice', met: true }, { id: 'afternoon', level: 'note', met: false, count: 3 }],
    trace: [
      { id: 'cs-core', outcome: 'pass' },
      { id: 'conflicts', outcome: 'pass' },
      { id: 'seats', outcome: 'info', seats: { code: 'CS 1100', count: 2 } },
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
    rules: [{ id: 'credits', level: 'must', met: true }, { id: 'finish', level: 'nice', met: true, finish: '2029-05' }, { id: 'friday', level: 'nice', met: false }, { id: 'heavy', level: 'note', met: false, count: 18 }],
    trace: [
      { id: 'cs-core', outcome: 'pass' },
      { id: 'conflicts', outcome: 'pass' },
      { id: 'overload', outcome: 'info' },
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
