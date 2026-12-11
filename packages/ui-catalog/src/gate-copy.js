import { createMessages, toHtml } from '@highered/shared-ui'

/**
 * Whole messages for the Publication gate screen (G-036). The screen says a draft goes to the registrar, the same verb as the
 * Releases screen, and "source conflicts", the same name as Source review. Numbers and dates are formatted by the caller and
 * passed in as plain text; a missing translation falls back to English.
 */
export const GATE_MESSAGES = {
  'en-US': {
    'title': 'Publication gate',
    'manager.heading': 'When a draft may go to the registrar',
    'manager.rule': 'A draft goes to the registrar only when it has no more than {conflicts} open source conflicts and removes no more than {drop} of the published courses.',
    'manager.readonly': 'Only the registrar changes this, so the catalog manager cannot loosen the check on their own work.',
    'lastSet.changed': 'Last set {date} by {actor}.',
    'lastSet.default': 'Still the starting setting. Nobody has changed it.',
    'status.heading': 'Your drafts against the gate',
    'status.none': 'There is no draft to check.',
    'status.draft': 'Draft {id}',
    'status.pass': 'Passes',
    'status.fail': 'Fails',
    'status.conflicts': 'Open source conflicts: {found} found, {allowed} allowed',
    'status.drop': 'Published courses removed: {lost} of {total} ({pct}), {allowed} allowed',
    'status.noPublished': 'Published courses removed: there is no published release to compare with',
    'status.fixConflicts': 'Fix this in Source review',
    'status.fixDrop': 'See the draft in Releases',
    'status.ready': 'This draft meets the gate and can go to the registrar from Releases.',
    'exception.heading': 'Ask the registrar for an exception',
    'exception.help': 'The registrar decides. You still cannot change the gate. Nothing is sent until you confirm.',
    'exception.draft': 'Please consider an exception for draft {id}. It has {found} open source conflicts where {allowed} are allowed, and removes {lost} of {total} published courses ({pct}) where {allowedPct} is allowed.',
    'exception.label': 'Your request to the registrar',
    'exception.confirm': 'I confirm this request may be sent to the registrar.',
    'exception.send': 'Send the request',
    'exception.sent': 'Your exception request for draft {id} is with the registrar.',
    'registrar.heading': 'When a draft may go to you',
    'registrar.conflicts': 'Open source conflicts allowed',
    'registrar.drop': 'Courses the draft may remove, in percent',
    'registrar.help': 'The most allowed is {conflicts} conflicts and {drop}. It applies to new requests; one already sent keeps what it was checked against.',
    'registrar.save': 'Save',
  },
  'es-US': {
    'title': 'Puerta de publicación',
    'manager.heading': 'Cuándo un borrador puede pasar al registrador',
    'manager.rule': 'Un borrador pasa al registrador solo si tiene como máximo {conflicts} conflictos de fuentes abiertos y elimina como máximo {drop} de los cursos publicados.',
    'manager.readonly': 'Solo el registrador cambia esto, así que el gestor del catálogo no puede relajar la comprobación de su propio trabajo.',
    'lastSet.changed': 'Último cambio el {date} por {actor}.',
    'lastSet.default': 'Sigue el ajuste inicial. Nadie lo ha cambiado.',
    'status.heading': 'Sus borradores frente a la puerta',
    'status.none': 'No hay ningún borrador que comprobar.',
    'status.draft': 'Borrador {id}',
    'status.pass': 'Cumple',
    'status.fail': 'No cumple',
    'status.conflicts': 'Conflictos de fuentes abiertos: {found} encontrados, {allowed} permitidos',
    'status.drop': 'Cursos publicados eliminados: {lost} de {total} ({pct}), {allowed} permitido',
    'status.noPublished': 'Cursos publicados eliminados: no hay una versión publicada con la que comparar',
    'status.fixConflicts': 'Corríjalo en Revisión de fuentes',
    'status.fixDrop': 'Vea el borrador en Versiones',
    'status.ready': 'Este borrador cumple la puerta y puede pasar al registrador desde Versiones.',
    'exception.heading': 'Pedir una excepción al registrador',
    'exception.help': 'El registrador decide. Usted sigue sin poder cambiar la puerta. No se envía nada hasta que lo confirme.',
    'exception.draft': 'Considere una excepción para el borrador {id}. Tiene {found} conflictos de fuentes abiertos y se permiten {allowed}, y elimina {lost} de {total} cursos publicados ({pct}) y se permite {allowedPct}.',
    'exception.label': 'Su solicitud al registrador',
    'exception.confirm': 'Confirmo que esta solicitud se puede enviar al registrador.',
    'exception.send': 'Enviar la solicitud',
    'exception.sent': 'Su solicitud de excepción para el borrador {id} está con el registrador.',
    'registrar.heading': 'Cuándo un borrador puede pasar a usted',
    'registrar.conflicts': 'Conflictos de fuentes abiertos permitidos',
    'registrar.drop': 'Cursos que el borrador puede eliminar, en porcentaje',
    'registrar.help': 'Lo máximo permitido es {conflicts} conflictos y {drop}. Se aplica a las solicitudes nuevas; una ya enviada conserva con qué se comprobó.',
    'registrar.save': 'Guardar',
  },
}

const cache = new Map()
const messagesFor = (state) => {
  const preferences = state?.preferences ?? {}, key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(GATE_MESSAGES, preferences)) }
  return cache.get(key)
}
export const gateMessage = (state, id, values) => messagesFor(state).message(id, values)

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
/** Plain text of an escaped marker, so a formatted number or date can be a value inside a whole message (escaped once there). */
export const plainOf = (marker) => toHtml(marker).replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ENTITIES[name])
