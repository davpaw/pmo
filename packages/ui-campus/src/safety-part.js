import { definePart } from '@highered/ui-kernel'
import { DISCLOSURE_RULE_LIMITS, SAFETY_RULE_LIMITS, applyDisclosureRuleChange, applySafetyRuleChange, createSafetyBrief, createSafetyService } from '@highered/safety'
import { disclosureSummary, safetyData } from './data.js'

export const ESCALATION_EVENT = 'policy.safety_escalation_changed'
export const DISCLOSURE_EVENT = 'policy.disclosure_window_changed'

/** What a different escalation window would change: the escalated count it gives, under the same privacy floor as the brief. */
export const escalationEffect = (rule, hours) => ({ now: safetyData().brief(rule).escalated, next: safetyData().brief({ ...rule, escalateAfterHours: hours }).escalated })

/** What a different disclosure length would change. It never moves a grant already made, so it reports how many open grants keep their end time. */
export const disclosureEffect = () => ({ open: disclosureSummary().requests.filter((request) => request.active).length })

/** Open grants and requests still waiting, from the disclosure answer. Counts only. */
export const grantCounts = () => {
  const requests = disclosureSummary().requests
  return { open: requests.filter((request) => request.active).length, waiting: requests.filter((request) => request.status === 'requested').length }
}

/** The assistant's suggested window: the highest shorter one that would escalate more follow-ups, or null. Exact counts are compared here, never shown. */
export const escalationDraft = (rule, service = createSafetyService()) => {
  const brief = createSafetyBrief(service), now = brief.escalatedCount(rule)
  for (let hours = rule.escalateAfterHours - 1; hours >= SAFETY_RULE_LIMITS.escalateAfterHours.min; hours--) if (brief.escalatedCount({ ...rule, escalateAfterHours: hours }) > now) return hours
  return null
}

/** Setting changes from the audit ledger: who, when and the previous value, newest first. */
export const safetyHistory = (ledger = []) => ledger.filter((entry) => entry.action === ESCALATION_EVENT || entry.action === DISCLOSURE_EVENT).map((entry) => {
  const found = /from (\d+) to (\d+)/.exec(entry.summary ?? '')
  return { setting: entry.action === ESCALATION_EVENT ? 'escalation' : 'disclosure', by: entry.actor, at: entry.at, from: found ? Number(found[1]) : null, to: found ? Number(found[2]) : null }
}).reverse()

const SETTINGS = {
  escalation: { key: 'safetyRule', field: 'escalateAfterHours', apply: applySafetyRuleChange, event: ESCALATION_EVENT, limits: SAFETY_RULE_LIMITS.escalateAfterHours, grant: 'rules.safety', preview: 'sfPreviewHours', describe: (from, to) => `Escalation window changed from ${from} to ${to} hours`, error: 'SAFETY_RULE_REJECTED' },
  disclosure: { key: 'disclosureRule', field: 'validHours', apply: applyDisclosureRuleChange, event: DISCLOSURE_EVENT, limits: DISCLOSURE_RULE_LIMITS.validHours, grant: 'rules.disclosure', preview: 'sfPreviewValid', describe: (from, to) => `Disclosure window changed from ${from} to ${to} hours`, error: 'DISCLOSURE_RULE_REJECTED' },
}
const empty = { sfAssist: null, sfPending: null, sfSaved: null, sfPreviewHours: null, sfPreviewValid: null }

/**
 * What the safety responder does beyond reading counts: preview a setting's effect before it is staged, ask the assistant about
 * overdue follow-ups, and confirm a change. Nothing is saved until Confirm, whether the change was typed or proposed, and a saved
 * change goes through the same rules and ledger entry as before. The assistant reads counts only and never grants, extends or reads
 * a disclosure; it dispatches nothing.
 */
export const safetyReviewPart = definePart({
  id: 'campus-safety-review',
  state: () => ({ ...empty }),
  onRoleChange: () => ({ ...empty }),
  actions: (ctx) => {
    const valueOf = (setting, raw) => {
      const value = Number(String(raw ?? '').trim())
      return Number.isInteger(value) && value >= setting.limits.min && value <= setting.limits.max ? value : null
    }
    return {
      previewSafetySetting(name, raw) {
        const setting = SETTINGS[name]
        if (!setting) return { ok: false, code: 'UNKNOWN_SETTING' }
        if (!ctx.can(setting.grant)) return ctx.denied()
        const value = valueOf(setting, raw)
        ctx.set({ [setting.preview]: value })
        return value == null ? { ok: false, code: setting.error } : { ok: true }
      },
      stageSafetySetting(name, raw) {
        const setting = SETTINGS[name]
        if (!setting) return { ok: false, code: 'UNKNOWN_SETTING' }
        if (!ctx.can(setting.grant)) return ctx.denied()
        const value = valueOf(setting, raw)
        if (value == null) return ctx.fail(setting.error, { [setting.preview]: null, ...ctx.flash(`Enter a whole number between ${setting.limits.min} and ${setting.limits.max}.`, 'warn') })
        if (value === ctx.get()[setting.key][setting.field]) { ctx.set({ sfPending: null, [setting.preview]: null, ...ctx.flash('Nothing changed') }); return { ok: true, changed: false } }
        ctx.set({ sfPending: { setting: name, value, source: 'form' }, sfSaved: null })
        return { ok: true, staged: true }
      },
      askSafety(topic) {
        if (topic !== 'overdue' && topic !== 'grants') return { ok: false, code: 'UNKNOWN_TOPIC' }
        if (!ctx.can('rules.safety')) return ctx.denied()
        ctx.set({ sfAssist: ctx.get().sfAssist === topic ? null : topic, sfPending: null, sfSaved: null })
        return { ok: true }
      },
      proposeSafetyChange() {
        if (ctx.get().sfAssist !== 'overdue') return { ok: false, code: 'NO_QUESTION_OPEN' }
        if (!ctx.can('rules.safety')) return ctx.denied()
        const hours = escalationDraft(ctx.get().safetyRule)
        if (hours == null) return { ok: false, code: 'NO_SUGGESTION' }
        ctx.set({ sfPending: { setting: 'escalation', value: hours, source: 'assistant' }, sfSaved: null })
        return { ok: true }
      },
      confirmSafetySetting(confirmed) {
        const pending = ctx.get().sfPending
        if (!pending) return { ok: false, code: 'NO_PROPOSAL' }
        if (confirmed !== true) { ctx.set({ sfPending: null }); return { ok: true, cancelled: true } }
        const setting = SETTINGS[pending.setting]
        if (ctx.degraded()) return ctx.paused()
        if (!ctx.can(setting.grant)) return ctx.denied()
        const state = ctx.get()
        const result = setting.apply(state[setting.key], { [setting.field]: pending.value })
        if (!result.ok) return ctx.fail(setting.error, { [`${setting.key}Errors`]: result.errors, sfPending: null, ...ctx.flash(result.errors[0], 'warn') })
        if (result.rule[setting.field] === state[setting.key][setting.field]) { ctx.set({ sfPending: null, ...ctx.flash('Nothing changed') }); return { ok: true, changed: false } }
        ctx.set({ [setting.key]: result.rule, [`${setting.key}Errors`]: [], sfPending: null, [setting.preview]: null, sfSaved: { setting: pending.setting, value: pending.value }, ...ctx.record(setting.event, setting.key, setting.describe(state[setting.key][setting.field], result.rule[setting.field])), ...ctx.flash('Setting saved') })
        return { ok: true, changed: true }
      },
    }
  },
  bindings: {
    click: {
      'safety-ask': (store, el) => store.askSafety(el.dataset.topic),
      'safety-propose': (store) => store.proposeSafetyChange(),
      'safety-confirm': (store) => store.confirmSafetySetting(true),
      'safety-cancel': (store) => store.confirmSafetySetting(false),
    },
    keyAttrs: ['topic'],
    change: {
      'safety-preview': (store, el) => store.previewSafetySetting('escalation', el.value),
      'disclosure-preview': (store, el) => store.previewSafetySetting('disclosure', el.value),
    },
    submit: {
      'safety-escalation': (store, form) => store.stageSafetySetting('escalation', new FormData(form).get('escalateAfterHours')),
      'disclosure-window': (store, form) => store.stageSafetySetting('disclosure', new FormData(form).get('validHours')),
    },
  },
})
