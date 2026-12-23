import { createFormatters, html } from '@highered/shared-ui'
import { SMALL_DINING_COUNT } from '@highered/food-plans'
import { diningData } from './data.js'
import { diningMessage, plainOf } from './dining-copy.js'

/**
 * Dining pace by plan type and over the term (8.14.30). Plain lists, not a drawn chart, so the numbers are the text alternative,
 * nothing relies on colour, and the lines wrap in any language and direction. Every cell comes from the food-plans service
 * already masked; a missing history is stated, never drawn as zero.
 */
export const renderDiningTrend = (state, rule, service = diningData()) => {
  const m = (id, values) => diningMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const pct = (value) => plainOf(format.number(value / 100, { style: 'percent', maximumFractionDigits: 0 }))
  const cell = (value) => (value.count !== undefined ? n(value.count) : value.below ? plainOf(m('cell.below', { floor: n(value.below) })) : plainOf(m('cell.withheld')))
  const plans = service.paceByPlan(rule)
  const trend = service.paceTrend(rule)
  const first = trend.points[0], last = trend.points.at(-1)
  const comparable = trend.available && first.runningLow.count !== undefined && last.runningLow.count !== undefined
  return html`<div class="card" data-dining-plans>
      <h3>${m('plans.title')}</h3>
      <p class="small">${m('plans.intro', { tolerance: pct(rule.paceTolerancePct) })}</p>
      <ul class="plain">${plans.map((row) => html`<li data-plan="${row.planId}">${m('plans.row', { plan: row.name, accounts: cell(row.accounts), low: cell(row.runningLow), under: cell(row.underused), on: cell(row.onPace) })}</li>`)}</ul>
      <p class="small muted">${m('plans.note', { floor: n(SMALL_DINING_COUNT) })}</p>
    </div>
    <div class="card" data-dining-trend>
      <h3>${m('trend.title')}</h3>
      ${trend.available ? html`<ul class="plain">${trend.points.map((point) => html`<li data-trend-date="${point.date}">${m('trend.row', { date: plainOf(format.date(point.date)), term: pct(point.termProgressPct), low: cell(point.runningLow), under: cell(point.underused), on: cell(point.onPace) })}</li>`)}</ul>
        <p role="status" data-trend-summary>${comparable ? m('trend.change', { from: cell(first.runningLow), first: plainOf(format.date(first.date)), to: cell(last.runningLow), last: plainOf(format.date(last.date)) }) : m('trend.masked')}</p>
        <p class="small muted">${m('trend.note', { tolerance: pct(rule.paceTolerancePct) })}</p>`
        : html`<p data-trend-unavailable>${m(trend.reason === 'too-few' ? 'trend.few' : 'trend.none')}</p>`}
    </div>`
}
