import { html, statusPill } from '@highered/shared-ui'
import { CAMPAIGN_CHANNELS, REPORT_STATES, campaignReport, reconstructionOf } from '@highered/recruiting'
import { CHANNEL_LABEL, ORG_LABEL } from './campaign-fixtures.js'

// Step 8.52.9: the governance report, the send replay and the export, on the Campaigns route. Display only: every number
// and finding comes from the report functions in @highered/recruiting.

export const STATE_LABEL = Object.freeze({
  draft: 'Draft', 'in-review': 'In review', approved: 'Approved', rejected: 'Rejected', expired: 'Approval expired',
  invalidated: 'Changed since approval', dispatched: 'Run through the channels', failed: 'Failed',
})
const STATE_TONE = { approved: 'ok', dispatched: 'info', rejected: 'bad', failed: 'bad', expired: 'warn', invalidated: 'warn' }
export const FINDING_TEXT = Object.freeze({
  PACKAGE_CHANGED: 'The package content no longer matches its fingerprint.',
  DELIVERY_CONTENT_MISMATCH: 'A delivery names different content than this version.',
  DELIVERY_SNAPSHOT_MISMATCH: 'A delivery names a different cohort snapshot.',
  DELIVERY_CHANNEL_NOT_IN_PACKAGE: 'A delivery was made on a channel this package does not use.',
  DELIVERY_APPROVAL_NOT_RECORDED: 'A delivery relied on an approval that is not in the decision record.',
  GATE_FAILED_AT_SEND: 'The approval was not valid at the time of the delivery.',
})
const nowOf = (state) => Date.parse(state.now ?? new Date().toISOString())
const ownerOf = (id) => ORG_LABEL[id] ?? id
const label = (map, key) => map[key] ?? key

export const factsOf = (state) => ({ packages: state.packages, decisions: state.packageDecisions, deliveries: state.deliveries, now: nowOf(state) })

export const renderGovernanceReport = (state) => {
  const filter = state.reportFilter ?? {}
  const report = campaignReport(factsOf(state), filter)
  const replayPkg = state.reportReplay ? state.packages.find((pkg) => pkg.id === state.reportReplay) : null
  const replay = replayPkg ? reconstructionOf(replayPkg, state.packageDecisions, state.deliveries, nowOf(state)) : null
  const select = (name, text, options) => html`<div class="field"><label for="rep-${name}">${text}</label><select id="rep-${name}" name="${name}"><option value="">Any</option>${options.map(([value, name2]) => html`<option value="${value}" ${filter[name] === value ? 'selected' : ''}>${name2}</option>`)}</select></div>`
  const totals = report.totals
  const exported = state.reportExport
  return html`<section aria-labelledby="report-h" data-governance-report>
    <h2 id="report-h">Campaign governance report</h2>
    <p class="small muted">Every package version, with what was approved, by whom, and what was done with it. Nothing is hidden by its state.</p>
    <form class="card" data-form="report-filter">
      <div class="fields">
        ${select('channel', 'Channel', CAMPAIGN_CHANNELS.map((channel) => [channel, CHANNEL_LABEL[channel]]))}
        ${select('ownerOrg', 'Owned by', Object.keys(ORG_LABEL).map((id) => [id, ORG_LABEL[id]]))}
        ${select('peopleType', 'Who it reaches', [...new Set(state.packages.flatMap((pkg) => pkg.peopleTypes))].map((type) => [type, type]))}
        ${select('approval', 'Approval', ['draft', 'in-review', 'approved', 'rejected', 'expired', 'invalidated'].map((key) => [key, STATE_LABEL[key]]))}
        ${select('execution', 'Outcome', [['not-run', 'Not run'], ['dispatched', 'Run through the channels'], ['failed', 'Failed']])}
      </div>
      <button type="submit" class="btn">Filter the report</button>
    </form>
    <dl class="small" data-report-totals>
      <dt>Packages</dt><dd data-total="packages">${totals.packages}</dd>
      ${REPORT_STATES.filter((key) => totals.byState[key]).map((key) => html`<dt>${STATE_LABEL[key]}</dt><dd data-total-state="${key}">${totals.byState[key]}</dd>`)}
    </dl>
    ${report.rows.length === 0 ? html`<p class="muted" data-report-empty>No package matches these filters.</p>` : html`<table class="table" data-report-table>
      <caption class="sr-only">Campaign packages by state</caption>
      <thead><tr><th scope="col">Package</th><th scope="col">State</th><th scope="col">Channels</th><th scope="col">Owned by</th><th scope="col">Approved by</th><th scope="col">Cohort snapshot</th><th scope="col"><span class="sr-only">Replay</span></th></tr></thead>
      <tbody>${report.rows.map((row) => html`<tr data-report-row="${row.packageId}" data-state="${row.state}">
        <th scope="row">${row.packageId} v${row.version}</th>
        <td>${statusPill({ label: label(STATE_LABEL, row.state), tone: STATE_TONE[row.state] ?? 'neutral' })}</td>
        <td>${row.channels.map((channel) => CHANNEL_LABEL[channel]).join(', ')}</td>
        <td>${ownerOf(row.orgId)}</td>
        <td>${row.approvers.join(', ') || 'No one yet'}</td>
        <td>${row.cohortSnapshotId}</td>
        <td><button type="button" class="btn btn--link" data-action="report-replay" data-id="${row.packageId}">Replay this send</button></td>
      </tr>`)}</tbody>
    </table>`}
    ${replay && html`<article class="card" data-replay="${replay.packageId}" data-consistent="${replay.consistent ? 'yes' : 'no'}">
      <h3>Replay: ${replay.packageId} v${replay.version}</h3>
      ${replay.consistent ? html`<p data-replay-ok>The records agree with each other.</p>` : html`<div class="notice notice--warn" role="alert" data-replay-findings><strong>The records disagree</strong><ul class="plain">${replay.findings.map((finding) => html`<li>${FINDING_TEXT[finding.code] ?? finding.code}${finding.channel ? ` (${CHANNEL_LABEL[finding.channel] ?? finding.channel})` : ''}</li>`)}</ul></div>`}
      <p class="small">State: ${label(STATE_LABEL, replay.state)} · Frozen ${replay.frozenAt} · Fingerprint <code>${replay.contentHash.slice(0, 12)}</code> · Cohort snapshot ${replay.cohort.snapshotId} (${replay.cohort.count} people)</p>
      <h4>Content used</h4>
      <ul class="plain">${replay.sections.map((item) => html`<li data-replay-section="${item.id}">Section ${item.id}, version ${item.version}</li>`)}${replay.media.map((item) => html`<li data-replay-media="${item.id}">Media ${item.id}, version ${item.version}</li>`)}</ul>
      <h4>Decisions</h4>
      ${replay.decisions.length === 0 ? html`<p class="muted">No decisions yet.</p>` : html`<ul class="plain">${replay.decisions.map((item) => html`<li data-replay-decision>${ownerOf(item.orgId)}: ${item.decision === 'approve' ? 'approved' : 'rejected'} by ${item.reviewer} at ${item.at}${item.onCurrentContent ? '' : ' (an earlier version of the content)'}. ${item.rationale}</li>`)}</ul>`}
      <h4>Deliveries</h4>
      ${replay.deliveries.length === 0 ? html`<p class="muted">Nothing was run.</p>` : html`<ul class="plain">${replay.deliveries.map((item) => html`<li data-replay-delivery="${item.channel}">${CHANNEL_LABEL[item.channel] ?? item.channel}: ${item.status}${item.reason ? ` (${item.reason})` : ''} at ${item.at}</li>`)}</ul>`}
    </article>`}
    <div class="row" data-report-export>
      <button type="button" class="btn" data-action="report-export" data-format="csv">Export CSV</button>
      <button type="button" class="btn" data-action="report-export" data-format="json">Export JSON</button>
    </div>
    ${exported && html`<div class="field" data-export-result="${exported.format}"><label for="rep-export">Export (${exported.format.toUpperCase()}, ${report.rows.length === exported.rows ? 'matches the table above' : 'made from an earlier filter'})</label><textarea id="rep-export" readonly rows="8">${exported.text}</textarea>
      <a class="btn btn--link" download="campaign-governance.${exported.format}" href="data:${exported.format === 'csv' ? 'text/csv' : 'application/json'};charset=utf-8,${encodeURIComponent(exported.text)}">Download the file</a></div>`}
  </section>`
}
