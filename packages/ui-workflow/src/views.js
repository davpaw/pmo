import { html, raw } from '@highered/shared-ui'
import { chip, pausedNote } from '@highered/ui-kernel'
import { FLOW_NODE_KINDS } from '@highered/flow-designer'
import { changeText, formatWhen, kindLabel, locale, problemText, say } from './messages.js'
import { checksOf, kindOf, labelsOf, orderedSteps, reviewProposalOf, reviewStatus, stagesOf } from './model.js'

const STATUS_TONE = Object.freeze({ draft: 'info', in_review: 'warn', approved: 'ok', rejected: 'danger', active: 'ok', stale: 'warn' })
const KIND_TONE = Object.freeze({ approval: 'warn', action: 'danger', notify: 'info', decision: 'info' })

const leadsTo = (edge, labels) => (!edge.label || edge.label === 'then' ? say('view.leadsToNext', { target: labels[edge.target] }) : say('view.leadsTo', { target: labels[edge.target], when: edge.label }))

const kindOptions = (selected) => FLOW_NODE_KINDS.map((kind) => html`<option value="${kind}" ${kind === selected ? raw('selected') : ''}>${kindLabel(kind)}</option>`)

const renderOutline = (state) => {
  const { draft, selectedId } = state.workflow
  return html`<nav class="card" aria-labelledby="wf-outline-h">
    <h3 id="wf-outline-h">Outline</h3>
    <ol class="plain stack" aria-label="Steps in order">
      ${orderedSteps(draft).map(({ node }) => html`<li><button type="button" class="btn btn--quiet" data-action="workflow-select" data-id="${node.id}" ${node.id === selectedId ? raw('aria-current="true"') : ''}>${node.label}</button> <span class="small muted">${kindLabel(kindOf(node))}</span></li>`)}
    </ol>
    <h3 id="wf-palette-h">Step palette</h3>
    <p class="small muted">A step from the palette is added after the selected step.</p>
    <ul class="plain stack" aria-labelledby="wf-palette-h">
      ${(draft.repositoryElements || []).map((element) => html`<li><button type="button" class="btn" data-action="workflow-add-element" data-id="${element.logical_id}">${say('view.addElement', { name: element.name })}</button> <span class="small muted">${kindLabel(element.kind)}</span></li>`)}
    </ul>
    <form id="wf-new-step" data-form="workflow-new-step" class="stack">
      <label for="wf-new-label">New step name</label>
      <input id="wf-new-label" name="label" maxlength="120" required />
      <label for="wf-new-kind">New step kind</label>
      <select id="wf-new-kind" name="kind">${kindOptions('task')}</select>
      <button type="submit" class="btn">Add step after the selected step</button>
    </form>
  </nav>`
}

const renderCanvas = (state) => {
  const { draft, selectedId, simulation } = state.workflow
  const labels = labelsOf(draft)
  const visited = new Set(simulation?.run?.visitedNodeIds || [])
  const pending = simulation?.run?.pendingNodeIds?.[0]
  return html`<section class="card" aria-labelledby="wf-canvas-h">
    <h3 id="wf-canvas-h">Canvas</h3>
    <ol class="plain stack" aria-label="Stages">
      ${stagesOf(draft).map((stage, index) => html`<li><h4 class="eyebrow">${say('view.stage', { number: (index + 1).toLocaleString(locale()) })}</h4>
        <ul class="plain stack">${stage.map((node) => html`<li data-node="${node.id}">
          <div class="row">
            <button type="button" class="btn ${node.id === selectedId ? 'btn--primary' : ''}" data-action="workflow-select" data-id="${node.id}" aria-pressed="${node.id === selectedId ? 'true' : 'false'}">${node.label}</button>
            ${chip(kindLabel(kindOf(node)), KIND_TONE[kindOf(node)] || 'neutral')}
            ${node.id === pending ? chip('Next in the simulation', 'info') : visited.has(node.id) ? chip('Visited in the simulation', 'ok') : ''}
          </div>
          <ul class="plain small muted">${draft.graph.edges.filter((edge) => edge.source === node.id).map((edge) => html`<li>${leadsTo(edge, labels)}</li>`)}</ul>
        </li>`)}</ul></li>`)}
    </ol>
  </section>`
}

const renderInspector = (state) => {
  const { draft, selectedId } = state.workflow
  const node = draft.graph.nodes.find((item) => item.id === selectedId)
  if (!node) return html`<section class="card" aria-labelledby="wf-inspector-h"><h3 id="wf-inspector-h">Step inspector</h3><p>Select a step in the outline or on the canvas.</p></section>`
  const labels = labelsOf(draft)
  const outgoing = draft.graph.edges.filter((edge) => edge.source === node.id)
  const others = draft.graph.nodes.filter((item) => item.id !== node.id)
  return html`<section class="card" aria-labelledby="wf-inspector-h">
    <h3 id="wf-inspector-h">Step inspector</h3>
    <form id="wf-step-form" data-form="workflow-step" data-id="${node.id}" class="stack">
      <label for="wf-step-label">Step name</label>
      <input id="wf-step-label" name="label" value="${node.label}" maxlength="120" required />
      <label for="wf-step-kind">Step kind</label>
      <select id="wf-step-kind" name="kind">${kindOptions(kindOf(node))}</select>
      <label for="wf-step-owner">Who does this step</label>
      <input id="wf-step-owner" name="owner" value="${node.owner || ''}" maxlength="120" />
      <label for="wf-step-description">Description</label>
      <textarea id="wf-step-description" name="description" maxlength="500">${node.description || ''}</textarea>
      <button type="submit" class="btn btn--primary">Save step</button>
    </form>
    <h4>Links from this step</h4>
    ${outgoing.length ? html`<ul class="plain stack">${outgoing.map((edge) => html`<li>${leadsTo(edge, labels)} <button type="button" class="btn btn--quiet" data-action="workflow-unlink" data-id="${edge.id}" aria-label="${say('view.removeLink', { target: labels[edge.target] })}">Remove link</button></li>`)}</ul>` : html`<p class="small muted">This step leads nowhere.</p>`}
    ${others.length ? html`<form id="wf-link-form" data-form="workflow-link" data-id="${node.id}" class="stack">
      <label for="wf-link-target">Link to step</label>
      <select id="wf-link-target" name="target">${others.map((item) => html`<option value="${item.id}">${item.label}</option>`)}</select>
      <label for="wf-link-label">When (for example approved or declined)</label>
      <input id="wf-link-label" name="label" value="then" maxlength="40" />
      <button type="submit" class="btn">Add link</button>
    </form>` : ''}
    <button type="button" class="btn btn--quiet" data-action="workflow-remove" data-id="${node.id}">Remove this step</button>
  </section>`
}

const renderChecks = (state) => {
  const { draft, simulation, checkedAt } = state.workflow
  const checks = checksOf(draft)
  const labels = labelsOf(draft)
  const problems = [...checks.structure.map((message) => say('problem.STRUCTURE', { message })), ...checks.gates.map((problem) => problemText(problem, labels))]
  return html`<section class="card" aria-labelledby="wf-checks-h">
    <h3 id="wf-checks-h">Check and simulate</h3>
    <button type="button" class="btn" data-action="workflow-check">Check the workflow</button>
    ${checkedAt ? html`<p class="small muted">${say('view.lastChecked', { when: formatWhen(checkedAt) })}</p>` : ''}
    ${problems.length ? html`<ul class="notice notice--warn" role="status" aria-label="Problems">${problems.map((text) => html`<li>${text}</li>`)}</ul>` : html`<p role="status">Every record change and notification sits behind an approval. The workflow can be sent for review.</p>`}
    <form id="wf-sim-form" data-form="workflow-sim-start" class="stack">
      <label for="wf-sim-outcome">Approvals in this simulation</label>
      <select id="wf-sim-outcome" name="outcome">
        <option value="approved" ${simulation?.outcome !== 'declined' ? raw('selected') : ''}>Approved</option>
        <option value="declined" ${simulation?.outcome === 'declined' ? raw('selected') : ''}>Declined</option>
      </select>
      <button type="submit" class="btn">Start simulation</button>
    </form>
    ${simulation ? html`<p class="small muted">The simulation changes nothing. It steps through the draft one step at a time.</p>
      <div class="row">
        <button type="button" class="btn" data-action="workflow-sim-step" ${simulation.run.state === 'complete' ? raw('disabled') : ''}>Run the next step</button>
        <button type="button" class="btn btn--quiet" data-action="workflow-sim-reset">End simulation</button>
      </div>
      <ol class="stack" aria-label="Simulation log">${simulation.log.map((entry) => html`<li>${labels[entry.nodeId] || entry.nodeId}${entry.branch ? html` (${entry.branch})` : ''}</li>`)}</ol>
      ${simulation.run.state === 'complete' ? html`<p role="status">The simulation reached the end of the workflow.</p>` : ''}` : ''}
  </section>`
}

const renderChangeRequest = (state) => {
  const { change, draft } = state.workflow
  const labels = labelsOf(draft)
  return html`<section class="card" aria-labelledby="wf-change-h">
    <h3 id="wf-change-h">Ask for a change in plain English</h3>
    <p class="small muted">The change is shown as a list of differences first. Nothing changes in the draft until you apply it.</p>
    <form id="wf-change-form" data-form="workflow-change" class="stack">
      <label for="wf-change-text">Describe the change</label>
      <textarea id="wf-change-text" name="request" maxlength="280" required></textarea>
      <button type="submit" class="btn">Show the proposed change</button>
    </form>
    ${change?.errors?.length ? html`<p class="notice notice--warn" role="status">${problemText(change.errors[0], labels)}</p>` : ''}
    ${change?.proposal ? html`<div class="stack" aria-labelledby="wf-diff-h">
      <h4 id="wf-diff-h">${say('view.proposed', { request: change.proposal.request })}</h4>
      <ul class="stack">${change.proposal.changes.map((item) => html`<li data-change="${item.type}">${changeText(item)}</li>`)}</ul>
      ${change.proposal.blocked ? html`<ul class="notice notice--warn" role="status">${[...change.proposal.checks.structure.map((message) => say('problem.STRUCTURE', { message })), ...change.proposal.checks.gates.map((problem) => problemText(problem, labelsOf(change.proposal.workspace)))].map((text) => html`<li>${text}</li>`)}</ul>` : ''}
      <div class="row">
        <button type="button" class="btn btn--primary" data-action="workflow-apply-change" ${change.proposal.blocked ? raw('disabled') : ''}>Apply this change to the draft</button>
        <button type="button" class="btn btn--quiet" data-action="workflow-discard-change">Discard</button>
      </div>
    </div>` : ''}
  </section>`
}

const renderReview = (state) => {
  const status = reviewStatus(state)
  const proposal = reviewProposalOf(state)
  const { activation } = state.workflow
  return html`<section class="card" aria-labelledby="wf-review-h">
    <h3 id="wf-review-h">Review and activation</h3>
    <p>${chip(say(`review.${status}`), STATUS_TONE[status])}</p>
    <p class="small muted">The registrar reviews every version. A workflow activates only after the registrar approves the exact version that was sent, and only with an approval before every record change and notification.</p>
    ${['draft', 'rejected', 'stale'].includes(status) ? html`<button type="button" class="btn btn--primary" data-action="workflow-submit">Send for review</button>` : ''}
    ${status === 'in_review' ? html`<p role="status">Waiting for the registrar. The draft cannot be edited until the registrar decides.</p>` : ''}
    ${status === 'rejected' && proposal?.decision ? html`<p role="status">${say('view.declined', { reason: proposal.decision.reason })}</p>` : ''}
    ${status === 'approved' ? html`<button type="button" class="btn btn--primary" data-action="workflow-activate">Activate the approved version</button>` : ''}
    ${activation ? html`<p class="small">${say('view.active', { reviewer: activation.reviewedBy, when: formatWhen(activation.activatedAt) })}</p>` : html`<p class="small muted">No version of this workflow is active.</p>`}
  </section>`
}

/** The designer: outline and palette, canvas, and step inspector, with checks, simulation, change requests and review below. */
export const renderDesigner = (state) => {
  const { draft } = state.workflow
  return html`<section aria-labelledby="wf-h" class="stack">
    <div class="page-head"><h2 id="wf-h">${say('view.title', { title: draft.title })}</h2></div>
    ${pausedNote(state)}
    <div class="grid grid--3">
      ${renderOutline(state)}
      ${renderCanvas(state)}
      ${renderInspector(state)}
    </div>
    <div class="grid grid--3">
      ${renderChecks(state)}
      ${renderChangeRequest(state)}
      ${renderReview(state)}
    </div>
  </section>`
}
