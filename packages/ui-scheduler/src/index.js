import { schedulerPlatform } from './api.js'
export { schedulerApi, schedulerResources } from './api.js'
import { definePart, defineModule, roleOf, routeAssistant } from '@highered/ui-kernel'
import { decisionInboxRoute, decisionQueueIntent, renderDecisionInbox, requestsPart } from '@highered/ui-requests'
import { DEFAULT_SCENARIO_GATE, applyScenarioGateChange } from '@highered/schedule-optimizer'
import { DEMAND_RANGE, SCHEDULER_ERRORS, TERM, currentView, handoffProposal, scenarioProposal, scenarioStatus, scheduleData } from './data.js'
import { renderScenario, renderScheduleGate } from './views.js'

export * from './data.js'
export { renderScenario, renderScheduleGate } from './views.js'

/**
 * Schedule domain: a scenario under stated assumptions, the gate it must pass
 * before the registrar is asked to approve it, and a review-only handoff to the
 * scheduling office. Only the registrar moves the gate, so the scheduler cannot
 * loosen the check on their own scenario. Nothing here publishes a section.
 */
export const schedulerPart = definePart({
  id: 'schedule-scenarios',
  requires: [requestsPart],
  errors: SCHEDULER_ERRORS,

  state: () => ({ scenarioGate: DEFAULT_SCENARIO_GATE, whatIf: { demandPct: 100, roomOutage: '' }, scenarios: [], handoffs: [], scheduleRuleErrors: [] }),
  onRoleChange: () => ({ scheduleRuleErrors: [] }),

  actions: (ctx) => ({
    /** The scheduler changes the assumptions. Nothing in the schedule changes. */
    setWhatIf({ demandPct, roomOutage = '' }) {
      if (!ctx.can('scenario.simulate')) return ctx.denied()
      const knownRoom = roomOutage === '' || scheduleData().rooms().some((room) => room.id === roomOutage)
      if (!Number.isInteger(demandPct) || demandPct < DEMAND_RANGE.min || demandPct > DEMAND_RANGE.max || !knownRoom) return ctx.refuse('WHATIF_INVALID')
      ctx.set({ whatIf: { demandPct, roomOutage } })
      return { ok: true }
    },

    /** The scheduler asks the registrar to approve the scenario as it is now. The gate in force now must be met. */
    requestApproval() {
      if (!ctx.can('scenario.request')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const { demandPct, roomOutage } = state.whatIf
      const gate = scheduleData().approvalGate(TERM, state.scenarioGate, { demandPct, roomOutage: roomOutage || null })
      if (!gate.allowed) return ctx.refuse('SCENARIO_BLOCKED')
      if (state.scenarios.some((item) => item.demandPct === demandPct && item.roomOutage === roomOutage && ['awaiting-registrar', 'approved', 'awaiting-scheduler'].includes(scenarioStatus(state, item)))) return ctx.refuse('SCENARIO_REQUESTED')
      const scenario = { id: ctx.newId('scn'), term: TERM, demandPct, roomOutage, proposalId: null }
      const proposal = scenarioProposal({ id: ctx.newId('prop'), scenario, view: currentView(state), gate: state.scenarioGate, now: ctx.nowIso() })
      scenario.proposalId = proposal.id
      ctx.set({ scenarios: [scenario, ...state.scenarios], ...ctx.services.requests.propose(proposal), ...ctx.flash('Sent to the registrar') })
      return { ok: true, scenarioId: scenario.id, proposalId: proposal.id }
    },

    /** The registrar prepares the review-only handoff from a scenario they approved. The scheduling office accepts it. */
    prepareHandoff(scenarioId) {
      if (!ctx.can('handoff.prepare')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const scenario = state.scenarios.find((item) => item.id === scenarioId)
      if (!scenario) return { ok: false, code: 'NOT_FOUND' }
      const status = scenarioStatus(state, scenario)
      if (status === 'awaiting-scheduler' || status === 'handed-off') return ctx.refuse('SCENARIO_REQUESTED')
      if (status !== 'approved') return ctx.refuse('SCENARIO_NOT_APPROVED')
      const proposal = handoffProposal({ id: ctx.newId('prop'), scenario, handoff: scheduleData().handoff(scenario.term), now: ctx.nowIso() })
      ctx.set({ handoffs: [{ scenarioId, proposalId: proposal.id }, ...state.handoffs.filter((item) => item.scenarioId !== scenarioId)], ...ctx.services.requests.propose(proposal), ...ctx.flash('Sent to the scheduling office') })
      return { ok: true, proposalId: proposal.id }
    },

    /** Only the registrar moves the gate. It applies to new requests; one already sent keeps what it was checked against. */
    setScenarioGate(patch) {
      if (!ctx.can('rules.schedule')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applyScenarioGateChange(state.scenarioGate, patch)
      if (!result.ok) return ctx.fail('SCHEDULE_RULE_REJECTED', { scheduleRuleErrors: result.errors, ...ctx.flash(result.errors[0], 'warn') })
      if (result.gate.maxUnassignedPct === state.scenarioGate.maxUnassignedPct) {
        ctx.set({ scheduleRuleErrors: [], ...ctx.flash('Nothing changed') })
        return { ok: true, changed: false }
      }
      ctx.set({
        scenarioGate: result.gate, scheduleRuleErrors: [],
        ...ctx.record('policy.scenario_gate_changed', 'scenarioGate', `Scenario gate changed from ${state.scenarioGate.maxUnassignedPct}% to ${result.gate.maxUnassignedPct}% unassigned`),
        ...ctx.flash('Scenario gate saved'),
      })
      return { ok: true, changed: true }
    },
  }),

  bindings: {
    click: {
      'request-approval': (store) => store.requestApproval(),
      'prepare-handoff': (store, el) => store.prepareHandoff(el.dataset.id),
    },
    submit: {
      'what-if': (store, form) => {
        const data = new FormData(form)
        const raw = String(data.get('demandPct') ?? '').trim()
        return store.setWhatIf({ demandPct: raw === '' ? Number.NaN : Number(raw), roomOutage: String(data.get('roomOutage') ?? '') })
      },
      'scenario-gate': (store, form) => {
        const raw = String(new FormData(form).get('maxUnassignedPct') ?? '').trim()
        return store.setScenarioGate({ maxUnassignedPct: raw === '' ? Number.NaN : Number(raw) })
      },
    },
  },
})

export const SCHEDULER_ROUTES = Object.freeze({
  scenario: Object.freeze({ id: 'scenario', label: 'Scenario', icon: '▦' }),
  gate: Object.freeze({ id: 'scenario-gate', label: 'Scenario gate', icon: '⚙' }),
})

const gateIntent = { id: 'scenario-gate', match: /gate|rule|limit|unassigned allowed|setting|handoff|who decides/, route: 'scenario-gate' }

/** Scheduler module: try assumptions, see what breaks, and ask the registrar to approve a scenario. */
export const schedulerModule = defineModule({
  headerLayout: 'rail',
  id: 'scheduler',
  platform: schedulerPlatform('scheduler'),
  requires: [schedulerPart],
  role: roleOf('scheduler', 'scenario'),
  routes: [SCHEDULER_ROUTES.scenario, decisionInboxRoute, SCHEDULER_ROUTES.gate],
  views: { scenario: renderScenario, inbox: renderDecisionInbox, 'scenario-gate': renderScheduleGate },
  grants: ['scenario.simulate', 'scenario.request'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What happens with high demand?”',
    hint: 'For example: show the scenario, simulate a room outage, or what the gate allows.',
    intents: [
      { id: 'scenario', match: /scenario|demand|room|outage|simulate|unassigned|schedule/, route: 'scenario' },
      decisionQueueIntent,
      gateIntent,
    ],
  }),
  tour: [
    'Change the assumptions: more demand, or a room out of service. Results are modeled and nothing in the schedule changes.',
    'Ask the registrar to approve the scenario. It goes only when the gate the registrar sets is met.',
    'Accept the review-only handoff the registrar prepares. You cannot change the gate.',
  ],
})

/** Registrar module when the scheduler runs alone: approves a scenario, prepares the handoff and sets the gate. */
export const registrarSchedulerModule = defineModule({
  headerLayout: 'rail',
  id: 'registrar',
  platform: schedulerPlatform('registrar'),
  requires: [schedulerPart],
  role: roleOf('registrar', 'inbox'),
  routes: [decisionInboxRoute, SCHEDULER_ROUTES.gate],
  views: { inbox: renderDecisionInbox, 'scenario-gate': renderScheduleGate },
  grants: ['rules.schedule', 'handoff.prepare'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, or set the scenario gate.',
    intents: [decisionQueueIntent, gateIntent],
  }),
  tour: [
    'Approve a scenario with a reason. Nothing is published before you decide.',
    'Prepare the review-only handoff, and set how many sections may stay unassigned. The scheduler cannot change this.',
  ],
})
