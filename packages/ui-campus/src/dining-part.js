import { definePart } from '@highered/ui-kernel'
import { DINING_RULE_LIMITS } from '@highered/food-plans'

export const REMINDER_AUDIENCES = Object.freeze(['running-low', 'underused'])

/**
 * Two things the dining manager does around the pace setting. A preview shows the counts a tolerance would give before it is
 * saved (it changes no record). A reminder request is recorded after the manager confirms it; delivery and each student's
 * consent belong to the platform's delivery work unit, so nothing is sent from the demonstration.
 */
export const diningExtrasPart = definePart({
  id: 'campus-dining-extras',
  state: () => ({ diningPreview: null, diningReminder: null }),
  onRoleChange: () => ({ diningPreview: null, diningReminder: null }),
  actions: (ctx) => ({
    previewDiningRule(raw) {
      if (!ctx.can('rules.dining')) return ctx.denied()
      const { min, max } = DINING_RULE_LIMITS.paceTolerancePct
      const value = Number(String(raw ?? '').trim())
      if (!Number.isInteger(value) || value < min || value > max) { ctx.set({ diningPreview: null }); return { ok: false, code: 'DINING_RULE_REJECTED' } }
      ctx.set({ diningPreview: value })
      return { ok: true }
    },
    requestDiningReminder(audience, confirmed) {
      if (!ctx.can('rules.dining')) return ctx.denied()
      if (!REMINDER_AUDIENCES.includes(audience)) return { ok: false, code: 'UNKNOWN_AUDIENCE' }
      if (confirmed !== true) return { ok: false, code: 'CONFIRMATION_REQUIRED' }
      if (ctx.degraded()) return ctx.paused()
      ctx.set({
        diningReminder: { audience, at: ctx.nowIso() },
        ...ctx.record('dining.reminder_requested', audience, `Balance reminder requested for accounts ${audience === 'running-low' ? 'running low' : 'barely used'}`),
        ...ctx.flash('Reminder requested'),
      })
      return { ok: true }
    },
  }),
  bindings: {
    change: { 'dining-preview': (store, el) => store.previewDiningRule(el.value) },
    submit: {
      'dining-reminder': (store, form) => {
        const data = new FormData(form)
        return store.requestDiningReminder(String(data.get('audience') ?? ''), data.get('confirm') === 'yes')
      },
    },
  },
})
