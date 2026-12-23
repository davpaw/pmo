import { definePart } from '@highered/ui-kernel'
import { HOUSING_RULE_LIMITS, ROOMMATE_RULE_LIMITS, SMALL_HOUSING_COUNT, applyHousingRuleChange, applyRoommateRuleChange } from '@highered/dorms'
import { housingData, roommateSummary } from './data.js'

export const RESERVE_EVENT = 'policy.housing_reserve_changed'
export const MINIMUM_EVENT = 'policy.roommate_minimum_changed'
export { SMALL_HOUSING_COUNT }

/** What a different reserve would change against the one in force, from the housing data. Beds only: no student is involved. */
export const reserveEffect = (rule, value) => {
  const now = housingData().availability(rule), next = housingData().availability({ ...rule, accessibleReserveBeds: value })
  return { short: next.reserveShort, shortNow: now.reserveShort, general: next.generalOpen, generalNow: now.generalOpen }
}

/** What a different minimum score would do to the number of pairs, as a direction only: small groups are never counted out loud. */
export const minimumEffect = (rule, value) => {
  const now = roommateSummary(rule).pairs, next = roommateSummary({ ...rule, minScore: value }).pairs
  return { direction: next > now ? 'more' : next < now ? 'less' : 'same' }
}

/** Halls with an open bed, most open first. The data does not say which beds are accessible, so these are halls to review. */
export const coverHalls = (rule) => housingData().availability(rule).byBuilding.filter((hall) => hall.open > 0).sort((a, b) => b.open - a.open)

/** The assistant's suggested reserve: the accessible beds open now, only when the reserve is short. */
export const reserveDraft = (rule) => {
  const view = housingData().availability(rule)
  return view.reserveShort > 0 ? Math.max(HOUSING_RULE_LIMITS.accessibleReserveBeds.min, view.openAccessible) : null
}

/** The assistant's suggested minimum: the highest lower value that would match more pairs, or null. */
export const minimumDraft = (rule) => {
  const now = roommateSummary(rule).pairs
  for (let value = rule.minScore - 1; value >= ROOMMATE_RULE_LIMITS.minScore.min; value--) if (roommateSummary({ ...rule, minScore: value }).pairs > now) return value
  return null
}

/** Setting changes from the audit ledger: who, when and the previous value, newest first. */
export const settingHistory = (ledger = []) => ledger.filter((entry) => entry.action === RESERVE_EVENT || entry.action === MINIMUM_EVENT).map((entry) => {
  const found = /from (\d+) to (\d+)/.exec(entry.summary ?? '')
  return { setting: entry.action === RESERVE_EVENT ? 'reserve' : 'minimum', by: entry.actor, at: entry.at, from: found ? Number(found[1]) : null, to: found ? Number(found[2]) : null }
}).reverse()

const SETTINGS = {
  reserve: { grant: 'rules.housing', key: 'housingRule', field: 'accessibleReserveBeds', apply: applyHousingRuleChange, event: RESERVE_EVENT, limits: HOUSING_RULE_LIMITS.accessibleReserveBeds, describe: (from, to) => `Accessible reserve changed from ${from} to ${to} beds`, error: 'HOUSING_RULE_REJECTED' },
  minimum: { grant: 'rules.roommate', key: 'roommateRule', field: 'minScore', apply: applyRoommateRuleChange, event: MINIMUM_EVENT, limits: ROOMMATE_RULE_LIMITS.minScore, describe: (from, to) => `Roommate match minimum changed from ${from} to ${to}`, error: 'ROOMMATE_RULE_REJECTED' },
}
const empty = { hsHall: null, hsAssist: null, hsProposal: null, hsSaved: null, hsCrewRecorded: false, hsPreviewReserve: null, hsPreviewMinimum: null }

/**
 * What the housing coordinator does beyond reading counts: open a hall, ask the assistant about the reserve or the minimum, preview
 * a setting's effect before Save, and propose a change. A proposal changes nothing: a setting is saved, through the same rules and
 * ledger entry as the form, only after Confirm; a crew request is recorded in the ledger and the repair office books it.
 */
export const housingReviewPart = definePart({
  id: 'campus-housing-review',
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
      previewHousingRule: (raw) => preview('reserve', raw, 'hsPreviewReserve'),
      previewRoommateRule: (raw) => preview('minimum', raw, 'hsPreviewMinimum'),
      openHall(name) {
        if (!ctx.can('rules.housing')) return ctx.denied()
        if (!housingData().availability(ctx.get().housingRule).byBuilding.some((hall) => hall.name === name)) return { ok: false, code: 'UNKNOWN_HALL' }
        ctx.set({ hsHall: ctx.get().hsHall === name ? null : name })
        return { ok: true }
      },
      askHousing(topic) {
        if (!SETTINGS[topic]) return { ok: false, code: 'UNKNOWN_TOPIC' }
        if (!ctx.can(SETTINGS[topic].grant)) return ctx.denied()
        ctx.set({ hsAssist: ctx.get().hsAssist === topic ? null : topic, hsProposal: null, hsSaved: null })
        return { ok: true }
      },
      proposeHousingChange() {
        const topic = ctx.get().hsAssist
        if (!topic) return { ok: false, code: 'NO_QUESTION_OPEN' }
        if (!ctx.can(SETTINGS[topic].grant)) return ctx.denied()
        const state = ctx.get()
        const value = topic === 'reserve' ? reserveDraft(state.housingRule) : minimumDraft(state.roommateRule)
        if (value == null) return { ok: false, code: 'NO_SUGGESTION' }
        ctx.set({ hsProposal: { kind: 'setting', setting: topic, value }, hsSaved: null })
        return { ok: true }
      },
      proposeCrewRequest() {
        if (!ctx.can('rules.housing')) return ctx.denied()
        ctx.set({ hsProposal: { kind: 'crew' }, hsSaved: null, hsCrewRecorded: false })
        return { ok: true }
      },
      confirmHousingProposal(confirmed) {
        const proposal = ctx.get().hsProposal
        if (!proposal) return { ok: false, code: 'NO_PROPOSAL' }
        if (confirmed !== true) { ctx.set({ hsProposal: null }); return { ok: true, cancelled: true } }
        if (ctx.degraded()) return ctx.paused()
        if (proposal.kind === 'crew') {
          if (!ctx.can('rules.housing')) return ctx.denied()
          ctx.set({ hsProposal: null, hsCrewRecorded: true, ...ctx.record('housing.crew_requested', 'repairs', 'Crew requested for the waiting approved repair request'), ...ctx.flash('Request recorded') })
          return { ok: true }
        }
        const setting = SETTINGS[proposal.setting]
        if (!ctx.can(setting.grant)) return ctx.denied()
        const state = ctx.get()
        const result = setting.apply(state[setting.key], { [setting.field]: proposal.value })
        if (!result.ok) return ctx.fail(setting.error, { [`${setting.key}Errors`]: result.errors, hsProposal: null, ...ctx.flash(result.errors[0], 'warn') })
        if (result.rule[setting.field] === state[setting.key][setting.field]) { ctx.set({ hsProposal: null, ...ctx.flash('Nothing changed') }); return { ok: true, changed: false } }
        ctx.set({ [setting.key]: result.rule, [`${setting.key}Errors`]: [], hsProposal: null, hsSaved: { setting: proposal.setting, value: proposal.value }, ...ctx.record(setting.event, setting.key, setting.describe(state[setting.key][setting.field], result.rule[setting.field])), ...ctx.flash('Setting saved') })
        return { ok: true, changed: true }
      },
    }
  },
  bindings: {
    click: {
      'hall-open': (store, el) => store.openHall(el.dataset.hall),
      'housing-ask': (store, el) => store.askHousing(el.dataset.topic),
      'housing-propose': (store) => store.proposeHousingChange(),
      'crew-propose': (store) => store.proposeCrewRequest(),
      'housing-confirm': (store) => store.confirmHousingProposal(true),
      'housing-cancel': (store) => store.confirmHousingProposal(false),
    },
    keyAttrs: ['hall', 'topic'],
    change: {
      'housing-preview': (store, el) => store.previewHousingRule(el.value),
      'roommate-preview': (store, el) => store.previewRoommateRule(el.value),
    },
  },
})
