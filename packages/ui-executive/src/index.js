import { executivePlatform } from './api.js'
import { defineModule, roleLabel, roleOf, routeAssistant } from '@highered/ui-kernel'
import { APPROVER_FOR, requestsPart } from '@highered/ui-requests'
import { DEFAULT_SCENARIO, INTERVENTIONS, buildIntervention, normaliseScenario } from './data.js'
import { renderForecast } from './views.js'
import { renderReportSubscriptions } from './subscriptions-view.js'

export * from './data.js'

export const EXECUTIVE_ERRORS = Object.freeze({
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
  routes: [FORECAST_ROUTE, SUBSCRIPTIONS_ROUTE],
  views: { forecast: renderForecast, 'report-subscriptions': renderReportSubscriptions },
  grants: [],
  errors: EXECUTIVE_ERRORS,
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Show the enrollment forecast”',
    hint: 'For example: show the enrollment forecast.',
    intents: [{ id: 'forecast', match: /forecast|enroll|yield|seat|deposit|admit|scenario/, route: 'forecast' }, { id: 'report-subscriptions', match: /report subscription|delivery|scheduled report/, route: 'report-subscriptions' }],
  }),
  state: () => ({ scenario: { ...DEFAULT_SCENARIO } }),
  actions: (ctx) => ({
    setScenario(field, value) {
      if (!['aidPct', 'outreach', 'sections'].includes(field)) return { ok: false, code: 'UNKNOWN_FIELD' }
      ctx.set({ scenario: normaliseScenario({ ...ctx.get().scenario, [field]: Number(value) }) })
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
    click: { 'propose-intervention': (store, el) => store.proposeIntervention(el.dataset.id) },
    change: { scenario: (store, el) => store.setScenario(el.dataset.field, el.value) },
  },
  tour: [
    'Move the aid, outreach and sections sliders. The forecast, range and notes update.',
    'Send “Open 2 sections of BIO 101” to the registrar. It appears as a request with its effect and policy trace.',
    'Sending the same action twice is refused until the first is decided.',
  ],
})
