import { executivePlatform } from './api.js'
import { defineModule, roleLabel, roleOf } from '@highered/ui-kernel'
import { APPROVER_FOR, requestsPart } from '@highered/ui-requests'
import { DEFAULT_SCENARIO, INTERVENTIONS, buildIntervention, normaliseScenario } from './data.js'
import { forecastAssistant } from './forecast-assistant.js'
import { SAVED_LIMIT, sameScenario } from './scenario-model.js'
import { renderForecast } from './views.js'
import { sampleProjection } from './policy-change.js'
import { renderReportSubscriptions } from './subscriptions-view.js'

export * from './data.js'
export * from './scenario-model.js'
export { forecastAssistant } from './forecast-assistant.js'
export { FORECAST_MESSAGES, messagesFor } from './forecast-copy.js'

export const EXECUTIVE_ERRORS = Object.freeze({
  SCENARIO_LIMIT: { title: 'Two scenarios are saved', message: 'Only two scenarios can be kept to compare.', action: 'Remove one, then save again.' },
  NO_SUGGESTION: { title: 'Nothing to confirm', message: 'There are no suggested settings waiting.', action: 'Ask the assistant for a scenario first.' },
  ALREADY_PROPOSED: { title: 'Already sent', message: 'This action is already waiting for a decision.', action: 'Wait for the decision, or pick a different action.' },
})

export const FORECAST_ROUTE = Object.freeze({ id: 'forecast', label: 'Forecast', icon: '↗' })
export const SUBSCRIPTIONS_ROUTE = Object.freeze({ id: 'report-subscriptions', label: 'Subscriptions', icon: '◴' })

/**
 * Executive module: the enrollment forecast and what-if scenario. The
 * executive recommends; changing a section is sent to the owner as a request
 * through the requests domain, never done directly.
 */
export const executiveModule = defineModule({
  id: 'executive',
  platform: executivePlatform,
  requires: [requestsPart],
  role: roleOf('executive', 'forecast'),
  headerLayout: 'rail',
  routes: [FORECAST_ROUTE, SUBSCRIPTIONS_ROUTE],
  views: { forecast: renderForecast, 'report-subscriptions': renderReportSubscriptions },
  grants: [],
  errors: EXECUTIVE_ERRORS,
  assistant: forecastAssistant,
  state: () => ({ scenario: { ...DEFAULT_SCENARIO }, forecastSaved: [], forecastSuggestion: null, forecastIntroSeen: false, policyChange: { form: { course: '', prerequisite: '' }, result: null, error: null, sent: false } }),
  actions: (ctx) => ({
    setScenario(field, value) {
      if (!['aidPct', 'outreach', 'sections'].includes(field)) return { ok: false, code: 'UNKNOWN_FIELD' }
      ctx.set({ scenario: normaliseScenario({ ...ctx.get().scenario, [field]: Number(value) }) })
      return { ok: true }
    },
    /** Back to the current settings: the sliders return to what is in force now. */
    resetScenario() { ctx.set({ scenario: { ...DEFAULT_SCENARIO } }); return { ok: true } },
    /** Keep the sliders' settings to compare; two at most, and a repeat of one already kept is not stored twice. */
    saveScenario() {
      const saved = ctx.get().forecastSaved
      if (saved.some((item) => sameScenario(item, ctx.get().scenario))) return { ok: true, changed: false }
      if (saved.length >= SAVED_LIMIT) return ctx.refuse('SCENARIO_LIMIT')
      ctx.set({ forecastSaved: [...saved, { ...ctx.get().scenario }] })
      return { ok: true, changed: true }
    },
    removeScenario(index) {
      const saved = ctx.get().forecastSaved, at = Number(index)
      if (!Number.isInteger(at) || at < 0 || at >= saved.length) return { ok: false, code: 'NOT_FOUND' }
      ctx.set({ forecastSaved: saved.filter((_item, position) => position !== at) })
      return { ok: true }
    },
    /** The executive confirms what the assistant suggested; only then do the sliders move. */
    applyScenarioSuggestion() {
      const suggestion = ctx.get().forecastSuggestion
      if (!suggestion) return ctx.refuse('NO_SUGGESTION')
      ctx.set({ scenario: normaliseScenario(suggestion.settings), forecastSuggestion: null })
      return { ok: true }
    },
    dismissScenarioSuggestion() { ctx.set({ forecastSuggestion: null }); return { ok: true } },
    /** The prototype projection from the labelled sample; it never reaches the platform. */
    runPolicyChange(form) {
      const entered = { course: String(form?.course ?? '').slice(0, 30), prerequisite: String(form?.prerequisite ?? '').slice(0, 30) }
      const out = sampleProjection(entered)
      ctx.set({ policyChange: { form: entered, result: out.result ?? null, error: out.error ?? null, sent: false } })
      return { ok: !out.error }
    },
    sendPolicyChange() {
      const panel = ctx.get().policyChange
      if (!panel?.result) return { ok: false, code: 'NOT_FOUND' }
      ctx.set({ policyChange: { ...panel, sent: true } })
      return { ok: true }
    },
    proposeIntervention(id) {
      const intervention = INTERVENTIONS.find((item) => item.id === id)
      if (!intervention) return { ok: false, code: 'NOT_FOUND' }
      if (ctx.degraded()) return ctx.paused()
      if (ctx.get().proposals.some((p) => p.interventionId === id && p.status === 'pending')) return ctx.refuse('ALREADY_PROPOSED')
      const proposal = buildIntervention(intervention, { at: ctx.nowIso(), id: ctx.newId('prop') })
      ctx.set({
        ...ctx.services.requests.propose(proposal),
        ...ctx.flash(`Sent to the ${roleLabel(APPROVER_FOR.capacity).toLowerCase()} for a decision`),
      })
      return { ok: true, id: proposal.id }
    },
  }),
  bindings: {
    click: {
      'propose-intervention': (store, el) => store.proposeIntervention(el.dataset.id),
      'policy-change-send': (store) => store.sendPolicyChange(),
      'reset-scenario': (store) => store.resetScenario(),
      'save-scenario': (store) => store.saveScenario(),
      'remove-scenario': (store, el) => store.removeScenario(el.dataset.index),
      'apply-scenario-suggestion': (store) => store.applyScenarioSuggestion(),
      'dismiss-scenario-suggestion': (store) => store.dismissScenarioSuggestion(),
    },
    change: { scenario: (store, el) => store.setScenario(el.dataset.field, el.value) },
    submit: { 'policy-change': (store, form) => store.runPolicyChange({ course: form.elements.namedItem('course')?.value, prerequisite: form.elements.namedItem('prerequisite')?.value }) },
  },
  tour: [
    'Move the aid, outreach and sections sliders. The forecast, range and notes update; reset returns to the current settings.',
    'Save a scenario and compare it with the sliders. Ask the assistant “what if the aid discount is 35%”: it suggests settings and you confirm.',
    'Send “Open 2 sections of BIO 101” to the registrar. It appears as a request with its effect and policy trace.',
    'Sending the same action twice is refused until the first is decided.',
  ],
})
