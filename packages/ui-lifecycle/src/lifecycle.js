/**
 * Application-to-registration workflow for the pilot. Stage ids follow
 * `src/contracts/student-lifecycle.js` (prospect, applicant, more_info_needed,
 * admitted, waitlisted, denied, enrolled, registered). Holds, offers, aid and
 * notices are kept apart from the stage so a student can see cause and owner.
 * Everything here is pure: the store decides who may act and when.
 */

import { getPersona } from '@highered/demo-state/personas'
import { personOf } from '@highered/ui-kernel'
import { DEFAULT_ADMISSIONS_CRITERIA, resolveAdmissionsCriteria } from '../../../src/contracts/front-door-policies.js'

export const TERM = 'Spring 2027'
export const PROGRAM = 'Biology B.S.'
export const MIN_GPA = DEFAULT_ADMISSIONS_CRITERIA.minGpa
export const DEPOSIT = 300
export const OFFER_DEADLINE = 'Nov 15'
export const COST_OF_ATTENDANCE = 28400
export const SEATS = 2

export const APPLICANT = Object.freeze({ id: 'applicant-1', name: getPersona('enrollee').name })
export const ADMISSIONS_OFFICER = Object.freeze({ id: 'admissions-1', name: personOf('admissions') })
export const AID_OFFICER = Object.freeze({ id: 'aid-1', name: personOf('aid') })

export const STAGES = Object.freeze({
  prospect: ['Not submitted', 'neutral'],
  more_info_needed: ['Needs more information', 'warn'],
  applicant: ['Under review', 'info'],
  admitted: ['Admitted', 'ok'],
  waitlisted: ['Waitlisted', 'warn'],
  denied: ['Not admitted', 'danger'],
  enrolled: ['Enrolled', 'ok'],
  registered: ['Registered', 'ok'],
})

/** The label for an application: a declined offer outranks the stage it was made at. */
export const stageChipFor = (app) => (app.offer.status === 'declined' ? ['Offer declined', 'neutral'] : STAGES[app.stage])

export const JOURNEY_STEPS = Object.freeze(['Apply', 'Review', 'Decision', 'Accept offer', 'Aid', 'Enroll', 'Register'])

export const FILE_ITEMS = Object.freeze([
  { id: 'transcript', label: 'Transcript' },
  { id: 'essay', label: 'Personal essay' },
  { id: 'recommendation', label: 'Recommendation letter' },
])

/** Anything the file still lacks, including one extra item a reviewer asked for. */
export const missingItems = (app) => [
  ...FILE_ITEMS.filter((item) => !app.file[item.id]),
  ...(app.request && !app.request.done ? [{ id: 'requested', label: app.request.label }] : []),
]

const makeApplication = ({ id, name, isYou = false, gpa, need, stage, file, minutesAgo = 0 }, clock) => {
  const at = new Date(clock().getTime() - minutesAgo * 60_000).toISOString()
  return {
    id, name, isYou, program: PROGRAM, term: TERM, gpa, need, stage,
    file: { transcript: true, essay: true, recommendation: true, ...file },
    request: null, decision: null,
    offer: { status: 'none', deposit: DEPOSIT, deadline: OFFER_DEADLINE },
    aid: { status: 'none', package: null, loanAccepted: false, note: null },
    matric: { health: false, orientation: false },
    holds: [], registration: { status: 'none', option: null },
    timeline: stage === 'prospect' ? [] : [{ at, label: 'Application submitted' }],
  }
}

/** The applicant plus others, so every reviewer has a queue: decisions to make, an aid package to release, and a hold to clear. */
export const seedApplications = (clock = () => new Date()) => {
  const chen = makeApplication({ id: 'app-chen', name: 'Chen Wei', gpa: 3.5, need: 10000, stage: 'enrolled', minutesAgo: 20_000 }, clock)
  chen.offer = { ...chen.offer, status: 'accepted' }
  chen.aid = { status: 'accepted', package: packageAid({ gpa: 3.5, need: 10000 }), loanAccepted: false, note: null }
  chen.matric = { health: true, orientation: true }
  chen.holds = [{ id: 'hold-id', label: 'Identity document not verified', owner: 'Registrar' }]
  chen.timeline = [...chen.timeline, { at: new Date(clock().getTime() - 3000 * 60_000).toISOString(), label: 'Matriculation complete: enrolled' }]
  const sofia = makeApplication({ id: 'app-sofia', name: 'Sofia Alvarez', gpa: 3.7, need: 13000, stage: 'admitted', minutesAgo: 4000 }, clock)
  sofia.decision = { by: 'Rosa Delgado', outcome: 'admit', reason: 'Strong file', at: new Date(clock().getTime() - 3000 * 60_000).toISOString() }
  sofia.offer = { ...sofia.offer, status: 'open' }
  sofia.aid = { ...sofia.aid, status: 'needs-package' }
  sofia.timeline = [...sofia.timeline, { at: sofia.decision.at, label: 'Admitted: Strong file' }]
  return [
    makeApplication({ id: 'app-jamie', name: APPLICANT.name, isYou: true, gpa: 3.6, need: 15200, stage: 'prospect', file: { recommendation: false } }, clock),
    makeApplication({ id: 'app-priya', name: 'Priya Nair', gpa: 3.9, need: 9000, stage: 'applicant', minutesAgo: 2000 }, clock),
    makeApplication({ id: 'app-marcus', name: 'Marcus Tran', gpa: 3.4, need: 11000, stage: 'more_info_needed', file: { recommendation: false }, minutesAgo: 5000 }, clock),
    makeApplication({ id: 'app-lena', name: 'Lena Kowalski', gpa: 3.2, need: 12500, stage: 'applicant', minutesAgo: 1200 }, clock),
    sofia,
    chen,
  ]
}

/* ---------- Review ---------- */

export const reviewTrace = (app, seatsLeft, criteria = DEFAULT_ADMISSIONS_CRITERIA) => {
  const { minGpa } = resolveAdmissionsCriteria(criteria)
  const missing = missingItems(app)
  const received = FILE_ITEMS.length + (app.request?.done ? 1 : 0)
  const left = Math.max(seatsLeft, 0)
  // Each row names a neutral check and puts the finding in the note. `rule` and `note` are the English text; `ruleKey`, `noteKey`
  // and `values` let a surface say the same thing in the person's language. Outcomes are 'pass' or 'needs-review' only.
  return [
    { id: 'file', rule: 'File completeness', ruleKey: 'rule.file', outcome: missing.length ? 'needs-review' : 'pass',
      note: missing.length ? `Missing: ${missing.map((item) => item.label).join(', ')}` : `All ${received} items received`,
      noteKey: missing.length ? 'rule.file.missing' : 'rule.file.complete', values: { missing: missing.map((item) => item.id), count: received } },
    { id: 'grades', rule: 'Grade average', ruleKey: 'rule.grades', outcome: app.gpa >= minGpa ? 'pass' : 'needs-review',
      note: `${app.gpa.toFixed(1)} (minimum ${minGpa.toFixed(1)})`, noteKey: 'rule.grades.note', values: { value: app.gpa, min: minGpa } },
    { id: 'seats', rule: 'Seats', ruleKey: 'rule.seats', outcome: seatsLeft > 0 ? 'pass' : 'needs-review',
      note: left > 0 ? `${left} left` : 'None left', noteKey: 'rule.seats.note', values: { count: left } },
    { id: 'reviewer', rule: 'A reviewer cannot decide their own application', ruleKey: 'rule.reviewer', outcome: 'pass', note: '', noteKey: null, values: {} },
  ]
}

/** What the assistant would suggest. It only suggests: a person records the decision. */
export const suggestDecision = (app, seatsLeft, criteria = DEFAULT_ADMISSIONS_CRITERIA) => {
  const { minGpa } = resolveAdmissionsCriteria(criteria)
  if (missingItems(app).length) return { decision: 'request-info', why: 'The file is incomplete.' }
  if (app.gpa < minGpa) return { decision: 'deny', why: `The grade average is below ${minGpa.toFixed(1)}. A reviewer may still weigh the whole file.` }
  if (seatsLeft <= 0) return { decision: 'waitlist', why: 'Every seat is already offered, and the applicant meets the rules.' }
  return { decision: 'admit', why: 'The file is complete, the grade average meets the minimum, and a seat is open.' }
}

export const DECISIONS = Object.freeze(['admit', 'waitlist', 'request-info', 'deny'])

/* ---------- Aid ---------- */

const roundTo = (value, step = 50) => Math.round(value / step) * step

/** Proposed package. The grant and scholarship are free money; the loan is optional. */
export const packageAid = ({ gpa, need }) => {
  const grant = roundTo(Math.min(need * 0.45, 8000))
  const scholarship = gpa >= 3.7 ? 4000 : gpa >= 3.5 ? 2500 : 0
  const loan = roundTo(Math.min(Math.max(need - grant - scholarship, 0), 5500))
  const items = [
    { id: 'grant', label: 'Need-based grant', amount: grant, optional: false },
    ...(scholarship > 0 ? [{ id: 'scholarship', label: 'Merit scholarship', amount: scholarship, optional: false }] : []),
    { id: 'loan', label: 'Federal direct loan', amount: loan, optional: true },
  ].filter((item) => item.amount > 0)
  const free = grant + scholarship
  return { items, free, total: free + loan, netCost: COST_OF_ATTENDANCE - free, netCostWithLoan: COST_OF_ATTENDANCE - free - loan }
}

/* ---------- Matriculation and registration ---------- */

export const matriculation = (app) => {
  const aidDecided = ['accepted', 'declined'].includes(app.aid.status)
  const items = [
    { id: 'offer', label: `Accept the offer and pay the $${DEPOSIT} deposit`, done: app.offer.status === 'accepted', manual: false },
    { id: 'aid', label: 'Decide on your aid offer', done: aidDecided, manual: false },
    { id: 'health', label: 'Send your health form (staff only see that it arrived)', done: app.matric.health, manual: true },
    { id: 'orientation', label: 'Sign up for orientation', done: app.matric.orientation, manual: true },
  ]
  return { items, complete: items.every((item) => item.done) }
}

export const FIRST_TERM_OPTIONS = Object.freeze([
  {
    id: 'F1', name: 'Core sciences', credits: 14,
    courses: [
      { code: 'BIO 101', title: 'General Biology', time: 'MWF 9:00' },
      { code: 'CHEM 101', title: 'General Chemistry', time: 'TR 9:30' },
      { code: 'MATH 120', title: 'Calculus I', time: 'MWF 11:00' },
      { code: 'ENG 101', title: 'College Writing', time: 'TR 13:00' },
    ],
  },
  {
    id: 'F2', name: 'A lighter start', credits: 12,
    courses: [
      { code: 'BIO 101', title: 'General Biology', time: 'MWF 9:00' },
      { code: 'MATH 120', title: 'Calculus I', time: 'MWF 11:00' },
      { code: 'ENG 101', title: 'College Writing', time: 'TR 13:00' },
    ],
  },
])

/** Registration needs a finished matriculation and no open hold. Returns the error code, or null. */
export const registrationBlock = (app, optionId) => {
  if (!FIRST_TERM_OPTIONS.some((option) => option.id === optionId)) return 'NOT_FOUND'
  if (app.stage !== 'enrolled') return 'NOT_ENROLLED'
  if (app.holds.length > 0) return 'HOLD_BLOCKS_REGISTRATION'
  return null
}

/* ---------- Notices ---------- */

export const DEFAULT_PREFS = Object.freeze({ email: true, sms: false })
export const GENERIC_NOTICE = 'There is an update on your application. Sign in to read it.'

const itemsText = (app) => missingItems(app).map((item) => item.label).join(', ')

/** `sensitive` notices keep the details in the account; `urgent` ones may also use text. */
export const NOTICE_EVENTS = Object.freeze({
  submitted: { title: 'Application received', body: () => `We received your application for ${PROGRAM}, ${TERM}.` },
  'info-needed': { title: 'We need one more item', urgent: true, body: (app) => `To keep your application moving, send: ${itemsText(app)}.` },
  complete: { title: 'Your file is complete', body: () => 'Your file is complete and is now with an admissions reviewer.' },
  admitted: { title: 'You have a decision', sensitive: true, urgent: true, body: () => `You have been admitted to ${PROGRAM}. Accept your offer and pay the $${DEPOSIT} deposit by ${OFFER_DEADLINE}.` },
  waitlisted: { title: 'You have a decision', sensitive: true, body: () => 'You are on the waitlist. We will tell you right away if a seat opens.' },
  denied: { title: 'You have a decision', sensitive: true, body: () => 'We are not able to offer you a seat for this term.' },
  'offer-accepted': { title: 'Offer accepted', body: () => `Your seat is held. Next: decide on aid, send your health form, and sign up for orientation.` },
  'offer-declined': { title: 'Offer declined', body: () => 'You declined the offer. The seat goes back to the waitlist.' },
  'aid-offered': { title: 'Your aid offer is ready', sensitive: true, urgent: true, body: (app) => `Your package includes $${app.aid.package.free.toLocaleString('en-US')} you do not repay. Review it and decide.` },
  'aid-accepted': { title: 'Aid decision recorded', body: () => 'We recorded your aid decision.' },
  enrolled: { title: 'You are enrolled', body: () => 'Matriculation is complete. Registration is open.' },
  registered: { title: 'You are registered', body: () => `You are registered for ${TERM}.` },
  'hold-cleared': { title: 'A hold was cleared', body: () => 'The hold on your account was cleared. Nothing blocks registration.' },
})

/** In-app always. Email for everything if on. Text only for urgent notices, if opted in. */
export const buildNotice = (app, event, prefs = DEFAULT_PREFS) => {
  const spec = NOTICE_EVENTS[event]
  const channels = ['in-app']
  if (prefs.email) channels.push('email')
  if (prefs.sms && spec.urgent) channels.push('sms')
  return { event, title: spec.title, body: spec.body(app), channels, withheld: Boolean(spec.sensitive) && channels.length > 1 }
}

/* ---------- Where the applicant is ---------- */

/** Index into JOURNEY_STEPS of the step the applicant is on. 7 means all done. */
export const journeyIndex = (app) => {
  switch (app.stage) {
    case 'prospect': case 'more_info_needed': return 0
    case 'applicant': return 1
    case 'waitlisted': case 'denied': return 2
    case 'admitted':
      if (app.offer.status === 'declined') return 3
      if (app.offer.status === 'open') return 3
      return ['accepted', 'declined'].includes(app.aid.status) ? 5 : 4
    case 'enrolled': return 6
    default: return 7
  }
}

export const nextStepFor = (app) => {
  const missing = missingItems(app)
  switch (app.stage) {
    case 'prospect':
      return missing.length
        ? { title: `Add your ${missing[0].label.toLowerCase()}`, detail: 'Your file is not complete yet. You can still submit and add it afterwards.' }
        : { title: 'Submit your application', detail: 'Your file is complete.' }
    case 'more_info_needed': return { title: `Send: ${missing.map((item) => item.label).join(', ')}`, detail: 'Review starts as soon as your file is complete.' }
    case 'applicant': return { title: 'Your application is under review', detail: 'A person on the admissions team decides. You will get a notice.' }
    case 'waitlisted': return { title: 'You are on the waitlist', detail: 'We will tell you right away if a seat opens.' }
    case 'denied': return { title: 'You were not admitted for this term', detail: 'You can read the reason on this page.' }
    case 'admitted': {
      if (app.offer.status === 'declined') return { title: 'You declined the offer', detail: 'Your seat was released.' }
      if (app.offer.status === 'open') return { title: `Accept your offer by ${OFFER_DEADLINE}`, detail: `Your seat is held once you pay the $${DEPOSIT} deposit.` }
      if (app.aid.status === 'offered') return { title: 'Decide on your aid offer', detail: 'Your package is ready to review.' }
      const todo = matriculation(app).items.find((item) => !item.done)
      return { title: todo ? todo.label : 'Finishing enrollment', detail: todo?.id === 'aid' ? 'The aid office is preparing your package.' : 'Complete each item to enroll.' }
    }
    case 'enrolled':
      return app.holds.length
        ? { title: 'A hold blocks registration', detail: `${app.holds[0].label}. ${app.holds[0].owner} clears it.` }
        : { title: 'Choose your first-term schedule', detail: 'Registration is open.' }
    default: return { title: `You are registered for ${TERM}`, detail: 'You are all set. Your term schedule is saved.' }
  }
}
