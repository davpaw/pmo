import { requestResources } from '@highered/ui-requests'
import { commandCenterOf } from './command-center-model.js'
import { capacityOf } from './capacity-view.js'
import { DEMO_CALENDAR } from './prepare-view.js'
import { MILESTONES, readCalendar } from './prepare-model.js'
import { SAMPLE_POLICY_REQUEST, policyRequestsOf } from './policy-requests.js'

/**
 * The registrar's ten operational questions (step 8.23.21; docs/plans/registrar-information-needs.md, section 6) and what each is answered
 * from. An answer is worked out only from a read this module already holds: the decision inbox, the course-capacity read, the Provost's
 * projection on a request, the enrollment pipeline and the recorded calendar. A question with no governed source is `unavailable` and
 * names the step that would add one; nothing is estimated and a figure that was not read is never a zero (G-037, G-003). The answers
 * count first and name courses, never students; students are opened on their own screens, with the registrar's grant and an audit.
 */
export const QUESTIONS = Object.freeze([
  { id: 'late', route: 'scenario-gate' },
  { id: 'add', route: 'scenario-gate' },
  { id: 'cancel', route: 'scenario-gate' },
  { id: 'prereq', route: 'inbox' },
  { id: 'credential', unavailable: '8.23.28' },
  { id: 'blocks', route: 'enrollment' },
  { id: 'exceptions', unavailable: '8.23.28' },
  { id: 'changed', unavailable: '8.23.24' },
  { id: 'week', route: 'inbox' },
  { id: 'ninety', route: 'inbox' },
])
export const QUESTION_IDS = Object.freeze(QUESTIONS.map((question) => question.id))
const WEEK = 7 * 86400000, NINETY = 90 * 86400000
const nowOf = (state) => (state.scheduleNow ? Date.parse(state.scheduleNow) : Date.now())

/** The capacity read, as an answer: null (not loaded), or the rows with what the read says it could and could not use. */
const capacityAnswer = (state, make) => {
  const data = capacityOf(state)
  if (!data) return { outcome: 'not-loaded' }
  if (data.inputs.seats !== 'available' || !data.rows.length) return { outcome: 'no-seats' }
  return make(data)
}

const ANSWERS = {
  late: (state) => capacityAnswer(state, (data) => {
    if (data.inputs.graduating !== 'available') return { outcome: 'no-need' }
    const short = data.rows.filter((row) => Number.isFinite(row.gap) && row.gap < 0 && Number.isFinite(row.graduatingNeed) && row.graduatingNeed > 0)
    return { outcome: short.length ? 'answered' : 'nothing', count: short.reduce((sum, row) => sum + row.graduatingNeed, 0), items: short.map((row) => ({ label: row.courseId, value: row.graduatingNeed })), stepNote: '8.23.28' }
  }),
  add: (state) => capacityAnswer(state, (data) => {
    if (data.inputs.forecast !== 'available') return { outcome: 'no-forecast' }
    const short = data.rows.filter((row) => Number.isFinite(row.gap) && row.gap < 0)
    return { outcome: short.length ? 'answered' : 'nothing', count: short.length, items: short.map((row) => ({ label: row.courseId, value: row.gap })), projection: true }
  }),
  cancel: (state) => capacityAnswer(state, (data) => {
    if (data.inputs.forecast !== 'available') return { outcome: 'no-forecast' }
    if (data.inputs.graduating !== 'available') return { outcome: 'no-need' }
    const spare = data.rows.filter((row) => Number.isFinite(row.gap) && row.gap > 0 && row.graduatingNeed === 0)
    return { outcome: spare.length ? 'answered' : 'nothing', count: spare.length, items: spare.map((row) => ({ label: row.courseId, value: row.gap })), projection: true }
  }),
  prereq: (state) => {
    const held = state.resources?.[requestResources.inbox.id]
    const queue = (held?.data?.data ?? held?.data)?.queue
    const requests = state.remote ? (Array.isArray(queue) ? policyRequestsOf(queue) : null) : [SAMPLE_POLICY_REQUEST]
    if (requests === null) return { outcome: 'not-loaded' }
    return { outcome: requests.length ? 'answered' : 'nothing', count: requests.length, items: requests.map((request) => ({ label: `${request.course}`, value: request.projection?.affected?.value ?? null })), projection: true }
  },
  blocks: (state) => {
    const { pipeline } = commandCenterOf(state)
    if (!pipeline.loaded) return { outcome: 'not-loaded', stepNote: '8.23.14' }
    return { outcome: pipeline.holdsBlocking || pipeline.notRegistered ? 'answered' : 'nothing', count: pipeline.holdsBlocking, items: [{ id: 'unregistered', value: pipeline.notRegistered }, { id: 'mine', value: pipeline.ownHolds }] }
  },
  week: (state) => {
    const { inbox } = commandCenterOf(state), now = nowOf(state)
    if (!inbox.loaded) return { outcome: 'not-loaded' }
    const dated = inbox.waiting.filter((item) => item.dueAt !== null)
    const soon = dated.filter((item) => item.dueAt <= now + WEEK).length
    return { outcome: inbox.waiting.length ? 'answered' : 'nothing', count: inbox.waiting.length, items: dated.length ? [{ id: 'soon', value: soon }] : [] }
  },
  ninety: (state) => {
    const calendar = state.academicCalendar ?? (state.remote ? null : DEMO_CALENDAR), read = readCalendar(calendar), now = nowOf(state)
    if (!calendar) return { outcome: 'not-loaded' }
    if (!read) return { outcome: 'unreadable' }
    const dates = MILESTONES.filter((id) => read[id] !== undefined && read[id] > now && read[id] <= now + NINETY).map((id) => ({ id, at: read[id] }))
    return { outcome: dates.length ? 'answered' : 'nothing', count: dates.length, dates }
  },
}

/** What the registrar is told for a question: { id, outcome, count?, items?, dates?, projection?, route?, step? }. */
export const answerFor = (state, id) => {
  const question = QUESTIONS.find((item) => item.id === id)
  if (!question) return null
  if (question.unavailable) return { id, outcome: 'unavailable', step: question.unavailable }
  return { id, route: question.route, ...ANSWERS[id](state) }
}
