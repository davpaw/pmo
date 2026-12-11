import { renderCommitteeReview } from './committee-review.js'
import { html } from '@highered/shared-ui'
import { chip, pausedNote } from '@highered/ui-kernel'
import { REVIEW_ROLES } from '@highered/programs'
import { STATUS_CHIP, programsData, revisionStatus } from './data.js'

const REVIEWER_LABEL = Object.freeze({ [REVIEW_ROLES.committee]: 'Curriculum committee', [REVIEW_ROLES.dean]: 'Dean' })

const selected = (state) => programsData().revision(state.selectedRevisionId) ?? programsData().revisions()[0]

const revisionTabs = (state) => html`<nav class="row" aria-label="Revision">
  ${programsData().revisions().map((revision) => html`<button type="button" class="btn ${revision.id === state.selectedRevisionId ? 'btn--primary' : 'btn--quiet'}" data-action="select-revision" data-id="${revision.id}" aria-pressed="${revision.id === state.selectedRevisionId}">${revision.id}</button>`)}
</nav>`

export const renderRevisions = (state) => {
  const rows = programsData().revisions()
  return html`${renderCommitteeReview(state)}<section aria-labelledby="revisions-h">
    <h2 id="revisions-h">Revisions</h2>
    <div class="card">
      <ul class="plain">
        ${rows.map((revision) => {
          const [label, tone] = STATUS_CHIP[revisionStatus(state, revision)]
          const report = programsData().impactReport(revision.id, state.reviewRules)
          return html`<li class="row row--between" data-revision="${revision.id}">
            <span><strong>${revision.majorName}</strong><br /><span class="small muted">${revision.change}</span></span>
            <span class="small muted">Would newly need it: ${report.shown.newlyRequired} · ${REVIEWER_LABEL[report.approval.approverRole]}</span>
            ${chip(label, tone)}
            <button type="button" class="btn btn--quiet" data-action="open-impact" data-id="${revision.id}">View impact</button>
          </li>`
        })}
      </ul>
      <p class="small muted">Counts only, never a list of students. A count under five is shown as a band.</p>
    </div>
  </section>`
}

export const renderImpact = (state) => {
  const revision = selected(state)
  const report = programsData().impactReport(revision.id, state.reviewRules)
  const status = revisionStatus(state, revision)
  const [label, tone] = STATUS_CHIP[status]
  const mine = state.role === 'curriculum-lead'
  const request = state.reviews.find((item) => item.revisionId === revision.id)
  return html`<section aria-labelledby="impact-h">
    <h2 id="impact-h">Impact</h2>
    ${pausedNote(state)}
    ${revisionTabs(state)}
    <div class="card">
      <div class="row row--between"><h3>${report.majorName}</h3>${chip(label, tone)}</div>
      <p>${report.change}</p>
      <p class="chips">${chip('Modeled', 'info')} ${chip(`Catalog release ${report.catalogReleaseId}`, 'info')}</p>
      <dl class="impact">
        <div><dt>Students in the program</dt><dd>${report.shown.students}</dd></div>
        <div><dt>Already passed it</dt><dd>${report.shown.alreadyCompleted}</dd></div>
        <div><dt>Would newly need it</dt><dd>${report.shown.newlyRequired}</dd></div>
      </dl>
      <h4>Assumptions</h4>
      <ul>${report.assumptions.map((item) => html`<li>${item}</li>`)}</ul>
    </div>
    <div class="card">
      <h3>Who reviews it</h3>
      <p>${chip(REVIEWER_LABEL[report.approval.approverRole], report.approval.escalated ? 'warn' : 'ok')} <span class="small muted">${report.approval.reason}</span></p>
      ${mine && status === 'open' && html`<button type="button" class="btn btn--primary" data-action="request-review" data-id="${revision.id}">Send for review</button>`}
      ${mine && status === 'declined' && html`<button type="button" class="btn btn--primary" data-action="request-review" data-id="${revision.id}">Send again</button>`}
      ${status === 'awaiting-review' && html`<p class="small muted">Waiting for a decision. You cannot approve your own request.</p>`}
      ${status === 'declined' && html`<p class="small muted">The reviewer declined it. The reason is in the decision history.</p>`}
      ${status === 'approved' && !request && html`<p class="small muted">Already approved in the catalog.</p>`}
      ${!mine && status === 'open' && html`<p class="small muted">The curriculum lead sends changes for review.</p>`}
    </div>
  </section>`
}

export const renderRules = (state) => {
  const rules = state.reviewRules
  const dean = state.role === 'dean'
  return html`<section aria-labelledby="rules-h">
    <h2 id="rules-h">Review rules</h2>
    ${pausedNote(state)}
    ${state.ruleErrors.length > 0 && html`<div class="notice notice--warn" role="alert"><ul class="plain">${state.ruleErrors.map((item) => html`<li>${item.message}</li>`)}</ul></div>`}
    ${dean ? html`<form class="card" data-form="rules-configure">
        <h3>Where a change comes to the dean</h3>
        <div class="fields">
          <div class="field"><label for="rule-dean-from">Dean reviews a change that would newly need it for at least</label>
            <input id="rule-dean-from" name="deanFrom" type="number" min="0" max="${rules.limits.deanFrom}" step="1" value="${rules.deanFrom}" /></div>
        </div>
        <p class="small muted">0 means every change comes to you. The most allowed is ${rules.limits.deanFrom}. It applies to new requests; one already sent keeps its reviewer.</p>
        <button type="submit" class="btn btn--primary">Save</button>
      </form>`
      : html`<div class="card">
        <h3>Where a change comes to the dean</h3>
        <p>${rules.deanFrom === 0 ? 'Every change goes to the dean.' : `A change that would newly need a course for at least ${rules.deanFrom} students goes to the dean. Below that, the curriculum committee reviews it.`}</p>
        <p class="small muted">Only the dean changes this, so the committee cannot widen its own reach.</p>
      </div>`}
  </section>`
}
