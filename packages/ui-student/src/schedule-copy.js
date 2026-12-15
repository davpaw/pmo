import { createMessages, toHtml } from '@highered/shared-ui'
import { readPreferences } from '@highered/shared-personalization'
import { REGISTRATION_MESSAGES } from './registration-copy.js'
import { SCHEDULE_DETAIL_MESSAGES } from './schedule-detail-copy.js'
import { CALENDAR_MESSAGES } from './calendar-copy.js'

/**
 * Whole messages for the Schedule route and the Registration and important events widget (G-036). Dates and times are
 * never assembled from fragments here: the caller formats them with the shared Intl formatters and passes the result in.
 * Class names, option names and rule traces are records, not copy, and stay in data.js.
 */
export const SCHEDULE_MESSAGES = {
  'en-US': {
    'schedule.title': 'Your schedule',
    'schedule.intro': 'Your classes and appointments, from the courses you are enrolled in.',
    'schedule.today': 'Today',
    'schedule.thisWeek': 'This week',
    'schedule.allDay': 'All day',
    'schedule.weekOf': '{start} to {end}',
    'schedule.dayCount': '{count, plural, =0 {Nothing scheduled} one {# item} other {# items}}',
    'view.label': 'Schedule view',
    'view.day': 'Day',
    'view.week': 'Week',
    'move.label': 'Move through your schedule',
    'move.previousDay': 'Previous day',
    'move.nextDay': 'Next day',
    'move.previousWeek': 'Previous week',
    'move.nextWeek': 'Next week',
    'kind.class': 'Class',
    'kind.appointment': 'Appointment',
    'kind.registration': 'Registration',
    'kind.deadline': 'Deadline',
    'kind.request': 'Request',
    'event.registration-opens': 'Registration opens',
    'event.registration-closes': 'Registration closes',
    'event.advising-check-in': 'Advising check-in',
    'event.payment-due': 'Payment due',
    'event.request': 'Decision due: {title}',
    'place.virtual': 'Virtual',
    'registration.title': 'Registration and important events',
    'registration.link': 'Registration and events',
    'registration.events': 'Dates',
    'registration.none': 'No dated events.',
    'registration.past': 'Past',
    'registration.openChoice': 'Your registration choice is open. Compare the options and use one.',
    'registration.closed': 'Registration is closed, so there is no choice to make.',
    'registration.compare': 'Compare options',
    'registration.viewSchedule': 'Open your schedule',
    'registration.generated': 'New: generated after your advisor approved the change',
    'home.today': 'Today',
    'home.todayEmpty': 'Nothing is scheduled today.',
    'home.openSchedule': 'Open your schedule',
    'assistant.todayTitle': 'Your schedule today',
    'assistant.weekTitle': 'Your schedule this week',
    'assistant.empty': 'Nothing is scheduled.',
    'assistant.line': '{time} · {title}',
    'assistant.lineAllDay': '{title}',
    'assistant.lineDay': '{day}: {summary}',
    'assistant.open': 'Open schedule',
    'assistant.genericTitle': 'A general starting point',
    'assistant.genericHolds': 'Check for registration holds.',
    'assistant.genericOptions': 'Compare schedule options.',
    'assistant.genericDue': 'Review your balance and due dates.',
    'assistant.genericNote': 'Not personalised: guidance permission is off.',
  },
  'es-US': {
    'schedule.title': 'Su horario',
    'schedule.intro': 'Sus clases y citas, según los cursos en los que está inscrito.',
    'schedule.today': 'Hoy',
    'schedule.thisWeek': 'Esta semana',
    'schedule.allDay': 'Todo el día',
    'schedule.weekOf': '{start} a {end}',
    'schedule.dayCount': '{count, plural, =0 {Nada programado} one {# actividad} other {# actividades}}',
    'view.label': 'Vista del horario',
    'view.day': 'Día',
    'view.week': 'Semana',
    'move.label': 'Moverse por su horario',
    'move.previousDay': 'Día anterior',
    'move.nextDay': 'Día siguiente',
    'move.previousWeek': 'Semana anterior',
    'move.nextWeek': 'Semana siguiente',
    'kind.class': 'Clase',
    'kind.appointment': 'Cita',
    'kind.registration': 'Inscripción',
    'kind.deadline': 'Fecha límite',
    'kind.request': 'Solicitud',
    'event.registration-opens': 'Abre la inscripción',
    'event.registration-closes': 'Cierra la inscripción',
    'event.advising-check-in': 'Cita de asesoría',
    'event.payment-due': 'Vence el pago',
    'event.request': 'Decisión pendiente: {title}',
    'place.virtual': 'Virtual',
    'registration.title': 'Inscripción y fechas importantes',
    'registration.link': 'Inscripción y fechas',
    'registration.events': 'Fechas',
    'registration.none': 'No hay fechas programadas.',
    'registration.past': 'Pasada',
    'registration.openChoice': 'Su elección de inscripción está abierta. Compare las opciones y use una.',
    'registration.closed': 'La inscripción está cerrada, así que no hay nada que elegir.',
    'registration.compare': 'Comparar opciones',
    'registration.viewSchedule': 'Abrir su horario',
    'registration.generated': 'Nuevo: generado después de que su asesor aprobó el cambio',
    'home.today': 'Hoy',
    'home.todayEmpty': 'Hoy no hay nada programado.',
    'home.openSchedule': 'Abrir su horario',
    'assistant.todayTitle': 'Su horario de hoy',
    'assistant.weekTitle': 'Su horario de esta semana',
    'assistant.empty': 'No hay nada programado.',
    'assistant.line': '{time} · {title}',
    'assistant.lineAllDay': '{title}',
    'assistant.lineDay': '{day}: {summary}',
    'assistant.open': 'Abrir horario',
    'assistant.genericTitle': 'Un punto de partida general',
    'assistant.genericHolds': 'Revise si tiene bloqueos de inscripción.',
    'assistant.genericOptions': 'Compare las opciones de horario.',
    'assistant.genericDue': 'Revise su saldo y sus fechas de pago.',
    'assistant.genericNote': 'No es personalizado: el permiso de orientación está desactivado.',
  },
}

for (const language of Object.keys(SCHEDULE_MESSAGES)) Object.assign(SCHEDULE_MESSAGES[language], REGISTRATION_MESSAGES[language], SCHEDULE_DETAIL_MESSAGES[language], CALENDAR_MESSAGES[language])

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
/** Plain text of an escaped message, for places that escape once themselves (assistant answers, view models). */
export const plainOf = (marker) => toHtml(marker).replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ENTITIES[name])

const cache = new Map()
const preferencesOf = (state) => state.preferences ?? readPreferences()
const messagesFor = (state) => {
  const preferences = preferencesOf(state), key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(SCHEDULE_MESSAGES, preferences)) }
  return cache.get(key)
}

/** A message as plain text in the student's language. Missing translations fall back to English. */
export const scheduleMessage = (state, id, values) => plainOf(messagesFor(state).message(id, values))
