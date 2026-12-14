import { html, statusPill } from '@highered/shared-ui'
import { CAMPAIGN_CHANNELS, approvalState, auditTrail, deliveryTrail, isRestricted, lineageOf, preflightPackage, reconstructSend, routeApproval, searchLibrary, sendGate } from '@highered/recruiting'
import { APPROVER_ORGS, CHANNEL_LABEL, MEDIA, ORG_LABEL, PACKAGE_PROBLEM_TEXT, REGISTRY, ROUTE_REASON_TEXT, SECTIONS } from './campaign-fixtures.js'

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
  APPROVAL_REJECTED: `${ownerOf(problem.orgId)} declined it.`,
  APPROVAL_EXPIRED: `${ownerOf(problem.orgId)}'s approval has expired.`,
  APPROVAL_FOR_OTHER_CONTENT: `${ownerOf(problem.orgId)} approved a different version.`,
  PACKAGE_CHANGED: 'The content no longer matches what was frozen.',
  COHORT_SNAPSHOT_STALE: 'The cohort snapshot is too old to send.',
}[problem.code] ?? problem.code)

const preflightBlock = (pkg) => {
  const result = preflightPackage(pkg, REGISTRY)
  const problems = Object.values(result.byChannel).flat()
  return html`<p class="small ${result.ok ? 'muted' : ''}" data-preflight="${result.ok ? 'ok' : 'failed'}">${result.ok ? 'Channel checks pass.' : html`Channel checks fail: ${problems.map(preflightLine).join(' ')}`}</p>`
}

const deliveryBlock = (state, pkg, gate) => {
  const mine = state.deliveries.filter((item) => item.packageId === pkg.id && item.contentHash === pkg.contentHash)
  if (mine.length === 0) return gate.ok ? html`<button type="button" class="btn btn--primary" data-action="package-dispatch" data-id="${pkg.id}">Run through the channels (simulated)</button>` : ''
  return html`<ul class="plain small" data-deliveries>${deliveryTrail(mine).map((item) => html`<li data-delivery="${item.channel}" data-status="${item.status}"><strong>${CHANNEL_LABEL[item.channel]}</strong>: ${DELIVERY_TEXT[item.status]}${item.reason ? ` ${DELIVERY_REASON[item.reason] ?? item.reason}` : ''} <span class="muted">(version ${item.version}, cohort ${item.cohortSnapshotId}, approved by ${item.approvers.join(', ')})</span></li>`)}</ul>`
}

const STATE_CHIP = Object.freeze({
  draft: ['Not submitted', 'neutral'], 'in-review': ['In review', 'warn'], approved: ['Approved', 'ok'],
  rejected: ['Declined', 'danger'], expired: ['Approval expired', 'danger'], invalidated: ['Changed, needs review again', 'warn'],
})
const REVIEW_PROBLEM_TEXT = Object.freeze({
  SEPARATION_OF_DUTIES: 'You wrote this package, so someone else must decide it.',
  RATIONALE_REQUIRED: 'Write a reason. It is kept with your decision.',
  ALREADY_APPROVED: 'This organization has already approved it.',
  PACKAGE_CHANGED: 'The package no longer matches what was frozen.',
  APPROVER_ORG_NOT_REQUIRED: 'That organization does not review this package.',
  DECISION_INVALID: 'Choose approve or decline.',
})
/** Submitted and undecided is in review; the domain's `draft` means nobody has decided, which is not the same as not submitted. */
const stateOf = (state, pkg) => {
  if (!state.submittedPackages.includes(pkg.id)) return 'draft'
  const found = approvalState(pkg, state.packageDecisions, nowOf(state))
  return found === 'draft' ? 'in-review' : found
}

const trailList = (pkg, decisions) => {
  const trail = auditTrail(pkg, decisions)
  return trail.length === 0 ? '' : html`<ol class="plain small" data-audit-trail>${trail.map((item) => html`<li>${item.reviewer} (${ownerOf(item.orgId)}) ${item.decision === 'approve' ? 'approved' : 'declined'} version ${item.version}${item.onCurrentContent ? '' : ' (replaced since)'}: ${item.rationale}</li>`)}</ol>`
}

const DELIVERY_TEXT = Object.freeze({
  simulated: 'Run in simulation. Nothing was sent.', 'dry-run': 'Checked only. Not published.', sent: 'Sent.', refused: 'Not run.', failed: 'Failed.',
})
const DELIVERY_REASON = Object.freeze({
  LIVE_PUBLISH_UNAVAILABLE: 'Publishing to Instagram is not switched on yet.', PREFLIGHT_FAILED: 'It did not pass the channel checks.',
  NO_ADAPTER: 'No sender is set up for this channel.', ADAPTER_ERROR: 'The sender reported an error. It can be tried again.', ADAPTER_RESULT_INVALID: 'The sender gave an answer that could not be used.',
})
const preflightLine = (problem) => `${CHANNEL_LABEL[problem.channel]}: ${PACKAGE_PROBLEM_TEXT[problem.code] ?? problem.code}${problem.id ? ` (${problem.id})` : ''}`

const packageCard = (state, pkg) => {
  const current = stateOf(state, pkg)
  const gate = sendGate(pkg, state.packageDecisions, nowOf(state))
  const route = routeApproval(pkg)
  const trace = reconstructSend(pkg, state.packageDecisions)
  const [label, tone] = STATE_CHIP[current]
  return html`<article class="card" data-package="${pkg.id}" data-approval="${current}">
    <div class="row row--between"><h3>Package ${pkg.id} v${pkg.version}</h3>${statusPill({ label, tone })}</div>
    <p class="small muted">${pkg.channels.map((channel) => CHANNEL_LABEL[channel]).join(', ')} · cohort ${pkg.cohort.snapshotId} (${pkg.cohort.count} people) · ${isRestricted(pkg) ? 'restricted' : 'standard'} campaign</p>
    <dl class="small">
      <dt>Content fingerprint</dt><dd class="mono" data-package-hash>${pkg.contentHash}</dd>
      <dt>Sections</dt><dd>${pkg.sections.map((item) => `${SECTIONS[item.id]?.title ?? item.id} v${item.version}`).join(', ')}</dd>
      <dt>Media</dt><dd>${pkg.media.length ? pkg.media.map((item) => `${MEDIA[item.id]?.title ?? item.id} v${item.version} (${CHANNEL_LABEL[item.channel]})`).join(', ') : 'None'}</dd>
      <dt>Needs approval from</dt><dd data-route>${route.orgs.map(ownerOf).join(', ')}. ${route.independentReview ? `Someone other than the author must decide. ${route.reasons.map((reason) => ROUTE_REASON_TEXT[reason]).join(' ')}` : 'The author may decide this one.'}</dd>
    </dl>
    ${pkg.channels.map((channel) => html`<details><summary>${CHANNEL_LABEL[channel]} version</summary><p data-variant="${channel}">${pkg.variants[channel].body}</p></details>`)}
    ${current === 'draft' && html`<button type="button" class="btn btn--primary" data-action="package-submit" data-id="${pkg.id}">Send for review</button>`}
    ${preflightBlock(pkg)}
    ${deliveryBlock(state, pkg, gate)}
    ${lineageBlock(state, pkg)}
    ${trailList(pkg, state.packageDecisions)}
    <p class="small muted" data-gate="${gate.ok ? 'open' : 'blocked'}">${gate.ok ? 'Approved.' : `Cannot be sent yet: ${gate.problems.map(gateLine).join(' ')}`}</p>
    <p class="small muted" data-trace>Reconstructable from package version ${trace.version}, ${trace.sections.length} section versions, ${trace.media.length} media versions and cohort ${trace.cohort.snapshotId}.</p>
  </article>`
}

/** The approver's side: each submitted package that needs this role's organizations, with a reason box and two buttons. */
export const renderPackageReview = (state) => {
  const orgs = APPROVER_ORGS[state.role] ?? []
  const waiting = state.packages.filter((pkg) => state.submittedPackages.includes(pkg.id) && routeApproval(pkg).orgs.some((orgId) => orgs.includes(orgId)))
  return html`<section aria-labelledby="package-review-h" data-package-review>
    <h2 id="package-review-h">Campaign packages to review</h2>
    ${state.reviewProblem && html`<div class="notice notice--warn" role="alert" data-review-problem>${REVIEW_PROBLEM_TEXT[state.reviewProblem.code] ?? state.reviewProblem.code}</div>`}
    ${waiting.length === 0 ? html`<p class="muted">Nothing waiting for you.</p>` : waiting.map((pkg) => {
      const route = routeApproval(pkg)
      const current = stateOf(state, pkg)
      return html`<article class="card" data-review="${pkg.id}" data-approval="${current}">
        <div class="row row--between"><h3>Package ${pkg.id} v${pkg.version}</h3>${statusPill({ label: STATE_CHIP[current][0], tone: STATE_CHIP[current][1] })}</div>
        <p class="small muted">${pkg.channels.map((channel) => CHANNEL_LABEL[channel]).join(', ')} · by ${pkg.author} · cohort ${pkg.cohort.snapshotId} (${pkg.cohort.count} people) · risk ${route.risk}</p>
        <p class="small">${pkg.sections.map((item) => SECTIONS[item.id]?.title ?? item.id).join(', ')}</p>
        ${pkg.channels.map((channel) => html`<details><summary>${CHANNEL_LABEL[channel]} version</summary><p>${pkg.variants[channel].body}</p></details>`)}
        ${trailList(pkg, state.packageDecisions)}
        ${route.orgs.filter((orgId) => orgs.includes(orgId)).map((orgId) => html`<form class="stack" data-form="package-decide" data-id="${pkg.id}" data-org="${orgId}">
          <div class="field"><label for="why-${pkg.id}-${orgId}">Your reason for ${ownerOf(orgId)}</label><input id="why-${pkg.id}-${orgId}" name="rationale" maxlength="300" required /></div>
          <div class="row"><button type="submit" class="btn btn--primary" name="decision" value="approve">Approve</button><button type="submit" class="btn" name="decision" value="reject">Decline</button></div>
        </form>`)}
      </article>`
    })}
  </section>`
}

const CLONE_PROBLEM_TEXT = Object.freeze({
  CLONE_SOURCE_NOT_REUSABLE: 'Only an approved or sent package can be reused.',
  CLONE_FREEFORM_TEXT_NOT_ALLOWED: 'Text cannot be typed into a clone. Change the sections instead.',
  CLONE_FIELD_NOT_EDITABLE: 'That part of a package cannot be changed in a clone.',
  CLONE_NEEDS_NEW_ID: 'A clone needs its own name.',
})
const FIELD_LABEL = Object.freeze({ channels: 'channels', sections: 'sections', media: 'media', cohort: 'cohort', peopleTypes: 'people types' })

const diffLine = (diff) => (diff.identical ? 'Nothing changed from the source.' : diff.governed.map((field) => {
  const { added, removed, changed } = diff.fields[field]
  return `${FIELD_LABEL[field]}: ${[added.length && `added ${added.join(', ')}`, removed.length && `removed ${removed.join(', ')}`, changed.length && `changed ${changed.join(', ')}`].filter(Boolean).join('; ')}`
}).join('. ') + '.')

const lineageBlock = (state, pkg) => {
  if (!pkg.lineage) return ''
  const chain = lineageOf(pkg, state.packages, state.deliveries)
  const diff = state.cloneDiffs[pkg.id]
  return html`<div class="small" data-lineage>
    <p class="muted">Cloned from ${pkg.lineage.sourceId} v${pkg.lineage.sourceVersion}. It needs its own review; the source's approval does not carry over.</p>
    ${diff && html`<p data-diff>${diffLine(diff)}</p>`}
    <ol class="plain" aria-label="Lineage">${chain.map((item) => html`<li data-lineage-step="${item.id}">${item.missing ? `${item.id} v${item.version} (no longer in the library)` : `${item.id} v${item.version} by ${item.author}${item.sent ? `, run through ${item.deliveries.map((entry) => entry.channel).join(', ')}` : ', not run'}`}</li>`)}</ol>
  </div>`
}

export const renderPackageLibrary = (state) => {
  const filter = state.libraryFilter ?? {}
  const entries = searchLibrary(state.packages, { decisions: state.packageDecisions, deliveries: state.deliveries }, filter, nowOf(state))
  const select = (name, label, options) => html`<div class="field"><label for="lib-${name}">${label}</label><select id="lib-${name}" name="${name}"><option value="">Any</option>${options.map(([value, text]) => html`<option value="${value}" ${filter[name] === value ? 'selected' : ''}>${text}</option>`)}</select></div>`
  return html`<section aria-labelledby="library-h" data-package-library>
    <h2 id="library-h">Package library</h2>
    <p class="small muted">Approved or sent packages you can start from. A copy always needs its own review.</p>
    <form class="card" data-form="library-filter">
      <div class="fields">
        ${select('channel', 'Channel', CAMPAIGN_CHANNELS.map((channel) => [channel, CHANNEL_LABEL[channel]]))}
        ${select('ownerOrg', 'Owned by', Object.keys(ORG_LABEL).map((id) => [id, ORG_LABEL[id]]))}
        ${select('peopleType', 'Who it reaches', [...new Set(state.packages.flatMap((pkg) => pkg.peopleTypes))].map((type) => [type, type]))}
        ${select('state', 'State', [['approved', 'Approved'], ['sent', 'Run through the channels']])}
        <div class="field field--grow"><label for="lib-query">Name contains</label><input id="lib-query" name="query" maxlength="40" value="${filter.query ?? ''}" /></div>
      </div>
      <button type="submit" class="btn">Filter</button>
    </form>
    ${state.cloneProblems.length > 0 && html`<div class="notice notice--warn" role="alert" data-clone-problems><strong>The copy was not made</strong>
      <ul class="plain">${state.cloneProblems.map((problem) => html`<li>${CLONE_PROBLEM_TEXT[problem.code] ?? PACKAGE_PROBLEM_TEXT[problem.code] ?? problem.code}${problem.field ? ` (${problem.field})` : ''}${problem.id ? ` (${problem.id})` : ''}</li>`)}</ul></div>`}
    ${entries.length === 0 ? html`<p class="muted" data-library-empty>Nothing to reuse yet.</p>` : entries.map((entry) => {
      const source = state.packages.find((pkg) => pkg.id === entry.id)
      return html`<article class="card" data-library-entry="${entry.id}" data-library-state="${entry.state}">
        <div class="row row--between"><h3>${entry.id} v${entry.version}</h3>${statusPill({ label: entry.state === 'sent' ? 'Run through the channels' : 'Approved', tone: entry.state === 'sent' ? 'info' : 'ok' })}</div>
        <p class="small muted">${entry.channels.map((channel) => CHANNEL_LABEL[channel]).join(', ')} · ${ownerOf(entry.orgId)} · ${entry.peopleTypes.join(', ')} · cohort ${entry.cohortSnapshotId}</p>
        <form class="stack" data-form="package-clone" data-id="${entry.id}">
          <div class="field"><label for="clone-cohort-${entry.id}">Cohort</label><select id="clone-cohort-${entry.id}" name="cohort"><option value="">Same as the source</option>${state.publishedCohorts.map((cohort) => html`<option value="${cohort.id}">${cohort.name} (${cohort.id} v${cohort.version})</option>`)}</select></div>
          <fieldset class="field"><legend>Channels</legend>${CAMPAIGN_CHANNELS.map((channel) => html`<label><input type="checkbox" name="channel" value="${channel}" ${source.channels.includes(channel) ? 'checked' : ''} /> ${CHANNEL_LABEL[channel]}</label>`)}</fieldset>
          <fieldset class="field"><legend>Sections</legend>${Object.values(SECTIONS).map((section) => html`<label><input type="checkbox" name="section" value="${section.id}" ${source.sections.some((item) => item.id === section.id) ? 'checked' : ''} /> ${section.title}</label>`)}</fieldset>
          <button type="submit" class="btn btn--primary">Make a copy to change</button>
        </form>
      </article>`
    })}
  </section>`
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
