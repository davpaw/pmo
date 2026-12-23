import { gateExceptionText } from './gate-review.js'
import { schedulerPlatform } from './api.js'
export { schedulerApi, schedulerResources, scenarioSnapshot } from './api.js'
import { definePart, defineModule, personOf, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { decisionInboxRoute, requestsPart } from '@highered/ui-requests'
import { DEFAULT_SCENARIO_GATE, applyScenarioGateChange } from '@highered/schedule-optimizer'
import { DEMAND_RANGE, SCHEDULER_ERRORS, TERM, currentView, evaluateGate, handoffProposal, roomsOf, sameAssumptions, scenarioProposal, scenarioStatus, scheduleData } from './data.js'
import { renderScenario, renderScheduleGate } from './views.js'
import { renderSchedulerInbox } from './inbox-view.js'
import { REGISTRAR_ASKS, SCHEDULER_ASKS, decisionIntent } from './asks.js'
import { readSentence } from './scenario-model.js'
import { assumptionText, factsOf, suggestionLines, checkedOf } from './gate-model.js'
import { percentText, schedulerMessage } from './copy.js'
import { renderSchedulerHome, schedulerHomeRoute } from './home.js'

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

  state: () => ({ scenarioGate: DEFAULT_SCENARIO_GATE, whatIf: { demandPct: 100, roomOutage: '', roomOutages: [] }, draft: null, sendPending: false, scenarios: [], handoffs: [], scheduleRuleErrors: [], gatePending: null, gateHistory: [], gateExceptionDraft: null }),
  onRoleChange: () => ({ scheduleRuleErrors: [], gatePending: null, gateExceptionDraft: null }),

  actions: (ctx) => ({
    /** A returned record proposes typed assumptions only; comments are never commands. */
    draftReturnedScenario(id) {
      if (!ctx.can('scenario.simulate')) return ctx.denied()
      const state = ctx.get(), proposal = state.proposals.find(item => item.id === id && item.kind === 'schedule-scenario' && item.status === 'rejected')
      const scenario = state.scenarios.find(item => item.proposalId === proposal?.id)
      if (!scenario || scenario.term !== TERM || !Number.isInteger(scenario.demandPct) || scenario.demandPct < DEMAND_RANGE.min || scenario.demandPct > DEMAND_RANGE.max || !roomsOf(scenario).every(id => scheduleData().rooms().some(room => room.id === id))) return ctx.refuse('WHATIF_INVALID')
      ctx.set({ draft: { demandPct: 100, rooms: [], search: '', returnedDraft: true }, sendPending: false })
      return { ok: true }
    },

    draftGateException() {
      if (!ctx.can('scenario.simulate')) return ctx.denied()
      const state = ctx.get(), draft = gateExceptionText(state, currentView(state), state.scenarioGate)
      if (!draft) return ctx.refuse('WHATIF_INVALID')
      ctx.set({ gateExceptionDraft: draft })
      return { ok: true }
    },
    editGateException(text) {
      if (!ctx.can('scenario.simulate')) return ctx.denied()
      if (typeof text !== 'string' || text.length > 2000 || typeof ctx.get().gateExceptionDraft !== 'string') return ctx.refuse('WHATIF_INVALID')
      ctx.set({ gateExceptionDraft: text })
      return { ok: true }
    },
    /** The scheduler changes the assumptions (Update). Nothing in the schedule changes. One room, or several. */
    setWhatIf({ demandPct, roomOutage = '', roomOutages }) {
      if (!ctx.can('scenario.simulate')) return ctx.denied()
      const rooms = [...new Set(Array.isArray(roomOutages) ? roomOutages : roomOutage ? [roomOutage] : [])]
      const known = new Set(scheduleData().rooms().map((room) => room.id))
      if (!Number.isInteger(demandPct) || demandPct < DEMAND_RANGE.min || demandPct > DEMAND_RANGE.max || !rooms.every((room) => known.has(room))) return ctx.refuse('WHATIF_INVALID')
      ctx.set({ whatIf: { demandPct, roomOutage: rooms[0] ?? '', roomOutages: rooms }, draft: null, sendPending: false })
      return { ok: true }
    },

    /** The scheduler narrows the room list. The rooms ticked so far are kept as a draft; nothing is applied. */
    setRoomSearch({ search = '', rooms, demandPct }) {
      if (!ctx.can('scenario.simulate')) return ctx.denied()
      const state = ctx.get(), draft = state.draft ?? {}
      ctx.set({ draft: { ...draft, search: String(search).slice(0, 80), ...(Array.isArray(rooms) ? { rooms } : {}), ...(Number.isFinite(demandPct) ? { demandPct } : {}) } })
      return { ok: true }
    },

    /** A sentence fills the assumptions as a draft. The scheduler still presses Update to apply it, so nothing here changes a scenario. */
    draftFromSentence(sentence) {
      if (!ctx.can('scenario.simulate')) return ctx.denied()
      const found = readSentence(String(sentence ?? '').slice(0, 400), scheduleData().rooms())
      const state = ctx.get()
      ctx.set({ draft: { ...(state.draft ?? {}), search: '', sentence: String(sentence ?? '').slice(0, 400), understood: found.understood, demandRejected: found.demandRejected, ...(found.demandPct === undefined ? {} : { demandPct: found.demandPct }), ...(found.rooms.length ? { rooms: found.rooms } : {}) } })
      return { ok: true, understood: found.understood }
    },

    /** The scheduler opens the confirmation. Nothing is sent until they confirm it. */
    askToSend() {
      if (!ctx.can('scenario.request')) return ctx.denied()
      if (ctx.get().draft?.returnedDraft) return ctx.refuse('WHATIF_INVALID')
      ctx.set({ sendPending: true })
      return { ok: true }
    },

    cancelSend() {
      ctx.set({ sendPending: false })
      return { ok: true }
    },

    /** The scheduler asks the registrar to approve the scenario as it is now. The gate in force now must be met. */
    requestApproval() {
      if (!ctx.can('scenario.request')) return ctx.denied()
      if (ctx.get().draft?.returnedDraft) return ctx.refuse('WHATIF_INVALID')
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const { demandPct } = state.whatIf, roomOutages = roomsOf(state.whatIf)
      const view = currentView(state)
      if (!evaluateGate(view, state.scenarioGate).allowed) return ctx.refuse('SCENARIO_BLOCKED')
      if (state.scenarios.some((item) => sameAssumptions(item, { demandPct, roomOutages }) && ['awaiting-registrar', 'approved', 'awaiting-scheduler'].includes(scenarioStatus(state, item)))) return ctx.refuse('SCENARIO_REQUESTED')
      const scenario = { id: ctx.newId('scn'), term: TERM, demandPct, roomOutage: roomOutages[0] ?? '', roomOutages, proposalId: null, sentBy: personOf(state.role), sentAt: ctx.nowIso(), checked: factsOf(view, state.scenarioGate.maxUnassignedPct) }
      const proposal = scenarioProposal({ id: ctx.newId('prop'), scenario, view, gate: state.scenarioGate, now: ctx.nowIso() })
      scenario.proposalId = proposal.id
      ctx.set({ scenarios: [scenario, ...state.scenarios], sendPending: false, ...ctx.services.requests.propose(proposal), ...ctx.flash(schedulerMessage(state, 'scenario.flash.sent')) })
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
      ctx.set({ handoffs: [{ scenarioId, proposalId: proposal.id }, ...state.handoffs.filter((item) => item.scenarioId !== scenarioId)], ...ctx.services.requests.propose(proposal), ...ctx.flash(schedulerMessage(state, 'scenario.flash.handoff')) })
      return { ok: true, proposalId: proposal.id }
    },

    /** The registrar proposes a new limit. Nothing changes until they confirm it (G-037). */
    proposeScenarioGate(patch) {
      if (!ctx.can('rules.schedule')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applyScenarioGateChange(state.scenarioGate, patch)
      if (!result.ok) return ctx.fail('SCHEDULE_RULE_REJECTED', { scheduleRuleErrors: result.errors, gatePending: null, ...ctx.flash(result.errors[0], 'warn') })
      if (result.gate.maxUnassignedPct === state.scenarioGate.maxUnassignedPct) {
        ctx.set({ scheduleRuleErrors: [], gatePending: null, ...ctx.flash(schedulerMessage(state, 'gate.flash.same')) })
        return { ok: true, changed: false }
      }
      ctx.set({ scheduleRuleErrors: [], gatePending: result.gate.maxUnassignedPct })
      return { ok: true, pending: result.gate.maxUnassignedPct }
    },

    /** The registrar keeps the limit as it is. */
    cancelScenarioGate() {
      if (!ctx.can('rules.schedule')) return ctx.denied()
      ctx.set({ gatePending: null, ...ctx.flash(schedulerMessage(ctx.get(), 'gate.flash.cancelled')) })
      return { ok: true }
    },

    /** Only the registrar moves the gate. It applies to new requests; one already sent keeps what it was checked against. */
    setScenarioGate(patch) {
      if (!ctx.can('rules.schedule')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const state = ctx.get()
      const result = applyScenarioGateChange(state.scenarioGate, patch)
      if (!result.ok) return ctx.fail('SCHEDULE_RULE_REJECTED', { scheduleRuleErrors: result.errors, gatePending: null, ...ctx.flash(result.errors[0], 'warn') })
      if (result.gate.maxUnassignedPct === state.scenarioGate.maxUnassignedPct) {
        ctx.set({ scheduleRuleErrors: [], gatePending: null, ...ctx.flash(schedulerMessage(state, 'gate.flash.same')) })
        return { ok: true, changed: false }
      }
      ctx.set({
        scenarioGate: result.gate, scheduleRuleErrors: [], gatePending: null,
        gateHistory: [{ at: ctx.nowIso(), by: personOf(state.role), from: state.scenarioGate.maxUnassignedPct, to: result.gate.maxUnassignedPct }, ...state.gateHistory],
        ...ctx.record('policy.scenario_gate_changed', 'scenarioGate', `Scenario gate changed from ${state.scenarioGate.maxUnassignedPct}% to ${result.gate.maxUnassignedPct}% unassigned`),
        ...ctx.flash(schedulerMessage(state, 'gate.flash.saved')),
      })
      return { ok: true, changed: true }
    },
  }),

  bindings: {
    click: {
      'scheduler-return-draft': (store, el) => { const result = store.draftReturnedScenario(el.dataset.id); if (result.ok) store.navigate('scenario'); return result },
      'scheduler-gate-exception': store => store.draftGateException(),
      'request-approval': (store) => store.askToSend(),
      'confirm-send': (store) => store.requestApproval(),
      'cancel-send': (store) => store.cancelSend(),
      'prepare-handoff': (store, el) => store.prepareHandoff(el.dataset.id),
      'gate-confirm': (store) => (store.getState().gatePending === null ? { ok: false, code: 'NOTHING_PENDING' } : store.setScenarioGate({ maxUnassignedPct: store.getState().gatePending })),
      'gate-cancel': (store) => store.cancelScenarioGate(),
    },
    change: {
      'scheduler-gate-exception-edit': (store, el) => store.editGateException(el.value),
      'room-search': (store, el) => {
        const form = el.closest('[data-scenario-builder]').querySelector('form[data-form="what-if"]'), visible = [...form.elements].filter((el) => 'roomOption' in el.dataset), state = store.getState()
        const kept = (state.draft?.rooms ?? roomsOf(state.whatIf)).filter((room) => !visible.some((box) => box.value === room))
        const raw = String(new FormData(form).get('demandPct') ?? '').trim()
        return store.setRoomSearch({ search: el.value, rooms: [...kept, ...visible.filter((box) => box.checked).map((box) => box.value)], demandPct: raw === '' ? Number.NaN : Number(raw) })
      },
    },
    submit: {
      'what-if': (store, form) => {
        const data = new FormData(form)
        const raw = String(data.get('demandPct') ?? '').trim()
        // Rooms ticked on screen replace the visible ones; rooms hidden by the search keep their draft state.
        const visible = [...form.elements].filter((el) => 'roomOption' in el.dataset).map((el) => el.value), ticked = data.getAll('roomOutage').map(String)
        const kept = (store.getState().draft?.rooms ?? roomsOf(store.getState().whatIf)).filter((room) => !visible.includes(room))
        return store.setWhatIf({ demandPct: raw === '' ? Number.NaN : Number(raw), roomOutages: [...kept, ...ticked] })
      },
      'what-if-sentence': (store, form) => store.draftFromSentence(String(new FormData(form).get('sentence') ?? '')),
      'scenario-gate': (store, form) => {
        const raw = String(new FormData(form).get('maxUnassignedPct') ?? '').trim()
        return store.proposeScenarioGate({ maxUnassignedPct: raw === '' ? Number.NaN : Number(raw) })
      },
    },
  },
})

const BASE_ROUTES = Object.freeze({
  scenario: Object.freeze({ id: 'scenario', label: routeLabel('scheduler.route.scenario', { 'en-US': 'Scenario', 'es-US': 'Escenario' }), icon: '▦' }),
  gate: Object.freeze({ id: 'scenario-gate', label: routeLabel('scheduler.route.scenario-gate', { 'en-US': 'Scenario gate', 'es-US': 'Puerta de escenarios' }), icon: '⚙' }),
})
export const SCHEDULER_ROUTES = Object.freeze({ scenario: BASE_ROUTES.scenario, gate: BASE_ROUTES.gate, inbox: Object.freeze({ ...decisionInboxRoute, label: routeLabel('scheduler.route.inbox', { 'en-US': 'Decisions', 'es-US': 'Decisiones' }) }) })

/** The assistant explains the newest scenario sent against the gate and proposes a limit with its cost. It never saves or decides. */
const explainIntent = {
  id: 'scenario-explain', match: /explain|why|propose|suggest|trade|recommend|explic|por qu[eé]|propon|sugier|recomiend/, route: 'scenario-gate',
  describe: (ctx, item) => {
    const state = ctx.get(), say = (id, values) => schedulerMessage(state, id, values), sent = state.scenarios[0]
    const lines = []
    if (sent) {
      const checked = checkedOf(state, sent)
      lines.push(say('assist.explainSent', { assumptions: assumptionText(state, say, percentText, sent), pct: percentText(state, checked.unassignedPct), limit: percentText(state, checked.limitPct), hard: checked.hardViolations }))
    } else lines.push(say('assist.noneSent'))
    lines.push(...suggestionLines(state, say, percentText), say('assist.note'))
    return { title: say('assist.answerTitle'), lines, action: { label: say('assist.open'), route: item.id } }
  },
}

const gateIntent = { id: 'scenario-gate', match: /gate|rule|limit|unassigned allowed|setting|handoff|who decides|puerta|condici[oó]n|regla|l[ií]mite|traspaso|qui[eé]n decide/, route: 'scenario-gate' }

/** Scheduler module: try assumptions, see what breaks, and ask the registrar to approve a scenario. */
export const schedulerModule = defineModule({
  headerLayout: 'rail',
  id: 'scheduler',
  platform: schedulerPlatform('scheduler'),
  requires: [schedulerPart],
  role: roleOf('scheduler', 'scheduler-home'),
  routes: [schedulerHomeRoute, SCHEDULER_ROUTES.scenario, SCHEDULER_ROUTES.inbox, SCHEDULER_ROUTES.gate],
  asks: SCHEDULER_ASKS,
  views: { 'scheduler-home': renderSchedulerHome, scenario: renderScenario, inbox: renderSchedulerInbox, 'scenario-gate': renderScheduleGate },
  grants: ['scenario.simulate', 'scenario.request'],
  assistant: routeAssistant({
    hint: 'For example: show the scenario, simulate a room outage, or what the gate allows.',
    intents: [
      { id: 'scenario', match: /scenario|demand|room|outage|simulate|unassigned|schedule|escenario|demanda|aula|simul|horario/, route: 'scenario' },
      decisionIntent,
      explainIntent,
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
  routes: [SCHEDULER_ROUTES.inbox, SCHEDULER_ROUTES.gate],
  asks: REGISTRAR_ASKS,
  views: { inbox: renderSchedulerInbox, 'scenario-gate': renderScheduleGate },
  grants: ['rules.schedule', 'handoff.prepare'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, or set the scenario gate.',
    intents: [decisionIntent, explainIntent, gateIntent],
  }),
  tour: [
    'Approve a scenario with a reason. Nothing is published before you decide.',
    'Prepare the review-only handoff, and set how many sections may stay unassigned. The scheduler cannot change this.',
  ],
})
