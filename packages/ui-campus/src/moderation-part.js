import { definePart } from '@highered/ui-kernel'
import { MODERATION_RULE_LIMITS } from '@highered/campus-life'
import { moderationData } from './data.js'

export const REPORT_DECISIONS = Object.freeze(['keep', 'hide', 'escalate'])
export const THRESHOLD_EVENT = 'policy.moderation_threshold_changed'
const key = (row) => `${row.targetKind}:${row.targetId}`

/** The reported posts waiting under a threshold, from the same queue the counts come from. Ids and reasons only: no reporter and no post text. */
export const reportRows = (rule) => moderationData(rule).queue

/** What a different threshold would change against the one in force, as post keys. Safety reports are never affected. */
export const thresholdEffect = (rule, value) => {
  const now = reportRows(rule), next = reportRows({ ...rule, reviewAfterReports: value })
  const nowKeys = new Set(now.map(key)), nextKeys = new Set(next.map(key))
  return { waiting: next.length, now: now.length, added: next.filter((row) => !nowKeys.has(key(row))).length, removed: now.filter((row) => !nextKeys.has(key(row))).length }
}

/** The assistant's suggestion for one post, from its reasons: a proposal, never a decision. */
export const suggestDecision = (row, rule) => {
  if (row.urgent) return 'escalate'
  if (row.reports >= rule.reviewAfterReports && row.reasons.some((reason) => reason === 'spam' || reason === 'harassment')) return 'hide'
  return 'keep'
}

/** Threshold changes from the audit ledger: who, when and the previous value, newest first. */
export const thresholdHistory = (ledger = []) => ledger.filter((entry) => entry.action === THRESHOLD_EVENT).map((entry) => {
  const found = /from (\d+) to (\d+)/.exec(entry.summary ?? '')
  return { by: entry.actor, at: entry.at, from: found ? Number(found[1]) : null, to: found ? Number(found[2]) : null }
}).reverse()

const empty = { modOpen: null, modProposal: null, modRecorded: null, modPreview: null }

/**
 * What the moderator does with a reported post: open it, see its reasons in words and a suggestion, propose keep, hide or
 * escalate, and preview a threshold. A proposal changes nothing: only Confirm records a ledger entry, and the post itself changes
 * only where the moderation work unit applies the decision.
 */
export const moderationReviewPart = definePart({
  id: 'campus-moderation-review',
  state: () => ({ ...empty }),
  onRoleChange: () => ({ ...empty }),
  actions: (ctx) => ({
    openReport(kind, id) {
      if (!ctx.can('rules.moderation')) return ctx.denied()
      const row = reportRows(ctx.get().moderationRule).find((item) => item.targetKind === kind && item.targetId === id)
      if (!row) return { ok: false, code: 'UNKNOWN_REPORT' }
      const open = ctx.get().modOpen
      ctx.set({ modOpen: open && key(open) === key(row) ? null : { targetKind: kind, targetId: id }, modProposal: null, modRecorded: null })
      return { ok: true }
    },
    proposeReportDecision(decision) {
      if (!ctx.can('rules.moderation')) return ctx.denied()
      const open = ctx.get().modOpen
      if (!open) return { ok: false, code: 'NO_REPORT_OPEN' }
      if (!REPORT_DECISIONS.includes(decision)) return { ok: false, code: 'UNKNOWN_DECISION' }
      ctx.set({ modProposal: { ...open, decision }, modRecorded: null })
      return { ok: true }
    },
    confirmReportDecision(confirmed) {
      if (!ctx.can('rules.moderation')) return ctx.denied()
      const proposal = ctx.get().modProposal
      if (!proposal) return { ok: false, code: 'NO_PROPOSAL' }
      if (confirmed !== true) { ctx.set({ modProposal: null }); return { ok: true, cancelled: true } }
      if (ctx.degraded()) return ctx.paused()
      ctx.set({ modProposal: null, modRecorded: proposal, ...ctx.record(`moderation.${proposal.decision}_requested`, proposal.targetId, `Review of ${proposal.targetKind} ${proposal.targetId}: ${proposal.decision} requested`), ...ctx.flash('Request recorded') })
      return { ok: true }
    },
    previewModerationRule(raw) {
      if (!ctx.can('rules.moderation')) return ctx.denied()
      const { min, max } = MODERATION_RULE_LIMITS.reviewAfterReports
      const value = Number(String(raw ?? '').trim())
      if (!Number.isInteger(value) || value < min || value > max) { ctx.set({ modPreview: null }); return { ok: false, code: 'MODERATION_RULE_REJECTED' } }
      ctx.set({ modPreview: value })
      return { ok: true }
    },
  }),
  bindings: {
    click: {
      'report-open': (store, el) => store.openReport(el.dataset.kind, el.dataset.target),
      'report-propose': (store, el) => store.proposeReportDecision(el.dataset.decision),
      'report-confirm': (store) => store.confirmReportDecision(true),
      'report-cancel': (store) => store.confirmReportDecision(false),
    },
    keyAttrs: ['target', 'kind', 'decision'],
    change: { 'moderation-preview': (store, el) => store.previewModerationRule(el.value) },
  },
})

export const ESCALATION_EVENT = 'moderation.escalate_requested'
export const HANDOFF_EVENT = 'moderation.handoff_requested'

/** The latest escalation the moderator recorded for a post, from the audit ledger: who and when. Null while none is recorded. */
export const escalationFor = (ledger = [], row) => {
  const found = [...ledger].reverse().find((entry) => entry.action === ESCALATION_EVENT && entry.subject === row.targetId)
  return found ? { by: found.actor, at: found.at } : null
}

const sightEmpty = { saModOpen: null, saModAsk: false, saModProposal: null, saModRecorded: null }

/**
 * The student-affairs side of Reported posts: look at a post, ask what is urgent, and propose asking the events moderator to
 * review a post. A proposal changes nothing: only Confirm records a ledger entry, and the moderator still decides (G-037).
 */
export const moderationSightPart = definePart({
  id: 'campus-moderation-sight',
  state: () => ({ ...sightEmpty }),
  onRoleChange: () => ({ ...sightEmpty }),
  actions: (ctx) => ({
    lookAtReport(kind, id) {
      if (ctx.get().role !== 'student-affairs') return ctx.denied()
      const row = reportRows(ctx.get().moderationRule).find((item) => item.targetKind === kind && item.targetId === id)
      if (!row) return { ok: false, code: 'UNKNOWN_REPORT' }
      const open = ctx.get().saModOpen
      ctx.set({ saModOpen: open && key(open) === key(row) ? null : { targetKind: kind, targetId: id }, saModProposal: null, saModRecorded: null })
      return { ok: true }
    },
    askUrgentReports() {
      if (ctx.get().role !== 'student-affairs') return ctx.denied()
      ctx.set({ saModAsk: true })
      return { ok: true }
    },
    proposeHandoff() {
      if (ctx.get().role !== 'student-affairs') return ctx.denied()
      const open = ctx.get().saModOpen
      if (!open) return { ok: false, code: 'NO_REPORT_OPEN' }
      ctx.set({ saModProposal: { ...open }, saModRecorded: null })
      return { ok: true }
    },
    confirmHandoff(confirmed) {
      if (ctx.get().role !== 'student-affairs') return ctx.denied()
      const proposal = ctx.get().saModProposal
      if (!proposal) return { ok: false, code: 'NO_PROPOSAL' }
      if (confirmed !== true) { ctx.set({ saModProposal: null }); return { ok: true, cancelled: true } }
      if (ctx.degraded()) return ctx.paused()
      ctx.set({ saModProposal: null, saModRecorded: proposal, ...ctx.record(HANDOFF_EVENT, proposal.targetId, `Review of ${proposal.targetKind} ${proposal.targetId} requested from the events moderator`), ...ctx.flash('Request recorded') })
      return { ok: true }
    },
  }),
  bindings: { click: {
    'sa-report-open': (store, el) => store.lookAtReport(el.dataset.kind, el.dataset.target),
    'sa-report-ask': (store) => store.askUrgentReports(),
    'sa-handoff-propose': (store) => store.proposeHandoff(),
    'sa-handoff-confirm': (store) => store.confirmHandoff(true),
    'sa-handoff-cancel': (store) => store.confirmHandoff(false),
  }, keyAttrs: ['target', 'kind'] },
})
