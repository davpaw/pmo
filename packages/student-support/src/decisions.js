import { OWNER_DECISION_UNITS, OWNER_INTAKE_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
import { recordConsent, consentFor, SUPPORT_ROUTES } from './service.js'

const refuse = (code) => { throw Object.assign(new Error(code), { code }) }
export const createSupportDecisionOwner = ({ createStore, consentForStudent = () => [], ...options }) => {
  const units = [...OWNER_DECISION_UNITS, ...OWNER_INTAKE_UNITS].filter((unit) => unit.moduleId === 'support')
  const store = createStore({ ...options, owner: 'student-support', workspace: 'support', units })
  const actionHandlers = Object.fromEntries(units.map((unit) => [unit.id, (call) => store.execute(call, ({ tables, payload, subject, actor, at }) => {
    const cases = tables.supportCases || []
    const records = tables.caseConsents || []
    if (unit.id.endsWith('.record-intake')) {
      if (!payload.evidenceRef || !payload.caseId || cases.some((row) => row.id === payload.caseId) || !Object.hasOwn(SUPPORT_ROUTES, payload.category)) refuse('INTAKE_INVALID')
      return { tables: { supportCases: [...cases, { id: payload.caseId, studentId: subject, category: payload.category, status: 'open', ownerId: actor.id, openedAt: at, consentToShare: false, evidenceRef: payload.evidenceRef }] }, result: { ok: true } }
    }
    const row = cases.find((item) => item.id === payload.caseId && item.studentId === subject)
    if (!row || row.status === 'closed') refuse('CASE_NOT_FOUND')
    if (unit.id.endsWith('.case-consent')) {
      if (actor.id !== subject) refuse('CONSENT_SUBJECT_REQUIRED')
      const answer = recordConsent(records, { caseId: row.id, studentId: subject, granted: payload.granted, by: actor.id, at }, cases)
      if (!answer.ok) return { errors: answer.errors }
      const record = { ...answer.record, id: `${row.id}:${at}:${records.length}` }
      return { kind: 'case-consent', tables: { caseConsents: [...records, record] }, result: { ok: true, record } }
    }
    if (row.ownerId !== actor.id) refuse('CASE_OWNER_REQUIRED')
    if (!consentForStudent(subject).includes('support-referral') || !consentFor(records, row.id)?.granted) refuse('CONSENT_REQUIRED')
    if (row.routedAt) refuse('ALREADY_ROUTED')
    const route = SUPPORT_ROUTES[row.category]
    const answer = { caseId: row.id, category: row.category, handoff: { to: route.to, workUnit: route.workUnit } }
    return { kind: 'case-routing', tables: { supportCases: cases.map((item) => item.id === row.id ? { ...item, routedAt: at, routedBy: actor.id } : item) }, result: { ok: true, studentId: subject, answer } }
  })]))
  return Object.freeze({ ...store, actionHandlers })
}