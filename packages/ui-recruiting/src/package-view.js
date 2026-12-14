import { html, statusPill } from '@highered/shared-ui'
import { CAMPAIGN_CHANNELS, approvalState, auditTrail, deliveryTrail, isRestricted, lineageOf, preflightPackage, reconstructSend, routeApproval, searchLibrary, sendGate } from '@highered/recruiting'
import { APPROVER_ORGS, MEDIA, ORG_LABEL, REGISTRY, SECTIONS } from './campaign-fixtures.js'
import { campaignText as T, codeText, dateOf, listOf, numberOf } from './campaign-copy.js'

/**
 * The governed package views (steps 8.52.3 to 8.52.6). Text comes only from approved sections and media from approved
 * assets; there is no free text field. A refusal names the rule it broke. Every word on screen is a catalogue message
 * (campaign-copy.js, G-036); library content such as a section's own text is data and is shown as it is.
 */
const nowOf = (state) => Date.parse(state.now ?? new Date().toISOString())
const ownerOf = (state, id) => (Object.hasOwn(ORG_LABEL, id) ? codeText(state, 'org', id) : id)
const channelOf = (state, id) => codeText(state, 'channel', id)
const channelsOf = (state, ids) => listOf(state, ids.map((id) => channelOf(state, id)))
const sectionTitle = (state, id) => (SECTIONS[id] ? codeText(state, 'section', id) : id)
const mediaTitle = (state, id) => (MEDIA[id] ? codeText(state, 'media', id) : id)

export const problemLine = (state, problem) => {
  const text = codeText(state, 'problem', problem.code)
  if (!problem.id) return text
  return problem.channel ? T(state, 'problem.withChannel', { text, id: problem.id, channel: channelOf(state, problem.channel) }) : T(state, 'problem.withId', { text, id: problem.id })
}
const preflightLine = (state, problem) => {
  const text = codeText(state, 'problem', problem.code)
  return problem.id ? T(state, 'problem.preflightId', { channel: channelOf(state, problem.channel), text, id: problem.id }) : T(state, 'problem.preflight', { channel: channelOf(state, problem.channel), text })
}
const gateLine = (state, problem) => codeText(state, 'gate', problem.code, { org: ownerOf(state, problem.orgId ?? '') })

const preflightBlock = (state, pkg) => {
  const result = preflightPackage(pkg, REGISTRY)
  const problems = Object.values(result.byChannel).flat()
  return html`<p class="small ${result.ok ? 'muted' : ''}" data-preflight="${result.ok ? 'ok' : 'failed'}">${result.ok ? T(state, 'card.preflightOk') : T(state, 'card.preflightFailed', { problems: problems.map((problem) => preflightLine(state, problem)).join(' ') })}</p>`
}

const deliveryBlock = (state, pkg, gate) => {
  const mine = state.deliveries.filter((item) => item.packageId === pkg.id && item.contentHash === pkg.contentHash)
  if (mine.length === 0) return gate.ok ? html`<button type="button" class="btn btn--primary" data-action="package-dispatch" data-id="${pkg.id}">${T(state, 'card.run')}</button>` : ''
  return html`<ul class="plain small" data-deliveries>${deliveryTrail(mine).map((item) => html`<li data-delivery="${item.channel}" data-status="${item.status}"><strong>${channelOf(state, item.channel)}</strong>: ${codeText(state, 'delivery', item.status)}${item.reason ? ` ${codeText(state, 'reason', item.reason)}` : ''} <span class="muted">${T(state, 'card.deliveryMeta', { version: item.version, snapshot: item.cohortSnapshotId, approvers: listOf(state, item.approvers) })}</span></li>`)}</ul>`
}

const STATE_TONE = Object.freeze({ draft: 'neutral', 'in-review': 'warn', approved: 'ok', rejected: 'danger', expired: 'danger', invalidated: 'warn' })
const stateLabel = (state, key) => (key === 'draft' ? T(state, 'state.notSubmitted') : codeText(state, 'state', key))

/** Submitted and undecided is in review; the domain's `draft` means nobody has decided, which is not the same as not submitted. */
const stateOf = (state, pkg) => {
  if (!state.submittedPackages.includes(pkg.id)) return 'draft'
  const found = approvalState(pkg, state.packageDecisions, nowOf(state))
  return found === 'draft' ? 'in-review' : found
}

const trailList = (state, pkg, decisions) => {
  const trail = auditTrail(pkg, decisions)
  return trail.length === 0 ? '' : html`<ol class="plain small" data-audit-trail>${trail.map((item) => html`<li>${T(state, 'trail.line', { reviewer: item.reviewer, org: ownerOf(state, item.orgId), decision: codeText(state, 'decision', item.decision), version: item.version, replaced: item.onCurrentContent ? '' : T(state, 'trail.replaced'), rationale: item.rationale })}</li>`)}</ol>`
}

const packageCard = (state, pkg) => {
  const current = stateOf(state, pkg)
  const gate = sendGate(pkg, state.packageDecisions, nowOf(state))
  const route = routeApproval(pkg)
  const trace = reconstructSend(pkg, state.packageDecisions)
  const orgs = listOf(state, route.orgs.map((id) => ownerOf(state, id)))
  return html`<article class="card" data-package="${pkg.id}" data-approval="${current}">
    <div class="row row--between"><h3>${T(state, 'card.title', { id: pkg.id, version: pkg.version })}</h3>${statusPill({ label: stateLabel(state, current), tone: STATE_TONE[current] })}</div>
    <p class="small muted">${T(state, 'card.summary', { channels: channelsOf(state, pkg.channels), snapshot: pkg.cohort.snapshotId, count: pkg.cohort.count, restricted: T(state, isRestricted(pkg) ? 'card.restricted' : 'card.standard') })}</p>
    <dl class="small">
      <dt>${T(state, 'card.fingerprint')}</dt><dd class="mono" style="overflow-wrap:anywhere" data-package-hash>${pkg.contentHash}</dd>
      <dt>${T(state, 'card.sections')}</dt><dd>${pkg.sections.map((item) => T(state, 'card.sectionItem', { title: sectionTitle(state, item.id), version: item.version })).join(', ')}</dd>
      <dt>${T(state, 'card.media')}</dt><dd>${pkg.media.length ? pkg.media.map((item) => T(state, 'card.mediaItem', { title: mediaTitle(state, item.id), version: item.version, channel: channelOf(state, item.channel) })).join(', ') : T(state, 'card.mediaNone')}</dd>
      <dt>${T(state, 'card.needsFrom')}</dt><dd data-route>${route.independentReview ? T(state, 'card.routeIndependent', { orgs, reasons: route.reasons.map((reason) => codeText(state, 'route', reason)).join(' ') }) : T(state, 'card.routeAuthor', { orgs })}</dd>
    </dl>
    ${pkg.channels.map((channel) => html`<details><summary>${T(state, 'card.variant', { channel: channelOf(state, channel) })}</summary><p data-variant="${channel}">${pkg.variants[channel].body}</p></details>`)}
    ${current === 'draft' && html`<button type="button" class="btn btn--primary" data-action="package-submit" data-id="${pkg.id}">${T(state, 'card.submit')}</button>`}
    ${preflightBlock(state, pkg)}
    ${deliveryBlock(state, pkg, gate)}
    ${lineageBlock(state, pkg)}
    ${trailList(state, pkg, state.packageDecisions)}
    <p class="small muted" data-gate="${gate.ok ? 'open' : 'blocked'}">${gate.ok ? T(state, 'card.gateOpen') : T(state, 'card.gateBlocked', { problems: gate.problems.map((problem) => gateLine(state, problem)).join(' ') })}</p>
    <p class="small muted" data-trace>${T(state, 'card.trace', { version: trace.version, sections: trace.sections.length, media: trace.media.length, snapshot: trace.cohort.snapshotId })}</p>
  </article>`
}

/** The approver's side: each submitted package that needs this role's organizations, with a reason box and two buttons. */
export const renderPackageReview = (state) => {
  const orgs = APPROVER_ORGS[state.role] ?? []
  const waiting = state.packages.filter((pkg) => state.submittedPackages.includes(pkg.id) && routeApproval(pkg).orgs.some((orgId) => orgs.includes(orgId)))
  return html`<section aria-labelledby="package-review-h" data-package-review>
    <h2 id="package-review-h">${T(state, 'review.title')}</h2>
    ${state.reviewProblem && html`<div class="notice notice--warn" role="alert" data-review-problem>${codeText(state, 'review', state.reviewProblem.code)}</div>`}
    ${waiting.length === 0 ? html`<p class="muted">${T(state, 'review.empty')}</p>` : waiting.map((pkg) => {
      const route = routeApproval(pkg)
      const current = stateOf(state, pkg)
      return html`<article class="card" data-review="${pkg.id}" data-approval="${current}">
        <div class="row row--between"><h3>${T(state, 'card.title', { id: pkg.id, version: pkg.version })}</h3>${statusPill({ label: stateLabel(state, current), tone: STATE_TONE[current] })}</div>
        <p class="small muted">${T(state, 'review.summary', { channels: channelsOf(state, pkg.channels), author: pkg.author, snapshot: pkg.cohort.snapshotId, count: pkg.cohort.count, risk: route.risk })}</p>
        <p class="small">${listOf(state, pkg.sections.map((item) => sectionTitle(state, item.id)))}</p>
        ${pkg.channels.map((channel) => html`<details><summary>${T(state, 'card.variant', { channel: channelOf(state, channel) })}</summary><p>${pkg.variants[channel].body}</p></details>`)}
        ${trailList(state, pkg, state.packageDecisions)}
        ${route.orgs.filter((orgId) => orgs.includes(orgId)).map((orgId) => html`<form class="stack" data-form="package-decide" data-id="${pkg.id}" data-org="${orgId}">
          <div class="field"><label for="why-${pkg.id}-${orgId}">${T(state, 'review.reason', { org: ownerOf(state, orgId) })}</label><input id="why-${pkg.id}-${orgId}" name="rationale" maxlength="300" required /></div>
          <div class="row"><button type="submit" class="btn btn--primary" name="decision" value="approve">${T(state, 'review.approve')}</button><button type="submit" class="btn" name="decision" value="reject">${T(state, 'review.decline')}</button></div>
        </form>`)}
      </article>`
    })}
  </section>`
}

const itemLabel = (state, field, id) => (field === 'channels' ? channelOf(state, id) : field === 'sections' ? sectionTitle(state, id) : field === 'media' ? mediaTitle(state, id) : id)
const diffLine = (state, diff) => {
  if (diff.identical) return T(state, 'clone.identical')
  return diff.governed.map((field) => {
    const { added, removed, changed } = diff.fields[field]
    const parts = [added.length && T(state, 'clone.added', { items: listOf(state, added.map((id) => itemLabel(state, field, id))) }), removed.length && T(state, 'clone.removed', { items: listOf(state, removed.map((id) => itemLabel(state, field, id))) }), changed.length && T(state, 'clone.changed', { items: listOf(state, changed.map((id) => itemLabel(state, field, id))) })].filter(Boolean).join('; ')
    return T(state, 'clone.diffField', { field: codeText(state, 'field', field), parts })
  }).join('. ') + '.'
}

const lineageBlock = (state, pkg) => {
  if (!pkg.lineage) return ''
  const chain = lineageOf(pkg, state.packages, state.deliveries)
  const diff = state.cloneDiffs[pkg.id]
  const step = (item) => (item.missing ? T(state, 'clone.missing', { id: item.id, version: item.version })
    : item.sent ? T(state, 'clone.stepRun', { id: item.id, version: item.version, author: item.author, channels: listOf(state, item.deliveries.map((entry) => channelOf(state, entry.channel))) })
      : T(state, 'clone.stepNotRun', { id: item.id, version: item.version, author: item.author }))
  return html`<div class="small" data-lineage>
    <p class="muted">${T(state, 'clone.notice', { id: pkg.lineage.sourceId, version: pkg.lineage.sourceVersion })}</p>
    ${diff && html`<p data-diff>${diffLine(state, diff)}</p>`}
    <ol class="plain" aria-label="${T(state, 'clone.lineage')}">${chain.map((item) => html`<li data-lineage-step="${item.id}">${step(item)}</li>`)}</ol>
  </div>`
}

export const renderPackageLibrary = (state) => {
  const filter = state.libraryFilter ?? {}
  const entries = searchLibrary(state.packages, { decisions: state.packageDecisions, deliveries: state.deliveries }, filter, nowOf(state))
  const select = (name, label, options) => html`<div class="field" style="min-inline-size:0"><label for="lib-${name}">${label}</label><select id="lib-${name}" name="${name}" style="inline-size:100%;min-inline-size:0"><option value="">${T(state, 'clone.any')}</option>${options.map(([value, text]) => html`<option value="${value}" ${filter[name] === value ? 'selected' : ''}>${text}</option>`)}</select></div>`
  return html`<section aria-labelledby="library-h" data-package-library>
    <h2 id="library-h">${T(state, 'clone.title')}</h2>
    <p class="small muted">${T(state, 'clone.intro')}</p>
    <form class="card" data-form="library-filter">
      <div class="fields">
        ${select('channel', T(state, 'clone.channel'), CAMPAIGN_CHANNELS.map((channel) => [channel, channelOf(state, channel)]))}
        ${select('ownerOrg', T(state, 'clone.owner'), Object.keys(ORG_LABEL).map((id) => [id, ownerOf(state, id)]))}
        ${select('peopleType', T(state, 'clone.reach'), [...new Set(state.packages.flatMap((pkg) => pkg.peopleTypes))].map((type) => [type, type]))}
        ${select('state', T(state, 'clone.state'), [['approved', T(state, 'clone.approved')], ['sent', T(state, 'clone.sent')]])}
        <div class="field field--grow" style="min-inline-size:0"><label for="lib-query">${T(state, 'clone.query')}</label><input id="lib-query" name="query" style="inline-size:100%;min-inline-size:0" maxlength="40" value="${filter.query ?? ''}" /></div>
      </div>
      <button type="submit" class="btn">${T(state, 'clone.filter')}</button>
    </form>
    ${state.cloneProblems.length > 0 && html`<div class="notice notice--warn" role="alert" data-clone-problems><strong>${T(state, 'clone.failed')}</strong>
      <ul class="plain">${state.cloneProblems.map((problem) => {
        const text = Object.hasOwn(CLONE_CODES, problem.code) ? codeText(state, 'clone', problem.code) : codeText(state, 'problem', problem.code)
        const detail = problem.field ?? problem.id
        return html`<li>${detail ? T(state, 'clone.withField', { text, field: detail }) : text}</li>`
      })}</ul></div>`}
    ${entries.length === 0 ? html`<p class="muted" data-library-empty>${T(state, 'clone.empty')}</p>` : entries.map((entry) => {
      const source = state.packages.find((pkg) => pkg.id === entry.id)
      return html`<article class="card" data-library-entry="${entry.id}" data-library-state="${entry.state}">
        <div class="row row--between"><h3>${entry.id} v${entry.version}</h3>${statusPill({ label: T(state, entry.state === 'sent' ? 'clone.sent' : 'clone.approved'), tone: entry.state === 'sent' ? 'info' : 'ok' })}</div>
        <p class="small muted">${T(state, 'clone.summary', { channels: channelsOf(state, entry.channels), owner: ownerOf(state, entry.orgId), people: listOf(state, entry.peopleTypes), snapshot: entry.cohortSnapshotId })}</p>
        <form class="stack" data-form="package-clone" data-id="${entry.id}">
          <div class="field" style="min-inline-size:0"><label for="clone-cohort-${entry.id}">${T(state, 'clone.cohort')}</label><select id="clone-cohort-${entry.id}" name="cohort" style="inline-size:100%;min-inline-size:0"><option value="">${T(state, 'clone.sameCohort')}</option>${state.publishedCohorts.map((cohort) => html`<option value="${cohort.id}">${T(state, 'pkg.cohortShort', { name: cohort.name, id: cohort.id, version: cohort.version })}</option>`)}</select></div>
          <fieldset class="field" style="min-inline-size:0"><legend>${T(state, 'pkg.channels')}</legend>${CAMPAIGN_CHANNELS.map((channel) => html`<label><input type="checkbox" name="channel" value="${channel}" ${source.channels.includes(channel) ? 'checked' : ''} /> ${channelOf(state, channel)}</label>`)}</fieldset>
          <fieldset class="field" style="min-inline-size:0"><legend>${T(state, 'card.sections')}</legend>${Object.values(SECTIONS).map((section) => html`<label><input type="checkbox" name="section" value="${section.id}" ${source.sections.some((item) => item.id === section.id) ? 'checked' : ''} /> ${sectionTitle(state, section.id)}</label>`)}</fieldset>
          <button type="submit" class="btn btn--primary">${T(state, 'clone.make')}</button>
        </form>
      </article>`
    })}
  </section>`
}
const CLONE_CODES = Object.freeze({ CLONE_SOURCE_NOT_REUSABLE: 1, CLONE_FREEFORM_TEXT_NOT_ALLOWED: 1, CLONE_FIELD_NOT_EDITABLE: 1, CLONE_NEEDS_NEW_ID: 1 })

export const renderPackageComposer = (state) => html`<section aria-labelledby="package-h" data-package-composer>
  <h2 id="package-h">${T(state, 'pkg.title')}</h2>
  <p class="small muted">${T(state, 'pkg.intro')}</p>
  <div class="split">
    <form class="card" data-form="package-compose">
      <div class="fields">
        <div class="field field--grow"><label for="pkg-cohort">${T(state, 'pkg.cohort')}</label>
          <select id="pkg-cohort" name="cohort" style="inline-size:100%;min-inline-size:0" required>${state.publishedCohorts.length === 0 ? html`<option value="">${T(state, 'pkg.noCohort')}</option>` : html`<option value="">${T(state, 'pkg.chooseCohort')}</option>`}${state.publishedCohorts.map((cohort) => html`<option value="${cohort.id}">${T(state, 'pkg.cohortOption', { name: cohort.name, id: cohort.id, version: cohort.version, count: cohort.count })}</option>`)}</select></div>
      </div>
      <fieldset class="field" style="min-inline-size:0"><legend>${T(state, 'pkg.channels')}</legend>
        ${CAMPAIGN_CHANNELS.map((channel) => html`<label><input type="checkbox" name="channel" value="${channel}" /> ${channelOf(state, channel)}</label>`)}
      </fieldset>
      <fieldset class="field" style="min-inline-size:0"><legend>${T(state, 'pkg.sections')}</legend>
        ${Object.values(SECTIONS).map((section) => html`<label><input type="checkbox" name="section" value="${section.id}" /> ${sectionTitle(state, section.id)} <span class="small muted">${T(state, 'pkg.sectionNote', { owner: ownerOf(state, section.ownerOrg), notApproved: section.status === 'approved' ? '' : T(state, 'pkg.notApproved') })}</span></label>`)}
      </fieldset>
      ${CAMPAIGN_CHANNELS.map((channel) => html`<fieldset class="field" style="min-inline-size:0"><legend>${T(state, 'pkg.mediaLegend', { channel: channelOf(state, channel) })}</legend>
        ${Object.values(MEDIA).map((asset) => html`<label><input type="checkbox" name="media-${channel}" value="${asset.id}" /> ${mediaTitle(state, asset.id)} <span class="small muted">${T(state, 'pkg.mediaNote', { kind: codeText(state, 'kind', asset.kind), owner: ownerOf(state, asset.ownerOrg) })}</span></label>`)}
      </fieldset>`)}
      ${state.packageProblems.length > 0 && html`<div class="notice notice--warn" role="alert" data-package-problems><strong>${T(state, 'pkg.problemsTitle')}</strong>
        <ul class="plain">${state.packageProblems.map((problem) => html`<li>${problemLine(state, problem)}</li>`)}</ul></div>`}
      <p class="small muted">${T(state, 'pkg.optOut')}</p>
      <button type="submit" class="btn btn--primary">${T(state, 'pkg.freeze')}</button>
    </form>
    <div>${state.packages.length === 0 ? html`<p class="muted">${T(state, 'pkg.none')}</p>` : state.packages.map((pkg) => packageCard(state, pkg))}</div>
  </div>
</section>`
