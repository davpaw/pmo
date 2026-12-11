import { createMessages, toHtml } from '@highered/shared-ui'

/**
 * Whole messages for the advisor Decisions screen (G-036). The screen says "decisions" for the queue and "request" for one
 * item, always. Counts use plural rules; dates come from the shared formatters. Record values (names, titles, rules and the
 * effect figures of a request) are shown as the record gives them.
 */
export const ADVISOR_MESSAGES = {
  'en-US': {
    'queue.title': 'Needs your decision',
    'queue.tabPending': 'Waiting for you',
    'queue.tabDecided': 'Decided',
    'queue.sort': 'Sort by',
    'queue.kind': 'Kind of request',
    'sort.due': 'Due soonest',
    'sort.kind': 'Kind of request',
    'kind.all': 'All kinds',
    'kind.overload': 'Credit overload',
    'kind.program-change': 'Program change',
    'kind.capacity': 'Seat capacity',
    'queue.emptyPending': 'Nothing is waiting. New requests appear here by due time.',
    'queue.emptyDecided': 'No request has been decided yet.',
    'queue.emptyFilter': 'No request matches this kind.',
    'row.due.hours': '{count, plural, one {Decision due in # hour} other {Decision due in # hours}}',
    'row.due.days': '{count, plural, one {Decision due in # day} other {Decision due in # days}}',
    'row.soon': 'Due within a day',
    'row.kind': 'Kind: {kind}',
    'row.rule': 'Rule: {rule}',
    'row.standing': 'Standing: {standing}',
    'row.effect': 'If approved: graduation {graduation}; aid {aid}',
    'detail.empty': 'Select a request to review it. Opening a student’s plan is logged and the student can see it.',
    'detail.logged': 'Opening this plan was logged. The student can see that you opened it.',
    'detail.requested': '{name} · requested {date}',
    'summary.heading': 'Summary (suggestion)',
    'summary.status': 'Put together from this request’s record. It is a suggestion. You choose to approve or decline, and you give the reason.',
    'summary.request': 'What is asked',
    'summary.rule': 'Rule involved',
    'summary.effect': 'Likely effect',
    'summary.reply': 'Suggested reply, for you to change or ignore',
    'summary.replyApprove': 'Approved: the request meets the rule. The change takes effect as described.',
    'summary.replyReview': 'Not approved yet: please send the missing information so the rule can be checked.',
    'decide.reason': 'Reason (the requester can see it)',
    'decide.approve': 'Approve',
    'decide.decline': 'Decline',
    'decide.trace': 'Full policy trace',
    'detail.more': 'Plan, reasons, policy and impact',
  },
  'es-US': {
    'queue.title': 'Requiere su decisión',
    'queue.tabPending': 'Esperan su decisión',
    'queue.tabDecided': 'Decididas',
    'queue.sort': 'Ordenar por',
    'queue.kind': 'Tipo de solicitud',
    'sort.due': 'Vencen primero',
    'sort.kind': 'Tipo de solicitud',
    'kind.all': 'Todos los tipos',
    'kind.overload': 'Sobrecarga de créditos',
    'kind.program-change': 'Cambio de programa',
    'kind.capacity': 'Capacidad de cupos',
    'queue.emptyPending': 'No hay nada pendiente. Las solicitudes nuevas aparecen aquí por fecha de vencimiento.',
    'queue.emptyDecided': 'Aún no se ha decidido ninguna solicitud.',
    'queue.emptyFilter': 'Ninguna solicitud coincide con este tipo.',
    'row.due.hours': '{count, plural, one {Decisión en # hora} other {Decisión en # horas}}',
    'row.due.days': '{count, plural, one {Decisión en # día} other {Decisión en # días}}',
    'row.soon': 'Vence en menos de un día',
    'row.kind': 'Tipo: {kind}',
    'row.rule': 'Regla: {rule}',
    'row.standing': 'Situación: {standing}',
    'row.effect': 'Si se aprueba: graduación {graduation}; ayuda {aid}',
    'detail.empty': 'Seleccione una solicitud para revisarla. Abrir el plan de un estudiante queda registrado y el estudiante puede verlo.',
    'detail.logged': 'La apertura de este plan quedó registrada. El estudiante puede ver que usted lo abrió.',
    'detail.requested': '{name} · solicitada el {date}',
    'summary.heading': 'Resumen (sugerencia)',
    'summary.status': 'Armado con el registro de esta solicitud. Es una sugerencia. Usted elige aprobar o rechazar y da el motivo.',
    'summary.request': 'Qué se pide',
    'summary.rule': 'Regla involucrada',
    'summary.effect': 'Efecto probable',
    'summary.reply': 'Respuesta sugerida, para que la cambie o la ignore',
    'summary.replyApprove': 'Aprobada: la solicitud cumple la regla. El cambio se aplica como se describe.',
    'summary.replyReview': 'Aún no aprobada: envíe la información que falta para poder revisar la regla.',
    'decide.reason': 'Motivo (el solicitante puede verlo)',
    'decide.approve': 'Aprobar',
    'decide.decline': 'Rechazar',
    'decide.trace': 'Rastro completo de la política',
    'detail.more': 'Plan, razones, política e impacto',
  },
}

const cache = new Map()
const messagesFor = (state) => {
  const preferences = state?.preferences ?? {}, key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(ADVISOR_MESSAGES, preferences)) }
  return cache.get(key)
}
export const advisorMessage = (state, id, values) => messagesFor(state).message(id, values)

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
/** Plain text of an escaped marker, so a formatted date can be a value inside a whole message (escaped once there). */
export const plainOf = (marker) => toHtml(marker).replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ENTITIES[name])
