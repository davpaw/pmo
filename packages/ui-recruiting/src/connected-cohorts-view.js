import { button, html } from '@highered/shared-ui'
import { recruitingCohortRead } from './api.js'
import { CAMPAIGN_MESSAGES, campaignText, numberOf } from './campaign-copy.js'
import { countText } from './pipeline-view.js'

/**
 * The connected recruiter Cohorts screen. It draws only what the platform's cohort read returns (the prospects it holds, by
 * stage) and never the demonstration's local cohort service, its sample rows or its published cohorts. Because the platform
 * holds no cohort definitions, describing and publishing a cohort stays in the demonstration, and the screen says so. Small
 * counts are shown as a band, as on the Pipeline. Words are in connected-cohorts-copy.js (G-036).
 */
const dataOf = (held) => held?.data?.data ?? held?.data
const has = (id) => Object.hasOwn(CAMPAIGN_MESSAGES['en-US'], id)

const statusOf = (state) => {
  const held = state.resources?.[recruitingCohortRead.id]
  if (!held || held.status === 'loading') return 'loading'
  if (held.status === 'no-result' || dataOf(held)?.found === false) return 'none'
  return held.status === 'loaded' && dataOf(held)?.found === true ? 'ready' : 'unavailable'
}

export const renderCohortsConnected = (state) => {
  const say = (id, values) => campaignText(state, id, values), code = statusOf(state)
  const head = html`<header><h1 id="cohorts-h">${say('cohortsServer.title')}</h1><p class="muted">${say('cohortsServer.intro')}</p></header>`
  const note = html`<p class="muted" role="status" data-cohorts-limit>${say('cohortsServer.notEditable')}</p>`
  if (code !== 'ready') return html`<div class="stack" data-cohorts-server data-cohorts-status="${code}">${head}<p role="status">${say(`cohortsServer.${code}`)}</p>${note}</div>`
  const data = dataOf(state.resources[recruitingCohortRead.id])
  const stages = Object.entries(data.byStage ?? {}).filter(([, count]) => Number.isFinite(count))
  return html`<div class="stack" data-cohorts-server data-cohorts-status="ready">
    ${head}
    <section class="card" aria-labelledby="cohorts-total-h"><h2 id="cohorts-total-h">${say('cohortsServer.total')}</h2>
      <p data-cohorts-total><strong>${Number.isFinite(data.size) ? (data.size > 0 && data.size < 10 ? say('cohortsServer.totalBand', { band: countText(state, data.size) }) : say('cohortsServer.totalValue', { count: data.size })) : ''}</strong></p></section>
    ${stages.length ? html`<section class="card" aria-labelledby="cohorts-stages-h"><h2 id="cohorts-stages-h">${say('cohortsServer.byStage')}</h2>
      <div class="table-wrap" role="region" tabindex="0" aria-label="${say('cohortsServer.byStage')}"><table class="data"><caption class="sr-only">${say('cohortsServer.byStage')}</caption>
        <thead><tr><th scope="col" style="text-align:start">${say('cohortsServer.stage')}</th><th scope="col" style="text-align:start">${say('cohortsServer.people')}</th></tr></thead>
        <tbody>${stages.map(([stage, count]) => html`<tr data-stage="${stage}"><th scope="row" style="text-align:start">${has(`stage.${stage}`) ? say(`stage.${stage}`) : stage}</th><td style="text-align:start">${countText(state, count)}</td></tr>`)}</tbody></table></div></section>` : ''}
    ${note}
    <p>${button({ label: say('cohortsServer.pipeline'), data: { action: 'navigate', route: 'pipeline' } })}</p>
  </div>`
}
