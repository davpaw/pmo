import { OWNER_DECISION_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
import { decideRoleRequest, certifyReview } from './service.js'
import { resolveDutyMatrix } from '../../../src/contracts/services-policies.js'

const refuse = (code) => { throw Object.assign(new Error(code), { code }) }
export const createPeopleDecisionOwner = ({ createStore, dutyMatrix, ...options }) => {
  const units = OWNER_DECISION_UNITS.filter((unit) => unit.moduleId === 'people')
  const rules = resolveDutyMatrix(dutyMatrix)
  const store = createStore({ ...options, owner: 'people', workspace: 'people', units })
  const actionHandlers = Object.fromEntries(units.map((unit) => [unit.id, (call) => store.execute(call, ({ tables, payload, subject, actor, at }) => {
    if (!Array.isArray(tables.roleAssignments) || !Array.isArray(tables.staff)) refuse('ROLE_SOURCE_NOT_LOADED')
    const rows = tables.roleAssignments
    let answer
    if (unit.id.endsWith('.role-decision')) {
      const row = rows.find((item) => item.id === payload.assignmentId && item.staffId === subject)
      if (!row || !tables.staff.some((item) => item.id === row.staffId)) refuse('ROLE_REQUEST_NOT_FOUND')
      if (row.expiresAt && Date.parse(row.expiresAt) <= Date.parse(at)) refuse('ROLE_REQUEST_EXPIRED')
      answer = decideRoleRequest(rows, { id: row.id, decision: payload.decision, by: actor.id, at }, rules)
      if (!answer.ok) return { errors: answer.errors }
      return { kind: 'role-changes', tables: { roleAssignments: answer.assignments }, result: { ok: true, changes: [answer.change] } }
    }
    const member = tables.staff.find((item) => item.id === actor.id)
    if (!member?.school || member.school !== payload.scope) refuse('DEPARTMENT_SCOPE_REQUIRED')
    if (![payload.keep, payload.revoke].every(Array.isArray)) refuse('CERTIFICATION_INVALID')
    const expired = rows.some((row) => row.scope === payload.scope && row.status === 'active' && row.expiresAt && Date.parse(row.expiresAt) <= Date.parse(at))
    if (expired) refuse('ROLE_REQUEST_EXPIRED')
    answer = certifyReview(rows, { scope: payload.scope, keep: payload.keep, revoke: payload.revoke, by: actor.id, at })
    if (!answer.ok) return { errors: answer.errors }
    return { kind: 'access-certified', tables: { roleAssignments: answer.assignments }, result: { ok: true, record: { scope: payload.scope, by: actor.id, at, kept: payload.keep.length, revoked: payload.revoke.length, changes: answer.changes } } }
  })]))
  const active = (row, at) => row.status === 'active' && (!row.grantedAt || Date.parse(row.grantedAt) <= Date.parse(at)) && (!row.expiresAt || Date.parse(row.expiresAt) > Date.parse(at))
  return Object.freeze({ ...store, actionHandlers,
    roleHolders: (role, at) => [...new Set((store.tables().roleAssignments || []).filter((row) => row.role.toLowerCase() === String(role).toLowerCase() && active(row, at)).map((row) => row.staffId))],
    // An assignment governed by People supersedes a provider claim for that role. Ungoverned claims retain their existing meaning.
    rolesFor: (actor, at) => {
      const rows = (store.tables().roleAssignments || []).filter((row) => row.staffId === actor.id)
      const governed = new Set(rows.map((row) => row.role.toLowerCase()))
      const claimed = (actor.roles || []).filter((role) => !governed.has(role.toLowerCase()))
      const held = rows.filter((row) => active(row, at)).map((row) => row.role.toLowerCase())
      // A limited LMS session may lose a role, never gain a platform role through the assignment table.
      return [...new Set([...claimed, ...held.filter((role) => !actor.lti || actor.roles.includes(role))])]
    },
  })
}