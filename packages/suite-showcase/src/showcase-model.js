import { getShowcaseSeed } from '@highered/demo-state'

const ROLE_APPLICATION_TEXT = Object.freeze([
  {
    id: 'student-success',
    label: 'Student success',
    persona: 'Student, advisor, and support guide',
    title: 'A confident path from “what should I take?” to “I have a plan.”',
    summary: 'One calm experience brings program fit, schedule options, seat requests, finances, housing, and support into the learner’s next best decision.',
    outcome: 'A student confirms a viable schedule and sees the support around it.',
    modules: ['Catalog & curriculum', 'AI-guided registration', 'Student finances', 'Housing & arrival services'],
    decisions: [
      ['Compare schedule options', 'Explain fit, workload, prerequisites, cost, and fallback without pretending there is one “perfect” choice.'],
      ['Reserve the next available path', 'Submit seat requests and waitlist actions through governed rules; notify the student only when an action is needed.'],
      ['Bring in the right person', 'Escalate an exception to an advisor or specialist with the evidence already prepared.'],
    ],
    proof: 'AI prepares choices and explanations; students, advisors, and institutional rules retain the decision.',
    api: 'highered.registration.schedule.answer',
  },
  {
    id: 'admissions-yield',
    label: 'Admissions & yield',
    persona: 'Enrollment leader and admissions operations',
    title: 'Shape a class with evidence—not a stack of disconnected applications.',
    summary: 'Recruit, deduplicate, enrich, evaluate, simulate yield, and communicate with cohorts that preserve source, consent, and approval history.',
    outcome: 'A governed offer strategy connects class composition, aid scenarios, and student follow-through.',
    modules: ['Recruitment funnel', 'Application review', 'Acceptance simulation', 'Cohort correspondence'],
    decisions: [
      ['Build a trusted cohort', 'Use origin, consent, freshness, and deduplication signals before a campaign or decision reaches a prospect.'],
      ['Simulate an offer strategy', 'Compare enrollment, aid, capacity, and second-choice patterns before committing a class-wide action.'],
      ['Approve correspondence safely', 'Preview cohort fields, exercise exception branches, and submit messages to a workflow before delivery.'],
    ],
    proof: 'The suite turns demand signals into a governed enrollment strategy without hiding the human judgment behind a score.',
    api: 'highered.enrollment.offer.answer',
  },
  {
    id: 'academic-operations',
    label: 'Academic operations',
    persona: 'Registrar, dean, faculty, and academic operations',
    title: 'Operate the academic system as a set of decisions, dependencies, and recovery paths.',
    summary: 'Catalog, curriculum, scheduling, teaching assignments, grade entry, and lifecycle simulations share clear ownership instead of becoming isolated transactions.',
    outcome: 'Teams resolve the constraint before it affects a learner, section, or credential.',
    modules: ['Curriculum & catalog', 'Class schedule', 'Teaching assignments', 'Gradebook & records'],
    decisions: [
      ['Inspect curriculum impact', 'Compare a change against requirements, term availability, teaching capacity, and student pathways before release.'],
      ['Resolve a scheduling constraint', 'Surface room, instructor, time, and enrollment conflicts at the point an accountable owner can act.'],
      ['Close the learning loop', 'Capture grades through multiple entry methods, analyze understanding, and preserve a reviewable record.'],
    ],
    proof: 'Automation handles pattern detection and preparation; policy owners approve consequential academic changes.',
    api: 'highered.operations.exception.answer',
  },
  {
    id: 'campus-operations',
    label: 'Campus operations',
    persona: 'Housing, dining, safety, facilities, and service operations',
    title: 'Make campus services feel coordinated to students and manageable to operators.',
    summary: 'Housing, arrival services, dining, identity, parking, safety, and support operate from the same service-and-exception model.',
    outcome: 'A student gets a single understandable next step while teams see capacity, ownership, and escalation.',
    modules: ['Housing & roommate matching', 'Arrival services', 'Dining operations', 'Safety & service coordination'],
    decisions: [
      ['Plan move-in without the maze', 'Coordinate help, shared resources, guests, parking, and accessibility through time-bounded requests.'],
      ['Protect the service boundary', 'Keep health, security, access, and accommodation detail with the authorized team while showing a useful status.'],
      ['Work the exception first', 'Use demand and capacity signals to staff the constraint before it becomes a student-facing failure.'],
    ],
    proof: 'Every service is available to visual, text, voice, and governed AI interfaces through an authorization-aware API.',
    api: 'highered.dorms.housing.answer',
  },
])

// The indicators and the featured person come from the persona seed in demo-state, so this
// package holds no persona name or figure of its own.
export const ROLE_APPLICATIONS = Object.freeze(ROLE_APPLICATION_TEXT.map((application) => {
  const seed = getShowcaseSeed(application.id)
  if (!seed) throw new Error(`role application ${application.id} has no entry in the persona seed`)
  return Object.freeze({ ...application, metrics: seed.metrics, featured: seed.featured })
}))

export const getRoleApplication = (id) => ROLE_APPLICATIONS.find((application) => application.id === id) || ROLE_APPLICATIONS[0]

export const buildRoleApplicationView = (id) => {
  const application = getRoleApplication(id)
  return {
    ...application,
    promise: `${application.outcome} ${application.proof}`,
    decisionCount: application.decisions.length,
    moduleCount: application.modules.length,
  }
}

export const buildRoleAutoDemo = (id) => {
  const application = buildRoleApplicationView(id)
  return [
    { anchor: 'outcome', title: 'Lead with the outcome', body: application.outcome, duration: 4600 },
    { anchor: 'decisions', title: application.decisions[0][0], body: application.decisions[0][1], duration: 5600 },
    { anchor: 'modules', title: 'Show the suite connection', body: `${application.modules.join(', ')} work together without making the user hunt across separate portals.`, duration: 5200 },
    { anchor: 'proof', title: 'Close with a verifiable operating model', body: application.proof, duration: 5200 },
  ]
}
