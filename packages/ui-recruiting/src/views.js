import { html, lookupInput, statusPill } from '@highered/shared-ui'
import { bar, pausedNote } from '@highered/ui-kernel'
import { CHANNELS, POOLS } from '@highered/recruiting'
import { renderPackageComposer, renderPackageLibrary } from './package-view.js'
import { renderGovernanceReport } from './report-view.js'
import { renderApprovalLimits } from './limits-view.js'
import { STATUS_CHIP, audienceOf, campaignStatus, cohortBuilder, pipelineOf } from './data.js'

const list = (text) => String(text ?? '').split(',').map((item) => item.trim()).filter(Boolean)
const lines = (text) => String(text ?? '').split('\n').map((item) => item.trim()).filter(Boolean)
const commas = (value) => (Array.isArray(value) ? value.join(', ') : value ?? '')

const FILTER_LABELS = Object.freeze({
  territory: 'Territory', excludeTerritory: 'Leave out territories (comma list)', majorAny: 'Majors containing (comma list)', source: 'Source',
  track: 'Track (staff or faculty)', roleFamily: 'Role family',
})
const LIST_FILTERS = Object.freeze(['excludeTerritory', 'majorAny'])
const COHORT_FIELDS = Object.freeze(['id', 'territory', 'source', 'intendedMajor', 'stage'])
const uniqueSorted = (items) => [...new Set(items.map((item) => String(item ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))
const channelLabel = (channel) => (channel === 'sms' ? 'SMS' : channel === 'email' ? 'Email' : channel)
const lookupCatalog = () => {
  const service = cohortBuilder()
  const prospects = Array.isArray(service?.tables?.prospects) ? service.tables.prospects : []
  const candidates = Array.isArray(service?.tables?.candidates) ? service.tables.candidates : []
  return {
    territory: uniqueSorted(prospects.map((row) => row.territory)),
    excludeTerritory: uniqueSorted(prospects.map((row) => row.territory)),
    majorAny: uniqueSorted(prospects.map((row) => row.intendedMajor)),
    source: uniqueSorted([...prospects.map((row) => row.source), ...candidates.map((row) => row.source)]),
    track: uniqueSorted(candidates.map((row) => row.track)),
    roleFamily: uniqueSorted(candidates.map((row) => row.roleFamily)),
    fields: COHORT_FIELDS,
  }
}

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

const filterSummary = (kind) => {
  const entries = Object.entries(kind.filter)
  return entries.length === 0 ? 'Everyone in the pool' : entries.map(([key, value]) => `${FILTER_LABELS[key]?.replace(/ \(.*\)/, '') ?? key}: ${commas(value)}`).join(' · ')
}

const approvalChip = (approval) => (approval.required ? statusPill({ label: 'Approval needed', tone: 'warn' }) : statusPill({ label: 'Recruiter may send', tone: 'ok' }))

export const renderPipeline = (state) => {
  const kind = activeKind(state)
  const pipeline = pipelineOf(kind)
  const peak = Math.max(1, ...pipeline.stages.map((stage) => stage.count))
  return html`<section aria-labelledby="pipeline-h">
    <h2 id="pipeline-h">Pipeline</h2>
    ${kindTabs(state)}
    <div class="card">
      <h3>${kind.label}</h3>
      <p class="muted">${kind.summary}</p>
      <p class="small">${POOLS[kind.pool].label} · ${filterSummary(kind)}</p>
      <p class="chips">${kind.privacy.regimes.map((regime) => statusPill({ label: regime, tone: 'info' }))}</p>
      <p class="small muted">${kind.privacy.note}</p>
    </div>
    <div class="card">
      <h3>Funnel <span class="count">${pipeline.total}</span></h3>
      <ul class="plain">
        ${pipeline.stages.map((stage) => html`<li class="bar-row"><span>${stage.label}</span>${bar(stage.count, peak)}<span class="num">${stage.count}</span></li>`)}
      </ul>
      <p class="small muted">Duplicate records are not counted.</p>
    </div>
    ${kind.channels.map((channel) => {
      const audience = audienceOf(kind, channel)
      return html`<div class="card">
        <h3>Audience by ${channel}</h3>
        <dl class="impact">
          <div><dt>Match the filter</dt><dd>${audience.matched}</dd></div>
          <div><dt>Duplicates left out</dt><dd>${audience.excludedDuplicates}</dd></div>
          <div><dt>Have not agreed to ${channel}</dt><dd>${audience.excludedNoConsent}</dd></div>
          <div><dt>Can be contacted</dt><dd>${audience.size}</dd></div>
        </dl>
        <p>${approvalChip(audience.approval)} <span class="small muted">${audience.approval.reason}</span></p>
      </div>`
    })}
  </section>`
}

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
  const audience = audienceOf(kind, kind.channels[0])
  return html`<section aria-labelledby="campaigns-h">
    <h2 id="campaigns-h">Campaigns</h2>
    ${pausedNote(state)}
    ${kindTabs(state)}
    <div class="split">
      <form class="card" data-form="campaign-create" data-id="${kind.id}">
        <h3>New ${kind.label} campaign</h3>
        <p class="small muted">${audience.size} can be contacted by ${kind.channels[0]}. ${audience.approval.reason}</p>
        <div class="fields">
          <div class="field field--grow"><label for="cmp-name">Name</label><input id="cmp-name" name="name" maxlength="80" required /></div>
          <div class="field"><label for="cmp-channel">Channel</label><select id="cmp-channel" name="channel">${kind.channels.map((channel) => html`<option value="${channel}">${channel}</option>`)}</select></div>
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

const settingsForm = (kind) => {
  const pool = POOLS[kind.pool]
  const catalog = lookupCatalog()
  return html`<form class="card" data-form="target-configure" data-id="${kind.id}" data-scope="settings">
    <h3>${kind.label} settings</h3>
    <div class="fields">
      <div class="field field--grow"><label for="t-label">Label</label><input id="t-label" name="label" value="${kind.label}" maxlength="60" required /></div>
      <div class="field field--grow"><label for="t-summary">Summary</label><input id="t-summary" name="summary" value="${kind.summary}" /></div>
    </div>
    <div class="fields">
      ${pool.filters.map((key) => html`<div class="field field--grow"><label for="t-${key}">${FILTER_LABELS[key]}</label>${lookupInput({ id: `t-${key}`, name: key, value: commas(kind.filter[key]), options: catalog[key] || [] })}</div>`)}
    </div>
    <div class="fields">
      <fieldset class="field"><legend>Channels</legend>
        ${kind.limits.channels.map((channel) => html`<label><input type="checkbox" name="channel-${channel}" ${kind.channels.includes(channel) ? 'checked' : ''} /> ${channelLabel(channel)}</label>`)}
      </fieldset>
      <div class="field field--grow"><label for="t-notices">Required notices (one per line)</label><textarea id="t-notices" name="notices" rows="3">${kind.notices.join('\n')}</textarea></div>
    </div>
    <p class="small muted">Approval limit: ${kind.autoSendBelow === 0 ? 'every campaign needs approval' : `approval from ${kind.autoSendBelow} people`}. Only the approver changes it, and never above ${kind.limits.autoSendBelow}.</p>
    <div class="row">
      <button type="submit" class="btn btn--primary">Save settings</button>
      ${!kind.preset && html`<button type="button" class="btn btn--quiet" data-action="remove-target" data-id="${kind.id}">Remove this kind</button>`}
    </div>
  </form>`
}

const limitForm = (kind) => html`<form class="card" data-form="target-configure" data-id="${kind.id}" data-scope="limit">
  <h3>${kind.label} approval limit</h3>
  <p class="small muted">${kind.summary}</p>
  <div class="fields">
    <div class="field"><label for="t-limit">Send without approval below</label>
      <input id="t-limit" name="autoSendBelow" type="number" min="0" max="${kind.limits.autoSendBelow}" step="1" value="${kind.autoSendBelow}" ${kind.limits.autoSendBelow === 0 ? 'disabled' : ''} /></div>
  </div>
  <p class="small muted">${kind.limits.autoSendBelow === 0 ? 'This kind always needs approval.' : `0 means every campaign needs you. The most allowed is ${kind.limits.autoSendBelow}.`}</p>
  ${kind.limits.autoSendBelow > 0 && html`<button type="submit" class="btn btn--primary">Save limit</button>`}
</form>`

const readOnlyCard = (kind) => html`<div class="card">
  <h3>${kind.label}</h3>
  <p class="small muted">${filterSummary(kind)} · ${kind.channels.join(', ')} · ${kind.autoSendBelow === 0 ? 'always approved first' : `approval from ${kind.autoSendBelow}`}</p>
  <p class="small muted">Decided by the ${kind.approverRole === 'talent-lead' ? 'talent acquisition lead' : 'enrollment manager'}.</p>
</div>`

const addForm = () => html`<form class="card" data-form="target-add">
  <h3>Add a target kind</h3>
  <p class="small muted">New kinds start strict: every campaign needs approval until the approver sets a limit.</p>
  <div class="fields">
    <div class="field field--grow"><label for="add-label">Label</label><input id="add-label" name="label" maxlength="60" required /></div>
    <div class="field"><label for="add-pool">Who it reaches</label><select id="add-pool" name="pool">${Object.entries(POOLS).map(([id, pool]) => html`<option value="${id}">${pool.label}</option>`)}</select></div>
  </div>
  <button type="submit" class="btn btn--primary">Add</button>
</form>`

export const renderTargets = (state) => {
  const kind = activeKind(state)
  const recruiter = state.role === 'recruiter'
  if (!recruiter) return renderApprovalLimits(state)
  const mine = kind.approverRole === state.role
  return html`<section aria-labelledby="targets-h">
    <h2 id="targets-h">Targets</h2>
    ${pausedNote(state)}
    ${kindTabs(state)}
    ${state.targetErrors.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${state.targetErrors.map((item) => html`<li>${item.message}</li>`)}</ul></div>`}
    ${recruiter ? settingsForm(kind) : mine ? limitForm(kind) : readOnlyCard(kind)}
    ${recruiter && addForm()}
  </section>`
}

const cohortSampleTable = (preview) => {
  const rows = Array.isArray(preview?.sample) ? preview.sample : []
  if (!rows.length) return html`<p class="small muted">No sample rows to show.</p>`
  const cols = Object.keys(rows[0])
  return html`<table>
    <thead><tr>${cols.map((col) => html`<th scope="col">${col}</th>`)}</tr></thead>
    <tbody>${rows.map((row) => html`<tr>${cols.map((col) => html`<td>${String(row[col] ?? '')}</td>`)}</tr>`)}</tbody>
  </table>`
}

const cohortMap = (preview) => {
  const targets = preview?.map?.targets || []
  const coverage = preview?.map?.coverage
  if (!coverage) return ''
  return html`<div class="card">
    <h3>Map projection</h3>
    <p class="small muted">${coverage.mapped} mapped of ${coverage.total}. Missing coordinates: ${coverage.missing}.</p>
    <p class="small muted">${coverage.note}</p>
    ${targets.length > 0 ? html`<svg viewBox="0 0 100 60" width="100%" height="220" role="img" aria-label="Projected cohort targets">
      <rect x="0" y="0" width="100" height="60" fill="none" stroke="currentColor" opacity="0.25"></rect>
      ${targets.map((target) => html`<circle cx="${target.projection.x}" cy="${(target.projection.y / 100) * 60}" r="1.7"></circle>`) }
    </svg>` : html`<p class="small muted">No mappable coordinates were available for this preview.</p>`}
  </div>`
}

export const renderCohorts = (state) => {
  const preview = state.cohortPreview
  const published = state.publishedCohorts || []
  const catalog = lookupCatalog()
  return html`<section aria-labelledby="cohorts-h">
    <h2 id="cohorts-h">Cohort builder</h2>
    ${pausedNote(state)}
    <form class="card" data-form="cohort-preview">
      <h3>Describe a target cohort</h3>
      <p class="small muted">Choose a domain and describe the subset in plain language. The request is translated into a governed filter before publish.</p>
      <div class="fields">
        <div class="field"><label for="cohort-domain">Domain</label>
          <select id="cohort-domain" name="domain">
            <option value="recruiting">Recruiting</option>
            <option value="reports">Reports</option>
          </select>
        </div>
        <div class="field field--grow"><label for="cohort-fields">Selected fields (comma list)</label>${lookupInput({ id: 'cohort-fields', name: 'fields', value: 'id, territory, source, intendedMajor, stage', options: catalog.fields, aiPrompt: 'Suggest selected fields for a recruiting cohort preview.' })}</div>
        <div class="field field--grow"><label for="cohort-prompt">Prompt</label><textarea id="cohort-prompt" name="prompt" rows="4" required minlength="8" maxlength="600"></textarea></div>
      </div>
      <button type="submit" class="btn btn--primary">Preview cohort</button>
    </form>

    ${preview ? html`<section class="card" role="status">
      <h3>Preview</h3>
      <p class="small muted">Domain: ${preview.domain} · Count: ${preview.count} · Freshness: ${preview.freshness?.asOf || 'unknown'}</p>
      <p class="small">Filter: ${JSON.stringify(preview.filter)}</p>
      <ul class="plain">${(preview.notices || []).map((line) => html`<li>${line}</li>`)}</ul>
      ${cohortSampleTable(preview)}
      <form data-form="cohort-publish" class="row">
        <label for="cohort-name" class="field field--grow"><span>Cohort name</span><input id="cohort-name" name="name" maxlength="80" required /></label>
        <button type="submit" class="btn btn--primary">Publish cohort</button>
      </form>
    </section>` : ''}

    ${preview ? cohortMap(preview) : ''}

    <div class="card">
      <h3>Published cohorts</h3>
      ${published.length === 0 ? html`<p class="small muted">No cohort definitions published yet.</p>` : html`<ul class="plain">${published.map((cohort) => html`<li><strong>${cohort.name}</strong> · ${cohort.id} v${cohort.version} · ${cohort.domain} · ${cohort.count} rows</li>`)}</ul>`}
    </div>
  </section>`
}
