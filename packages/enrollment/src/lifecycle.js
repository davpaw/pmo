import { LIFECYCLE_DECISION_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
const refuse = code => { throw Object.assign(new Error(code), { code }) }
const text = value => typeof value === 'string' && value.trim() && value.length <= 200
export const createEnrollmentLifecycleOwner = ({ createStore, ...options }) => {
  const units = LIFECYCLE_DECISION_UNITS.filter(unit => unit.moduleId === 'enrollment')
  const store = createStore({ ...options, owner: 'enrollment-lifecycle', workspace: 'enrollment', units })
  const offerFor = (tables, subject) => (tables.offers || []).find(row => row.studentId === subject)
  const actionHandlers = Object.fromEntries(units.map(unit => [unit.id, call => store.execute(call, ({ tables, payload, subject, at }) => {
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
      } else if (unit.id.endsWith('.deposit')) {
        if (offer.status !== 'accepted' || !text(payload.evidenceRef)) refuse('DEPOSIT_PREPARATION_INVALID')
        offer.deposit = { status: 'prepared', evidenceRef: payload.evidenceRef, at, amountCents: offer.depositCents }
      } else if (unit.id.endsWith('.onboarding-task')) {
        if (offer.status !== 'accepted' || !text(payload.taskId) || !text(payload.evidenceRef)) refuse('ONBOARDING_EVIDENCE_REQUIRED')
        offer.tasks = { ...(offer.tasks || {}), [payload.taskId]: { status: 'completed', evidenceRef: payload.evidenceRef, at } }
      }
    }
    return { tables: { offers: [...(tables.offers || []).filter(row => row.id !== offer.id), offer] }, result: { ok: true, offerId: offer.id, status: offer.status } }
  })]))
  const read = ({ subject }) => {
    const tables = store.tables(), offer = offerFor(tables, subject), application = (tables.applications || []).find(row => row.prospectId === subject)
    return { found: Boolean(offer), revision: store.revision({ offer: offer || null, application: application || null }), ...(offer ? { offerId: offer.id, status: offer.status, depositCents: offer.depositCents, deadline: offer.deadline, deposit: offer.deposit || null, tasks: offer.tasks || {} } : { message: 'No enrollment offer is on file.' }) }
  }
  return { ...store, actionHandlers, readHandlers: { 'highered.enrollment.offer': read, 'highered.enrollment.matriculation': read } }
}
