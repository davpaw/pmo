import { createMessages, toHtml } from '@highered/shared-ui'

/** Whole messages for the required-course capacity table of the registrar command center (G-036, 8.23.19). English and Spanish carry the same keys. */
export const CAPACITY_MESSAGES = {
  'en-US': {
    'title': 'Required course capacity',
    'intro': 'Seats the college published against the demand forecast for term {term}. A shortage is only computed from a forecast, and it is a forecast, not a fact.',
    'forecast': 'Forecast by {model} {version}, with data as of {date}.',
    'caption': 'Courses with the fewest seats against forecast demand first',
    'col.course': 'Course',
    'col.seats': 'Seats',
    'col.available': 'Seats left',
    'col.demand': 'Forecast demand',
    'col.gap': 'Surplus or shortage',
    'col.need': 'Graduating students who need it',
    'col.action': 'Action',
    'gap.shortage': 'Shortage of {count}',
    'gap.surplus': 'Surplus of {count}',
    'notProvided': 'Not provided',
    'notLoaded': 'The course capacity has not been read, so nothing is counted.',
    'noSeats': 'The college has not published sections with seats, so nothing is counted.',
    'noForecast': 'No approved demand forecast has been supplied, so no shortage or surplus is computed.',
    'refused': 'The supplied demand forecast was refused ({reason}), so no shortage or surplus is computed.',
    'noNeed': 'The graduating students who still need each course are not provided.',
    'truncated': '{shown} of {total} courses are shown.',
    'open': 'Open the Scenario gate',
  },
  'es-US': {
    'title': 'Capacidad de los cursos obligatorios',
    'intro': 'Los cupos que publicó la universidad frente al pronóstico de demanda del período {term}. Un faltante solo se calcula a partir de un pronóstico, y es un pronóstico, no un hecho.',
    'forecast': 'Pronóstico de {model} {version}, con datos al {date}.',
    'caption': 'Primero los cursos con menos cupos frente a la demanda pronosticada',
    'col.course': 'Curso',
    'col.seats': 'Cupos',
    'col.available': 'Cupos libres',
    'col.demand': 'Demanda pronosticada',
    'col.gap': 'Excedente o faltante',
    'col.need': 'Estudiantes por graduarse que lo necesitan',
    'col.action': 'Acción',
    'gap.shortage': 'Faltan {count}',
    'gap.surplus': 'Sobran {count}',
    'notProvided': 'No proporcionado',
    'notLoaded': 'No se ha leído la capacidad de los cursos, así que no se cuenta nada.',
    'noSeats': 'La universidad no ha publicado secciones con cupos, así que no se cuenta nada.',
    'noForecast': 'No se ha proporcionado un pronóstico de demanda aprobado, así que no se calcula ningún faltante ni excedente.',
    'refused': 'Se rechazó el pronóstico de demanda proporcionado ({reason}), así que no se calcula ningún faltante ni excedente.',
    'noNeed': 'No se proporcionan los estudiantes por graduarse que aún necesitan cada curso.',
    'truncated': 'Se muestran {shown} de {total} cursos.',
    'open': 'Abrir la puerta de escenarios',
  },
}
const cache = new Map()
const catalogFor = (state) => {
  const preferences = state?.preferences ?? {}, key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(CAPACITY_MESSAGES, preferences)) }
  return cache.get(key)
}
export const sayCapacity = (state) => (id, values) => catalogFor(state).message(id, values)
export const sayCapacityPlain = (state) => (id, values) => toHtml(catalogFor(state).message(id, values)).replace(/&(amp|lt|gt|quot|#39);/g, (_m, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[n])
