import { createFormatters, html, toHtml } from '@highered/shared-ui'
import { PHASE_CHECKS, phaseOf, readCalendar } from './prepare-model.js'
import { sayPrepare, sayPreparePlain } from './prepare-copy.js'

/**
 * The What to prepare for panel of the registrar command center (8.23.18): the phase of the term from the college's recorded academic
 * calendar, the next recorded date, and that phase's checks with a count where this screen has read one. Connected, no read serves the
 * calendar yet, so the panel says so and shows no phase. The demonstration host carries a labelled, made-up calendar.
 */
export const DEMO_CALENDAR = Object.freeze({ term: 'Spring 2027', termStart: '2027-01-11', addDropEnd: '2027-01-25', census: '2027-02-01', midterm: '2027-03-08', termEnd: '2027-05-07', conferral: '2027-05-22' })

const unescape = (text) => String(text).replace(/&(amp|lt|gt|quot|#39);/g, (_m, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[n])

/** The checks whose figure this screen can read, from the command center model; every other check has no count served. */
const countsOf = (model) => ({
  studentHolds: model.pipeline.holdsBlocking, unregisteredStudents: model.pipeline.notRegistered,
  registrationExceptions: model.waiting, petitions: model.waiting,
})
const COUNTABLE = new Set(['studentHolds', 'unregisteredStudents', 'registrationExceptions', 'petitions'])

export const renderPrepare = (state, model) => {
  const say = sayPrepare(state), plain = sayPreparePlain(state)
  const calendar = state.academicCalendar ?? (state.remote ? null : DEMO_CALENDAR), demo = state.academicCalendar === undefined && !state.remote
  const head = html`<h2 id="command-prepare">${say('prepare.title')}</h2>`
  const wrap = (body) => html`<section class="card stack" aria-labelledby="command-prepare" data-command-prepare>${head}${body}</section>`
  if (!calendar) return wrap(html`<p class="muted" role="status" data-prepare-state="none">${say('prepare.none')}</p>`)
  if (!readCalendar(calendar)) return wrap(html`<p class="muted" role="status" data-prepare-state="unreadable">${say('prepare.unreadable')}</p>`)
  const now = state.scheduleNow ? Date.parse(state.scheduleNow) : Date.now(), where = phaseOf(calendar, now)
  const f = createFormatters(state.preferences ?? {}), counts = countsOf(model)
  const date = (ms) => unescape(toHtml(f.date(new Date(ms).toISOString().slice(0, 10), { month: 'long', day: 'numeric', year: 'numeric' })))
  const next = where.next ? say('prepare.next', { milestone: plain(`milestone.${where.next.id}`), date: date(where.next.at) }) : say('prepare.nextNone')
  return wrap(html`<p class="muted">${say('prepare.intro')}</p>
    <p data-prepare-phase="${where.phase}"><strong>${say('prepare.now', { phase: plain(`phase.${where.phase}`) })}</strong>${where.term ? html` <span class="muted">(${where.term})</span>` : ''}</p>
    <p>${next}</p>
    ${demo ? html`<p class="muted" data-prepare-demo>${say('prepare.demo')}</p>` : ''}
    <ul class="plain stack" data-prepare-checks>${PHASE_CHECKS[where.phase].map((id) => html`<li data-check="${id}"><span>${say(`check.${id}`)}</span> <small class="muted" data-check-count>${COUNTABLE.has(id) ? (Number.isFinite(counts[id]) ? say('prepare.count', { count: counts[id] }) : say('prepare.notLoaded')) : say('prepare.noCount')}</small></li>`)}</ul>`)
}
