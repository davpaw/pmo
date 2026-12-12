import { LIFECYCLE_DECISION_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
const refuse = code => { throw Object.assign(new Error(code), { code }) }
const text = value => typeof value === 'string' && value.trim() && value.length <= 200
import { FORECAST_FIELDS, FORECAST_LIMITS, SAVED_SCENARIO_LIMIT, runForecast } from './forecast.js'
const OPEN_TASKS = Object.freeze(['deposit', 'housing', 'student-id', 'meal-plan'])
/** A task owned by another module completes only with that owner's own evidence reference. */
const EVIDENCE_PREFIX = Object.freeze({ housing: 'housing-preference:', 'student-id': 'student-id-request:', 'meal-plan': 'meal-plan-choice:' })
const MOBILE = /^\+[1-9]\d{7,14}$/
/** SMS opt-in is optional and explicit: a block that does not say yes records nothing; a yes needs a mobile number and the wording shown. */
const smsConsentFrom = (block, at) => {
  if (block === undefined || block === null || block.optIn !== true) return null
  if (!MOBILE.test(block.number || '') || !text(block.wordingVersion)) refuse('SMS_OPT_IN_INVALID')
  return { active: true, number: block.number, wordingVersion: block.wordingVersion, events: [{ type: 'granted', at }] }
}
export const createEnrollmentLifecycleOwner = ({ createStore, now = () => Date.now(), ...options }) => {
  const units = LIFECYCLE_DECISION_UNITS.filter(unit => unit.moduleId === 'enrollment')
  const store = createStore({ ...options, owner: 'enrollment-lifecycle', workspace: 'enrollment', units })
  const offerFor = (tables, subject) => (tables.offers || []).find(row => row.studentId === subject)
  /**
   * An executive's own saved forecast scenarios (8.16.4): the three settings and a label, never a student record. At most
   * SAVED_SCENARIO_LIMIT are kept per person; removing one marks it removed so the version history stays whole.
   */
  const forecastScenario = ({ tables, payload, subject, at }) => {
    const rows = tables.scenarios || []
    const mine = rows.filter(row => row.ownerId === subject && !row.removedAt)
    if (payload.remove !== undefined) {
      const target = mine.find(row => row.id === payload.remove)
      if (!target) refuse('SCENARIO_NOT_FOUND')
      return { tables: { scenarios: rows.map(row => (row.id === target.id ? { ...row, removedAt: at } : row)) }, result: { ok: true, scenarioId: target.id, removed: true } }
    }
    const settings = payload.settings
    const label = typeof payload.label === 'string' ? payload.label.trim() : ''
    if (!label || label.length > 60 || !settings || typeof settings !== 'object' || Array.isArray(settings)) refuse('SCENARIO_INPUT_INVALID')
    for (const field of FORECAST_FIELDS) {
      const { min, max } = FORECAST_LIMITS[field]
      if (!Number.isInteger(settings[field]) || settings[field] < min || settings[field] > max) refuse('SCENARIO_INPUT_INVALID')
    }
    if (Object.keys(settings).some(name => !FORECAST_FIELDS.includes(name))) refuse('SCENARIO_INPUT_INVALID')
    if (mine.length >= SAVED_SCENARIO_LIMIT) refuse('SCENARIO_LIMIT')
    const id = `scn-${store.revision({ subject, at, label, held: rows.length }).slice(0, 20)}`
    const row = { id, ownerId: subject, label, settings: Object.fromEntries(FORECAST_FIELDS.map(field => [field, settings[field]])), savedAt: at }
    return { tables: { scenarios: [...rows, row] }, result: { ok: true, scenarioId: id } }
  }
  const actionHandlers = Object.fromEntries(units.map(unit => [unit.id, call => store.execute(call, ({ tables, payload, subject, at }) => {
    if (unit.id.endsWith('.forecast-scenario')) return forecastScenario({ tables, payload, subject, at })
    let offer = offerFor(tables, subject)
    const application = (tables.applications || []).find(row => row.prospectId === subject)
    const revision = store.revision({ offer: offer || null, application: application || null })
    if (payload.expectedRevision !== revision) refuse('STALE_LIFECYCLE_RECORD')
    if (unit.id.endsWith('.offer-strategy')) {
      if (application?.decision !== 'admit') refuse('ADMITTED_APPLICATION_REQUIRED')
      if (!Number.isSafeInteger(payload.depositCents) || payload.depositCents < 0 || !(Date.parse(payload.deadline) > Date.parse(at))) refuse('OFFER_INPUT_INVALID')
      if (offer && offer.status !== 'open') refuse('OFFER_ALREADY_DECIDED')
      offer = { ...(offer || {}), id: offer?.id || `offer-${store.revision({ subject }).slice(0, 24)}`, studentId: subject, applicationId: application.id, status: 'open', depositCents: payload.depositCents, deadline: payload.deadline, updatedAt: at }
    } else {
      if (!offer) refuse('OFFER_NOT_FOUND')
      offer = structuredClone(offer)
      if (unit.id.endsWith('.acceptance')) {
        if (offer.status !== 'open' || !(Date.parse(offer.deadline) > Date.parse(at)) || !['accept', 'decline'].includes(payload.decision)) refuse('OFFER_RESPONSE_INVALID')
        offer.status = payload.decision === 'accept' ? 'accepted' : 'declined'; offer.respondedAt = at
        if (offer.status === 'accepted') {
          offer.tasks = { ...Object.fromEntries(OPEN_TASKS.map(id => [id, { status: 'open', dueAt: offer.deadline }])), ...(offer.tasks || {}) }
          const consent = smsConsentFrom(payload.smsOptIn, at)
          if (consent) offer.smsConsent = consent
        } else offer.tasks = Object.fromEntries(Object.entries(offer.tasks || {}).map(([id, task]) => [id, task.status === 'open' ? { ...task, status: 'closed', closedAt: at } : task]))
      } else if (unit.id.endsWith('.deposit')) {
        if (offer.status !== 'accepted' || !text(payload.evidenceRef)) refuse('DEPOSIT_PREPARATION_INVALID')
        offer.deposit = { status: 'prepared', evidenceRef: payload.evidenceRef, at, amountCents: offer.depositCents }
        offer.tasks = { ...(offer.tasks || {}), deposit: { ...(offer.tasks?.deposit || {}), status: 'completed', evidenceRef: payload.evidenceRef, at } }
      } else if (unit.id.endsWith('.onboarding-task')) {
        if (offer.status !== 'accepted' || !text(payload.taskId) || !text(payload.evidenceRef)) refuse('ONBOARDING_EVIDENCE_REQUIRED')
        if (payload.taskId === 'sms-stop') {
          // A STOP reply revokes the reminder opt-in; the history keeps both events and the number is kept only for that history.
          if (!offer.smsConsent?.active) refuse('SMS_OPT_IN_NOT_ACTIVE')
          offer.smsConsent = { ...offer.smsConsent, active: false, events: [...offer.smsConsent.events, { type: 'revoked', at, evidenceRef: payload.evidenceRef }] }
        } else {
          if (EVIDENCE_PREFIX[payload.taskId] && !payload.evidenceRef.startsWith(EVIDENCE_PREFIX[payload.taskId])) refuse('TASK_EVIDENCE_INVALID')
          if (offer.tasks?.[payload.taskId]?.status === 'closed') refuse('TASK_CLOSED')
          offer.tasks = { ...(offer.tasks || {}), [payload.taskId]: { ...(offer.tasks?.[payload.taskId] || {}), status: 'completed', evidenceRef: payload.evidenceRef, at } }
        }
      }
    }
    return { tables: { offers: [...(tables.offers || []).filter(row => row.id !== offer.id), offer] }, result: { ok: true, offerId: offer.id, status: offer.status } }
  })]))
  /** An open offer past its deadline reads as expired and shows no tasks; an unfinished task past its due date reads as overdue. */
  const read = ({ subject }) => {
    const tables = store.tables(), offer = offerFor(tables, subject), application = (tables.applications || []).find(row => row.prospectId === subject)
    const lapsed = offer && offer.status === 'open' && !(Date.parse(offer.deadline) > now())
    const tasks = Object.fromEntries(Object.entries(offer?.tasks || {}).map(([id, task]) => [id, task.status === 'open' && !(Date.parse(task.dueAt) > now()) ? { ...task, status: 'overdue' } : task]))
    return { found: Boolean(offer), revision: store.revision({ offer: offer || null, application: application || null }), ...(offer ? { offerId: offer.id, status: lapsed ? 'expired' : offer.status, depositCents: offer.depositCents, deadline: offer.deadline, deposit: offer.deposit || null, tasks: lapsed ? {} : tasks, smsConsent: { active: Boolean(offer.smsConsent?.active) } } : { message: 'No enrollment offer is on file.' }) }
  }
  /** The caller's own saved scenarios, newest last; another person's are never listed (the subject is the caller). */
  const savedScenarios = ({ subject, actor }) => {
    if (!subject || (actor?.id && actor.id !== subject)) return { found: false, message: 'Saved scenarios are listed for their owner only.' }
    const mine = (store.tables().scenarios || []).filter(row => row.ownerId === subject && !row.removedAt)
    return { found: true, limit: SAVED_SCENARIO_LIMIT, scenarios: mine.map(({ id, label, settings, savedAt }) => ({ id, label, settings, savedAt, result: runForecast(settings) })) }
  }
  return { ...store, actionHandlers, readHandlers: { 'highered.enrollment.offer': read, 'highered.enrollment.matriculation': read, 'highered.enrollment.saved-scenarios': savedScenarios } }
}
