import { createMessages, toHtml } from '@highered/shared-ui'
import { routeLabel } from '@highered/ui-kernel'
import { suggestedFindings } from '@highered/ui-governance'
import { POLICY_ASSURANCE_VERSION, POLICY_FINDING_VERSION, policyFindingRecordErrors } from '../../../src/contracts/policy-assurance.js'

/**
 * The policy role's mobile cards (8.20.15), four at most, each over a screen that exists. Each summary is counted the way that
 * screen counts, and the standalone figures are marked as demonstration data. A card only opens a screen; deciding, sending and
 * publishing stay on those screens with the person (G-037). Whole en-US and es-US messages (G-036).
 */
export const POLICY_MOBILE_MESSAGES = Object.freeze({
  'en-US': {
    'findings.title': 'Findings and reviews',
    'findings.question': 'Show open findings and overdue reviews',
    'findings.summary': '{open, plural, one {# open finding} other {# open findings}}',
    'findings.overdue': '{overdue, plural, one {# overdue policy review} other {# overdue policy reviews}}',
    'drafts.title': 'My drafts',
    'drafts.question': 'Show my drafts',
    'drafts.summary': '{count, plural, =0 {You have no drafts} one {# draft of yours} other {# drafts of yours}}',
    'review.title': 'Review queue',
    'review.question': 'Show the review queue',
    'review.summary': '{count, plural, =0 {Nothing is waiting for review} one {# draft waiting for review} other {# drafts waiting for review}}',
    'lab.title': 'Simulation lab',
    'lab.question': 'Open the simulation lab',
    'lab.summary': '{count, plural, =0 {No drafts to replay on past cases} one {# draft to replay on past cases} other {# drafts to replay on past cases}}',
    'screen.policy-findings': 'Findings',
    'screen.policy-drafts': 'My drafts',
    'screen.policy-review': 'Review queue',
    'screen.policy-simulation': 'Simulation lab',
    unavailable: 'Current information is unavailable. Refresh before relying on these figures.',
    demonstration: 'Demonstration data: {summary}',
    'answer.title': 'Open {screen}',
    'answer.detail': 'This question is answered on the {screen} screen.',
  },
  'es-US': {
    'findings.title': 'Hallazgos y revisiones',
    'findings.question': 'Mostrar hallazgos abiertos y revisiones vencidas',
    'findings.summary': '{open, plural, one {# hallazgo abierto} other {# hallazgos abiertos}}',
    'findings.overdue': '{overdue, plural, one {# revisión de política vencida} other {# revisiones de política vencidas}}',
    'drafts.title': 'Mis borradores',
    'drafts.question': 'Mostrar mis borradores',
    'drafts.summary': '{count, plural, =0 {No tiene borradores} one {# borrador suyo} other {# borradores suyos}}',
    'review.title': 'Cola de revisión',
    'review.question': 'Mostrar la cola de revisión',
    'review.summary': '{count, plural, =0 {No hay nada pendiente de revisión} one {# borrador pendiente de revisión} other {# borradores pendientes de revisión}}',
    'lab.title': 'Laboratorio de simulación',
    'lab.question': 'Abrir el laboratorio de simulación',
    'lab.summary': '{count, plural, =0 {No hay borradores para repetir con casos pasados} one {# borrador para repetir con casos pasados} other {# borradores para repetir con casos pasados}}',
    'screen.policy-findings': 'Hallazgos',
    'screen.policy-drafts': 'Mis borradores',
    'screen.policy-review': 'Cola de revisión',
    'screen.policy-simulation': 'Laboratorio de simulación',
    unavailable: 'La información actual no está disponible. Actualice antes de utilizar estas cifras.',
    demonstration: 'Datos de demostración: {summary}',
    'answer.title': 'Abrir {screen}',
    'answer.detail': 'Esta pregunta se responde en la pantalla {screen}.',
  },
})

const plainOf = marker => toHtml(marker).replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[name])
const catalogs = new Map()
export const policyMobileText = (state, id, values) => {
  const preferences = state.preferences || {}, key = JSON.stringify([preferences.language, preferences.locale])
  if (!catalogs.has(key)) {
    if (catalogs.size >= 16) catalogs.clear()
    catalogs.set(key, createMessages(POLICY_MOBILE_MESSAGES, preferences))
  }
  return plainOf(catalogs.get(key).message(id, values))
}
const label = id => routeLabel(`policy.mobile.${id}`, { 'en-US': POLICY_MOBILE_MESSAGES['en-US'][id], 'es-US': POLICY_MOBILE_MESSAGES['es-US'][id] })
const connected = state => state.remote === true || Object.hasOwn(state, 'resources')
const count = value => Number.isSafeInteger(value) && value >= 0
const finish = (state, id, values) => {
  const summary = policyMobileText(state, id, values)
  return connected(state) ? summary : policyMobileText(state, 'demonstration', { summary })
}

/** Only current, authorized evidence; a connected read that is absent, stale or unsupported never becomes demo data or zero. */
const bodyOf = (state, id) => {
  if (state.identity?.status !== 'loaded' || !state.actor?.id) return null
  if (state.connection?.online === false || state.connection?.needsRefresh || state.connection?.uncertain) return null
  const read = state.resources?.[id]
  if (read?.status !== 'loaded' || read.stale || !read.data || typeof read.data !== 'object') return null
  return read.data.data && typeof read.data.data === 'object' ? read.data.data : read.data
}

const DRAFT_OPEN = Object.freeze(['draft', 'simulated', 'in-review', 'approved'])
const draftsOf = state => {
  if (!connected(state)) return Array.isArray(state.drafts) ? state.drafts : null
  const body = bodyOf(state, 'policy-home-drafts')
  return Array.isArray(body?.drafts) ? body.drafts : null
}
const mine = (state, draft) => connected(state) ? draft.author?.id === state.actor?.id || draft.assistant?.requestedBy === state.actor?.id : draft.authorRole === state.role

/** The Findings screen's open list (rows with no decision that are not dismissed); standalone, the suggestions with no recorded decision. */
export const openFindingsCount = state => {
  if (!connected(state)) return Array.isArray(state.findingDecisions) || state.findingDecisions === undefined ? suggestedFindings().filter(finding => !(state.findingDecisions || []).some(entry => entry.id === finding.id)).length : null
  const body = bodyOf(state, 'policy-home-findings')
  if (body?.schemaVersion !== POLICY_FINDING_VERSION || !Array.isArray(body.rows) || body.rows.some(row => policyFindingRecordErrors(row).length)) return null
  return body.rows.filter(row => !(Boolean(row.decision) || row.status === 'dismissed')).length
}
/** The Overview's overdue reviews figure, as the server counts it. There is no standalone figure and none is invented. */
export const overdueReviewsCount = state => {
  if (!connected(state)) return null
  const body = bodyOf(state, 'policy-home-inventory')
  return body?.schemaVersion === POLICY_ASSURANCE_VERSION && count(body.counts?.overdueReviews) ? body.counts.overdueReviews : null
}

export const findingsSummary = state => {
  const open = openFindingsCount(state)
  if (!count(open)) return finish(state, 'unavailable')
  const overdue = overdueReviewsCount(state)
  if (!count(overdue)) return finish(state, 'findings.summary', { open })
  return `${policyMobileText(state, 'findings.summary', { open })} · ${policyMobileText(state, 'findings.overdue', { overdue })}`
}
export const draftsSummary = state => {
  const drafts = draftsOf(state)
  return drafts ? finish(state, 'drafts.summary', { count: drafts.filter(draft => draft.status !== 'discarded' && mine(state, draft)).length }) : finish(state, 'unavailable')
}
export const reviewSummary = state => {
  const drafts = draftsOf(state)
  return drafts ? finish(state, 'review.summary', { count: drafts.filter(draft => draft.status === (connected(state) ? 'in_review' : 'in-review')).length }) : finish(state, 'unavailable')
}
export const labSummary = state => {
  const drafts = draftsOf(state)
  return drafts ? finish(state, 'lab.summary', { count: connected(state) ? drafts.filter(draft => draft.status !== 'discarded').length : drafts.filter(draft => DRAFT_OPEN.includes(draft.status)).length }) : finish(state, 'unavailable')
}

export const policyMobile = Object.freeze({ cards: Object.freeze([
  { id: 'findings', route: 'policy-findings', title: label('findings.title'), summary: findingsSummary, questions: [label('findings.question')], reads: ['policy-home-findings', 'policy-home-inventory'] },
  { id: 'drafts', route: 'policy-drafts', title: label('drafts.title'), summary: draftsSummary, questions: [label('drafts.question')], reads: ['policy-home-drafts'] },
  { id: 'review', route: 'policy-review', title: label('review.title'), summary: reviewSummary, questions: [label('review.question')], reads: ['policy-home-drafts'] },
  { id: 'lab', route: 'policy-simulation', title: label('lab.title'), summary: labSummary, questions: [label('lab.question')], reads: ['policy-home-drafts'] },
]) })

/** Card questions point at the screen that answers them; the assistant explains where to look and decides nothing (G-037). */
const answer = (ctx, item) => {
  const state = ctx.get?.() || {}, screen = policyMobileText(state, `screen.${item.id}`)
  return { title: policyMobileText(state, 'answer.title', { screen }), lines: [policyMobileText(state, 'answer.detail', { screen })], action: { label: policyMobileText(state, 'answer.title', { screen }), route: item.id } }
}
export const policyMobileIntents = Object.freeze([
  { id: 'card-findings', match: /open findings|overdue|hallazgos abiertos|vencidas/, route: 'policy-findings', describe: answer },
  { id: 'card-drafts', match: /my drafts|mis borradores/, route: 'policy-drafts', describe: answer },
  { id: 'card-review', match: /review queue|cola de revisi/, route: 'policy-review', describe: answer },
  { id: 'card-lab', match: /simulation lab|laboratorio de simulaci/, route: 'policy-simulation', describe: answer },
])
