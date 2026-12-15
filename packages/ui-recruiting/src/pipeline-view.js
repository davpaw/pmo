import { html, statusPill } from '@highered/shared-ui'
import { bar } from '@highered/ui-kernel'
import { POOLS } from '@highered/recruiting'
import { BAND_BELOW } from './pipeline-copy.js'
import { audienceOf, pipelineOf } from './data.js'
import { CAMPAIGN_MESSAGES, campaignText, codeText, listOf, numberOf } from './campaign-copy.js'

/**
 * The recruiter's Pipeline: the funnel with what each stage means and why its total differs from the people who match the
 * filter, the audience on each channel with the rule that decides who approves, and a Start a campaign action that carries
 * the kind and channel to the campaign form. Counts are the recruiting service's, shown for the user's locale and as a band
 * when small. Nothing here sends or changes anything (G-037). Words are in pipeline-copy.js (G-036).
 */
const hasMessage = (id) => Object.hasOwn(CAMPAIGN_MESSAGES['en-US'], id)

/** A count for display: a number under the band limit (and above zero) is shown as "Fewer than 10". */
export const countText = (state, value) => (value > 0 && value < BAND_BELOW ? campaignText(state, 'count.band', { limit: numberOf(state, BAND_BELOW) }) : numberOf(state, value))

export const stageName = (state, stage) => (hasMessage(`stage.${stage.id}`) ? campaignText(state, `stage.${stage.id}`) : stage.label)

export const filterText = (state, kind) => {
  const entries = Object.entries(kind.filter ?? {})
  if (entries.length === 0) return campaignText(state, 'pipe.filterNone')
  return entries.map(([key, value]) => campaignText(state, 'filter.line', { label: hasMessage(`filter.${key}`) ? campaignText(state, `filter.${key}`) : key, value: Array.isArray(value) ? listOf(state, value) : String(value) })).join(' · ')
}

const activeKind = (state) => state.targetKinds.find((kind) => kind.id === state.activeKindId) ?? state.targetKinds[0]

const tabs = (state) => html`<nav class="row" aria-label="${campaignText(state, 'pipe.kinds')}">
  ${state.targetKinds.map((kind) => html`<button type="button" style="max-inline-size:100%;white-space:normal" class="btn ${kind.id === state.activeKindId ? 'btn--primary' : 'btn--quiet'}" data-action="select-target" data-id="${kind.id}" aria-pressed="${kind.id === state.activeKindId}">${kind.label}</button>`)}
</nav>`

const approvalLine = (state, kind, audience) => {
  const values = { role: campaignText(state, `role.${audience.approval.approverRole}`), size: numberOf(state, audience.size), limit: numberOf(state, audience.approval.threshold) }
  if (audience.approval.required) return campaignText(state, audience.approval.threshold === 0 ? 'approval.always' : 'approval.needed', values)
  return campaignText(state, 'approval.recruiter', values)
}

const channelCard = (state, kind, channel, canStart) => {
  const say = (id, values) => campaignText(state, id, values), name = codeText(state, 'channel', channel)
  const audience = audienceOf(kind, channel)
  return html`<section class="card" aria-labelledby="aud-${channel}" data-audience="${channel}">
    <h3 id="aud-${channel}">${say('audience.title', { channel: name })}</h3>
    <dl class="impact">
      <div><dt>${say('audience.matched')}</dt><dd>${countText(state, audience.matched)}</dd></div>
      <div><dt>${say('audience.duplicates')}</dt><dd>${countText(state, audience.excludedDuplicates)}</dd></div>
      <div><dt>${say('audience.noConsent', { channel: name })}</dt><dd>${countText(state, audience.excludedNoConsent)}</dd></div>
      <div><dt>${say('audience.size')}</dt><dd>${countText(state, audience.size)}</dd></div>
    </dl>
    <p class="small muted">${say('audience.sizeHelp', { channel: name })}</p>
    <p>${statusPill({ label: say(audience.approval.required ? 'approval.chipNeeded' : 'approval.chipRecruiter'), tone: audience.approval.required ? 'warn' : 'ok' })} <span class="small">${approvalLine(state, kind, audience)}</span></p>
    ${canStart && html`<button type="button" class="btn btn--primary" data-action="start-campaign" data-id="${kind.id}" data-channel="${channel}">${say('pipe.start', { channel: name })}</button>`}
  </section>`
}

export const renderPipelineScreen = (state, { canStart = true } = {}) => {
  const say = (id, values) => campaignText(state, id, values)
  const kind = activeKind(state), pipeline = pipelineOf(kind), peak = Math.max(1, ...pipeline.stages.map((stage) => stage.count))
  const first = audienceOf(kind, kind.channels[0])
  return html`<section aria-labelledby="pipeline-h" data-pipeline>
    <h1 id="pipeline-h">${say('pipe.title')}</h1>
    <p class="muted">${say('pipe.intro')}</p>
    ${tabs(state)}
    <div class="card">
      <h2>${kind.label}</h2>
      <p class="muted">${kind.summary}</p>
      <p class="small">${say('pipe.pool', { pool: POOLS[kind.pool].label })} · ${say('pipe.filter', { filter: filterText(state, kind) })}</p>
      <p class="chips">${kind.privacy.regimes.map((regime) => statusPill({ label: regime, tone: 'info' }))}</p>
      <p class="small muted">${kind.privacy.note}</p>
    </div>
    <section class="card" aria-labelledby="funnel-h" data-funnel>
      <h2 id="funnel-h">${say('funnel.title')} <span class="count">${countText(state, pipeline.total)}</span></h2>
      <ul class="plain" aria-label="${say('funnel.rows')}">
        ${pipeline.stages.map((stage) => html`<li class="bar-row" data-stage="${stage.id}"><span>${stageName(state, stage)}</span>${bar(stage.count, peak)}<span class="num">${countText(state, stage.count)}</span></li>`)}
      </ul>
      <p data-funnel-reconcile>${say('funnel.reconcile', { total: countText(state, pipeline.total), matched: numberOf(state, first.matched), duplicates: first.excludedDuplicates })}</p>
      <p class="small muted">${say('funnel.notCumulative')}</p>
      <p class="small muted">${say('count.bandNote', { limit: numberOf(state, BAND_BELOW) })}</p>
      <p class="small muted">${say('funnel.trend')}</p>
      <h3>${say('funnel.stages')}</h3>
      <dl data-stage-definitions>${pipeline.stages.map((stage) => html`<div><dt>${stageName(state, stage)}</dt><dd>${hasMessage(`stage.${stage.id}.def`) ? say(`stage.${stage.id}.def`) : ''}</dd></div>`)}</dl>
    </section>
    ${kind.channels.map((channel) => channelCard(state, kind, channel, canStart))}
    <p class="small muted">${say('pipe.source')}</p>
  </section>`
}
