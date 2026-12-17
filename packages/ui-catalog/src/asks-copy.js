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
    'box.draft.explain': 'The draft is the release being prepared. It goes to the registrar only when the gate is met.',
    'box.published.explain': 'The published release is what students and advisors see today.',
    'box.publish.explain': 'Sending is your request. The registrar decides, and nothing is sent until you confirm on Releases.',
    'box.conflicts.explain': 'A source conflict is a course fact that two sources give differently. A person decides each one.',
    'box.decide.explain': 'The assistant only suggests a source from the held values. You choose, give a reason and confirm.',
    'box.gate.explain': 'A draft goes to the registrar only within these limits. Only the registrar changes them.',
    'box.exception.explain': 'An exception is a request. The registrar decides, and you cannot change the gate.',
    'box.setGate.explain': 'Only the registrar changes the limits. A change applies to new requests only.',
    'box.decisions.explain': 'Requests waiting for your decision. Opening a student plan is logged and the student can see it.',
    'value.version': 'Version', 'value.courses': 'Courses', 'value.conflicts': 'Conflicts', 'value.gate': 'Gate',
    'value.open': 'Open conflicts', 'value.blocked': 'Blocked', 'value.met': 'Met',
    'value.waiting': 'Waiting', 'value.decided': 'Decided', 'value.course': 'Course', 'value.suggested': 'Suggested',
    'value.allowedConflicts': 'Conflicts allowed', 'value.allowedDrop': 'Drop allowed', 'value.held': 'Held drafts',
    'value.draft': 'Draft', 'value.check': 'Check', 'value.checkDrop': 'Course drop', 'value.checkConflicts': 'Conflicts',
    'value.lastChange': 'Last change', 'value.initial': 'Initial',
    'explain.releases': 'A draft release goes to the registrar only when the gate is met. The registrar decides, and nothing is sent until you confirm. A source conflict is a course fact, such as credits, that two sources give differently. A person approves one value in Source review. Release records hold course counts only, so added and removed courses cannot be listed by name yet.',
    'explain.sourceReview': 'Compare what the two sources say for each course. Approve one value or send the conflict back with a reason; nothing changes until you confirm and submit on the last page. The assistant only suggests a source from the held values. The records hold no date for these values. Conflicts that differ by the same amount in one field can be decided together.',
    'explain.gate': 'A draft goes to the registrar only when it has no more open source conflicts than allowed and removes no more published courses than allowed. A source conflict is a course fact, such as credits, that two sources give differently. A draft over a limit cannot go. The catalog manager can ask for an exception; only the registrar changes the limits, and a change applies to new requests.',
    'explain.inbox': 'Requests waiting for your decision. Select one to review it, then approve or decline with a reason the requester can see. Opening a student plan is logged and the student can see it.',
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
    'inbox.select': 'Select a request.',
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
    'box.draft.explain': 'El borrador es la versión en preparación. Pasa al registrador solo cuando se cumple la puerta.',
    'box.published.explain': 'La versión publicada es lo que ven hoy estudiantes y asesores.',
    'box.publish.explain': 'Enviar es su solicitud. El registrador decide, y no se envía nada hasta que confirme en Versiones.',
    'box.conflicts.explain': 'Un conflicto de fuentes es un dato de un curso que dos fuentes indican distinto. Una persona decide cada uno.',
    'box.decide.explain': 'El asistente solo sugiere una fuente según los valores guardados. Usted elige, da un motivo y confirma.',
    'box.gate.explain': 'Un borrador pasa al registrador solo dentro de estos límites. Solo el registrador los cambia.',
    'box.exception.explain': 'Una excepción es una solicitud. El registrador decide, y usted no puede cambiar la puerta.',
    'box.setGate.explain': 'Solo el registrador cambia los límites. Un cambio se aplica solo a solicitudes nuevas.',
    'box.decisions.explain': 'Solicitudes que esperan su decisión. Abrir el plan de un estudiante queda registrado y el estudiante puede verlo.',
    'value.version': 'Versión', 'value.courses': 'Cursos', 'value.conflicts': 'Conflictos', 'value.gate': 'Puerta',
    'value.open': 'Conflictos abiertos', 'value.blocked': 'Bloqueada', 'value.met': 'Cumplida',
    'value.waiting': 'En espera', 'value.decided': 'Decididos', 'value.course': 'Curso', 'value.suggested': 'Sugerido',
    'value.allowedConflicts': 'Conflictos permitidos', 'value.allowedDrop': 'Baja permitida', 'value.held': 'Borradores retenidos',
    'value.draft': 'Borrador', 'value.check': 'Comprobación', 'value.checkDrop': 'Baja de cursos', 'value.checkConflicts': 'Conflictos',
    'value.lastChange': 'Último cambio', 'value.initial': 'Inicial',
    'explain.releases': 'Un borrador pasa al registrador solo cuando se cumple la puerta. El registrador decide, y no se envía nada hasta que usted confirme. Un conflicto de fuentes es un dato de un curso, como los créditos, que dos fuentes indican distinto. Una persona aprueba un valor en Revisión de fuentes. Los registros de versiones solo guardan el número de cursos, así que aún no se pueden listar por nombre los cursos añadidos y eliminados.',
    'explain.sourceReview': 'Compare lo que dicen las dos fuentes de cada curso. Apruebe un valor o devuelva el conflicto con un motivo; no cambia nada hasta que confirme y envíe en la última página. El asistente solo sugiere una fuente según los valores guardados. Los registros no guardan fecha de estos valores. Los conflictos que difieren en la misma cantidad en un campo se pueden decidir juntos.',
    'explain.gate': 'Un borrador pasa al registrador solo si no tiene más conflictos de fuentes abiertos de los permitidos y no elimina más cursos publicados de los permitidos. Un conflicto de fuentes es un dato de un curso, como los créditos, que dos fuentes indican distinto. Un borrador que supera un límite no puede pasar. El gestor del catálogo puede pedir una excepción; solo el registrador cambia los límites, y un cambio se aplica a las solicitudes nuevas.',
    'explain.inbox': 'Solicitudes que esperan su decisión. Elija una para revisarla y apruebe o rechace con un motivo que el solicitante pueda ver. Abrir el plan de un estudiante queda registrado y el estudiante puede verlo.',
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
    'inbox.select': 'Elija una solicitud.',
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
