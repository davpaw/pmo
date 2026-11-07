import { OWNER_DECISION_UNITS, OWNER_INTAKE_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
import { requestDisclosure, decideDisclosure } from './escalation.js'

const refuse = (code) => { throw Object.assign(new Error(code), { code }) }
export const createSafetyDecisionOwner = ({ createStore, disclosureRule, ...options }) => {
  const units = [...OWNER_DECISION_UNITS, ...OWNER_INTAKE_UNITS].filter((unit) => unit.moduleId === 'safety')
  const store = createStore({ ...options, owner: 'safety', workspace: 'safety', units })
  const actionHandlers = Object.fromEntries(units.map((unit) => [unit.id, (call) => store.execute(call, ({ tables, payload, subject, actor, at }) => {
    const rows = tables.disclosureRequests || []
    if (unit.id.endsWith('.record-intake')) {
      if (!payload.id || !payload.evidenceRef || rows.some((row) => row.id === payload.id)) refuse('INTAKE_INVALID')
      const answer = requestDisclosure({ incidentId: payload.incidentId, to: payload.to, reason: payload.reason, requestedBy: actor.id, at })
      if (!answer.ok) return { errors: answer.errors }
      return { tables: { disclosureRequests: [...rows, { id: payload.id, studentId: subject, ...answer.request, evidenceRef: payload.evidenceRef }] }, result: { ok: true } }
    }
    const row = rows.find((item) => item.id === payload.requestId && item.studentId === subject)
    if (!row) refuse('DISCLOSURE_NOT_LOADED')
    const answer = decideDisclosure(row, { approver: actor.id, approverRoles: actor.roles, decision: payload.decision, at }, disclosureRule)
    if (!answer.ok) return { errors: answer.errors }
    return { kind: 'disclosure-decided', tables: { disclosureRequests: rows.map((item) => item.id === row.id ? answer.request : item) }, result: { ok: true, request: answer.request } }
  })]))
  return Object.freeze({ ...store, actionHandlers })
}