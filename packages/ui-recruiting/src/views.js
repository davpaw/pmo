import { html, statusPill, button } from '@highered/shared-ui'
import { campaignText, codeText } from './campaign-copy.js'
import { pausedNote } from '@highered/ui-kernel'
import { CHANNELS, POOLS } from '@highered/recruiting'
import { audienceLine, renderFormWizard, wizardKey } from './recruiting-wizards.js'
import { renderPackageComposer, renderPackageLibrary } from './package-view.js'
import { renderGovernanceReport } from './report-view.js'
import { renderApprovalLimits } from './limits-view.js'
import { renderPipelineScreen } from './pipeline-view.js'
import { renderRecruiterTargets } from './targets-view.js'
import { renderCohortsScreen } from './cohorts-view.js'
import { LIST_FILTERS } from './catalog.js'
import { STATUS_CHIP, campaignStatus } from './data.js'

const list = (value) => (Array.isArray(value) ? value : String(value ?? '').split(',')).map((item) => String(item).trim()).filter(Boolean)
const lines = (text) => String(text ?? '').split('\n').map((item) => item.trim()).filter(Boolean)

/**
 * Reads a submitted form into the change the domain validates. The 'limit' scope
 * carries only the approval limit, so an approver cannot alter anything else.
 */
export const patchFromFields = (kind, fields, scope = 'settings') => {
  if (scope === 'limit') return { autoSendBelow: String(fields.autoSendBelow ?? '').trim() === '' ? Number.NaN : Number(fields.autoSendBelow) }
  const filter = {}
  for (const key of POOLS[kind.pool].filters) {
    if (LIST_FILTERS.includes(key)) {
      const items = list(fields[key])
      if (items.length > 0) filter[key] = items
    } else if (String(fields[key] ?? '').trim()) {
      filter[key] = String(fields[key]).trim()
    }
  }
  return {
    label: String(fields.label ?? '').trim(),
    summary: String(fields.summary ?? '').trim(),
    channels: CHANNELS.filter((channel) => fields[`channel-${channel}`]),
    filter,
    notices: lines(fields.notices),
  }
}

const activeKind = (state) => state.targetKinds.find((kind) => kind.id === state.activeKindId) ?? state.targetKinds[0]

const kindTabs = (state) => html`<nav class="row" aria-label="Target kind">
  ${state.targetKinds.map((kind) => button({ label: kind.label, kind: kind.id === state.activeKindId ? 'primary' : 'quiet', data: { action: 'select-target', id: kind.id }, attributes: { 'aria-pressed': String(kind.id === state.activeKindId) } }))}
</nav>`

export const renderPipeline = (state) => renderPipelineScreen(state)

const campaignCard = (state, campaign) => {
  const status = campaignStatus(state, campaign)
  const [label, tone] = STATUS_CHIP[status]
  const kind = state.targetKinds.find((item) => item.id === campaign.kindId)
  return html`<article class="card" data-campaign="${campaign.id}">
    <div class="row row--between"><h3>${campaign.name}</h3>${statusPill({ label: label, tone: tone })}</div>
    <p class="small muted">${campaign.kindLabel} · ${campaign.channel} · ${campaign.audienceSize} contacts${kind ? '' : ' · target kind removed'}</p>
    <p>${campaign.subject}</p>
    ${status === 'ready' && html`${button({ label: html`Send to ${campaign.audienceSize} contacts`, kind: 'primary', data: { action: 'send-campaign', id: campaign.id } })}`}
    ${status === 'awaiting-approval' && html`<p class="small muted">Waiting for the ${kind?.approverRole === 'talent-lead' ? 'talent acquisition lead' : 'enrollment manager'}. You cannot approve your own campaign.</p>`}
    ${status === 'declined' && html`<p class="small muted">The approver declined it. The reason is in the decision history.</p>`}
  </article>`
}

/** The Campaigns screen shows one pane at a time (step 8.2.40): Build (campaigns and packages), Library or Report. */
export const CAMPAIGN_PANES = ['build', 'library', 'report']
const PANES = CAMPAIGN_PANES

export const renderCampaigns = (state) => {
  const kind = activeKind(state)
  const draft = state.campaignDraft?.kindId === kind.id && kind.channels.includes(state.campaignDraft.channel) ? state.campaignDraft : null
  const key = wizardKey.campaign(kind.id)
  // The audience line and the Submit words follow the channel chosen so far, as the person moves through the wizard.
  const picked = state.wizards?.[key]?.answers?.channel
  const channel = kind.channels.includes(picked) ? picked : draft?.channel ?? kind.channels[0]
  const { audience, text } = audienceLine(state, kind, channel)
  const pane = PANES.includes(state.campaignPane) ? state.campaignPane : 'build'
  const panes = html`<nav class="row" aria-label="${campaignText(state, 'pane.label')}" data-campaign-panes>
    ${PANES.map((id) => button({ label: campaignText(state, `pane.${id}`), kind: id === pane ? 'primary' : 'quiet', data: { action: 'campaign-pane', pane: id }, attributes: { 'aria-pressed': String(id === pane) } }))}
  </nav>`
  if (pane === 'library') return html`<section aria-labelledby="campaigns-h"><h2 id="campaigns-h">${campaignText(state, 'camp.title')}</h2>${pausedNote(state)}${panes}</section>${renderPackageLibrary(state)}`
  if (pane === 'report') return html`<section aria-labelledby="campaigns-h"><h2 id="campaigns-h">${campaignText(state, 'camp.title')}</h2>${pausedNote(state)}${panes}</section>${renderGovernanceReport(state)}`
  return html`<section aria-labelledby="campaigns-h">
    <h2 id="campaigns-h">${campaignText(state, 'camp.title')}</h2>
    ${pausedNote(state)}
    ${panes}
    ${kindTabs(state)}
    <div class="split">
      <div class="stack" data-campaign-wizard data-id="${kind.id}">
        ${draft && html`<p class="notice" data-campaign-draft="${draft.channel}">${campaignText(state, 'pipe.startedFrom', { kind: kind.label, channel: codeText(state, 'channel', draft.channel) })}</p>`}
        <p class="small muted" data-campaign-audience>${text}</p>
        ${renderFormWizard(state, key, { heading: campaignText(state, 'wz.campaign.heading', { kind: kind.label }), submit: campaignText(state, audience.approval.required ? 'wz.campaign.submit.approval' : 'wz.campaign.submit.create'), reviewNote: html`<p class="ds-wizard__note" data-wizard-note>${campaignText(state, audience.approval.required ? 'wz.campaign.review.approval' : 'wz.campaign.review.create')}</p>` })}
        ${state.draftProblems.length > 0 && html`<div class="notice notice--warn" role="alert"><strong>${campaignText(state, 'wz.campaign.fix')}</strong>
          <ul class="plain">${state.draftProblems.map((problem) => html`<li>${problem.why}</li>`)}</ul></div>`}
        <p class="small muted">${kind.notices.length > 0 ? campaignText(state, 'wz.campaign.includes', { notices: kind.notices.join(', ') }) : campaignText(state, 'wz.campaign.includesNone')}</p>
      </div>
      <div>
        ${state.campaigns.length === 0 ? html`<p class="muted">No campaigns yet.</p>` : state.campaigns.map((campaign) => campaignCard(state, campaign))}
      </div>
    </div>
  </section>
  ${renderPackageComposer(state)}`
}

export const renderTargets = (state) => (state.role === 'recruiter' ? renderRecruiterTargets(state) : renderApprovalLimits(state))

export const renderCohorts = (state) => renderCohortsScreen(state)
