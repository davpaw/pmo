import { definePart } from '@highered/ui-kernel'
import { FINE_RULE_LIMITS, PARKING_RULE_LIMITS, applyFineRuleChange, applyParkingRuleChange, fineBalance } from '@highered/parking'
import { citationSample, fineSummary, parkingData } from './data.js'

export const CROWDED_EVENT = 'policy.parking_crowded_changed'
export const FINE_EVENT = 'policy.fine_late_changed'
export const ALTERNATIVE_EVENT = 'parking.alternative_lot_proposed'
const DAY = 86400000

/** What a different crowded percent would change against the one in force: lot names only, no permit and no person. */
export const crowdedEffect = (rule, value) => {
  const now = parkingData().availability(rule), next = parkingData().availability({ ...rule, crowdedPct: value })
  const nowIds = new Set(now.lots.filter((lot) => lot.crowded).map((lot) => lot.id)), nextIds = new Set(next.lots.filter((lot) => lot.crowded).map((lot) => lot.id))
  return { now: now.crowded, next: next.crowded, added: next.lots.filter((lot) => !nowIds.has(lot.id) && nextIds.has(lot.id)).map((lot) => lot.name), removed: now.lots.filter((lot) => nowIds.has(lot.id) && !nextIds.has(lot.id)).map((lot) => lot.name) }
}

/** What a different late-after days would change: how many citations are late and what is owed, in whole cents. Totals only. */
export const fineEffect = (rule, value) => {
  const now = fineSummary(rule), next = fineSummary({ ...rule, lateAfterDays: value })
  return { lateNow: now.late, late: next.late, owedNowCents: now.owedCents, owedCents: next.owedCents, feeNowCents: now.lateFeeCents, feeCents: next.lateFeeCents }
}

/** Unpaid citations by age since issue, counts only. Paid and waived citations owe nothing and are left out. */
export const fineAgeing = (rule) => {
  const asOf = parkingData().asOf, buckets = { within30: 0, within60: 0, over60: 0 }
  for (const citation of citationSample(asOf)) {
    const owed = fineBalance(citation, asOf, rule)
    if (!owed || owed.balanceCents === 0) continue
    const days = (Date.parse(asOf) - Date.parse(citation.issuedAt)) / DAY
    buckets[days <= 30 ? 'within30' : days <= 60 ? 'within60' : 'over60']++
  }
  return buckets
}

/**
 * A lot of the same permit class that is not crowded, the most spaces left first. The gate lets a permit into any lot of its own
 * class, so this is where those permits can go. Null when none has room.
 */
export const alternativeFor = (rule, lotId) => {
  const { lots } = parkingData().availability(rule), from = lots.find((lot) => lot.id === lotId)
  if (!from) return null
  return lots.filter((lot) => lot.id !== from.id && lot.permitType === from.permitType && !lot.crowded && lot.spacesLeft > 0).sort((a, b) => b.spacesLeft - a.spacesLeft)[0] ?? null
}

/** The crowded lots that have somewhere to send people, fullest first, with that alternative. */
export const crowdedWithAlternatives = (rule) => parkingData().availability(rule).lots.filter((lot) => lot.crowded).sort((a, b) => b.occupancyPct - a.occupancyPct).map((lot) => ({ lot, alternative: alternativeFor(rule, lot.id) }))

/** The assistant's suggested crowded percent: the highest lower value that would flag more lots, or null. */
export const crowdedDraft = (rule) => {
  const now = parkingData().availability(rule).crowded
  for (let value = rule.crowdedPct - 1; value >= PARKING_RULE_LIMITS.crowdedPct.min; value--) if (parkingData().availability({ ...rule, crowdedPct: value }).crowded > now) return value
  return null
}

/** Setting changes from the audit ledger: who, when and the previous value, newest first. */
export const parkingHistory = (ledger = []) => ledger.filter((entry) => entry.action === CROWDED_EVENT || entry.action === FINE_EVENT).map((entry) => {
  const found = /from (\d+)%? to (\d+)/.exec(entry.summary ?? '')
  return { setting: entry.action === CROWDED_EVENT ? 'crowded' : 'fine', by: entry.actor, at: entry.at, from: found ? Number(found[1]) : null, to: found ? Number(found[2]) : null }
}).reverse()

const SETTINGS = {
  crowded: { key: 'parkingRule', field: 'crowdedPct', apply: applyParkingRuleChange, event: CROWDED_EVENT, limits: PARKING_RULE_LIMITS.crowdedPct, grant: 'rules.parking', describe: (from, to) => `Crowded threshold changed from ${from}% to ${to}% full`, error: 'PARKING_RULE_REJECTED' },
  fine: { key: 'fineRule', field: 'lateAfterDays', apply: applyFineRuleChange, event: FINE_EVENT, limits: FINE_RULE_LIMITS.lateAfterDays, grant: 'rules.fine', describe: (from, to) => `Fine late after changed from ${from} to ${to} days`, error: 'FINE_RULE_REJECTED' },
}
const empty = { pkAssist: null, pkProposal: null, pkSaved: null, pkRecorded: null, pkPreviewCrowded: null, pkPreviewFine: null }

/**
 * What the parking manager does beyond reading counts: preview a setting's effect before Save, ask the assistant where people can
 * park when a lot is crowded, and propose a change. A proposal changes nothing: a setting is saved, through the same rules and ledger
 * entry as the form, only after Confirm; an alternative lot is recorded in the ledger and the office tells the permit holders.
 */
export const parkingReviewPart = definePart({
  id: 'campus-parking-review',
  state: () => ({ ...empty }),
  onRoleChange: () => ({ ...empty }),
  actions: (ctx) => {
    const preview = (name, raw, patch) => {
      const setting = SETTINGS[name]
      if (!ctx.can(setting.grant)) return ctx.denied()
      const value = Number(String(raw ?? '').trim())
      if (!Number.isInteger(value) || value < setting.limits.min || value > setting.limits.max) { ctx.set({ [patch]: null }); return { ok: false, code: setting.error } }
      ctx.set({ [patch]: value })
      return { ok: true }
    }
    return {
      previewParkingRule: (raw) => preview('crowded', raw, 'pkPreviewCrowded'),
      previewFineRule: (raw) => preview('fine', raw, 'pkPreviewFine'),
      askParking(topic) {
        if (topic !== 'lot' && topic !== 'threshold') return { ok: false, code: 'UNKNOWN_TOPIC' }
        if (!ctx.can('rules.parking')) return ctx.denied()
        ctx.set({ pkAssist: ctx.get().pkAssist === topic ? null : topic, pkProposal: null, pkSaved: null, pkRecorded: null })
        return { ok: true }
      },
      proposeParkingChange() {
        const topic = ctx.get().pkAssist
        if (!topic) return { ok: false, code: 'NO_QUESTION_OPEN' }
        if (!ctx.can('rules.parking')) return ctx.denied()
        const state = ctx.get()
        if (topic === 'lot') {
          const found = crowdedWithAlternatives(state.parkingRule).find((item) => item.alternative)
          if (!found) return { ok: false, code: 'NO_SUGGESTION' }
          ctx.set({ pkProposal: { kind: 'alternative', from: found.lot.id, to: found.alternative.id }, pkSaved: null, pkRecorded: null })
          return { ok: true }
        }
        const value = crowdedDraft(state.parkingRule)
        if (value == null) return { ok: false, code: 'NO_SUGGESTION' }
        ctx.set({ pkProposal: { kind: 'setting', value }, pkSaved: null, pkRecorded: null })
        return { ok: true }
      },
      confirmParkingProposal(confirmed) {
        const proposal = ctx.get().pkProposal
        if (!proposal) return { ok: false, code: 'NO_PROPOSAL' }
        if (confirmed !== true) { ctx.set({ pkProposal: null }); return { ok: true, cancelled: true } }
        if (ctx.degraded()) return ctx.paused()
        if (!ctx.can('rules.parking')) return ctx.denied()
        const state = ctx.get()
        if (proposal.kind === 'alternative') {
          const { lots } = parkingData().availability(state.parkingRule)
          const from = lots.find((lot) => lot.id === proposal.from), to = lots.find((lot) => lot.id === proposal.to)
          if (!from || !to) return { ok: false, code: 'UNKNOWN_LOT' }
          ctx.set({ pkProposal: null, pkRecorded: { from: from.id, to: to.id }, ...ctx.record(ALTERNATIVE_EVENT, 'parking', `${to.name} proposed as the alternative to ${from.name} for ${from.permitType} permits`), ...ctx.flash('Request recorded') })
          return { ok: true }
        }
        const setting = SETTINGS.crowded
        const result = setting.apply(state[setting.key], { [setting.field]: proposal.value })
        if (!result.ok) return ctx.fail(setting.error, { [`${setting.key}Errors`]: result.errors, pkProposal: null, ...ctx.flash(result.errors[0], 'warn') })
        if (result.rule[setting.field] === state[setting.key][setting.field]) { ctx.set({ pkProposal: null, ...ctx.flash('Nothing changed') }); return { ok: true, changed: false } }
        ctx.set({ [setting.key]: result.rule, [`${setting.key}Errors`]: [], pkProposal: null, pkSaved: { value: proposal.value }, ...ctx.record(setting.event, setting.key, setting.describe(state[setting.key][setting.field], result.rule[setting.field])), ...ctx.flash('Setting saved') })
        return { ok: true, changed: true }
      },
    }
  },
  bindings: {
    click: {
      'parking-ask': (store, el) => store.askParking(el.dataset.topic),
      'parking-propose': (store) => store.proposeParkingChange(),
      'parking-confirm': (store) => store.confirmParkingProposal(true),
      'parking-cancel': (store) => store.confirmParkingProposal(false),
    },
    keyAttrs: ['topic'],
    change: {
      'parking-preview': (store, el) => store.previewParkingRule(el.value),
      'fine-preview': (store, el) => store.previewFineRule(el.value),
    },
  },
})
