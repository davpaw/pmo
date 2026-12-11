import { sampleAppeal, isIndependent, visibleTo } from './appeals-model.js'

const OUTCOMES = Object.freeze(['approved', 'declined'])

/** State and actions for the sample appeal in the demonstration. The connected host has neither and shows the server's requests. */
export const appealsPart = {
  state: (ctx) => ({ appealCase: { appeal: sampleAppeal(ctx.nowIso()), asOf: ctx.nowIso(), opened: [], decision: null } }),
  actions: (ctx) => ({
    /** Opening a document is allowed only for a role that may see it, and is always written to the ledger. */
    openAppealEvidence(id, evidenceId) {
      const current = ctx.get().appealCase
      if (!current || current.appeal.id !== id) return { ok: false, code: 'NOT_FOUND' }
      const item = current.appeal.evidence.find((entry) => entry.id === evidenceId)
      if (!item) return { ok: false, code: 'NOT_FOUND' }
      if (!visibleTo(item, ctx.role())) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      ctx.set({
        appealCase: { ...current, opened: current.opened.includes(evidenceId) ? current.opened : [...current.opened, evidenceId] },
        ...ctx.record('aid.appeal-evidence-opened', id, `Opened: ${item.label}`),
      })
      return { ok: true }
    },
    /** A decision needs a reviewer who did not prepare the package, a known outcome and a reason. */
    decideAppeal(id, outcome, note) {
      const current = ctx.get().appealCase
      if (!ctx.can('aid.release')) return ctx.denied()
      if (!current || current.appeal.id !== id) return { ok: false, code: 'NOT_FOUND' }
      if (!OUTCOMES.includes(outcome)) return { ok: false, code: 'UNKNOWN_DECISION' }
      if (current.decision) return ctx.refuse('NOT_READY')
      if (!isIndependent(current.appeal, ctx.role())) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const reason = ctx.reasonOf(note)
      if (reason.length < 3) return ctx.fail('ACCESS_REASON_REQUIRED', { flash: ctx.flash('A reason is required.', 'warn').flash })
      ctx.set({
        appealCase: { ...current, decision: { outcome, reason, by: ctx.actor(), at: ctx.nowIso() } },
        ...ctx.record(`aid.appeal-${outcome}`, id, `Appeal ${outcome}: ${reason}`),
        ...ctx.flash(`Decision recorded: ${outcome}.`),
      })
      return { ok: true }
    },
  }),
}
