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
    <header><h1 id="command-title">${say('title')}</h1><p class="muted">${say('intro')}</p></header>
    <dl class="stats" aria-label="${plain('stats.label')}" data-command-stats>
      ${stat(state, 'registered', pipeline.registered, pipeline.loaded ? say('ctx.noTarget') : say('ctx.pipelineNone'))}
      ${stat(state, 'notRegistered', pipeline.notRegistered, holds)}
      ${stat(state, 'risk', null, say('ctx.riskNone'))}
      ${stat(state, 'schedule', model.scheduleDecisions, inbox.loaded ? say('ctx.schedule') : say('ctx.inboxNone'))}
    </dl>
    <section class="card stack" aria-labelledby="command-questions" data-command-questions>
      <h2 id="command-questions">${say('questions.title')}</h2>
      <dl class="plain">
        <dt><strong>${say('q.happened')}</strong></dt><dd>${inbox.recent === null || inbox.recent === 0 ? say('q.happened.none') : say('q.happened.some', { count: inbox.recent })}</dd>
        <dt><strong>${say('q.coming')}</strong></dt><dd>${!inbox.loaded ? say('q.coming.unknown') : model.waiting ? say('q.coming.some', { count: model.waiting }) : say('q.coming.none')}</dd>
        <dt><strong>${say('q.missing')}</strong></dt><dd>${own || overdue ? html`${own ? say('q.missing.holds', { count: own }) : ''} ${overdue ? say('q.missing.overdue', { count: overdue }) : ''}` : say('q.missing.none')}</dd>
      </dl>
    </section>
    <section class="stack" aria-labelledby="command-attention" data-command-attention>
      <h2 id="command-attention">${say('attention.title')}</h2>
      ${model.rows.length ? html`<div class="table-wrap" role="region" tabindex="0" aria-label="${plain('attention.title')}"><table class="data" style="min-inline-size:40rem">
        <caption style="text-align:start" class="muted">${say('attention.caption')}</caption>
        <thead><tr><th scope="col" style="text-align:start">${say('col.priority')}</th><th scope="col" style="text-align:start">${say('col.issue')}</th><th scope="col" style="text-align:start">${say('col.impact')}</th><th scope="col" style="text-align:start">${say('col.action')}</th></tr></thead>
        <tbody>${model.rows.map((row) => html`<tr data-attention="${row.id}" data-rank="${row.rank}">
          <td style="text-align:start">${chip(plain(`rank.${row.rank}`), TONE[row.rank])}</td>
          <th scope="row" style="text-align:start">${say(`issue.${row.id}`)}</th>
          <td style="text-align:start">${row.id === 'holds' ? say('impact.holds', { count: row.count }) : html`${say('impact.decisions', { count: row.count })} ${row.earliest === null ? say('impact.noDue') : say(row.rank === 'critical' ? 'impact.late' : 'impact.earliest', { date: day(row.earliest) })}`}</td>
          <td style="text-align:start">${row.route ? button({ label: plain(`action.${row.id}`), data: { action: 'navigate', route: row.route } }) : say(`action.${row.id}`)}</td>
        </tr>`)}</tbody></table></div>` : html`<p class="muted" role="status" data-attention-none>${say('attention.none')}</p>`}
    </section>
    ${renderCapacity(state)}
    ${renderPrepare(state, model)}
  </div>`
}
const unescape = (text) => String(text).replace(/&(amp|lt|gt|quot|#39);/g, (_m, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[n])
