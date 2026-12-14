import { html, statusPill } from '@highered/shared-ui'
import { CAMPAIGN_CHANNELS, REPORT_STATES, campaignReport, reconstructionOf } from '@highered/recruiting'
import { ORG_LABEL } from './campaign-fixtures.js'
import { campaignText as T, codeText, dateOf, listOf, numberOf } from './campaign-copy.js'

// Steps 8.52.9 and 8.52.10: the governance report, the send replay and the export, on the Campaigns route. Display only:
// every number and finding comes from the report functions in @highered/recruiting, and every word is a catalogue message.

const STATE_TONE = { approved: 'ok', dispatched: 'info', rejected: 'bad', failed: 'bad', expired: 'warn', invalidated: 'warn' }
const nowOf = (state) => Date.parse(state.now ?? new Date().toISOString())
const ownerOf = (state, id) => (Object.hasOwn(ORG_LABEL, id) ? codeText(state, 'org', id) : id)
const channelOf = (state, id) => codeText(state, 'channel', id)
const stateLabel = (state, key) => codeText(state, 'state', key)

export const factsOf = (state) => ({ packages: state.packages, decisions: state.packageDecisions, deliveries: state.deliveries, now: nowOf(state) })

export const renderGovernanceReport = (state) => {
  const filter = state.reportFilter ?? {}
  const report = campaignReport(factsOf(state), filter)
  const replayPkg = state.reportReplay ? state.packages.find((pkg) => pkg.id === state.reportReplay) : null
  const replay = replayPkg ? reconstructionOf(replayPkg, state.packageDecisions, state.deliveries, nowOf(state)) : null
  const select = (name, text, options) => html`<div class="field" style="min-inline-size:0"><label for="rep-${name}">${text}</label><select id="rep-${name}" name="${name}" style="inline-size:100%;min-inline-size:0"><option value="">${T(state, 'clone.any')}</option>${options.map(([value, label]) => html`<option value="${value}" ${filter[name] === value ? 'selected' : ''}>${label}</option>`)}</select></div>`
  const totals = report.totals
  const exported = state.reportExport
  return html`<section aria-labelledby="report-h" data-governance-report>
    <h2 id="report-h">${T(state, 'rep.title')}</h2>
    <p class="small muted">${T(state, 'rep.intro')}</p>
    <form class="card" data-form="report-filter">
      <div class="fields">
        ${select('channel', T(state, 'clone.channel'), CAMPAIGN_CHANNELS.map((channel) => [channel, channelOf(state, channel)]))}
        ${select('ownerOrg', T(state, 'clone.owner'), Object.keys(ORG_LABEL).map((id) => [id, ownerOf(state, id)]))}
        ${select('peopleType', T(state, 'clone.reach'), [...new Set(state.packages.flatMap((pkg) => pkg.peopleTypes))].map((type) => [type, type]))}
        ${select('approval', T(state, 'rep.approval'), ['draft', 'in-review', 'approved', 'rejected', 'expired', 'invalidated'].map((key) => [key, stateLabel(state, key)]))}
        ${select('execution', T(state, 'rep.outcome'), [['not-run', T(state, 'rep.notRun')], ['dispatched', stateLabel(state, 'dispatched')], ['failed', stateLabel(state, 'failed')]])}
      </div>
      <button type="submit" class="btn">${T(state, 'rep.filter')}</button>
    </form>
    <dl class="small" data-report-totals>
      <dt>${T(state, 'rep.packages')}</dt><dd data-total="packages">${numberOf(state, totals.packages)}</dd>
      ${REPORT_STATES.filter((key) => totals.byState[key]).map((key) => html`<dt>${stateLabel(state, key)}</dt><dd data-total-state="${key}">${numberOf(state, totals.byState[key])}</dd>`)}
    </dl>
    ${report.rows.length === 0 ? html`<p class="muted" data-report-empty>${T(state, 'rep.empty')}</p>` : html`<div class="table-wrap" style="overflow-x:auto;inline-size:0;min-inline-size:100%"><table class="table" data-report-table>
      <caption class="sr-only">${T(state, 'rep.caption')}</caption>
      <thead><tr><th scope="col">${T(state, 'rep.colPackage')}</th><th scope="col">${T(state, 'rep.colState')}</th><th scope="col">${T(state, 'rep.colChannels')}</th><th scope="col">${T(state, 'rep.colOwner')}</th><th scope="col">${T(state, 'rep.colApprovers')}</th><th scope="col">${T(state, 'rep.colSnapshot')}</th><th scope="col"><span class="sr-only">${T(state, 'rep.colReplay')}</span></th></tr></thead>
      <tbody>${report.rows.map((row) => html`<tr data-report-row="${row.packageId}" data-state="${row.state}">
        <th scope="row">${row.packageId} v${row.version}</th>
        <td>${statusPill({ label: stateLabel(state, row.state), tone: STATE_TONE[row.state] ?? 'neutral' })}</td>
        <td>${listOf(state, row.channels.map((channel) => channelOf(state, channel)))}</td>
        <td>${ownerOf(state, row.orgId)}</td>
        <td>${row.approvers.length ? listOf(state, row.approvers) : T(state, 'rep.noOne')}</td>
        <td>${row.cohortSnapshotId}</td>
        <td><button type="button" class="btn btn--link" data-action="report-replay" data-id="${row.packageId}">${T(state, 'rep.replayButton')}</button></td>
      </tr>`)}</tbody>
    </table></div>`}
    ${replay && html`<article class="card" style="overflow-wrap:anywhere;min-inline-size:0" data-replay="${replay.packageId}" data-consistent="${replay.consistent ? 'yes' : 'no'}">
      <h3 style="overflow-wrap:anywhere">${T(state, 'rep.replayTitle', { id: replay.packageId, version: replay.version })}</h3>
      ${replay.consistent ? html`<p data-replay-ok>${T(state, 'rep.agree')}</p>` : html`<div class="notice notice--warn" role="alert" data-replay-findings><strong>${T(state, 'rep.disagree')}</strong><ul class="plain">${replay.findings.map((finding) => html`<li>${finding.channel ? T(state, 'finding.withChannel', { text: codeText(state, 'finding', finding.code), channel: channelOf(state, finding.channel) }) : codeText(state, 'finding', finding.code)}</li>`)}</ul></div>`}
      <p class="small">${T(state, 'rep.facts', { state: stateLabel(state, replay.state), frozen: dateOf(state, replay.frozenAt), hash: replay.contentHash.slice(0, 12), snapshot: replay.cohort.snapshotId, count: replay.cohort.count })}</p>
      <h4>${T(state, 'rep.contentUsed')}</h4>
      <ul class="plain">${replay.sections.map((item) => html`<li data-replay-section="${item.id}">${T(state, 'rep.sectionLine', { id: item.id, version: item.version })}</li>`)}${replay.media.map((item) => html`<li data-replay-media="${item.id}">${T(state, 'rep.mediaLine', { id: item.id, version: item.version })}</li>`)}</ul>
      <h4>${T(state, 'rep.decisions')}</h4>
      ${replay.decisions.length === 0 ? html`<p class="muted">${T(state, 'rep.noDecisions')}</p>` : html`<ul class="plain">${replay.decisions.map((item) => html`<li data-replay-decision>${T(state, 'rep.decisionLine', { org: ownerOf(state, item.orgId), decision: codeText(state, 'decision', item.decision), reviewer: item.reviewer, at: dateOf(state, item.at), earlier: item.onCurrentContent ? '' : T(state, 'rep.earlier'), rationale: item.rationale })}</li>`)}</ul>`}
      <h4>${T(state, 'rep.deliveries')}</h4>
      ${replay.deliveries.length === 0 ? html`<p class="muted">${T(state, 'rep.noDeliveries')}</p>` : html`<ul class="plain">${replay.deliveries.map((item) => html`<li data-replay-delivery="${item.channel}">${T(state, 'rep.deliveryLine', { channel: channelOf(state, item.channel), status: codeText(state, 'delivery', item.status), reason: item.reason ? ` ${codeText(state, 'reason', item.reason)}` : '', at: dateOf(state, item.at) })}</li>`)}</ul>`}
    </article>`}
    <div class="row" data-report-export>
      <button type="button" class="btn" data-action="report-export" data-format="csv">${T(state, 'rep.exportCsv')}</button>
      <button type="button" class="btn" data-action="report-export" data-format="json">${T(state, 'rep.exportJson')}</button>
    </div>
    ${exported && html`<div class="field" data-export-result="${exported.format}"><label for="rep-export">${T(state, report.rows.length === exported.rows ? 'rep.exportLabelMatch' : 'rep.exportLabelOld', { format: exported.format.toUpperCase() })}</label><textarea id="rep-export" readonly rows="8">${exported.text}</textarea>
      <a class="btn btn--link" download="campaign-governance.${exported.format}" href="data:${exported.format === 'csv' ? 'text/csv' : 'application/json'};charset=utf-8,${encodeURIComponent(exported.text)}">${T(state, 'rep.download')}</a></div>`}
  </section>`
}
