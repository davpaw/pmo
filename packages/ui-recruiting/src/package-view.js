import { html, statusPill } from '@highered/shared-ui'
import { CAMPAIGN_CHANNELS, isRestricted, reconstructSend, requiredApproverOrgs, sendGate } from '@highered/recruiting'
import { CHANNEL_LABEL, MEDIA, ORG_LABEL, PACKAGE_PROBLEM_TEXT, SECTIONS } from './campaign-fixtures.js'

/**
 * The governed package composer (step 8.52.3). Text comes only from approved sections and media from approved assets;
 * there is no free text field. A refusal names the rule it broke. A frozen package shows what was frozen and why it cannot
 * be sent yet. Approval is routed in 8.52.4, so every package here reads "needs approval".
 */
const ownerOf = (id) => ORG_LABEL[id] ?? id
const problemLine = (problem) => `${PACKAGE_PROBLEM_TEXT[problem.code] ?? problem.code}${problem.id ? ` (${problem.id}${problem.channel ? `, ${CHANNEL_LABEL[problem.channel]}` : ''})` : ''}`
const nowOf = (state) => Date.parse(state.now ?? new Date().toISOString())

const gateLine = (problem) => ({
  APPROVAL_MISSING: `Needs approval from ${ownerOf(problem.orgId)}.`,
  APPROVAL_EXPIRED: `${ownerOf(problem.orgId)}'s approval has expired.`,
  APPROVAL_FOR_OTHER_CONTENT: `${ownerOf(problem.orgId)} approved a different version.`,
  PACKAGE_CHANGED: 'The content no longer matches what was frozen.',
  COHORT_SNAPSHOT_STALE: 'The cohort snapshot is too old to send.',
}[problem.code] ?? problem.code)

const packageCard = (state, pkg) => {
  const gate = sendGate(pkg, [], nowOf(state))
  const trace = reconstructSend(pkg, [])
  return html`<article class="card" data-package="${pkg.id}">
    <div class="row row--between"><h3>Package ${pkg.id}</h3>${statusPill({ label: 'Needs approval', tone: 'warn' })}</div>
    <p class="small muted">${pkg.channels.map((channel) => CHANNEL_LABEL[channel]).join(', ')} · cohort ${pkg.cohort.snapshotId} (${pkg.cohort.count} people) · ${isRestricted(pkg) ? 'restricted' : 'standard'} campaign</p>
    <dl class="small">
      <dt>Content fingerprint</dt><dd class="mono" data-package-hash>${pkg.contentHash}</dd>
      <dt>Sections</dt><dd>${pkg.sections.map((item) => `${SECTIONS[item.id]?.title ?? item.id} v${item.version}`).join(', ')}</dd>
      <dt>Media</dt><dd>${pkg.media.length ? pkg.media.map((item) => `${MEDIA[item.id]?.title ?? item.id} v${item.version} (${CHANNEL_LABEL[item.channel]})`).join(', ') : 'None'}</dd>
      <dt>Needs approval from</dt><dd>${requiredApproverOrgs(pkg).map(ownerOf).join(', ')}. The author cannot approve.</dd>
    </dl>
    ${pkg.channels.map((channel) => html`<details><summary>${CHANNEL_LABEL[channel]} version</summary><p data-variant="${channel}">${pkg.variants[channel].body}</p></details>`)}
    <p class="small muted" data-gate="${gate.ok ? 'open' : 'blocked'}">Cannot be sent yet: ${gate.problems.map(gateLine).join(' ')}</p>
    <p class="small muted" data-trace>Reconstructable from package version ${trace.version}, ${trace.sections.length} section versions, ${trace.media.length} media versions and cohort ${trace.cohort.snapshotId}.</p>
  </article>`
}

export const renderPackageComposer = (state) => html`<section aria-labelledby="package-h" data-package-composer>
  <h2 id="package-h">Governed package</h2>
  <p class="small muted">Build a message from approved sections and media for a published cohort. Nothing is typed in freely, and nothing is sent from here.</p>
  <div class="split">
    <form class="card" data-form="package-compose">
      <div class="fields">
        <div class="field field--grow"><label for="pkg-cohort">Published cohort</label>
          <select id="pkg-cohort" name="cohort" required>${state.publishedCohorts.length === 0 ? html`<option value="">No published cohort yet</option>` : html`<option value="">Choose a cohort</option>`}${state.publishedCohorts.map((cohort) => html`<option value="${cohort.id}">${cohort.name} (${cohort.id} v${cohort.version}, ${cohort.count} people)</option>`)}</select></div>
      </div>
      <fieldset class="field"><legend>Channels</legend>
        ${CAMPAIGN_CHANNELS.map((channel) => html`<label><input type="checkbox" name="channel" value="${channel}" /> ${CHANNEL_LABEL[channel]}</label>`)}
      </fieldset>
      <fieldset class="field"><legend>Sections, in order shown</legend>
        ${Object.values(SECTIONS).map((section) => html`<label><input type="checkbox" name="section" value="${section.id}" /> ${section.title} <span class="small muted">(${ownerOf(section.ownerOrg)}${section.status === 'approved' ? '' : ', not approved'})</span></label>`)}
      </fieldset>
      ${CAMPAIGN_CHANNELS.map((channel) => html`<fieldset class="field"><legend>${CHANNEL_LABEL[channel]} media</legend>
        ${Object.values(MEDIA).map((asset) => html`<label><input type="checkbox" name="media-${channel}" value="${asset.id}" /> ${asset.title} <span class="small muted">(${asset.kind}, ${ownerOf(asset.ownerOrg)})</span></label>`)}
      </fieldset>`)}
      ${state.packageProblems.length > 0 && html`<div class="notice notice--warn" role="alert" data-package-problems><strong>Change this before the package can be frozen</strong>
        <ul class="plain">${state.packageProblems.map((problem) => html`<li>${problemLine(problem)}</li>`)}</ul></div>`}
      <p class="small muted">Every package must include the opt-out notice.</p>
      <button type="submit" class="btn btn--primary">Freeze package</button>
    </form>
    <div>${state.packages.length === 0 ? html`<p class="muted">No packages yet.</p>` : state.packages.map((pkg) => packageCard(state, pkg))}</div>
  </div>
</section>`
