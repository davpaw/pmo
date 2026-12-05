import { LIFECYCLE_DECISION_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
const refuse = code => { throw Object.assign(new Error(code), { code }) }
export const createRegistrationLifecycleOwner = ({ createStore, ...options }) => {
  const units = LIFECYCLE_DECISION_UNITS.filter(unit => unit.moduleId === 'registration')
  const store = createStore({ ...options, owner: 'registration-lifecycle', workspace: 'registration', units })
  return { ...store, actionHandlers: Object.fromEntries(units.map(unit => [unit.id, call => store.execute(call, ({ tables, payload, subject, at }) => {
    const row = (tables.holds || []).find(item => item.id === payload.holdId && item.studentId === subject)
    if (!row) refuse('HOLD_NOT_FOUND')
    if (payload.expectedRevision !== store.revision(row)) refuse('STALE_LIFECYCLE_RECORD')
    if (row.clearedAt || typeof payload.evidenceRef !== 'string' || !payload.evidenceRef.trim()) refuse('HOLD_CLEARANCE_INVALID')
    return { tables: { holds: tables.holds.map(item => item.id === row.id ? { ...item, blocksRegistration: false, clearedAt: at, clearanceEvidenceRef: payload.evidenceRef } : item) }, result: { ok: true, holdId: row.id, clearedAt: at } }
  })])), holdsFor: subject => (store.tables().holds || []).filter(row => row.studentId === subject).map(({ clearanceEvidenceRef, ...row }) => ({ ...row, revision: store.revision((store.tables().holds || []).find(item => item.id === row.id)) })) }
}
