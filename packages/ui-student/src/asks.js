import { routeLabel } from '@highered/ui-kernel'
import { acceptanceText } from './acceptance-copy.js'
import { offerState } from './acceptance-model.js'
import { degreeOf } from './degree-model.js'
import { moneyOf } from './money-model.js'
import { plainOf } from './schedule-copy.js'
import { addDays, clockNow, formattersFor, itemsOn, timeRange, todayKey } from './schedule-model.js'

/**
 * The student's common asks and their answer and change boxes (step 8.2.38, on the approved 8.2.15 prototype). "What can I do?"
 * returns these as pills; each example goes through the student assistant, so an ask is answered from the student's own
 * records and a change (a program switch, housing preferences) only drafts something the student confirms and a person decides
 * (G-037). A box draws the few figures that matter now, at most four, from the same models the screens use; it adds no authority.
 */
const L = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
const say = (state, id, values) => acceptanceText(state, id, values)
const clock = (state) => Date.parse(state.scheduleNow ?? new Date().toISOString())

/** The next class or appointment in the coming week: the first item that has not started, today or later. */
export const nextItem = (state) => {
  const today = todayKey(state), now = clockNow(state)
  for (let offset = 0; offset < 8; offset += 1) {
    const day = addDays(today, offset)
    const found = itemsOn(state, day).find((item) => item.start && ['class', 'appointment'].includes(item.kind) && (offset > 0 || item.start >= now))
    if (found) return { ...found, day }
  }
  return null
}

const monthYear = (state, finish) => finish ? plainOf(formattersFor(state).date(`${finish.year}-${String(finish.month).padStart(2, '0')}-15`, { month: 'long', year: 'numeric' })) : ''

const nextBox = {
  title: L('student.box.next', 'Next class', 'Próxima clase'),
  explain: L('student.box.next.x', 'Your next class comes from your registered schedule. Times and rooms are the registrar’s.', 'Su próxima clase viene de su horario registrado. Las horas y aulas son del registro.'),
  relevant: (state) => Boolean(nextItem(state)),
  values: (state) => {
    const item = nextItem(state), f = formattersFor(state)
    const when = `${plainOf(f.date(item.day, { weekday: 'short', month: 'short', day: 'numeric' }))} ${timeRange(state, item).split('–')[0]}`
    return [{ label: say(state, 'box.next.what'), value: item.title }, { label: say(state, 'box.next.when'), value: when }, ...(item.place ? [{ label: say(state, 'box.next.where'), value: item.place }] : [])]
  },
}

const oweBox = {
  title: L('student.box.owe', 'Balance due', 'Saldo pendiente'),
  explain: L('student.box.owe.x', 'Your balance is charges less payments and aid posted to your account.', 'Su saldo son los cargos menos pagos y ayuda aplicados a su cuenta.'),
  relevant: (state) => (moneyOf(state)?.balanceCents ?? 0) > 0,
  values: (state) => {
    const money = moneyOf(state), f = formattersFor(state)
    return [
      { label: say(state, 'box.owe.owed'), value: plainOf(f.currency(money.balanceCents / 100)) },
      ...(money.dueOn ? [{ label: say(state, 'box.owe.due'), value: plainOf(f.date(money.dueOn, { month: 'short', day: 'numeric' })) }] : []),
      { label: say(state, 'box.owe.plan'), value: say(state, money.plan ? 'box.owe.set' : 'box.owe.none') },
    ]
  },
}

const housingOpen = (state) => {
  const acc = state.acceptance
  return Boolean(acc) && offerState(acc, clock(state)) === 'accepted' && Boolean(acc.tasks?.housing) && acc.tasks.housing.status !== 'completed' && !acc.housing?.request
}
const housingBox = {
  title: L('student.box.housing', 'Housing preferences', 'Preferencias de vivienda'),
  explain: L('student.box.housing.x', 'Your preferences help the housing office match you with a residence. Nothing is sent until you review and submit.', 'Sus preferencias ayudan a vivienda a asignarle una residencia. No se envía nada hasta que revise y confirme.'),
  relevant: housingOpen,
  values: (state) => [
    { label: say(state, 'box.housing.status'), value: say(state, state.acceptance.housing?.skipped ? 'box.housing.skipped' : 'box.housing.notSent') },
    { label: say(state, 'box.housing.closes'), value: plainOf(formattersFor(state).date(state.acceptance.deadline, { month: 'short', day: 'numeric' })) },
  ],
}

const leftBox = {
  title: L('student.box.left', 'Degree progress', 'Avance del título'),
  explain: L('student.box.left.x', 'Progress is counted from your degree audit. It is an estimate, not an official record.', 'El avance se cuenta de su auditoría de título. Es un cálculo, no un registro oficial.'),
  relevant: (state) => Boolean(degreeOf(state)),
  values: (state) => {
    const degree = degreeOf(state), count = (value) => say(state, 'box.left.credits', { count: value })
    return [
      { label: say(state, 'box.left.earned'), value: count(degree.earned) },
      { label: say(state, 'box.left.left'), value: count(degree.creditsLeft) },
      ...(degree.baseFinish ? [{ label: say(state, 'box.left.finish'), value: monthYear(state, degree.baseFinish) }] : []),
    ]
  },
}

/** At most eight asks (the kernel enforces it). Boxes draw on Home except the degree box, which is on Degree progress. */
export const STUDENT_ASKS = Object.freeze([
  { id: 'next', title: L('student.ask.next', 'What is next?', '¿Qué sigue?'), example: L('student.ask.next.x', 'What should I do next?', '¿Qué debo hacer ahora?') },
  { id: 'schedule', title: L('student.ask.schedule', 'My schedule', 'Mi horario'), example: L('student.ask.schedule.x', 'What is my schedule today?', '¿Cuál es mi horario hoy?'), box: nextBox },
  { id: 'owe', title: L('student.ask.owe', 'What do I owe?', '¿Cuánto debo?'), example: L('student.ask.owe.x', 'What do I owe?', '¿Cuánto debo?'), box: oweBox },
  { id: 'left', title: L('student.ask.left', 'What is left?', '¿Qué me falta?'), example: L('student.ask.left.x', 'What is left to graduate?', '¿Qué me falta para graduarme?'), route: 'progress', box: leftBox },
  { id: 'status', title: L('student.ask.status', 'My requests', 'Mis solicitudes'), example: L('student.ask.status.x', 'Where is my request?', '¿Dónde está mi solicitud?') },
  { id: 'offer', title: L('student.ask.offer', 'My offer', 'Mi oferta'), example: L('student.ask.offer.x', 'Tell me about my offer', 'Hábleme de mi oferta') },
  { id: 'dorm', kind: 'change', title: L('student.ask.dorm', 'Housing preferences', 'Preferencias de vivienda'), example: L('student.ask.dorm.x', 'Set my dorm preferences', 'Quiero dar mis preferencias de vivienda'), box: housingBox },
  { id: 'program', kind: 'change', title: L('student.ask.program', 'Switch programs', 'Cambiar de programa'), example: L('student.ask.program.x', 'Switch me to computer science and graduate by May 2029', 'Cambiar a ciencias de la computación y graduarme en mayo de 2029') },
])
