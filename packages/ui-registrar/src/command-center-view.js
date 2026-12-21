import { createFormatters, html, toHtml } from '@highered/shared-ui'
import { button } from '@highered/shared-ui'
import { chip } from '@highered/ui-kernel'
import { commandCenterOf } from './command-center-model.js'
import { sayCenter, sayCenterPlain } from './command-center-copy.js'
import { renderCapacity } from './capacity-view.js'
import { renderPrepare } from './prepare-view.js'

/**
 * The registrar command center (8.23.17): four indicators with their context, the three questions a registrar needs answered, and
 * a ranked Requires your attention table whose rows open the screen that resolves them. It reads; every decision stays where it was.
 * A figure the platform has not read is Not loaded, never zero (G-036: whole messages, locale formats).
 */
const TONE = { critical: 'warn', high: 'warn', upcoming: 'info' }

const stat = (state, id, value, context) => {
  const say = sayCenter(state), f = createFormatters(state.preferences ?? {})
  return html`<div class="stat" data-stat="${id}"><dt>${say(`stat.${id}`)}</dt><dd>${value === null ? say('stat.notLoaded') : f.number(value)}</dd><small>${context}</small></div>`
}

export const renderCommandCenter = (state) => {
  const say = sayCenter(state), plain = sayCenterPlain(state), model = commandCenterOf(state), { pipeline, inbox } = model
  const f = createFormatters(state.preferences ?? {}), day = (value) => unescape(toHtml(f.date(value, { month: 'short', day: 'numeric' })))
  const holds = pipeline.loaded ? say('ctx.holds', { count: pipeline.holdsBlocking }) : say('ctx.pipelineNone')
  const overdue = model.rows.filter((row) => row.rank === 'critical').reduce((total, row) => total + row.count, 0)
  const own = pipeline.ownHolds ?? 0
  return html`<div class="stack" data-command-center>
    <header><h1 id="command-title">${say('title')}</h1></header>
    <dl class="stats" aria-label="${plain('stats.label')}" data-command-stats>
      ${stat(state, 'registered', pipeline.registered, pipeline.loaded ? say('ctx.noTarget') : say('ctx.pipelineNone'))}
      ${stat(state, 'notRegistered', pipeline.notRegistered, holds)}
      ${stat(state, 'risk', null, say('ctx.riskNone'))}
      ${stat(state, 'schedule', model.scheduleDecisions, inbox.loaded ? say('ctx.schedule') : say('ctx.inboxNone'))}
    </dl>
    <section class="stack" aria-labelledby="command-attention" data-command-attention>
      <h2 id="command-attention">${say('attention.title')}</h2>
      ${model.rows.length ? html`<div class="table-wrap" role="region" tabindex="0" aria-label="${plain('attention.title')}"><table class="data" style="min-inline-size:40rem">
        <thead><tr><th scope="col" style="text-align:start">${say('col.priority')}</th><th scope="col" style="text-align:start">${say('col.issue')}</th><th scope="col" style="text-align:start">${say('col.impact')}</th><th scope="col" style="text-align:start">${say('col.action')}</th></tr></thead>
        <tbody>${model.rows.map((row) => html`<tr data-attention="${row.id}" data-rank="${row.rank}">
          <td style="text-align:start">${chip(plain(`rank.${row.rank}`), TONE[row.rank])}</td>
          <th scope="row" style="text-align:start">${say(`issue.${row.id}`)}</th>
          <td style="text-align:start">${row.id === 'holds' || row.id === 'ev-holds' ? say('impact.holds', { count: row.count }) : row.id === 'ev-cancelled' ? html`${say('impact.recent', { count: row.count, days: row.days })}${row.students === null ? '' : html`<br><small class="muted" data-students>${say('impact.enrolled', { count: row.students })}</small>`}` : row.id === 'ev-integrations' ? html`${say('impact.recent', { count: row.count, days: row.days })}${row.systems?.length ? html`<br><small class="muted" data-systems>${f.list(row.systems.map((system) => plain(`system.${system}`)))}</small>` : ''}` : row.days ? say('impact.recent', { count: row.count, days: row.days }) : html`${say('impact.decisions', { count: row.count })} ${row.earliest === null ? say('impact.noDue') : say(row.rank === 'critical' ? 'impact.late' : 'impact.earliest', { date: day(row.earliest) })}`}</td>
          <td style="text-align:start">${row.route ? button({ label: plain(`action.${row.id}`), data: { action: 'navigate', route: row.route } }) : say(`action.${row.id}`)}</td>
        </tr>`)}</tbody></table></div>` : html`<p class="muted" role="status" data-attention-none>${say('attention.none')}</p>`}
      ${model.unevaluated ? html`<p class="muted" role="status" data-attention-unevaluated>${say('attention.unevaluated', { count: model.unevaluated })}</p>` : ''}
    </section>
    ${renderCapacity(state)}
    ${renderPrepare(state, model)}
  </div>`
}
const unescape = (text) => String(text).replace(/&(amp|lt|gt|quot|#39);/g, (_m, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[n])
