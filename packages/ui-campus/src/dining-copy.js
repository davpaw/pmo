import { createMessages, toHtml } from '@highered/shared-ui'

/**
 * Whole messages for the dining manager's screen (G-036). Counts and percentages are formatted by the caller with the shared
 * Intl formatters and passed in as plain text; a count the service masks (a floor for a small group) is shown as the service
 * words it. A missing translation falls back to English.
 */
export const DINING_MESSAGES = {
  'en-US': {
    'title': 'Dining',
    'pace.title': 'Plan pace',
    'pace.accounts': 'Accounts',
    'pace.term': 'Share of the term gone',
    'pace.low': 'Running low (ahead of pace by more than {tolerance})',
    'pace.under': 'Barely used (behind pace by more than {tolerance})',
    'pace.on': 'On pace',
    'pace.note': 'Counts only. Groups under five are shown as a floor, and no account or student is named. A student’s own balance opens in the platform.',
    'rule.title': 'Pace tolerance',
    'rule.label': 'Percent from the term’s pace',
    'rule.help': 'Between {min} and {max} whole numbers. An account further than this from the share of the term gone is flagged. Each change is recorded.',
    'rule.save': 'Save',
    'rule.owner': 'Only the owning office changes this setting.',
    'preview.title': 'If you save {tolerance}',
    'preview.counts': 'Running low {low}, barely used {under}, on pace {on}. Nothing is saved until you choose Save.',
    'reminder.title': 'Balance reminder',
    'reminder.draft': 'Draft: “Your meal plan is spending faster or slower than the term. Check your balance in your account.” The message names no amount.',
    'reminder.audience': 'Send to',
    'reminder.low': 'Accounts running low',
    'reminder.under': 'Accounts barely used',
    'reminder.consent': 'The platform sends it only to students who agreed to balance messages and skips everyone else. You see counts, never names.',
    'reminder.confirm': 'I confirm this reminder may be requested.',
    'reminder.request': 'Request the reminder',
    'reminder.done': 'Reminder requested for {audience}. Nothing was sent from this demonstration.',
  },
  'es-US': {
    'title': 'Comedores',
    'pace.title': 'Ritmo de los planes',
    'pace.accounts': 'Cuentas',
    'pace.term': 'Parte del período transcurrida',
    'pace.low': 'Se agotan pronto (por encima del ritmo en más de {tolerance})',
    'pace.under': 'Casi sin uso (por debajo del ritmo en más de {tolerance})',
    'pace.on': 'Al ritmo',
    'pace.note': 'Solo recuentos. Los grupos de menos de cinco se muestran como un mínimo y no se nombra a ninguna cuenta ni estudiante. El saldo de cada estudiante se abre en la plataforma.',
    'rule.title': 'Tolerancia del ritmo',
    'rule.label': 'Porcentaje respecto al ritmo del período',
    'rule.help': 'Entre {min} y {max}, números enteros. Se marca la cuenta que se aleje más que esto de la parte del período transcurrida. Cada cambio queda registrado.',
    'rule.save': 'Guardar',
    'rule.owner': 'Solo la oficina responsable cambia este ajuste.',
    'preview.title': 'Si guarda {tolerance}',
    'preview.counts': 'Se agotan pronto {low}, casi sin uso {under}, al ritmo {on}. No se guarda nada hasta que elija Guardar.',
    'reminder.title': 'Recordatorio de saldo',
    'reminder.draft': 'Borrador: “Su plan de comidas se gasta más rápido o más lento que el período. Revise su saldo en su cuenta.” El mensaje no menciona ningún importe.',
    'reminder.audience': 'Enviar a',
    'reminder.low': 'Cuentas que se agotan pronto',
    'reminder.under': 'Cuentas casi sin uso',
    'reminder.consent': 'La plataforma lo envía solo a estudiantes que aceptaron mensajes de saldo y omite a los demás. Usted ve recuentos, nunca nombres.',
    'reminder.confirm': 'Confirmo que se puede solicitar este recordatorio.',
    'reminder.request': 'Solicitar el recordatorio',
    'reminder.done': 'Recordatorio solicitado para {audience}. No se envió nada desde esta demostración.',
  },
}

const cache = new Map()
const messagesFor = (state) => {
  const preferences = state?.preferences ?? {}, key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(DINING_MESSAGES, preferences)) }
  return cache.get(key)
}
export const diningMessage = (state, id, values) => messagesFor(state).message(id, values)

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
/** Plain text of an escaped marker, so a formatted number can be a value inside a whole message (escaped once there). */
export const plainOf = (marker) => toHtml(marker).replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ENTITIES[name])
