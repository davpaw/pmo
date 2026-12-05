import { LIFECYCLE_DECISION_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
import { exactMinor } from './exact-money.js'
const refuse = code => { throw Object.assign(new Error(code), { code }) }
export const createAidLifecycleOwner = ({ createStore, ...options }) => {
  const units = LIFECYCLE_DECISION_UNITS.filter(unit => unit.moduleId === 'student-aid')
  const store = createStore({ ...options, owner: 'aid-lifecycle', workspace: 'student-aid', units })
  const rowsFor = (tables, subject) => (tables.aidAwards || []).filter(row => row.studentId === subject).sort((a, b) => a.id.localeCompare(b.id))
  const actionHandlers = Object.fromEntries(units.map(unit => [unit.id, call => store.execute(call, ({ tables, payload, subject, at }) => {
    const rows = rowsFor(tables, subject)
    if (!rows.length) refuse('AID_SOURCE_NOT_LOADED')
    if (payload.expectedRevision !== store.revision(rows)) refuse('STALE_LIFECYCLE_RECORD')
    let selected
    if (unit.id.endsWith('.loan-decision')) {
      selected = rows.filter(row => row.id === payload.loanId && row.type === 'Loan')
      if (selected.length !== 1 || selected[0].status !== 'offered' || !['accept', 'reduce', 'decline'].includes(payload.decision)) refuse('LOAN_RESPONSE_INVALID')
    } else {
      selected = rows.filter(row => row.aidYear === payload.aidYear)
      if (!selected.length) refuse('AID_PACKAGE_NOT_FOUND')
      if (unit.id.endsWith('.package-release')) {
        if (!['release', 'hold'].includes(payload.decision) || typeof payload.evidenceRef !== 'string' || !payload.evidenceRef.trim() || selected.some(row => ['accepted', 'declined', 'disbursed'].includes(row.status))) refuse('AID_RELEASE_INVALID')
      } else if (!['accept', 'decline'].includes(payload.decision) || selected.some(row => row.status !== 'offered')) refuse('AID_PACKAGE_NOT_OPEN')
    }
    const ids = new Set(selected.map(row => row.id))
    const changed = (tables.aidAwards || []).map(row => {
      if (!ids.has(row.id)) return row
      const status = payload.decision === 'hold' ? 'held' : payload.decision === 'release' ? 'offered' : payload.decision === 'decline' ? 'declined' : 'accepted'
      const next = { ...row, status, decidedAt: at }
      if (payload.decision === 'reduce') {
        const amount = exactMinor(payload.amount)
        if (!amount.ok || amount.minor <= 0 || amount.minor >= row.amountCents) refuse('LOAN_AMOUNT_INVALID')
        next.amountCents = amount.minor
      }
      return next
    })
    return { tables: { aidAwards: changed }, result: { ok: true, awardIds: [...ids], decision: payload.decision } }
  })]))
  return { ...store, actionHandlers, read: subject => {
    const rows = rowsFor(store.tables(), subject)
    return { found: rows.length > 0, ...(rows.length ? {} : { notLoaded: true }), awards: rows.map(({ id, aidYear, type, name, amountCents, status, disbursesOn }) => ({ id, aidYear, type, name, amountCents, status, disbursesOn })), revision: store.revision(rows) }
  } }
}
