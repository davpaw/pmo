import { OWNER_DECISION_UNITS, OWNER_INTAKE_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
import { FINE_SCHEDULE, recordFinePayment } from './service.js'

const refuse = (code) => { throw Object.assign(new Error(code), { code }) }
export const createParkingDecisionOwner = ({ createStore, fineRule, ...options }) => {
  const units = [...OWNER_DECISION_UNITS, ...OWNER_INTAKE_UNITS].filter((unit) => unit.moduleId === 'parking')
  const store = createStore({ ...options, owner: 'parking', workspace: 'parking', units })
  const actionHandlers = Object.fromEntries(units.map((unit) => [unit.id, (call) => store.execute(call, ({ tables, payload, subject, actor, at }) => {
    const rows = tables.parkingCitations || []
    if (unit.id.endsWith('.record-intake')) {
      if (!payload.evidenceRef || !payload.id || rows.some((row) => row.id === payload.id) || !Object.hasOwn(FINE_SCHEDULE, payload.violation) || !Number.isFinite(Date.parse(payload.issuedAt)) || Date.parse(payload.issuedAt) > Date.parse(at)) refuse('INTAKE_INVALID')
      return { tables: { parkingCitations: [...rows, { id: payload.id, studentId: subject, violation: payload.violation, issuedAt: payload.issuedAt, status: 'issued', payments: [], evidenceRef: payload.evidenceRef }] }, result: { ok: true } }
    }
    const row = rows.find((item) => item.id === payload.citationId && item.studentId === subject)
    if (!row) refuse('CITATION_NOT_LOADED')
    // The named office records a payment it actually took, never an outbox acceptance or an appeal approval.
    if (typeof payload.receiptRef !== 'string' || !payload.receiptRef.trim() || payload.receiptRef.length > 200) refuse('PAYMENT_RECEIPT_REQUIRED')
    if (rows.some((citation) => citation.payments?.some((payment) => payment.receiptRef === payload.receiptRef))) refuse('PAYMENT_ALREADY_RECORDED')
    const answer = recordFinePayment(row, { amountCents: payload.amountCents, at, by: actor.id }, fineRule)
    if (!answer.ok) return { errors: answer.errors }
    const citation = { ...answer.citation, payments: answer.citation.payments.map((payment, index) => index === answer.citation.payments.length - 1 ? { ...payment, receiptRef: payload.receiptRef } : payment) }
    return { kind: 'fine-paid', tables: { parkingCitations: rows.map((item) => item.id === row.id ? citation : item) }, result: { ok: true, studentId: subject, posting: answer.posting } }
  })]))
  return Object.freeze({ ...store, actionHandlers })
}