import { createMessages } from '@highered/shared-ui'

/**
 * Whole messages for the student-affairs Decisions screen (G-036). Counts and dates are formatted by the caller with the shared
 * Intl formatters and passed in as plain text. A missing translation falls back to English. Request titles, audiences and
 * reasons come from the records and are shown as held.
 */
export const DECISION_MESSAGES = {
  'en-US': {
    'title': 'Before you decide',
    'lead': 'These are the requests waiting for student affairs, with what you need to decide in place. You approve or decline in the list above, with a reason.',
    'empty': 'Nothing is waiting. The requests that arrive here are announcement approvals: the events moderator sends an announcement with its audience, its reach and its screening result. Each request carries a due time that is set when it is sent, and the request with the earliest due time comes first.',
    'kind.campus-announcement': 'Announcement approval',
    'kind.other': 'Other request',
    'counts.title': 'Waiting by kind',
    'counts.item': '{kind}: {count, plural, one {# request} other {# requests}}',
    'item.due': 'Due in {due}',
    'due.m': '{n, plural, one {# minute} other {# minutes}}',
    'due.h': '{n, plural, one {# hour} other {# hours}}',
    'due.d': '{n, plural, one {# day} other {# days}}',
    'item.reach': 'Reaches {count}',
    'item.reach.none': 'Audience size not stated',
    'item.audience': 'For {audience}',
    'item.screen.none': 'Screening: nothing flagged.',
    'item.screen.low': 'Screening: flagged for a closer look, {terms, plural, one {# term} other {# terms}}.',
    'item.screen.high': 'Screening: flagged, {terms, plural, one {# term} other {# terms}}.',
    'item.screen.none.stated': 'Screening result not stated',
    'item.requested': 'Sent {when}',
    'item.draft': 'Draft a decline reason',
    'item.draft.for': 'Draft a decline reason for {title}',
    'item.decider': 'Decided by student affairs. The author cannot approve their own announcement.',
    'assist.title': 'Ask the assistant',
    'assist.summary': 'Summarise what is waiting',
    'assist.note': 'The assistant reads only the requests listed here and only suggests. It never approves or declines. A draft decline reason fills the reason box for you to edit, and nothing is recorded until you press Decline.',
    'assist.none': 'Nothing is waiting for a decision.',
    'assist.answer': '{waiting, plural, one {# request is waiting} other {# requests are waiting}}; {flagged, plural, one {# was flagged by screening} other {# were flagged by screening}}.',
    'assist.item': '“{title}” ({kind}): due in {due}, {reach}.',
    'assist.risk': 'Look closely at “{title}”: screening flagged {terms, plural, one {# term} other {# terms}}.',
    'assist.reason.flagged': 'The screening flagged {terms, plural, one {# term} other {# terms}}; please reword the message and send it again.',
    'assist.reason.plain': 'I reviewed this request and decline it because',
  },
  'es-US': {
    'title': 'Antes de decidir',
    'lead': 'Estas son las solicitudes que esperan a asuntos estudiantiles, con lo que necesita para decidir en el mismo lugar. Usted aprueba o rechaza en la lista de arriba, con un motivo.',
    'empty': 'No hay nada en espera. Las solicitudes que llegan aquí son aprobaciones de anuncios: el moderador de eventos envía un anuncio con su público, su alcance y el resultado de la revisión. Cada solicitud lleva una hora límite que se fija al enviarla, y la que vence primero aparece primero.',
    'kind.campus-announcement': 'Aprobación de anuncio',
    'kind.other': 'Otra solicitud',
    'counts.title': 'En espera por tipo',
    'counts.item': '{kind}: {count, plural, one {# solicitud} other {# solicitudes}}',
    'item.due': 'Vence en {due}',
    'due.m': '{n, plural, one {# minuto} other {# minutos}}',
    'due.h': '{n, plural, one {# hora} other {# horas}}',
    'due.d': '{n, plural, one {# día} other {# días}}',
    'item.reach': 'Llega a {count}',
    'item.reach.none': 'Tamaño del público no indicado',
    'item.audience': 'Para {audience}',
    'item.screen.none': 'Revisión: no se marcó nada.',
    'item.screen.low': 'Revisión: marcado para revisarlo con más atención, {terms, plural, one {# término} other {# términos}}.',
    'item.screen.high': 'Revisión: marcado, {terms, plural, one {# término} other {# términos}}.',
    'item.screen.none.stated': 'Resultado de la revisión no indicado',
    'item.requested': 'Enviado {when}',
    'item.draft': 'Redactar un motivo de rechazo',
    'item.draft.for': 'Redactar un motivo de rechazo para {title}',
    'item.decider': 'Lo decide asuntos estudiantiles. El autor no puede aprobar su propio anuncio.',
    'assist.title': 'Pregunte al asistente',
    'assist.summary': 'Resumir lo que está en espera',
    'assist.note': 'El asistente lee solo las solicitudes de esta lista y solo sugiere. Nunca aprueba ni rechaza. Un motivo de rechazo redactado llena el cuadro del motivo para que lo edite, y no se registra nada hasta que pulse Rechazar.',
    'assist.none': 'No hay nada en espera de una decisión.',
    'assist.answer': '{waiting, plural, one {# solicitud está en espera} other {# solicitudes están en espera}}; {flagged, plural, one {# fue marcada por la revisión} other {# fueron marcadas por la revisión}}.',
    'assist.item': '«{title}» ({kind}): vence en {due}, {reach}.',
    'assist.risk': 'Revise con atención «{title}»: la revisión marcó {terms, plural, one {# término} other {# términos}}.',
    'assist.reason.flagged': 'La revisión marcó {terms, plural, one {# término} other {# términos}}; reformule el mensaje y vuelva a enviarlo.',
    'assist.reason.plain': 'Revisé esta solicitud y la rechazo porque',
  },
}

const cache = new Map()
export const decisionMessage = (state, id, values) => {
  const preferences = state?.preferences ?? {}, key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(DECISION_MESSAGES, preferences)) }
  return cache.get(key).message(id, values)
}
