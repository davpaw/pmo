import { button, html, raw } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { RECRUITING_FIELDS, REPORT_FIELDS } from './catalog.js'
import { renderCohortsConnected } from './connected-cohorts-view.js'
import { CAMPAIGN_MESSAGES, campaignText, dateOf, listOf, numberOf } from './campaign-copy.js'

/**
 * The Cohorts screen: describe a group in words, see the filter in plain language and how many rows it reaches, review it,
 * and only then publish it for campaign packages. Publishing sends nothing and approves nothing: every package that uses a
 * cohort still goes to its approvers (G-037). Words are in targets-copy.js (G-036); the sample rows and names are records.
 */
const has = (id) => Object.hasOwn(CAMPAIGN_MESSAGES['en-US'], id)
const label = (state, key, group) => (has(`${group}.${key}`) ? campaignText(state, `${group}.${key}`) : key)

/** The filter a cohort request produced, as a short list of plain statements. Empty means no restriction. */
export const filterLines = (state, filter = {}) => Object.entries(filter).map(([key, value]) => campaignText(state, 'filter.line', { label: label(state, key, 'filter'), value: Array.isArray(value) ? listOf(state, value) : String(value) }))

const sampleTable = (state, preview) => {
  const rows = Array.isArray(preview.sample) ? preview.sample : []
  if (!rows.length) return html`<p class="small muted">${campaignText(state, 'preview.noSample')}</p>`
  const cols = Object.keys(rows[0])
  return html`<div class="table-wrap" role="region" tabindex="0" aria-label="${campaignText(state, 'preview.sample')}"><table class="data" style="min-inline-size:36rem">
    <caption class="sr-only">${campaignText(state, 'preview.sample')}</caption>
    <thead><tr>${cols.map((col) => html`<th scope="col" style="text-align:start">${label(state, col, 'field')}</th>`)}</tr></thead>
    <tbody>${rows.map((row) => html`<tr>${cols.map((col) => html`<td style="text-align:start">${String(row[col] ?? '')}</td>`)}</tr>`)}</tbody>
  </table></div>`
}

const mapCard = (state, preview) => {
  const coverage = preview?.map?.coverage, targets = preview?.map?.targets ?? []
  if (!coverage) return ''
  const say = (id, values) => campaignText(state, id, values)
  return html`<section class="card" aria-labelledby="map-h"><h3 id="map-h">${say('map.title')}</h3>
    <p class="small muted">${say('map.coverage', { mapped: numberOf(state, coverage.mapped), total: numberOf(state, coverage.total), missing: numberOf(state, coverage.missing) })}</p>
    <p class="small muted">${preview.domain === 'reports' ? say('map.noteReports') : coverage.missing ? say('map.noteMissing', { missing: coverage.missing }) : coverage.total ? say('map.noteAll') : ''}</p>
    ${targets.length > 0 ? html`<svg viewBox="0 0 100 60" width="100%" height="220" role="img" aria-label="${say('map.label')}"><rect x="0" y="0" width="100" height="60" fill="none" stroke="currentColor" opacity="0.25"></rect>${targets.map((target) => html`<circle cx="${target.projection.x}" cy="${(target.projection.y / 100) * 60}" r="1.7"></circle>`)}</svg>` : html`<p class="small muted">${say('map.none')}</p>`}
  </section>`
}

const fieldBoxes = (state, ids, chosen) => ids.map((id) => html`<label style="display:flex;gap:0.5rem"><input type="checkbox" name="field" value="${id}" ${chosen.includes(id) ? raw('checked') : ''} /> <span>${label(state, id, 'field')}</span></label>`)

const previewCard = (state, preview) => {
  const say = (id, values) => campaignText(state, id, values)
  const lines = filterLines(state, preview.filter)
  const asOf = preview.freshness?.asOf ? dateOf(state, preview.freshness.asOf) : say('preview.asOfUnknown')
  return html`<section class="card" role="status" aria-labelledby="preview-h" data-cohort-preview>
    <h2 id="preview-h">${say('preview.title')}</h2>
    <p class="small muted">${say('preview.words', { prompt: preview.prompt })}</p>
    <h3>${say('preview.filterTitle')}</h3>
    ${lines.length ? html`<ul class="plain" data-cohort-filter>${lines.map((line) => html`<li>${line}</li>`)}</ul>` : html`<p data-cohort-filter>${say('preview.filterNone')}</p>`}
    <p><strong>${say('preview.count', { count: preview.count, source: say(`cohorts.domain.${preview.domain}`), asOf })}</strong></p>
    <p class="small muted">${say('preview.exclusions')}</p>
    <p class="small muted">${say('preview.masked')} ${preview.domain === 'reports' ? say('preview.reportsNote') : ''}</p>
    <h3>${say('preview.sample')}</h3>
    ${sampleTable(state, preview)}
  </section>
  ${mapCard(state, preview)}
  <section class="card" aria-labelledby="publish-h" data-cohort-publish><h2 id="publish-h">${say('publish.title')}</h2>
    <p>${say('publish.route')}</p>
    <form data-form="cohort-publish">
      <label style="display:flex;gap:0.5rem;align-items:flex-start"><input type="checkbox" name="confirm" required /> <span>${say('publish.confirm')}</span></label>
      <div class="fields"><div class="field field--grow"><label for="cohort-name">${say('publish.name')}</label><input id="cohort-name" name="name" maxlength="80" required /></div></div>
      ${state.cohortProblem === 'COHORT_CONFIRM_REQUIRED' && html`<p class="notice notice--warn" role="alert">${say('publish.confirmRequired')}</p>`}
      <button type="submit" class="btn btn--primary">${say('publish.submit')}</button>
    </form>
  </section>`
}

export const renderCohortsScreen = (state) => {
  // A connected session (it holds server reads) draws the platform's counts, never the demonstration's local cohort service.
  if (state.resources) return renderCohortsConnected(state)
  const say = (id, values) => campaignText(state, id, values)
  const preview = state.cohortPreview, published = state.publishedCohorts ?? []
  const problem = state.cohortProblem && state.cohortProblem !== 'COHORT_CONFIRM_REQUIRED' ? (has(`cohorts.error.${state.cohortProblem}`) ? say(`cohorts.error.${state.cohortProblem}`) : say('cohorts.error.OTHER')) : ''
  const chosen = preview?.selectedFields ?? RECRUITING_FIELDS
  return html`<div data-cohorts>
    <h1 id="cohorts-h">${say('cohorts.title')}</h1>
    <p class="muted">${say('cohorts.intro')}</p>
    ${pausedNote(state)}
    <form class="card" data-form="cohort-preview" aria-labelledby="describe-h">
      <h2 id="describe-h">${say('cohorts.describe')}</h2>
      <p class="muted">${say('cohorts.help')}</p>
      ${problem && html`<p class="notice notice--warn" role="alert" data-cohort-problem>${problem}</p>`}
      <div class="fields">
        <div class="field"><label for="cohort-domain">${say('cohorts.domain')}</label>
          <select id="cohort-domain" name="domain"><option value="recruiting" ${preview?.domain !== 'reports' ? raw('selected') : ''}>${say('cohorts.domain.recruiting')}</option><option value="reports" ${preview?.domain === 'reports' ? raw('selected') : ''}>${say('cohorts.domain.reports')}</option></select></div>
        <div class="field field--grow"><label for="cohort-prompt">${say('cohorts.prompt')}</label><textarea id="cohort-prompt" name="prompt" rows="4" required minlength="8" maxlength="600" aria-describedby="cohort-prompt-help"></textarea>
          <p class="small muted" id="cohort-prompt-help">${say('cohorts.promptHelp')}</p></div>
      </div>
      <fieldset class="field"><legend>${say('cohorts.fields')}</legend>
        <p class="small muted">${say('cohorts.fieldsRecruiting')}</p>${fieldBoxes(state, RECRUITING_FIELDS, chosen)}
        <p class="small muted">${say('cohorts.fieldsReports')}</p>${fieldBoxes(state, REPORT_FIELDS, chosen)}
        ${button({ label: say('cohorts.suggest'), data: { action: 'ask-preset', text: say('cohorts.suggestPrompt') } })}
      </fieldset>
      <button type="submit" class="btn btn--primary">${say('cohorts.preview')}</button>
    </form>
    ${preview ? previewCard(state, preview) : ''}
    <section class="card" aria-labelledby="published-h" data-published-cohorts>
      <h2 id="published-h">${say('published.title')}</h2>
      ${published.length === 0 ? html`<p class="muted">${say('published.none')}</p>` : html`<ul class="plain">${published.map((cohort) => html`<li>${say('published.line', { name: cohort.name, id: cohort.id, version: cohort.version, source: say(`cohorts.domain.${cohort.domain}`), count: cohort.count })}</li>`)}</ul>`}
    </section>
  </div>`
}
