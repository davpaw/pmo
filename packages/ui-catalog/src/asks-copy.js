import { createMessages } from '@highered/shared-ui'
import { routeLabel } from '@highered/ui-kernel'

/**
 * Words for the asks, the answer and change boxes and the page explanations of the catalog screens (step 8.2.41, G-036).
 * Static text is a route label message (en-US and es-US) so the kernel translates it; text with numbers is a whole message
 * formatted by the caller. The explanations hold the prose cut from the screens (8.2.23 audit); a notice a person must read
 * before acting stays on the screen.
 */
export const CATALOG_ASK_MESSAGES = {
  'en-US': {
    'ask.draft': 'Draft release', 'ask.draft.example': 'What changed?',
    'ask.published': 'Published', 'ask.published.example': 'Compare to draft',
    'ask.publish': 'Publish release', 'ask.publish.example': 'Can I publish?',
    'ask.conflicts': 'Waiting conflicts', 'ask.conflicts.example': 'Which conflicts wait?',
    'ask.decide': 'Decide a conflict', 'ask.decide.example': 'Suggest a value',
    'ask.gate': 'Publication gate', 'ask.gate.example': 'What is allowed?',
    'ask.exception': 'Ask for an exception', 'ask.exception.example': 'Ask for an exception',
    'ask.setGate': 'Change the limits', 'ask.setGate.example': 'Change the limits',
    'ask.decisions': 'Waiting decisions', 'ask.decisions.example': 'What needs my decision?',
    'value.version': 'Version', 'value.courses': 'Courses', 'value.conflicts': 'Conflicts', 'value.gate': 'Gate',
    'value.open': 'Open conflicts', 'value.blocked': 'Blocked', 'value.met': 'Met',
    'value.waiting': 'Waiting', 'value.decided': 'Decided', 'value.course': 'Course', 'value.suggested': 'Suggested',
    'value.allowedConflicts': 'Conflicts allowed', 'value.allowedDrop': 'Drop allowed', 'value.held': 'Held drafts',
    'value.draft': 'Draft', 'value.check': 'Check', 'value.checkDrop': 'Course drop', 'value.checkConflicts': 'Conflicts',
    'value.lastChange': 'Last change', 'value.initial': 'Initial',
    'answer.changed.title': 'What changed from the published release',
    'answer.publish.title': 'Can the draft be published?',
    'answer.publish.met': 'The gate is met. Send the draft to the registrar from Releases; the registrar decides.',
    'answer.publish.blocked': 'The gate is not met: {reasons}',
    'answer.publish.none': 'There is no draft to publish.',
    'answer.suggest.title': 'Suggested value (a draft)',
    'answer.suggest.none': 'No conflict is waiting for a decision.',
    'answer.suggest.note': 'This is a suggestion only. You choose, give a reason and confirm.',
    'answer.suggest.course': '{course}: {field} differs by {difference}.',
    'answer.suggest.reasonSendBack': 'If you send it back, a reason you could give: {reason}',
    'answer.waiting.title': 'Conflicts waiting for a decision',
    'answer.waiting.count': '{count, plural, =0 {None are waiting.} one {# conflict is waiting.} other {# conflicts are waiting.}}',
    'answer.gate.title': 'What the gate allows',
    'answer.gate.rule': 'Up to {conflicts} open source conflicts and {drop} of published courses removed.',
    'answer.exception.title': 'Ask the registrar for an exception',
    'answer.exception.line': 'Use Ask for an exception on Publication gate when a draft fails. The registrar decides.',
    'answer.exception.none': 'Every draft meets the gate, so no exception is needed.',
    'answer.setGate.title': 'Change the limits',
    'answer.setGate.line': 'Set the two limits on Publication gate, check them, then confirm to save. They apply to new requests.',
    'open.releases': 'Open Releases', 'open.sourceReview': 'Open Source review', 'open.gate': 'Open Publication gate', 'open.inbox': 'Open Decisions',
    'inbox.select': 'Select a request. Opening a student plan is logged.',
  },
  'es-US': {
    'ask.draft': 'Versión borrador', 'ask.draft.example': '¿Qué cambió?',
    'ask.published': 'Publicada', 'ask.published.example': 'Comparar con borrador',
    'ask.publish': 'Publicar versión', 'ask.publish.example': '¿Puedo publicar?',
    'ask.conflicts': 'Conflictos en espera', 'ask.conflicts.example': '¿Qué conflictos esperan?',
    'ask.decide': 'Decidir un conflicto', 'ask.decide.example': 'Sugerir un valor',
    'ask.gate': 'Puerta de publicación', 'ask.gate.example': '¿Qué se permite?',
    'ask.exception': 'Pedir una excepción', 'ask.exception.example': 'Pedir una excepción',
    'ask.setGate': 'Cambiar los límites', 'ask.setGate.example': 'Cambiar los límites',
    'ask.decisions': 'Decisiones en espera', 'ask.decisions.example': '¿Qué necesita decisión?',
    'value.version': 'Versión', 'value.courses': 'Cursos', 'value.conflicts': 'Conflictos', 'value.gate': 'Puerta',
    'value.open': 'Conflictos abiertos', 'value.blocked': 'Bloqueada', 'value.met': 'Cumplida',
    'value.waiting': 'En espera', 'value.decided': 'Decididos', 'value.course': 'Curso', 'value.suggested': 'Sugerido',
    'value.allowedConflicts': 'Conflictos permitidos', 'value.allowedDrop': 'Baja permitida', 'value.held': 'Borradores retenidos',
    'value.draft': 'Borrador', 'value.check': 'Comprobación', 'value.checkDrop': 'Baja de cursos', 'value.checkConflicts': 'Conflictos',
    'value.lastChange': 'Último cambio', 'value.initial': 'Inicial',
    'answer.changed.title': 'Qué cambió respecto a la versión publicada',
    'answer.publish.title': '¿Se puede publicar el borrador?',
    'answer.publish.met': 'Se cumple la puerta. Envíe el borrador al registrador desde Versiones; el registrador decide.',
    'answer.publish.blocked': 'No se cumple la puerta: {reasons}',
    'answer.publish.none': 'No hay ningún borrador que publicar.',
    'answer.suggest.title': 'Valor sugerido (borrador)',
    'answer.suggest.none': 'Ningún conflicto espera una decisión.',
    'answer.suggest.note': 'Es solo una sugerencia. Usted elige, da un motivo y confirma.',
    'answer.suggest.course': '{course}: {field} difiere en {difference}.',
    'answer.suggest.reasonSendBack': 'Si lo devuelve, un motivo posible: {reason}',
    'answer.waiting.title': 'Conflictos pendientes de decisión',
    'answer.waiting.count': '{count, plural, =0 {Ninguno está en espera.} one {# conflicto está en espera.} other {# conflictos están en espera.}}',
    'answer.gate.title': 'Lo que permite la puerta',
    'answer.gate.rule': 'Hasta {conflicts} conflictos de fuentes abiertos y {drop} de cursos publicados eliminados.',
    'answer.exception.title': 'Pedir una excepción al registrador',
    'answer.exception.line': 'Use Pedir una excepción en Puerta de publicación cuando un borrador no cumpla. El registrador decide.',
    'answer.exception.none': 'Todos los borradores cumplen la puerta, así que no hace falta una excepción.',
    'answer.setGate.title': 'Cambiar los límites',
    'answer.setGate.line': 'Fije los dos límites en Puerta de publicación, compruébelos y confirme para guardar. Se aplican a las solicitudes nuevas.',
    'open.releases': 'Abrir Versiones', 'open.sourceReview': 'Abrir Revisión de fuentes', 'open.gate': 'Abrir Puerta de publicación', 'open.inbox': 'Abrir Decisiones',
    'inbox.select': 'Elija una solicitud. Abrir el plan de un estudiante queda registrado.',
  },
}

/** A route label message for a static text, keyed catalog.<id>, in both languages. */
export const askLabel = (id) => routeLabel(`catalog.${id}`, { 'en-US': CATALOG_ASK_MESSAGES['en-US'][id], 'es-US': CATALOG_ASK_MESSAGES['es-US'][id] })

const cache = new Map()
const messagesFor = (state) => {
  const preferences = state?.preferences ?? {}, key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(CATALOG_ASK_MESSAGES, preferences)) }
  return cache.get(key)
}
export const askMessage = (state, id, values) => messagesFor(state).message(id, values)
