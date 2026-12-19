import { routeLabel } from '@highered/ui-kernel'
import { decisionQueueIntent } from '@highered/ui-requests'
import { currentView, evaluateGate, scenarioStatus } from './data.js'
import { suggestLimit } from './gate-model.js'
import { numberText, percentText, sayFor } from './copy.js'

/**
 * The common asks, answer and change boxes and page explanations of the scheduler and the registrar (step 8.2.42, the prototype the
 * owner approved on 2026-12-17). Titles, examples and explanations are route label messages in en-US and es-US (G-036). A box only
 * reads the module's own records and adds no authority: a change box leads to the existing confirmation, approval and audit (G-037).
 */
const L = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })

/** The queue words in Spanish too, so a Spanish ask reaches the same intent. */
export const decisionIntent = Object.freeze({ ...decisionQueueIntent, match: /need|decision|queue|inbox|approve|pending|waiting|decisi[oó]n|decisiones|pendiente|espera/ })

const waitingOf = (state) => state.proposals.filter((item) => item.approverRole === state.role && item.status === 'pending').length

const gateAsk = {
  id: 'gate', kind: 'answer', route: 'scenario-gate',
  title: L('scheduler.ask.gate', 'The gate', 'La condición'),
  example: L('scheduler.ask.gate.example', 'Show the gate', 'Mostrar la condición'),
}
const decisionsAsk = (role) => ({
  id: 'decisions', kind: 'answer', route: 'inbox',
  title: L('scheduler.ask.decisions', 'Decisions', 'Decisiones'),
  example: L('scheduler.ask.decisions.example', 'What needs my decision?', '¿Qué necesita decisión?'),
  box: {
    title: L('scheduler.box.decisions', 'Waiting for you', 'Esperan por usted'),
    values: (state) => [{ label: sayFor(state)('box.waiting'), value: numberText(state, waitingOf(state)) }],
  },
})
const gateBox = (extra) => ({
  title: L('scheduler.box.gate', 'Gate limit', 'Límite de la condición'),
  values: (state) => {
    const say = sayFor(state)
    return [{ label: say('box.limit'), value: percentText(state, state.scenarioGate.maxUnassignedPct) }, { label: say('box.hardNone'), value: numberText(state, state.scenarioGate.maxHardViolations) }, ...(extra ? [{ label: say('box.sent'), value: numberText(state, state.scenarios.length) }] : [])]
  },
})

/** The scheduler's asks: try assumptions, see what breaks, send a scenario that passes the gate. */
export const SCHEDULER_ASKS = Object.freeze([
  {
    id: 'scenario', kind: 'answer', route: 'scenario', grant: 'scenario.simulate',
    title: L('scheduler.ask.scenario', 'This scenario', 'Este escenario'),
    example: L('scheduler.ask.scenario.example', 'Show the scenario', 'Mostrar el escenario'),
    box: {
      title: L('scheduler.box.scenario', 'This scenario', 'Este escenario'),
      values: (state) => {
        const say = sayFor(state), view = currentView(state)
        return [{ label: say('box.sections'), value: numberText(state, view.sections) }, { label: say('box.noRoom'), value: numberText(state, view.unassigned) }, { label: say('box.seatUse'), value: percentText(state, view.seatUtilisationPct) }]
      },
    },
  },
  {
    id: 'rules', kind: 'answer', route: 'scenario', grant: 'scenario.simulate',
    title: L('scheduler.ask.rules', 'Hard rules', 'Reglas firmes'),
    example: L('scheduler.ask.rules.example', 'Which rules are hard?', '¿Qué reglas son firmes?'),
    box: {
      title: L('scheduler.box.rules', 'Hard rules', 'Reglas firmes'),
      values: (state) => {
        const say = sayFor(state)
        return [{ label: say('box.hardBreaks'), value: numberText(state, currentView(state).hardViolations) }, { label: say('box.hardAllowed'), value: numberText(state, state.scenarioGate.maxHardViolations) }]
      },
    },
  },
  {
    id: 'send', kind: 'change', route: 'scenario', grant: 'scenario.request',
    title: L('scheduler.ask.send', 'Send to registrar', 'Enviar al registrador'),
    example: L('scheduler.ask.send.example', 'Send the scenario', 'Enviar el escenario'),
    box: {
      title: L('scheduler.box.send', 'Send to registrar', 'Enviar al registrador'),
      relevant: (state) => evaluateGate(currentView(state), state.scenarioGate).allowed,
      values: (state) => {
        const say = sayFor(state), last = state.scenarios[0]
        return [{ label: say('box.status'), value: last ? say(`mine.status.${scenarioStatus(state, last)}`) : say('box.notSent') }, { label: say('box.reviewer'), value: say('box.reviewerValue') }]
      },
    },
  },
  { ...gateAsk, grant: 'scenario.simulate', box: gateBox(false) },
  { id: 'why', kind: 'answer', route: 'scenario-gate', title: L('scheduler.ask.why', 'Why blocked?', '¿Por qué bloqueado?'), example: L('scheduler.ask.why.example', 'Why blocked?', '¿Por qué bloqueado?') },
  decisionsAsk('scheduler'),
])

/** The registrar's asks: decide what is sent, set the gate and prepare the review-only handoff. */
export const REGISTRAR_ASKS = Object.freeze([
  decisionsAsk('registrar'),
  { ...gateAsk, grant: 'rules.schedule', box: gateBox(true) },
  {
    id: 'limit', kind: 'change', route: 'scenario-gate', grant: 'rules.schedule',
    title: L('scheduler.ask.limit', 'Change the limit', 'Cambiar el límite'),
    example: L('scheduler.ask.limit.example', 'Propose a new limit', 'Proponer un límite nuevo'),
    box: {
      title: L('scheduler.box.limit', 'Change the limit', 'Cambiar el límite'),
      values: (state) => {
        const say = sayFor(state), suggestion = suggestLimit(state)
        return [{ label: say('box.now'), value: percentText(state, state.scenarioGate.maxUnassignedPct) }, { label: say('box.suggested'), value: suggestion.kind === 'raise' ? percentText(state, suggestion.proposed) : say('box.noSuggestion') }]
      },
    },
  },
  {
    id: 'handoff', kind: 'change', route: 'scenario-gate', grant: 'handoff.prepare',
    title: L('scheduler.ask.handoff', 'Prepare handoff', 'Preparar traspaso'),
    example: L('scheduler.ask.handoff.example', 'Prepare the handoff', 'Preparar el traspaso'),
    box: {
      title: L('scheduler.box.handoff', 'Prepare handoff', 'Preparar traspaso'),
      relevant: (state) => state.scenarios.some((item) => scenarioStatus(state, item) === 'approved'),
      values: (state) => [{ label: sayFor(state)('box.approved'), value: numberText(state, state.scenarios.filter((item) => scenarioStatus(state, item) === 'approved').length) }],
    },
  },
  { id: 'explain', kind: 'answer', route: 'scenario-gate', grant: 'rules.schedule', title: L('scheduler.ask.explain', 'Explain a scenario', 'Explicar un escenario'), example: L('scheduler.ask.explain.example', 'Explain the sent scenario', 'Explicar el escenario enviado') },
])
