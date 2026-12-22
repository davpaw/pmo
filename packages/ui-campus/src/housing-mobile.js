import { createFormatters, createMessages } from '@highered/shared-ui'
import { routeLabel } from '@highered/ui-kernel'
import { PROPOSAL_STATUSES } from '../../../src/contracts/proposal.js'
import { housingData, roommateSummary } from './data.js'
import { campusReviewQueue } from './api.js'
import { plainOf } from './dining-copy.js'

export const HOUSING_MOBILE_MESSAGES = Object.freeze({
  'en-US': {
    'availability.title': 'Housing availability',
    'availability.question': 'Show housing availability',
    'availability.summary': '{open, plural, one {# open bed} other {# open beds}} · {general} in general availability',
    'roommates.title': 'Roommate matches',
    'roommates.question': 'Show proposed roommate matches',
    'roommates.summary': '{pairs, plural, one {# proposed pair} other {# proposed pairs}} · {unmatched} unmatched',
    'reviews.title': 'Assigned reviews',
    'reviews.question': 'Show requests assigned to housing',
    'reviews.summary': '{count, plural, =0 {No assigned requests are waiting} one {# request awaiting this office} other {# requests awaiting this office}}',
    unavailable: 'Current information is unavailable. Refresh before relying on these figures.',
    demonstration: 'Demonstration data: {summary}',
    'answer.title': 'Open Housing',
    'answer.detail': 'This question is answered on the Housing screen.',
  },
  'es-US': {
    'availability.title': 'Disponibilidad de alojamiento',
    'availability.question': 'Mostrar disponibilidad de alojamiento',
    'availability.summary': '{open, plural, one {# cama libre} other {# camas libres}} · {general} de disponibilidad general',
    'roommates.title': 'Compañeros de habitación',
    'roommates.question': 'Mostrar parejas de habitación propuestas',
    'roommates.summary': '{pairs, plural, one {# pareja propuesta} other {# parejas propuestas}} · {unmatched} sin pareja',
    'reviews.title': 'Revisiones asignadas',
    'reviews.question': 'Mostrar solicitudes asignadas a alojamiento',
    'reviews.summary': '{count, plural, =0 {No hay solicitudes asignadas pendientes} one {# solicitud pendiente de esta oficina} other {# solicitudes pendientes de esta oficina}}',
    unavailable: 'La información actual no está disponible. Actualice antes de utilizar estas cifras.',
    demonstration: 'Datos de demostración: {summary}',
    'answer.title': 'Abrir Housing',
    'answer.detail': 'Esta pregunta se responde en la pantalla Housing.',
  },
})

const catalogs = new Map()
export const housingMobileText = (state, id, values) => {
  const preferences = state.preferences || {}, key = JSON.stringify([preferences.language, preferences.locale])
  if (!catalogs.has(key)) {
    if (catalogs.size >= 16) catalogs.clear()
    catalogs.set(key, createMessages(HOUSING_MOBILE_MESSAGES, preferences))
  }
  return plainOf(catalogs.get(key).message(id, values))
}
const label = id => routeLabel(`campus.housing.mobile.${id}`, { 'en-US': HOUSING_MOBILE_MESSAGES['en-US'][id], 'es-US': HOUSING_MOBILE_MESSAGES['es-US'][id] })
const connected = state => state.remote === true || Object.hasOwn(state, 'resources')
const count = value => Number.isSafeInteger(value) && value >= 0
const number = (state, value) => plainOf(createFormatters(state.preferences).number(value))
const finish = (state, id, values) => {
  const summary = housingMobileText(state, id, values)
  return connected(state) ? summary : housingMobileText(state, 'demonstration', { summary })
}

/** Only current, authorized evidence; an absent connected read never becomes demo data or zero. */
const bodyOf = (state, id) => {
  if (state.role !== 'housing-coordinator' || state.identity?.status !== 'loaded' || !state.actor?.id) return null
  if (state.connection?.online === false || state.connection?.needsRefresh || state.connection?.uncertain) return null
  const read = state.resources?.[id]
  return read?.status === 'loaded' && !read.stale && read.data && typeof read.data === 'object' ? read.data : null
}

export const housingAvailabilitySummary = state => {
  const body = connected(state) ? bodyOf(state, 'campus-housing') : state.housingRule ? housingData().availability(state.housingRule) : null
  const data = body?.data ?? body
  if (!data || data.found === false || !count(data.open) || !count(data.generalOpen)) return finish(state, 'unavailable')
  // Read generalOpen directly. Never infer an accessible-bed count from the difference.
  return finish(state, 'availability.summary', { open: data.open, general: number(state, data.generalOpen) })
}

export const roommateMatchesSummary = state => {
  const body = connected(state) ? bodyOf(state, 'campus-roommates') : state.roommateRule ? roommateSummary(state.roommateRule) : null
  const data = body?.data ?? body
  const pairs = connected(state) ? data?.pairCount : data?.pairs
  if (!data || data.found === false || !count(pairs) || !count(data.unmatched)) return finish(state, 'unavailable')
  // The server's total may exceed its bounded pairs array. No pair members are summarized.
  return finish(state, 'roommates.summary', { pairs, unmatched: number(state, data.unmatched) })
}

const completeQueueEntry = (item, isConnected) => {
  if (!item || typeof item !== 'object') return false
  const knownStatus = PROPOSAL_STATUSES.includes(item.status) || (!isConnected && ['pending', 'withdrawn', 'closed'].includes(item.status))
  if (!knownStatus) return false
  const ids = Array.isArray(item.workUnitIds) ? item.workUnitIds : item.workUnitIds == null && Array.isArray(item.steps) ? item.steps.map(step => step?.workUnitId) : null
  return Boolean(ids?.length) && ids.every(id => typeof id === 'string' && id.length > 0)
}
export const housingReviewSummary = state => {
  const body = connected(state) ? bodyOf(state, 'campus-inbox') : Array.isArray(state.proposals) ? { queue: state.proposals } : null
  if (!Array.isArray(body?.queue) || !body.queue.every(item => completeQueueEntry(item, connected(state)))) return finish(state, 'unavailable')
  try {
    const waiting = campusReviewQueue(body, 'housing-coordinator').filter(item => item.status === 'awaiting_approval' || (!connected(state) && item.status === 'pending'))
    return finish(state, 'reviews.summary', { count: waiting.length })
  } catch { return finish(state, 'unavailable') }
}

/** One existing read per card; shared kernel gates, questions and navigation own the shell. */
export const housingMobile = Object.freeze({ cards: Object.freeze([
  { id: 'availability', route: 'housing', title: label('availability.title'), summary: housingAvailabilitySummary, questions: [label('availability.question')], reads: ['campus-housing'] },
  { id: 'roommates', route: 'housing', title: label('roommates.title'), summary: roommateMatchesSummary, questions: [label('roommates.question')], reads: ['campus-roommates'] },
  { id: 'reviews', route: 'housing', title: label('reviews.title'), summary: housingReviewSummary, questions: [label('reviews.question')], reads: ['campus-inbox'] },
]) })
