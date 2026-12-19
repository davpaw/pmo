import { createMessages } from '@highered/shared-ui'
import { readPreferences } from '@highered/shared-personalization'
import { plainOf } from './schedule-copy.js'

/**
 * Whole messages for what the connected Schedule shows beyond the meeting time: who teaches, where, the final exam and the
 * campus time zone (step 8.27.35, G-036). Each says plainly when the college has not published a field. Dates, times and
 * zone names are formatted by the view with the shared formatters and passed in; instructor, building, room and course
 * names are the college's records and are shown as held.
 */
export const SCHEDULE_SERVER_MESSAGES = {
  'en-US': {
    'scheduleServer.zone.recorded': 'Class times are campus time ({zone}). Time zone source: {source}.',
    'scheduleServer.zone.noSource': 'Class times are campus time ({zone}). The college did not say where this setting comes from.',
    'scheduleServer.zone.unknown': 'The college has not recorded its campus time zone, so times are shown as the college published them and are not converted to your time zone.',
    'scheduleServer.instructor': 'Instructor: {name}',
    'scheduleServer.instructor.none': 'Instructor: not published by the college',
    'scheduleServer.room.both': 'Room: {building}, room {number}',
    'scheduleServer.room.building': 'Room: {building}',
    'scheduleServer.room.number': 'Room: {number}',
    'scheduleServer.room.none': 'Room: not published by the college',
    'scheduleServer.final': 'Final exam: {when}',
    'scheduleServer.final.none': 'Final exam: not published by the college',
    'scheduleServer.finals.title': 'Final exams',
    'scheduleServer.finals.intro': 'Each final exam the college has published for your classes, on its own date and time.',
    'scheduleServer.finals.none': 'The college has not published a final exam for any of your classes.',
    'scheduleServer.finals.chip': 'Final exam',
    'scheduleServer.finals.yourZone': 'Shown in your time zone ({zone}). The college publishes these in campus time ({campus}).',
    'scheduleServer.finals.campusZone': 'Shown in campus time ({campus}), which is your time zone.',
    'scheduleServer.finals.asPublished': 'Shown as the college published them, because its campus time zone is not recorded.',
    'scheduleServer.finals.when': '{date}, {time}',
    'scheduleServer.course': '{course}, section {number}',
    'scheduleServer.draft': 'Message {instructor} about {course}',
    'scheduleServer.messageLink': 'Message {instructor} (opens Ask your college with a draft)',
    'scheduleServer.mapLink': 'Show {building} on the campus map',
    'scheduleServer.where.none': 'Location not published',
    'scheduleServer.detailFor': 'Details for {course}',
  },
  'es-US': {
    'scheduleServer.zone.recorded': 'Las horas de clase son del campus ({zone}). Origen de la zona horaria: {source}.',
    'scheduleServer.zone.noSource': 'Las horas de clase son del campus ({zone}). La universidad no indicó de dónde proviene este ajuste.',
    'scheduleServer.zone.unknown': 'La universidad no ha registrado la zona horaria de su campus, así que las horas se muestran como las publicó y no se convierten a su zona horaria.',
    'scheduleServer.instructor': 'Profesor: {name}',
    'scheduleServer.instructor.none': 'Profesor: la universidad no lo ha publicado',
    'scheduleServer.room.both': 'Aula: {building}, aula {number}',
    'scheduleServer.room.building': 'Aula: {building}',
    'scheduleServer.room.number': 'Aula: {number}',
    'scheduleServer.room.none': 'Aula: la universidad no la ha publicado',
    'scheduleServer.final': 'Examen final: {when}',
    'scheduleServer.final.none': 'Examen final: la universidad no lo ha publicado',
    'scheduleServer.finals.title': 'Exámenes finales',
    'scheduleServer.finals.intro': 'Cada examen final que la universidad ha publicado para sus clases, en su propia fecha y hora.',
    'scheduleServer.finals.none': 'La universidad no ha publicado el examen final de ninguna de sus clases.',
    'scheduleServer.finals.chip': 'Examen final',
    'scheduleServer.finals.yourZone': 'Se muestran en su zona horaria ({zone}). La universidad los publica en la hora del campus ({campus}).',
    'scheduleServer.finals.campusZone': 'Se muestran en la hora del campus ({campus}), que es su zona horaria.',
    'scheduleServer.finals.asPublished': 'Se muestran como los publicó la universidad, porque no tiene registrada la zona horaria de su campus.',
    'scheduleServer.finals.when': '{date}, {time}',
    'scheduleServer.course': '{course}, sección {number}',
    'scheduleServer.draft': 'Enviar un mensaje a {instructor} sobre {course}',
    'scheduleServer.messageLink': 'Enviar un mensaje a {instructor} (abre Pregunte a su universidad con un borrador)',
    'scheduleServer.mapLink': 'Mostrar {building} en el mapa del campus',
    'scheduleServer.where.none': 'Ubicación no publicada',
    'scheduleServer.detailFor': 'Detalles de {course}',
  },
}

const cache = new Map()
const messagesFor = (state) => {
  const preferences = state.preferences ?? readPreferences(), key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(SCHEDULE_SERVER_MESSAGES, preferences)) }
  return cache.get(key)
}

/** A message as plain text in the student's language. Missing translations fall back to English. */
export const serverMessage = (state, id, values) => plainOf(messagesFor(state).message(id, values))
