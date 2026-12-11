import { createMessages, toHtml } from '@highered/shared-ui'

/**
 * Whole messages for the aid package queue (G-036). One name, "Aid packages", is used for the queue in the demonstration
 * and in the connected view, and one term, "financial need", is used for the figure on a row. Dates and amounts are formatted
 * by the caller with the shared Intl formatters and passed in as plain text; a missing translation falls back to English.
 */
export const AID_QUEUE_MESSAGES = {
  'en-US': {
    'queue.title': 'Aid packages',
    'queue.connectedTitle': 'Aid packages awaiting review',
    'queue.action': 'Choose a student, then release the package or hold it with a reason.',
    'queue.needMeaning': 'Financial need is the figure recorded on the student’s aid file. The proposed package is built from it, the cost of attendance and the grade average.',
    'queue.empty': 'Nothing to package yet. Admitted applicants appear here.',
    'queue.none': 'No aid packages match this filter.',
    'queue.select': 'Select a student to review their proposed package.',
    'queue.sort': 'Sort by',
    'queue.filter': 'Show',
    'sort.waiting': 'Waiting longest',
    'sort.need': 'Highest financial need',
    'sort.status': 'Status',
    'filter.all': 'All packages',
    'filter.needs-package': 'To package',
    'filter.on-hold': 'On hold',
    'filter.offered': 'Offered',
    'filter.decided': 'Decided',
    'group.to-package': 'To package',
    'group.offered': 'Offered',
    'group.decided': 'Decided',
    'row.need': 'Financial need {amount}',
    'row.since': 'Waiting since {date}',
    'row.due': 'Offer due {date}',
    'row.reason.needs-package': 'Waiting: no package proposed yet',
    'row.reason.on-hold': 'Waiting: on hold, {note}',
    'row.reason.offered': 'Offered, waiting for the student’s answer',
    'row.reason.accepted': 'Decided: the student accepted the aid',
    'row.reason.declined': 'Decided: the student declined the aid',
    'assume.heading': 'Assumptions behind this draft',
    'assume.coa': 'Cost of attendance used: {amount}',
    'assume.need': 'Financial need used: {amount}, as recorded on the aid file',
    'assume.gpa': 'Grade average used for any merit scholarship: {gpa}',
    'assume.rules': 'The grant, scholarship and loan follow the institution’s packaging rules. The loan is optional for the student.',
    'assume.confirm': 'This is a draft. Nothing is released until you choose to release it.',
  },
  'es-US': {
    'queue.title': 'Paquetes de ayuda',
    'queue.connectedTitle': 'Paquetes de ayuda pendientes de revisión',
    'queue.action': 'Elija un estudiante y luego libere el paquete o retenga con un motivo.',
    'queue.needMeaning': 'La necesidad financiera es la cifra registrada en el expediente de ayuda del estudiante. El paquete propuesto se calcula con ella, el costo de asistencia y el promedio de calificaciones.',
    'queue.empty': 'Aún no hay nada que empaquetar. Los solicitantes admitidos aparecen aquí.',
    'queue.none': 'Ningún paquete de ayuda coincide con este filtro.',
    'queue.select': 'Seleccione un estudiante para revisar su paquete propuesto.',
    'queue.sort': 'Ordenar por',
    'queue.filter': 'Mostrar',
    'sort.waiting': 'Los que más esperan',
    'sort.need': 'Mayor necesidad financiera',
    'sort.status': 'Estado',
    'filter.all': 'Todos los paquetes',
    'filter.needs-package': 'Por empaquetar',
    'filter.on-hold': 'Retenidos',
    'filter.offered': 'Ofrecidos',
    'filter.decided': 'Decididos',
    'group.to-package': 'Por empaquetar',
    'group.offered': 'Ofrecidos',
    'group.decided': 'Decididos',
    'row.need': 'Necesidad financiera {amount}',
    'row.since': 'Espera desde el {date}',
    'row.due': 'Oferta vence el {date}',
    'row.reason.needs-package': 'En espera: aún no hay paquete propuesto',
    'row.reason.on-hold': 'En espera: retenido, {note}',
    'row.reason.offered': 'Ofrecido, a la espera de la respuesta del estudiante',
    'row.reason.accepted': 'Decidido: el estudiante aceptó la ayuda',
    'row.reason.declined': 'Decidido: el estudiante rechazó la ayuda',
    'assume.heading': 'Supuestos de este borrador',
    'assume.coa': 'Costo de asistencia usado: {amount}',
    'assume.need': 'Necesidad financiera usada: {amount}, según el expediente de ayuda',
    'assume.gpa': 'Promedio usado para una posible beca por mérito: {gpa}',
    'assume.rules': 'La beca, la subvención y el préstamo siguen las reglas de empaquetado de la institución. El préstamo es opcional para el estudiante.',
    'assume.confirm': 'Esto es un borrador. No se libera nada hasta que usted decida liberarlo.',
  },
}

const cache = new Map()
const messagesFor = (state) => {
  const preferences = state?.preferences ?? {}, key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(AID_QUEUE_MESSAGES, preferences)) }
  return cache.get(key)
}

/** A message as an escaped marker, for views. */
export const queueMessage = (state, id, values) => messagesFor(state).message(id, values)

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
/** Plain text of an escaped marker, so a formatted date or amount can be a value inside a whole message (escaped once there). */
export const plainOf = (marker) => toHtml(marker).replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ENTITIES[name])
