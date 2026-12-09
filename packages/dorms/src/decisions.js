import { LIFECYCLE_DECISION_UNITS, OWNER_DECISION_UNITS, OWNER_INTAKE_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
import { matchRoommates, scheduleMaintenance, validatePreference } from './service.js'

export const HOUSING_REQUEST_PURPOSE = 'housing-assignment-request'
export const MAX_RESIDENCE_RANKS = 3
const isTextId = (value) => typeof value === 'string' && value.trim() !== '' && value.length <= 80

const refuse = (code) => { throw Object.assign(new Error(code), { code }) }
export const createHousingDecisionOwner = ({ createStore, roommateRule, ...options }) => {
  const units = [...OWNER_DECISION_UNITS, ...OWNER_INTAKE_UNITS, ...LIFECYCLE_DECISION_UNITS].filter((unit) => unit.moduleId === 'dorms')
  const store = createStore({ ...options, owner: 'dorms', workspace: 'dorms', units })
  const actionHandlers = Object.fromEntries(units.map((unit) => [unit.id, (call) => store.execute(call, ({ tables, payload, subject, actor, at }) => {
    if (unit.id.endsWith('.housing-preference')) {
      // A student's own ranked request. It is a request only: no room is reserved, assigned or charged, and nothing here reads another student's row.
      const id = `housing-preference:${subject}`
      const held = (tables.housingPreferenceRequests || []).find((row) => row.studentId === subject)
      if (payload.withdraw === true) {
        if (!held || held.status !== 'requested') refuse('PREFERENCE_NOT_FOUND')
        return { tables: { housingPreferenceRequests: tables.housingPreferenceRequests.map((row) => row === held ? { ...row, status: 'withdrawn', withdrawnAt: at } : row) }, result: { ok: true, evidenceRef: id, status: 'withdrawn' } }
      }
      if (payload.purpose !== HOUSING_REQUEST_PURPOSE) refuse('PURPOSE_REQUIRED')
      const row = { id, studentId: subject, sleep: payload.sleep, guests: payload.guests, cleanliness: payload.cleanliness, smokes: payload.smokes, needsAccessibleRoom: payload.needsAccessibleRoom === true }
      if (validatePreference(row).length || typeof row.smokes !== 'boolean') refuse('PREFERENCE_INVALID')
      // The accessible-room need is recorded only with the student's own consent; without it the request is refused, never saved without the need.
      if (row.needsAccessibleRoom && payload.accessibleRoomConsent !== true) refuse('CONSENT_REQUIRED')
      const ranks = payload.residenceRanks ?? []
      if (!Array.isArray(ranks) || ranks.length > MAX_RESIDENCE_RANKS || new Set(ranks).size !== ranks.length || !ranks.every(isTextId)) refuse('PREFERENCE_INVALID')
      const saved = { ...row, residenceRanks: ranks, status: 'requested', requestedAt: at, accessibleRoomConsentAt: row.needsAccessibleRoom ? at : null }
      return { tables: { housingPreferenceRequests: [...(tables.housingPreferenceRequests || []).filter((item) => item.studentId !== subject), saved] }, result: { ok: true, evidenceRef: `${id}:${at}`, status: 'requested' } }
    }
    if (unit.id.endsWith('.record-intake')) {
      if (typeof payload.evidenceRef !== 'string' || !payload.evidenceRef.trim() || typeof payload.id !== 'string' || !payload.id.trim()) refuse('INTAKE_INVALID')
      let name, row
      if (payload.kind === 'preference') {
        row = { id: payload.id, studentId: subject, sleep: payload.sleep, guests: payload.guests, cleanliness: payload.cleanliness, smokes: payload.smokes, needsAccessibleRoom: payload.needsAccessibleRoom }
        if (validatePreference(row).length || typeof row.smokes !== 'boolean' || typeof row.needsAccessibleRoom !== 'boolean') refuse('INTAKE_INVALID')
        name = 'roommatePreferences'
      } else if (payload.kind === 'crew') {
        if (!payload.trade || !Number.isInteger(payload.dailyCapacity) || payload.dailyCapacity < 1 || payload.dailyCapacity > 100) refuse('INTAKE_INVALID')
        name = 'maintenanceCrews'; row = { id: payload.id, trade: payload.trade, dailyCapacity: payload.dailyCapacity }
      } else if (payload.kind === 'repair') {
        if (!payload.trade) refuse('INTAKE_INVALID')
        name = 'maintenanceRequests'; row = { id: payload.id, studentId: subject, trade: payload.trade, status: 'approved', history: [{ status: 'approved', by: actor.id, at }] }
      } else refuse('INTAKE_INVALID')
      if (tables[name]?.some((item) => item.id === row.id || (name === 'roommatePreferences' && item.studentId === subject))) refuse('INTAKE_DUPLICATE')
      return { tables: { [name]: [...(tables[name] || []), { ...row, evidenceRef: payload.evidenceRef }] }, result: { ok: true } }
    }
    if (unit.id.endsWith('.roommate-decision')) {
      if (!Array.isArray(tables.roommatePreferences)) refuse('PREFERENCES_NOT_LOADED')
      if (payload.a !== subject || payload.a === payload.b) refuse('SUBJECT_MISMATCH')
      const held = tables.acceptedRoommates || []
      if (held.some((row) => [row.a, row.b].some((id) => [payload.a, payload.b].includes(id)))) refuse('ALREADY_MATCHED')
      const available = tables.roommatePreferences.filter((row) => !held.some((pair) => [pair.a, pair.b].includes(row.studentId)))
      const match = matchRoommates(available, roommateRule).pairs.find((row) => [row.a, row.b].includes(payload.a) && [row.a, row.b].includes(payload.b))
      if (!match) refuse('MATCH_REFUSED')
      return { kind: 'roommates-matched', tables: { acceptedRoommates: [...held, { id: `${match.a}:${match.b}`, ...match, acceptedAt: at, acceptedBy: actor.id }] }, result: { ok: true, match } }
    }
    const rows = tables.maintenanceRequests
    const request = rows?.find((row) => row.id === payload.requestId && row.studentId === subject)
    if (!request || !Array.isArray(tables.maintenanceCrews)) refuse('MAINTENANCE_NOT_LOADED')
    if (request.scheduledFor === payload.day && request.crewId === payload.crewId) refuse('ALREADY_SCHEDULED')
    const answer = scheduleMaintenance(request, { crewId: payload.crewId, day: payload.day, at, by: actor.id }, tables.maintenanceCrews, rows)
    if (!answer.ok) return { errors: answer.errors }
    return { kind: 'maintenance-scheduled', tables: { maintenanceRequests: rows.map((row) => row.id === request.id ? answer.request : row) }, result: { ok: true, request: answer.request } }
  })]))
  /** The student's own saved housing request, and only theirs: the row is found by the signed-in subject, never by anything the request names. */
  const readHandlers = Object.freeze({
    'highered.housing.housing-request': ({ subject }) => {
      const row = (store.tables().housingPreferenceRequests || []).find((item) => item.studentId === subject)
      if (!row) return { found: false, message: 'No housing request is on file.' }
      return { found: true, status: row.status, sleep: row.sleep, guests: row.guests, cleanliness: row.cleanliness, smokes: row.smokes, needsAccessibleRoom: row.needsAccessibleRoom === true, residenceRanks: row.residenceRanks ?? [], requestedAt: row.requestedAt, withdrawnAt: row.withdrawnAt ?? null }
    },
  })
  return Object.freeze({ ...store, actionHandlers, readHandlers })
}