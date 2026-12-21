import { routeLabel } from '@highered/ui-kernel'
import { decisionQueueIntent } from '@highered/ui-requests'
import { commandCenterOf } from './command-center-model.js'
import { selectionOf } from './enrollment-model.js'

/**
 * The registrar's common asks, answer boxes and Spanish intents (step 8.2.43, the prototype the owner approved on 2026-12-20).
 * "What can I do?" returns these as the registrar's own pills. A box reads only the module's own records and says only what has been
 * read: with nothing read it is not drawn, never a zero. A box adds no authority; every decision, hold clearance and consent stays on
 * the screen it was on, with its confirmation and audit (G-037). Titles, examples and labels are route label messages (G-036).
 */
const L = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
const languageOf = (state) => state?.preferences?.locale || state?.preferences?.language || 'en-US'
const number = (state, value) => { try { return new Intl.NumberFormat(languageOf(state)).format(value) } catch { return String(value) } }
const label = (state, en, es) => ((state?.preferences?.language ?? 'en-US').startsWith('es') ? es : en)

const waitingBox = {
  title: L('registrar.box.waiting', 'Waiting for you', 'Esperan por usted'),
  relevant: (state) => commandCenterOf(state).waiting !== null,
  values: (state) => [{ label: label(state, 'Decisions', 'Decisiones'), value: number(state, commandCenterOf(state).waiting) }],
}
const holdsBox = {
  title: L('registrar.box.holds', 'Holds I own', 'Mis retenciones'),
  relevant: (state) => commandCenterOf(state).pipeline.loaded,
  values: (state) => {
    const { pipeline } = commandCenterOf(state)
    return [{ label: label(state, 'Students blocked', 'Estudiantes bloqueados'), value: number(state, pipeline.holdsBlocking) }, { label: label(state, 'Mine to clear', 'Por quitar'), value: number(state, pipeline.ownHolds) }]
  },
}
const seatsBox = {
  title: L('registrar.box.seats', 'Seats', 'Cupos'),
  relevant: (state) => selectionOf(state).seatsKnown,
  values: (state) => {
    const selection = selectionOf(state), offers = selection.applications.filter((app) => app.stage === 'admitted').length
    return [{ label: label(state, 'Seats left', 'Cupos libres'), value: number(state, selection.seatsLeft) }, { label: label(state, 'Offers out', 'Ofertas enviadas'), value: number(state, offers) }]
  },
}
const draftsBox = {
  title: L('registrar.box.drafts', 'Policy review', 'Revisión de políticas'),
  relevant: (state) => !state.remote && Array.isArray(state.drafts),
  values: (state) => [{ label: label(state, 'Waiting for you', 'Esperan por usted'), value: number(state, state.drafts.filter((draft) => draft.status === 'in-review' && !(draft.approvals ?? []).some((entry) => entry.role === state.role)).length) }],
}

/** The registrar's asks: at most eight, each about a screen of this module and held back without its grant. */
export const REGISTRAR_ASKS = Object.freeze([
  { id: 'decisions', kind: 'answer', route: 'inbox', title: L('registrar.ask.decisions', 'Decisions', 'Decisiones'), example: L('registrar.ask.decisions.example', 'What needs my decision?', '¿Qué necesita mi decisión?'), box: waitingBox },
  { id: 'holds', kind: 'answer', route: 'enrollment', grant: 'enrollment.clear-hold', title: L('registrar.ask.holds', 'Holds', 'Retenciones'), example: L('registrar.ask.holds.example', 'Which holds are mine?', '¿Qué retenciones tengo?'), box: holdsBox },
  { id: 'seats', kind: 'answer', route: 'enrollment', title: L('registrar.ask.seats', 'Seats', 'Cupos'), example: L('registrar.ask.seats.example', 'How many seats?', '¿Cuántos cupos quedan?'), box: seatsBox },
  { id: 'policy', kind: 'answer', route: 'studio', grant: 'policy.review', title: L('registrar.ask.policy', 'Policy drafts', 'Borradores'), example: L('registrar.ask.policy.example', 'Show policy drafts', 'Mostrar borradores de política'), box: draftsBox },
  { id: 'corrections', kind: 'answer', route: 'record-corrections', title: L('registrar.ask.corrections', 'Corrections', 'Correcciones'), example: L('registrar.ask.corrections.example', 'Show record corrections', 'Mostrar correcciones de registros') },
  { id: 'publication', kind: 'answer', route: 'publication-gate', grant: 'rules.catalog', title: L('registrar.ask.publication', 'Publication gate', 'Puerta de publicación'), example: L('registrar.ask.publication.example', 'Show the publication gate', 'Mostrar puerta de publicación') },
  { id: 'gate', kind: 'answer', route: 'scenario-gate', grant: 'rules.schedule', title: L('registrar.ask.gate', 'Scenario gate', 'Puerta de escenarios'), example: L('registrar.ask.gate.example', 'Show the scenario gate', 'Mostrar puerta de escenarios') },
  { id: 'questions', kind: 'answer', route: 'questions', title: L('registrar.ask.questions', 'Ten questions', 'Diez preguntas'), example: L('registrar.ask.questions.example', 'Which courses to add?', '¿Qué cursos añadir?') },
])

/** The same intents the assistant already had, with the words in Spanish too, so a Spanish ask reaches the same screen. */
export const decisionIntent = Object.freeze({ ...decisionQueueIntent, match: /need|decision|queue|inbox|approve|pending|waiting|decisi[oó]n|decisiones|pendiente|espera/ })
export const REGISTRAR_INTENT_WORDS = Object.freeze({
  blocked: /blocked|why can.?t|who can.?t|cannot register|can.?t register|bloquead|no puede inscribirse|no pueden inscribirse/,
  enrollment: /enroll|hold|registration|matricul|pipeline|seat|retenci[oó]n|retenciones|cupo|inscripci[oó]n/,
  corrections: /record correction|wrong grade|legal name|correcci[oó]n de registro|correcciones de registro|nota equivocada|nombre legal/,
  publication: /catalog release|publication|conflict allowed|publicaci[oó]n|cat[aá]logo/,
  scenario: /scenario|unassigned|schedule gate|handoff|escenario|sin asignar|traspaso/,
  studio: /polic|draft|simulat|reviewer|publish|rule|pol[ií]tica|borrador|simular|revisor|regla/,
})

/** Words that reach each of the ten questions, in both languages; the more specific questions come before the general intents. */
export const REGISTRAR_QUESTION_WORDS = Object.freeze({
  late: /graduat.*(late|on time|risk)|(late|delay).*graduat|gradúa|graduarse.*(tarde|a tiempo)|retraso.*graduaci/,
  add: /add.*(course|section)|(course|section).*add|añadir.*curso|curso.*añadir|agregar.*curso|curso.*agregar/,
  cancel: /cancel.*(course|section)|(course|section).*cancel|cancelar.*curso|curso.*cancelar/,
  prereq: /prerequisite|prerrequisito/,
  credential: /another credential|second credential|otra credencial/,
  blocks: /prevent.*regist|blocks? regist|what.*blocking|impide.*inscri/,
  exceptions: /policies.*exception|exception.*polic|pol[ií]ticas.*excepci|excepciones/,
  changed: /yesterday|what changed|different today|ayer|qué cambió/,
  week: /this week|due this week|esta semana/,
  ninety: /90 days|next three months|ninety|90 d[ií]as/,
})
