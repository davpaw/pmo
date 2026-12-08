import { decisionCard, html, raw, statusPill } from '@highered/shared-ui'
import { pausedNote, renderTimeline, roleLabel, when } from '@highered/ui-kernel'
import { AUTHORITY_LABEL, POLICIES, policyById, reviewerReason } from './policies.js'

const pill = ([label, tone = 'neutral']) => statusPill({ label, tone })
const DRAFT_STEPS = Object.freeze(['Draft', 'Simulated', 'In review', 'Approved', 'Published'])
const DRAFT_INDEX = Object.freeze({ draft: 0, simulated: 1, 'in-review': 2, approved: 3, published: 4, rejected: 2 })
const DRAFT_CHIP = Object.freeze({
  draft: ['Draft', 'neutral'], simulated: ['Simulated', 'info'], 'in-review': ['In review', 'warn'],
  approved: ['Approved', 'ok'], published: ['Published', 'ok'], rejected: ['Rejected', 'danger'],
})
const DIRECTION_CHIP = Object.freeze({ looser: ['Looser: more cases get through', 'warn'], stricter: ['Stricter: fewer cases get through', 'info'], same: ['No change', 'neutral'] })

const renderStepper = (draft) => {
  const current = DRAFT_INDEX[draft.status]
  return html`<ol class="steps" aria-label="Draft progress">
    ${DRAFT_STEPS.map((label, index) => html`<li class="${index < current || draft.status === 'published' ? 'is-done' : index === current ? 'is-current' : ''}" ${index === current && draft.status !== 'published' ? raw('aria-current="step"') : ''}>
      ${index < current || draft.status === 'published' ? '✓ ' : ''}${label}</li>`)}
  </ol>`
}

const CHECK_CHIP = Object.freeze({
  pass: ['Holds', 'ok'], unaffected: ['Not touched', 'neutral'], fail: ['Broken', 'danger'], preexisting: ['Already broken before', 'warn'],
})

/** Safeguard checks and what depends on the rule: what a reviewer needs before deciding. */
const renderAssessment = (policy, draft) => {
  const report = draft.assessment
  if (!report) return ''
  const need = report.requalification
  return html`<section aria-label="Safeguard checks">
    <h3>Safeguard checks</h3>
    <p class="muted">${AUTHORITY_LABEL[policy.authority]}. Purpose: ${policy.objective}</p>
    <ul class="plain">
      ${report.results.map((result) => html`<li data-check="${result.id}" data-status="${result.status}"><div>${pill(CHECK_CHIP[result.status])} <strong>${result.title}</strong>
        <p class="muted">${result.detail}</p></div></li>`)}
    </ul>
    ${report.blocking && html`<p class="notice notice--warn" role="alert">A safeguard check failed, so this change cannot be submitted. Change the value and simulate again.</p>`}
    <h3>What depends on this rule</h3>
    <dl class="compare">
      <div><dt>Work it governs</dt><dd>${need.workUnits.join(', ')}</dd></div>
      <div><dt>Approver queues</dt><dd>${need.roles.join(', ')}</dd></div>
      <div><dt>Open cases that would change</dt><dd>${need.reopen} of ${need.openTotal}</dd></div>
    </dl>
    ${need.artifacts.length > 0 && html`<ul>${need.artifacts.map((item) => html`<li>${item.type}: ${item.title}</li>`)}</ul>`}
    ${need.steps.length > 0 ? html`<ol>${need.steps.map((step) => html`<li>${step}</li>`)}</ol>` : html`<p class="muted">Nothing else needs re-checking.</p>`}
  </section>`
}

const renderSimulation = (policy, draft) => {
  const sim = draft.simulation
  if (!sim) return html`<p class="muted">Not simulated yet. Replay the change against past cases before it can go to review.</p>`
  return html`<h3>Replay on ${sim.total} ${policy.caseNoun}</h3>
    <dl class="compare">
      <div><dt>Now: ${policy.flagged}</dt><dd>${sim.before}</dd></div>
      <div><dt>After: ${policy.flagged}</dt><dd>${sim.after}</dd></div>
      <div><dt>Cases that differ</dt><dd>${sim.changed}</dd></div>
    </dl>
    <p>${pill(DIRECTION_CHIP[sim.direction])} <span class="muted">Counts only. No names or records are shown.</span></p>
    <p><strong>Needs ${draft.required} ${draft.required === 1 ? 'reviewer' : 'reviewers'}.</strong> ${reviewerReason(policy, sim)}</p>`
}

const renderDraftActions = (state, draft, policy, { author, reviewer }) => {
  const reviewed = draft.approvals.some((entry) => entry.role === state.role)
  if (author && ['draft', 'simulated'].includes(draft.status)) {
    return html`<form class="fields" data-form="draft-value" data-id="${draft.id}">
        <div class="field"><label for="val-${draft.id}">${policy.param.label} (${policy.param.min} to ${policy.param.max} ${policy.param.unit})</label>
          <input id="val-${draft.id}" name="value" type="number" inputmode="numeric" step="1" min="${policy.param.min}" max="${policy.param.max}" value="${draft.newValue}" required /></div>
        <button type="submit" class="btn">Save value</button>
      </form>
      <div class="row">
        <button type="button" class="btn ${draft.status === 'draft' ? 'btn--primary' : ''}" data-action="simulate-draft" data-id="${draft.id}">${draft.status === 'draft' ? 'Run simulation' : 'Run simulation again'}</button>
        ${draft.status === 'simulated' && !draft.assessment?.blocking ? html`<button type="button" class="btn btn--primary" data-action="submit-draft" data-id="${draft.id}">Submit for review</button>` : html`<span class="muted">${draft.assessment?.blocking ? 'Fix the failed safeguard check to unlock review.' : 'Run the simulation to unlock review.'}</span>`}
      </div>`
  }
  if (author && draft.status === 'in-review') {
    return html`<p class="notice">Waiting for ${draft.required - draft.approvals.length} more ${draft.required - draft.approvals.length === 1 ? 'reviewer' : 'reviewers'}. You wrote this draft, so you cannot review it.</p>`
  }
  if (author && draft.status === 'approved') {
    return html`<div class="row"><button type="button" class="btn btn--primary" data-action="publish-draft" data-id="${draft.id}">Publish version ${state.policies.find((entry) => entry.id === draft.policyId).version + 1}</button></div>`
  }
  if (reviewer && draft.status === 'in-review' && reviewed) {
    return html`<p class="notice">You have recorded your review. ${draft.required - draft.approvals.length} more needed.</p>`
  }
  return ''
}

const renderDraft = (state, draft, can) => {
  const policy = policyById(draft.policyId)
  const reviewing = can.reviewer && draft.status === 'in-review' && !draft.approvals.some((entry) => entry.role === state.role) && !can.author
  return decisionCard({
    id: `draft-${draft.id}`, title: html`${policy.name}: ${draft.currentValue} to ${draft.newValue} ${policy.param.unit}`, headingLevel: 3,
    status: (([label, tone]) => ({ label, tone }))(DRAFT_CHIP[draft.status]),
    body: html`${renderStepper(draft)}
    ${renderSimulation(policy, draft)}
    ${renderAssessment(policy, draft)}
    ${draft.approvals.length > 0 && html`<h3>Reviews</h3><ul>${draft.approvals.map((entry) => html`<li>${entry.by} (${roleLabel(entry.role)}): ${entry.note}</li>`)}</ul>`}
    ${draft.rejection && html`<p class="notice notice--warn">${draft.rejection.by} rejected this: ${draft.rejection.note}</p>`}
    ${reviewing ? '' : renderDraftActions(state, draft, policy, can)}
    <details><summary>History</summary>${renderTimeline(draft.timeline)}</details>`,
    withForm: reviewing, form: { kind: 'review', data: { id: draft.id }, maxlength: 500 },
    reasonId: `note-${draft.id}`, reasonName: 'note', reasonLabel: 'Reason (the author and the ledger record it)',
    actions: [{ id: 'approve', label: 'Approve', kind: 'approve' }, { id: 'reject', label: 'Reject', kind: 'decline' }],
  })
}

export const renderStudio = (state, meta) => {
  const grants = meta.grants[state.role] || []
  const can = { author: grants.includes('policy.author'), reviewer: grants.includes('policy.review') }
  const { author } = can
  const open = (policyId) => state.drafts.some((draft) => draft.policyId === policyId && ['draft', 'simulated', 'in-review', 'approved'].includes(draft.status))
  const sorted = state.drafts.slice().reverse()
  const needsReview = state.drafts.filter((draft) => draft.status === 'in-review' && !draft.approvals.some((entry) => entry.role === state.role)).length
  return html`<div class="stack">
    <header class="page-head"><div><h1>Policy studio</h1>
      <p class="muted">${author ? 'Draft a change, replay it on past cases, then send it for review.' : `Review changes written by others. ${needsReview} waiting for you.`}</p></div></header>
    ${pausedNote(state)}
    <section class="card" aria-labelledby="pol-title">
      <h2 id="pol-title">Policies in force</h2>
      <ul class="plain">
        ${POLICIES.map((policy) => {
          const current = state.policies.find((entry) => entry.id === policy.id)
          return html`<li class="reco">
            <div><strong>${policy.name}</strong> ${policy.guard && statusPill({ label: 'Guard policy', tone: 'warn' })} ${statusPill({ label: `Version ${current.version}` })}
              <p class="muted">${policy.summary}</p>
              <p class="muted">${AUTHORITY_LABEL[policy.authority]}. Purpose: ${policy.objective}</p>
              <p>${policy.param.label}: <strong>${current.value} ${policy.param.unit}</strong></p></div>
            ${author && !open(policy.id) && html`<form class="fields" data-form="new-draft" data-id="${policy.id}">
              <div class="field"><label for="new-${policy.id}">New value (${policy.param.min} to ${policy.param.max})</label>
                <input id="new-${policy.id}" name="value" type="number" inputmode="numeric" step="1" min="${policy.param.min}" max="${policy.param.max}" value="${current.value}" required /></div>
              <button type="submit" class="btn">Start a draft</button></form>`}
            ${open(policy.id) && statusPill({ label: 'Draft open', tone: 'info' })}
          </li>`
        })}
      </ul>
    </section>
    <section aria-labelledby="draft-list-title" class="stack">
      <h2 id="draft-list-title">Drafts</h2>
      ${sorted.length ? sorted.map((draft) => renderDraft(state, draft, can)) : html`<section class="card"><p class="muted">No drafts yet. ${author ? 'Start one from a policy above.' : 'Reviews appear here once an author submits a draft.'}</p></section>`}
    </section>
  </div>`
}

/* ---------- Audit ---------- */
