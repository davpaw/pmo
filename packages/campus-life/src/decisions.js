import { OWNER_DECISION_UNITS, OWNER_INTAKE_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
import { reportContent, decideModeration, moderationQueue } from './service.js'

const refuse = (code) => { throw Object.assign(new Error(code), { code }) }
export const createCampusLifeDecisionOwner = ({ createStore, moderationRule, ...options }) => {
  const units = [...OWNER_DECISION_UNITS, ...OWNER_INTAKE_UNITS].filter((unit) => unit.moduleId === 'campus-life')
  const store = createStore({ ...options, owner: 'campus-life', workspace: 'campus-life', units })
  const actionHandlers = Object.fromEntries(units.map((unit) => [unit.id, (call) => store.execute(call, ({ tables, payload, subject, actor, at }) => {
    const reports = tables.contentReports || []
    const targets = tables.contentTargets || []
    const authorOf = (kind, id) => targets.find((row) => row.kind === kind && row.targetId === id)?.authorId
    if (unit.id.endsWith('.record-intake')) {
      if (!payload.evidenceRef || !payload.targetId || !payload.authorId || !['message', 'event'].includes(payload.targetKind) || payload.authorId === subject) refuse('INTAKE_INVALID')
      const held = targets.find((row) => row.kind === payload.targetKind && row.targetId === payload.targetId)
      if (held && held.authorId !== payload.authorId) refuse('TARGET_AUTHOR_CONFLICT')
      const answer = reportContent(reports, { targetKind: payload.targetKind, targetId: payload.targetId, reporterId: subject, reason: payload.reason, at }, { authorOf: () => payload.authorId })
      if (!answer.ok) return { errors: answer.errors }
      const target = { id: `${payload.targetKind}:${payload.targetId}`, kind: payload.targetKind, targetId: payload.targetId, authorId: payload.authorId, evidenceRef: payload.evidenceRef, visibility: 'visible' }
      return { tables: { contentReports: answer.reports, contentTargets: held ? targets : [...targets, target] }, result: { ok: true } }
    }
    const target = targets.find((row) => row.kind === payload.targetKind && row.targetId === payload.targetId)
    if (!target || target.authorId !== subject) refuse('TARGET_NOT_LOADED')
    if (!moderationQueue(reports, moderationRule).some((row) => row.targetKind === payload.targetKind && row.targetId === payload.targetId)) refuse('MODERATION_NOT_DUE')
    const answer = decideModeration(reports, { targetKind: payload.targetKind, targetId: payload.targetId, decision: payload.decision, by: actor.id, at }, { authorOf })
    if (!answer.ok) return { errors: answer.errors }
    return { kind: 'content-decided', tables: { contentReports: answer.reports, contentTargets: targets.map((row) => row.id === target.id ? { ...row, visibility: answer.outcome.visibility } : row) }, result: { ok: true, outcome: answer.outcome } }
  })]))
  return Object.freeze({ ...store, actionHandlers })
}