import { button, eyebrow, html, statusPill } from '@highered/shared-ui'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'
import { emptyUi, renderHousingSection } from './acceptance-view.js'
import { acceptanceFromRead, noticeText } from './connected-offer.js'
import { HOUSING_UNIT, OFFER_UNIT, dataOf } from './connected-actions.js'
import { offerState } from './acceptance-model.js'
import { assignmentOf, rankOf, residencesOf } from './housing-model.js'
import { formattersFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'

/**
 * The dorm selection screen: compare the residences by kind and availability band, rank up to three in the housing form
 * below, and read where you live once a room is assigned. Residences come from the dorms read (or the demo fixture in the
 * same shape), so no name is copy. A band is shown, never a room count, and nothing about the accessible reserve. The form
 * and its saved summary are the acceptance screen's, passed in, so one rule set validates every save. A request is never
 * shown as an assignment. Words are in housing-copy.js and dates use the shared formatters (G-036).
 */
const TONE = { available: 'ok', limited: 'warn', waitlist: 'neutral' }
const GLYPH = { available: '●', limited: '◐', waitlist: '○' }
const t = (state) => (id, values) => acceptanceView(state, id, values)

const compare = (state, ranks) => {
  const m = t(state), residences = residencesOf(state)
  return html`<section class="stack" aria-labelledby="dorms-compare-title" data-dorms-compare>
    <h3 id="dorms-compare-title">${m('dorms.compare')}</h3>
    <p class="muted">${m('dorms.compareNote')}</p>
    ${state.resources ? '' : html`<p class="muted">${m('dorms.fixture')}</p>`}
    ${residences.length === 0 ? html`<p>${m('dorms.none')}</p>` : html`<ul class="plain grid" aria-label="${acceptanceText(state, 'dorms.compare')}">${residences.map((residence) => {
      const rank = rankOf(ranks, residence.id)
      return html`<li class="card" data-residence="${residence.id}" data-band="${residence.band}">
        <strong>${residence.name}</strong>
        <span>${m(`dorms.kind.${['first-year', 'upper'].includes(residence.kind) ? residence.kind : 'other'}`)}</span>
        <span>${statusPill({ label: m(`dorms.band.${residence.band}`), tone: TONE[residence.band] })}<span aria-hidden="true"> ${GLYPH[residence.band]}</span></span>
        <span class="muted">${rank ? m('dorms.rank', { rank }) : m('dorms.notRanked')}</span>
      </li>`
    })}</ul>`}
  </section>`
}

const assigned = (state) => {
  const m = t(state), mine = assignmentOf(state)
  if (!mine.found) return html`<section class="card" aria-labelledby="dorms-room-title" data-dorms-room="none"><h3 id="dorms-room-title">${m('dorms.assigned.title')}</h3><p>${m('dorms.assigned.none')}</p></section>`
  const floorNote = mine.floor === null ? '' : acceptanceText(state, 'dorms.assigned.floor', { floor: mine.floor })
  return html`<section class="card" aria-labelledby="dorms-room-title" data-dorms-room="assigned"><h3 id="dorms-room-title">${m('dorms.assigned.title')}</h3>
    <p><strong>${m('dorms.assigned.room', { building: mine.building, room: mine.roomId, floorNote })}</strong></p>
    <p>${m('dorms.assigned.roommates', { count: mine.roommates })}</p>
    ${mine.moveInAt ? html`<p>${m('dorms.assigned.movein', { date: plainOf(formattersFor(state).date(mine.moveInAt, { dateStyle: 'long' })) })}</p>` : ''}
    <p class="muted">${m('dorms.assigned.private')}</p>
  </section>`
}

/** `form` renders the housing form or its saved summary; `ranks` are the chosen residence ids, saved or being edited. */
export const renderDorms = (state, { form = () => '', ranks = [] } = {}) => {
  const m = t(state), acc = state.acceptance
  const canRequest = acc && offerState(acc, Date.parse(state.scheduleNow ?? new Date().toISOString())) === 'accepted'
  return html`<div class="stack" data-dorms>
    <header>${eyebrow({ text: acceptanceText(state, 'dorms.eyebrow') })}<h1>${m('dorms.title')}</h1><p>${m('dorms.intro')}</p></header>
    ${assigned(state)}
    ${compare(state, ranks)}
    ${canRequest ? form() : ''}
    ${button({ label: m('dorms.back'), data: { action: 'navigate', route: 'home' } })}
  </div>`
}

/**
 * The route's view: the dorm screen with the saved or edited ranking shown on the cards and the housing form beneath. When
 * connected, the offer and the saved request are rebuilt from the reads, exactly as Home does, so one set of rules and one
 * notice apply on both screens.
 */
export const renderHousing = (state) => {
  const connected = Boolean(state.resources)
  const ui = { ...emptyUi(), ...(connected ? state.viewState?.acceptanceUi : state.acceptanceUi) }
  const view = connected ? { ...state, acceptance: acceptanceFromRead(dataOf(state, OFFER_UNIT), dataOf(state, HOUSING_UNIT), ui), acceptanceUi: ui, acceptanceConnected: true } : state
  const ranks = ui.housing?.ranks ?? view.acceptance?.housing?.request?.ranks ?? []
  return html`${renderDorms(view, { form: () => renderHousingSection(view), ranks })}${connected ? noticeText(state, ui.notice) : ''}`
}
