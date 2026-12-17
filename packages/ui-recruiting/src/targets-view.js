import { html, button } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { POOLS } from '@highered/recruiting'
import { CAMPAIGN_MESSAGES, campaignText, codeText, dateOf, numberOf } from './campaign-copy.js'
import { limitChangesOf } from './limits-view.js'
import { renderFormWizard, wizardKey } from './recruiting-wizards.js'

/**
 * The recruiter's Targets screen does three separate jobs, each under its own heading: change a kind's settings, add a kind,
 * and (by pointer) describe a cohort. A filter is chosen from the values the recruiting service holds, never typed as a comma
 * list, and "Check the audience" shows who the edited settings would reach, and who is left out for consent, before anything
 * is saved. The approver's limit stays the approver's (G-037). Words are in targets-copy.js (G-036).
 */
const activeKind = (state) => state.targetKinds.find((kind) => kind.id === state.activeKindId) ?? state.targetKinds[0]
const has = (id) => Object.hasOwn(CAMPAIGN_MESSAGES['en-US'], id)

const tabs = (state) => html`<nav class="row" aria-label="${campaignText(state, 'pipe.kinds')}">
  ${state.targetKinds.map((kind) => button({ label: kind.label, kind: kind.id === state.activeKindId ? 'primary' : 'quiet', data: { action: 'select-target', id: kind.id }, attributes: { 'aria-pressed': String(kind.id === state.activeKindId) } }))}
</nav>`

export const targetErrorText = (state, item, max = 0) => {
  const key = `target.error.${item.code}`
  return campaignText(state, has(key) ? key : 'target.error.OTHER', { max: numberOf(state, max) })
}

const impact = (state, kind, preview) => {
  const say = (id, values) => campaignText(state, id, values)
  return html`<section class="card" aria-labelledby="impact-h" data-target-impact>
    <h3 id="impact-h">${say('impact.title')}</h3>
    ${preview ? html`<p class="small muted">${say('impact.note')}</p>
      <div class="table-wrap" role="region" tabindex="0" aria-label="${say('impact.caption')}"><table class="data" style="min-inline-size:42rem">
        <caption class="sr-only">${say('impact.caption')}</caption>
        <thead><tr><th scope="col" style="text-align:start">${say('impact.channel')}</th><th scope="col" style="text-align:start">${say('impact.matched')}</th><th scope="col" style="text-align:start">${say('impact.duplicates')}</th><th scope="col" style="text-align:start">${say('impact.noConsent')}</th><th scope="col" style="text-align:start">${say('impact.after')}</th><th scope="col" style="text-align:start">${say('impact.before')}</th><th scope="col" style="text-align:start">${say('impact.approval')}</th></tr></thead>
        <tbody>${preview.rows.map((row) => html`<tr data-channel="${row.channel}"><th scope="row" style="text-align:start">${codeText(state, 'channel', row.channel)}</th><td style="text-align:start">${numberOf(state, row.matched)}</td><td style="text-align:start">${numberOf(state, row.excludedDuplicates)}</td><td style="text-align:start">${numberOf(state, row.excludedNoConsent)}</td><td style="text-align:start"><strong>${numberOf(state, row.size)}</strong></td><td style="text-align:start">${row.before === null ? say('impact.channelDropped') : numberOf(state, row.before)}</td><td style="text-align:start">${say(row.approvalRequired ? 'impact.needs' : 'impact.sends')}</td></tr>`)}</tbody>
      </table></div>` : html`<p class="muted">${say('impact.none')}</p>`}
  </section>`
}

const settingsForm = (state, kind) => {
  const say = (id, values) => campaignText(state, id, values)
  const last = limitChangesOf(state, kind.id)[0]
  return html`<section aria-labelledby="settings-h" data-kind-settings>
    <div class="stack" data-target-settings data-id="${kind.id}">
      <h2 id="settings-h">${say('settings.title', { kind: kind.label })}</h2>
      <p class="muted">${say('settings.help')}</p>
      ${renderFormWizard(state, wizardKey.target(kind.id), { heading: say('settings.title', { kind: kind.label }), submit: say('settings.save'), previewLabel: say('settings.check'), reviewNote: html`<p class="ds-wizard__note" data-wizard-note>${say('wz.target.review')}</p>` })}
      <p class="small muted">${kind.autoSendBelow === 0 ? say('settings.limitAlways') : say('settings.limitIs', { count: kind.autoSendBelow, max: numberOf(state, kind.limits.autoSendBelow) })}${last ? ` ${say('limits.change.line', { from: numberOf(state, last.from), to: numberOf(state, last.to), who: last.by, date: dateOf(state, last.at) })}` : ''}</p>
      ${!kind.preset && html`<div class="row">${button({ label: say('settings.remove'), kind: 'quiet', data: { action: 'remove-target', id: kind.id } })}</div>`}
    </div>
    ${impact(state, kind, state.targetPreview?.kindId === kind.id ? state.targetPreview : null)}
  </section>`
}

const addForm = (state) => {
  const say = (id, values) => campaignText(state, id, values)
  return html`<section aria-labelledby="add-h" data-add-kind><form class="card" data-form="target-add">
    <h2 id="add-h">${say('add.title')}</h2>
    <p class="muted">${say('add.intro')}</p>
    <div class="fields">
      <div class="field field--grow"><label for="add-label">${say('add.label')}</label><input id="add-label" name="label" maxlength="60" required /></div>
      <div class="field"><label for="add-pool">${say('add.pool')}</label><select id="add-pool" name="pool" aria-describedby="add-pool-help">${Object.keys(POOLS).map((id) => html`<option value="${id}">${say(`pool.${id}`)}</option>`)}</select></div>
    </div>
    <p class="small muted" id="add-pool-help">${say('add.poolHelp')}</p>
    ${button({ label: say('add.submit'), kind: 'primary', type: 'submit' })}
  </form></section>`
}

export const renderRecruiterTargets = (state) => {
  const say = (id, values) => campaignText(state, id, values), kind = activeKind(state)
  return html`<div data-targets>
    <h1 id="targets-h">${say('targets.title')}</h1>
    <p class="muted">${say('targets.intro')}</p>
    ${pausedNote(state)}
    ${tabs(state)}
    ${state.targetErrors.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${state.targetErrors.map((item) => html`<li>${targetErrorText(state, item, kind.limits.autoSendBelow)}</li>`)}</ul></div>`}
    ${settingsForm(state, kind)}
    ${addForm(state)}
    <section class="card" aria-labelledby="pointer-h" data-cohort-pointer><h2 id="pointer-h">${say('cohortPointer.title')}</h2><p>${say('cohortPointer.body')}</p>
      ${button({ label: say('cohortPointer.open'), data: { action: 'navigate', route: 'cohorts' } })}</section>
  </div>`
}
