import { html, raw, statusPill } from '@highered/shared-ui'
import { campaignText, codeText } from './campaign-copy.js'
import { pausedNote } from '@highered/ui-kernel'
import { CHANNELS, POOLS } from '@highered/recruiting'
import { renderPackageComposer, renderPackageLibrary } from './package-view.js'
import { renderGovernanceReport } from './report-view.js'
import { renderApprovalLimits } from './limits-view.js'
import { renderPipelineScreen } from './pipeline-view.js'
import { renderRecruiterTargets } from './targets-view.js'
import { renderCohortsScreen } from './cohorts-view.js'
import { LIST_FILTERS } from './catalog.js'
import { STATUS_CHIP, audienceOf, campaignStatus } from './data.js'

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
  ${state.targetKinds.map((kind) => html`<button type="button" style="max-inline-size:100%;white-space:normal" class="btn ${kind.id === state.activeKindId ? 'btn--primary' : 'btn--quiet'}" data-action="select-target" data-id="${kind.id}" aria-pressed="${kind.id === state.activeKindId}">${kind.label}</button>`)}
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
    ${status === 'ready' && html`<button type="button" class="btn btn--primary" data-action="send-campaign" data-id="${campaign.id}">Send to ${campaign.audienceSize} contacts</button>`}
    ${status === 'awaiting-approval' && html`<p class="small muted">Waiting for the ${kind?.approverRole === 'talent-lead' ? 'talent acquisition lead' : 'enrollment manager'}. You cannot approve your own campaign.</p>`}
    ${status === 'declined' && html`<p class="small muted">The approver declined it. The reason is in the decision history.</p>`}
  </article>`
}

export const renderCampaigns = (state) => {
  const kind = activeKind(state)
  const draft = state.campaignDraft?.kindId === kind.id && kind.channels.includes(state.campaignDraft.channel) ? state.campaignDraft : null
  const channel = draft?.channel ?? kind.channels[0]
  const audience = audienceOf(kind, channel)
  return html`<section aria-labelledby="campaigns-h">
    <h2 id="campaigns-h">Campaigns</h2>
    ${pausedNote(state)}
    ${kindTabs(state)}
    <div class="split">
      <form class="card" data-form="campaign-create" data-id="${kind.id}">
        <h3>New ${kind.label} campaign</h3>
        ${draft && html`<p class="notice" data-campaign-draft="${draft.channel}">${campaignText(state, 'pipe.startedFrom', { kind: kind.label, channel: codeText(state, 'channel', draft.channel) })}</p>`}
        <p class="small muted">${audience.size} can be contacted by ${channel}. ${audience.approval.reason}</p>
        <div class="fields">
          <div class="field field--grow"><label for="cmp-name">Name</label><input id="cmp-name" name="name" maxlength="80" required /></div>
          <div class="field"><label for="cmp-channel">Channel</label><select id="cmp-channel" name="channel">${kind.channels.map((option) => html`<option value="${option}" ${option === channel ? raw('selected') : ''}>${option}</option>`)}</select></div>
          <div class="field field--grow"><label for="cmp-subject">Subject</label><input id="cmp-subject" name="subject" maxlength="200" required /></div>
          <div class="field field--grow"><label for="cmp-body">Message</label><textarea id="cmp-body" name="body" rows="5" maxlength="2100" required></textarea></div>
        </div>
        ${state.draftProblems.length > 0 && html`<div class="notice notice--warn" role="alert"><strong>Change this before it can go</strong>
          <ul class="plain">${state.draftProblems.map((problem) => html`<li>${problem.why}</li>`)}</ul></div>`}
        <p class="small muted">Includes: ${kind.notices.join(', ') || 'no required notices'}</p>
        <button type="submit" class="btn btn--primary">${audience.approval.required ? 'Send for approval' : 'Create campaign'}</button>
      </form>
      <div>
        ${state.campaigns.length === 0 ? html`<p class="muted">No campaigns yet.</p>` : state.campaigns.map((campaign) => campaignCard(state, campaign))}
      </div>
    </div>
  </section>
  ${renderPackageComposer(state)}
  ${renderPackageLibrary(state)}
  ${renderGovernanceReport(state)}`
}

export const renderTargets = (state) => (state.role === 'recruiter' ? renderRecruiterTargets(state) : renderApprovalLimits(state))

export const renderCohorts = (state) => renderCohortsScreen(state)
