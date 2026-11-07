import { OWNER_DECISION_UNITS, OWNER_INTAKE_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
import { advanceCard } from './service.js'

export const createIdDecisionOwner = ({ createStore, issueRule, ...options }) => {
  const units = [...OWNER_DECISION_UNITS, ...OWNER_INTAKE_UNITS].filter((unit) => unit.moduleId === 'student-id')
  const store = createStore({ ...options, owner: 'student-id', workspace: 'student-id', units })
  const actionHandlers = Object.fromEntries(units.map((unit) => [unit.id, (call) => store.execute(call, ({ tables, payload, subject, actor, at }) => {
    const rows = tables.credentials
    const row = rows?.find((item) => item.studentId === subject)
    if (!row) throw Object.assign(new Error('Credential source is not loaded.'), { code: 'CREDENTIAL_NOT_LOADED' })
    if (typeof payload.evidenceRef !== 'string' || !payload.evidenceRef.trim() || payload.evidenceRef.length > 200) throw Object.assign(new Error('Actual production or access-sync evidence is required.'), { code: 'CARD_EVIDENCE_REQUIRED' })
    if (unit.id.endsWith('.record-intake')) {
      if (!['accepted', 'rejected', 'pending'].includes(payload.photoStatus) || !Array.isArray(payload.accessSystems)
        || payload.accessSystems.length > 20 || payload.accessSystems.some((entry) => !['housing', 'dining', 'library', 'parking', 'recreation'].includes(entry?.system) || !['ok', 'pending', 'failed'].includes(entry.sync))
        || new Set(payload.accessSystems.map((entry) => entry.system)).size !== payload.accessSystems.length) throw Object.assign(new Error('Invalid card evidence.'), { code: 'CARD_EVIDENCE_INVALID' })
      const next = { ...row, photoStatus: payload.photoStatus, accessSystems: payload.accessSystems, evidenceRef: payload.evidenceRef, evidenceAt: at }
      return { tables: { credentials: rows.map((item) => item.studentId === subject ? next : item) }, result: { ok: true } }
    }
    const answer = advanceCard(row, { to: payload.to, at, by: actor.id, rule: issueRule })
    if (!answer.ok) return { errors: answer.errors }
    const status = { requested: 'replacement-pending', printing: 'printing', 'ready-for-pickup': 'ready-for-issue', activated: 'active' }[payload.to]
    const next = { ...row, status, productionStage: payload.to, productionAt: at, productionHistory: [...(row.productionHistory || []), { ...answer.event, evidenceRef: payload.evidenceRef }], ...(payload.to === 'activated' ? { issuedAt: at } : {}) }
    return { kind: 'card-advance', tables: { credentials: rows.map((item) => item.studentId === subject ? next : item) }, result: { ok: true, event: answer.event } }
  })]))
  return Object.freeze({ ...store, actionHandlers })
}