import { routeLabel } from '@highered/ui-kernel'
import { decisionInboxRoute, decisionQueueIntent } from '@highered/ui-requests'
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

export const EXPLAIN = Object.freeze({
  scenario: L('scheduler.explain.scenario',
    'A scenario is a trial timetable: change demand or take rooms out of service and see what breaks. Nothing in the real schedule changes. A hard rule, such as one room for one class at a time, is never traded away. Send a scenario to the registrar when it passes the gate; the registrar decides.',
    'Un escenario es un horario de prueba: cambie la demanda o ponga aulas fuera de servicio y vea qué se rompe. Nada del horario real cambia. Una regla firme, como un aula para una clase a la vez, nunca se negocia. Envíe un escenario al registrador cuando cumpla la condición; el registrador decide.'),
  gate: L('scheduler.explain.gate',
    'The gate is the check a scenario must pass before it can be sent: a limit on sections with no room, and no hard rule broken. Only the registrar sets the limit, and a new limit applies to new requests. After approval the registrar prepares a review-only handoff; nothing is published, reserved or enrolled here.',
    'La condición es la revisión que un escenario debe pasar antes de enviarse: un límite de secciones sin aula y ninguna regla firme rota. Solo el registrador fija el límite, y un límite nuevo se aplica a solicitudes nuevas. Tras la aprobación el registrador prepara un traspaso solo de revisión; aquí no se publica, reserva ni matricula nada.'),
  inbox: L('scheduler.explain.inbox',
    'Requests that need your decision are listed here, oldest due first. Select one to see its reasons, policy and history, then approve or decline with a reason. Opening a student plan is logged and the student can see it.',
    'Las solicitudes que necesitan su decisión se listan aquí, primero las que vencen antes. Elija una para ver sus motivos, política e historial, y apruebe o rechace con un motivo. Abrir el plan de un estudiante queda registrado y el estudiante puede verlo.'),
})

export const SCHEDULER_ROUTES_WITH_EXPLAIN = (routes) => ({
  scenario: Object.freeze({ ...routes.scenario, explain: EXPLAIN.scenario }),
  gate: Object.freeze({ ...routes.gate, explain: EXPLAIN.gate }),
  inbox: Object.freeze({ ...decisionInboxRoute, explain: EXPLAIN.inbox }),
})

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
    explain: L('scheduler.box.decisions.explain', `Requests routed to the ${role} are counted here. Open Decisions to review each one.`, `Aquí se cuentan las solicitudes dirigidas al ${role === 'registrar' ? 'registrador' : 'programador'}. Abra Decisiones para revisar cada una.`),
    values: (state) => [{ label: sayFor(state)('box.waiting'), value: numberText(state, waitingOf(state)) }],
  },
})
const gateBox = (extra) => ({
  title: L('scheduler.box.gate', 'Gate limit', 'Límite de la condición'),
  explain: L('scheduler.box.gate.explain', 'The gate is the check a scenario must pass before it can be sent. A hard rule is never traded away.', 'La condición es la revisión que un escenario debe pasar antes de enviarse. Una regla firme nunca se negocia.'),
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
      explain: L('scheduler.box.scenario.explain', 'No room means a section with no room, or whose room is out of service in this scenario. Nothing is real until the registrar approves it.', 'Sin aula es una sección sin aula, o cuya aula está fuera de servicio en este escenario. Nada es real hasta que el registrador lo apruebe.'),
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
      explain: L('scheduler.box.rules.explain', 'A hard rule is one a schedule must never break, such as one room or one instructor in two places at once, a class larger than its room, or a class outside teaching hours.', 'Una regla firme es la que un horario nunca debe romper, como un aula o un docente en dos lugares a la vez, una clase mayor que su aula o una clase fuera del horario de enseñanza.'),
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
      explain: L('scheduler.box.send.explain', 'Sending asks the registrar to review. The registrar decides; you cannot approve your own scenario.', 'Enviar pide al registrador que revise. El registrador decide; usted no puede aprobar su propio escenario.'),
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
      explain: L('scheduler.box.limit.explain', 'The assistant proposes a limit and its cost. You decide: a new limit applies to new requests only, and a scenario already sent keeps the limit it was checked against.', 'El asistente propone un límite y su costo. Usted decide: un límite nuevo solo se aplica a solicitudes nuevas, y un escenario ya enviado conserva el límite con que se revisó.'),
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
      explain: L('scheduler.box.handoff.explain', 'After you approve a scenario, the handoff asks the scheduling office to review it. It is review-only: nothing is published, reserved or enrolled.', 'Tras aprobar un escenario, el traspaso pide a la oficina de horarios que lo revise. Es solo de revisión: no se publica, reserva ni matricula nada.'),
      relevant: (state) => state.scenarios.some((item) => scenarioStatus(state, item) === 'approved'),
      values: (state) => [{ label: sayFor(state)('box.approved'), value: numberText(state, state.scenarios.filter((item) => scenarioStatus(state, item) === 'approved').length) }],
    },
  },
  { id: 'explain', kind: 'answer', route: 'scenario-gate', grant: 'rules.schedule', title: L('scheduler.ask.explain', 'Explain a scenario', 'Explicar un escenario'), example: L('scheduler.ask.explain.example', 'Explain the sent scenario', 'Explicar el escenario enviado') },
])
