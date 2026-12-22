import { DECISIONS_MESSAGES } from './decisions-copy.js'
import { GATE_REVIEW_MESSAGES } from './gate-review-copy.js'
import { CONNECTED_MESSAGES } from './connected-copy.js'
import { createFormatters, createMessages, toHtml } from '@highered/shared-ui'
import { ASK_MESSAGES } from './ask-copy.js'
import { GATE_MESSAGES } from './gate-copy.js'
import { SCENARIO_MESSAGES } from './scenario-copy.js'
import { SCHEDULER_HOME_MESSAGES } from './home.js'

/** Every whole message of the scheduler screens, English and Spanish with the same keys (G-036). */
export const SCHEDULER_MESSAGES = { 'en-US': { ...DECISIONS_MESSAGES['en-US'], ...GATE_REVIEW_MESSAGES['en-US'], ...CONNECTED_MESSAGES['en-US'], ...GATE_MESSAGES['en-US'], ...SCENARIO_MESSAGES['en-US'], ...ASK_MESSAGES['en-US'], ...SCHEDULER_HOME_MESSAGES['en-US'] }, 'es-US': { ...DECISIONS_MESSAGES['es-US'], ...GATE_REVIEW_MESSAGES['es-US'], ...CONNECTED_MESSAGES['es-US'], ...GATE_MESSAGES['es-US'], ...SCENARIO_MESSAGES['es-US'], ...ASK_MESSAGES['es-US'], ...SCHEDULER_HOME_MESSAGES['es-US'] } }

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
/** Plain text of an escaped message, for places that escape once themselves. */
export const plainOf = (marker) => toHtml(marker).replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ENTITIES[name])

const cache = new Map()
const preferencesOf = (state) => state?.preferences ?? {}
const messagesFor = (state) => {
  const preferences = preferencesOf(state), key = JSON.stringify([preferences.language, preferences.locale])
  if (!cache.has(key)) { if (cache.size >= 16) cache.clear(); cache.set(key, createMessages(SCHEDULER_MESSAGES, preferences)) }
  return cache.get(key)
}

/** A message as plain text in the person's language. Missing translations fall back to English. */
export const schedulerMessage = (state, id, values) => plainOf(messagesFor(state).message(id, values))
export const sayFor = (state) => (id, values) => schedulerMessage(state, id, values)

export const formattersFor = (state) => createFormatters(preferencesOf(state))
/** A percentage held as a number of percent (7 means 7%), in the person's locale. */
export const percentText = (state, value) => plainOf(formattersFor(state).number(value / 100, { style: 'percent', maximumFractionDigits: 1 }))
export const numberText = (state, value) => plainOf(formattersFor(state).number(value))
export const dateTimeText = (state, iso) => plainOf(formattersFor(state).dateTime(iso, { dateStyle: 'medium', timeStyle: 'short' }))
