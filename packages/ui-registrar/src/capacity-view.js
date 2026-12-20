import { button, createFormatters, html, toHtml } from '@highered/shared-ui'
import { chip } from '@highered/ui-kernel'
import { sayCapacity, sayCapacityPlain } from './capacity-copy.js'

/**
 * The required-course capacity table of the registrar command center (8.23.19). It draws only what the platform's course-capacity read
 * returned: seats, a labelled forecast, and the graduating students who need a course. An input the read says was not available is
 * said so and its cells are Not provided, never zero. A shortage links to the Scenario gate, where adding a section stays a proposal.
 */
export const CAPACITY_RESOURCE = Object.freeze({ id: 'course-capacity', label: 'Required course capacity', path: '/v1/platform/registrar/course-capacity', quiet: true })
const unescape = (text) => String(text).replace(/&(amp|lt|gt|quot|#39);/g, (_m, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[n])

export const capacityOf = (state) => {
  const held = state.resources?.[CAPACITY_RESOURCE.id]
  const data = held?.data?.data ?? held?.data
  return data && Array.isArray(data.rows) && data.inputs ? data : null
}

export const renderCapacity = (state) => {
  const say = sayCapacity(state), plain = sayCapacityPlain(state), data = capacityOf(state), f = createFormatters(state.preferences ?? {})
  const wrap = (body) => html`<section class="stack" aria-labelledby="command-capacity" data-command-capacity><h2 id="command-capacity">${say('title')}</h2>${body}</section>`
  if (!data) return wrap(html`<p class="muted" role="status" data-capacity-state="not-loaded">${say('notLoaded')}</p>`)
  if (data.inputs.seats !== 'available' || !data.rows.length) return wrap(html`<p class="muted" role="status" data-capacity-state="no-seats">${say('noSeats')}</p>`)
  const num = (value) => (Number.isFinite(value) ? f.number(value) : say('notProvided'))
  const day = (value) => unescape(toHtml(f.date(String(value).slice(0, 10), { month: 'long', day: 'numeric', year: 'numeric' })))
  const notes = [
    data.inputs.forecast === 'available' && data.forecast ? html`<p class="muted" data-capacity-forecast>${say('forecast', { model: data.forecast.model.id, version: data.forecast.model.version, date: day(data.forecast.dataAsOf) })}</p>`
      : data.inputs.forecast === 'refused' ? html`<p class="notice notice--warn" role="status" data-capacity-forecast="refused">${say('refused', { reason: (data.forecastErrors ?? [])[0] ?? '' })}</p>`
        : html`<p class="muted" role="status" data-capacity-forecast="none">${say('noForecast')}</p>`,
    data.inputs.graduating === 'available' ? '' : html`<p class="muted" role="status" data-capacity-need="none">${say('noNeed')}</p>`,
  ]
  const plainNumber = (value) => unescape(toHtml(f.number(value)))
  const gap = (row) => (row.gap === null || row.gap === undefined ? html`<span class="muted">${say('notProvided')}</span>` : row.gap < 0 ? chip(plain('gap.shortage', { count: plainNumber(-row.gap) }), 'warn') : chip(plain('gap.surplus', { count: plainNumber(row.gap) }), 'ok'))
  return wrap(html`<p class="muted">${say('intro', { term: data.term ?? '' })}</p>${notes}
    <div class="table-wrap" role="region" tabindex="0" aria-label="${plain('title')}"><table class="data" style="min-inline-size:44rem" data-capacity-table>
      <caption style="text-align:start" class="muted">${say('caption')}</caption>
      <thead><tr>${['course', 'seats', 'available', 'demand', 'gap', 'need', 'action'].map((id) => html`<th scope="col" style="text-align:start">${say(`col.${id}`)}</th>`)}</tr></thead>
      <tbody>${data.rows.map((row) => html`<tr data-course="${row.courseId}"><th scope="row" style="text-align:start">${row.courseId}</th>
        <td style="text-align:start">${num(row.seats)}</td><td style="text-align:start">${num(row.available)}</td><td style="text-align:start" data-demand>${num(row.forecastDemand)}</td>
        <td style="text-align:start" data-gap>${gap(row)}</td><td style="text-align:start" data-need>${num(row.graduatingNeed)}</td>
        <td style="text-align:start">${row.gap !== null && row.gap !== undefined && row.gap < 0 ? button({ label: plain('open'), data: { action: 'navigate', route: 'scenario-gate' } }) : ''}</td></tr>`)}</tbody></table></div>
    ${data.truncated ? html`<p class="muted" data-capacity-truncated>${say('truncated', { shown: data.rows.length, total: data.total })}</p>` : ''}`)
}
