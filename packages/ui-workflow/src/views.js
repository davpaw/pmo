import { WIZARD_MESSAGES, html, raw, toHtml, wizardView } from '@highered/shared-ui'
import { chip, pausedNote } from '@highered/ui-kernel'
import { FLOW_NODE_KINDS } from '@highered/flow-designer'
import { changeText, formatWhen, kindLabel, problemText, say } from './messages.js'
import { STEP_WIZARD_ID, STEP_WIZARD_PREFIX, STEP_WIZARD_START, buildStepWizard, helpKeyOf } from './step-wizard.js'
import { stepLocaleOf, stepReviewNote, stepText } from './step-copy.js'
import { checksOf, kindOf, labelsOf, orderedSteps, reviewProposalOf, reviewStatus, stagesOf } from './model.js'

const STATUS_TONE = Object.freeze({ draft: 'info', in_review: 'warn', approved: 'ok', rejected: 'danger', active: 'ok', stale: 'warn' })
const KIND_TONE = Object.freeze({ approval: 'warn', action: 'danger', notify: 'info', decision: 'info' })
const VOICE_TONE = Object.freeze({ idle: 'neutral', listening: 'info', ready: 'info', confirm: 'warn', applied: 'ok', error: 'danger' })
const VOICE_LABEL = Object.freeze({ idle: 'Voice idle', listening: 'Listening', ready: 'Ready', confirm: 'Needs confirmation', applied: 'Applied', error: 'Voice issue' })

const leadsTo = (edge, labels) => (!edge.label || edge.label === 'then' ? say('view.leadsToNext', { target: labels[edge.target] }) : say('view.leadsTo', { target: labels[edge.target], when: edge.label }))

const kindOptions = (selected) => FLOW_NODE_KINDS.map((kind) => html`<option value="${kind}" ${kind === selected ? raw('selected') : ''}>${kindLabel(kind)}</option>`)

const graphLayout = (draft, positions = {}) => {
  const stages = stagesOf(draft)
  const nodeWidth = 220
  const nodeHeight = 52
  const colGap = 130
  const rowGap = 26
  const pad = 24
  const maxRows = Math.max(1, ...stages.map((stage) => stage.length))
  const baseWidth = pad * 2 + (stages.length * nodeWidth) + (Math.max(0, stages.length - 1) * colGap)
  const baseHeight = pad * 2 + (maxRows * nodeHeight) + (Math.max(0, maxRows - 1) * rowGap)
  const height = baseHeight
  let maxRight = baseWidth
  let maxBottom = baseHeight
  const nodes = []
  const byId = {}
  for (let col = 0; col < stages.length; col += 1) {
    const stage = stages[col]
    const stageHeight = stage.length ? (stage.length * nodeHeight) + ((stage.length - 1) * rowGap) : 0
    const offsetY = pad + Math.max(0, (height - (pad * 2) - stageHeight) / 2)
    for (let row = 0; row < stage.length; row += 1) {
      const node = stage[row]
      const baseX = pad + col * (nodeWidth + colGap)
      const baseY = offsetY + row * (nodeHeight + rowGap)
      const pos = positions[node.id] || { x: 0, y: 0 }
      const item = {
        id: node.id,
        node,
        x: Math.max(0, baseX + (Number(pos.x) || 0)),
        y: Math.max(0, baseY + (Number(pos.y) || 0)),
      }
      maxRight = Math.max(maxRight, item.x + nodeWidth + pad)
      maxBottom = Math.max(maxBottom, item.y + nodeHeight + pad)
      nodes.push(item)
      byId[node.id] = item
    }
  }
  const edges = draft.graph.edges.map((edge) => {
    const source = byId[edge.source]
    const target = byId[edge.target]
    if (!source || !target) return null
    const sx = source.x + nodeWidth
    const sy = source.y + (nodeHeight / 2)
    const tx = target.x
    const ty = target.y + (nodeHeight / 2)
    const backEdge = target.x <= source.x
    const bend = backEdge ? 90 : Math.max(50, Math.abs(tx - sx) * 0.45)
    const d = `M ${sx} ${sy} C ${sx + bend} ${sy}, ${tx - bend} ${ty}, ${tx} ${ty}`
    return { edge, d, lx: (sx + tx) / 2, ly: (sy + ty) / 2 }
  }).filter(Boolean)
  return { width: Math.ceil(maxRight), height: Math.ceil(maxBottom), nodeWidth, nodeHeight, nodes, edges }
}

/** The wizard markup with its buttons renamed, so they cannot clash with another module's wizard in the same host. */
const namespaced = (view) => raw(toHtml(view).replaceAll('data-action="wz-', `data-action="${STEP_WIZARD_PREFIX}`))

/** Adding a step is a wizard (step 8.2.34): a start card, then one question at a time ending in the same added step. Editing an existing step stays inline in the inspector. */
const stepWizardPanel = (state) => {
  const locale = stepLocaleOf(state), stored = state.workflow.stepWizard, text = (key) => stepText(locale, key)
  if (!stored?.open) {
    return html`<section class="stack" data-step-wizard-start aria-labelledby="wf-add-step-h"><h3 id="wf-add-step-h">${text('title')}</h3>
      <p class="small muted">${text('intro')}</p>
      ${stored?.answers ? html`<p class="small muted" data-step-draft-kept>${text('kept')}</p>` : ''}
      <button type="button" class="btn btn--primary" data-action="${STEP_WIZARD_START}">${text(stored?.answers ? 'resume' : 'start')}</button></section>`
  }
  const wizard = buildStepWizard(locale, stored), step = wizard.current()
  const after = labelsOf(state.workflow.draft)[state.workflow.selectedId] ?? ''
  const reviewNote = wizard.isReview() ? html`<p role="note">${stepReviewNote(locale, after)}</p>` : ''
  const help = stored.help && step ? html`<p>${text(helpKeyOf(step.id))}</p>` : ''
  const messages = { ...WIZARD_MESSAGES[locale], submit: text('submit') }
  return html`<div class="stack" data-step-wizard style="overflow-wrap:anywhere">${namespaced(wizardView({ wizard, locale, messages, heading: text('heading'), error: stored.error, help, id: STEP_WIZARD_ID, headingLevel: 3, reviewNote }))}</div>`
}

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
    ${stepWizardPanel(state)}
  </nav>`
}

const renderCanvas = (state) => {
  const { draft, selectedId, simulation, linkDraft, edgeDraft, nodePositions } = state.workflow
  const labels = labelsOf(draft)
  const visited = new Set(simulation?.run?.visitedNodeIds || [])
  const pending = simulation?.run?.pendingNodeIds?.[0]
  const graph = graphLayout(draft, { ...(draft.ui?.nodePositions || {}), ...(nodePositions || {}) })
  const zoom = Math.min(1.8, Math.max(0.6, Number(state.workflow.canvasZoom) || 1))
  const scaledWidth = Math.ceil(graph.width * zoom)
  const scaledHeight = Math.ceil(graph.height * zoom)
  const sourceName = linkDraft?.sourceId ? (labels[linkDraft.sourceId] || linkDraft.sourceId) : null
  return html`<section class="card" aria-labelledby="wf-canvas-h">
    <h3 id="wf-canvas-h">Canvas</h3>
    <p class="small muted">Pick a node in the graph to edit it in the inspector. Links show the sequence and conditions.</p>
    <div class="row">
      <button type="button" class="btn" data-action="workflow-link-start">Start link from selected step</button>
      ${linkDraft ? html`<button type="button" class="btn btn--quiet" data-action="workflow-link-cancel">Cancel link</button>` : ''}
    </div>
    <div class="row" aria-label="Canvas zoom controls">
      <button type="button" class="btn" data-action="workflow-zoom-out" aria-label="Zoom out">-</button>
      <button type="button" class="btn" data-action="workflow-zoom-in" aria-label="Zoom in">+</button>
      <button type="button" class="btn btn--quiet" data-action="workflow-zoom-reset">Reset zoom</button>
      <span class="small muted">${Math.round(zoom * 100)}%</span>
    </div>
    ${linkDraft ? html`<form data-form="workflow-link-draft" class="row" aria-label="Canvas link draft">
      <label for="wf-canvas-link-label">Link condition from ${sourceName}</label>
      <input id="wf-canvas-link-label" name="label" value="${linkDraft.label || 'then'}" maxlength="40" />
      <button type="submit" class="btn">Set condition</button>
      <span class="small muted">Then click a target node on the graph.</span>
    </form>` : ''}
    <div style="overflow:auto; min-height:min(58vh, 600px); border:1px solid var(--border-subtle); border-radius:12px; padding:12px; background:var(--surface-1);">
      <div style="position:relative; width:${scaledWidth}px; height:${scaledHeight}px;">
        <div style="position:relative; width:${graph.width}px; height:${graph.height}px; transform-origin:top left; transform:scale(${zoom});">
        <svg width="${graph.width}" height="${graph.height}" viewBox="0 0 ${graph.width} ${graph.height}" role="img" aria-label="Workflow flowchart">
          <defs>
            <marker id="wf-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor"></path>
            </marker>
          </defs>
          ${graph.edges.map(({ edge, d, lx, ly }) => html`<g>
            <path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" marker-end="url(#wf-arrow)"></path>
            ${edge.label && edge.label !== 'then' ? html`<text x="${lx}" y="${ly - 6}" text-anchor="middle" style="font-size:11px; fill:var(--text-muted);">${edge.label}</text>` : ''}
          </g>`)}
        </svg>
        ${graph.nodes.map(({ node, x, y }) => html`<div style="position:absolute; left:${x}px; top:${y}px; width:${graph.nodeWidth}px;">
          <button type="button" class="btn ${node.id === selectedId ? 'btn--primary' : ''}" data-action="workflow-canvas-node" data-pointerdown="workflow-drag-start" data-pointermove="workflow-drag-move" data-pointerup="workflow-drag-end" data-id="${node.id}" ${node.id === selectedId ? raw('aria-current="true"') : ''} aria-pressed="${node.id === selectedId ? 'true' : 'false'}" style="width:${graph.nodeWidth}px; height:${graph.nodeHeight}px; display:flex; align-items:center; justify-content:center; text-align:center; white-space:normal; overflow-wrap:anywhere; line-height:1.15; font-size:0.9rem; padding:6px; touch-action:none;" title="${node.label}">
            ${node.label}
          </button>
          <div class="row" style="margin-top:4px;">
            ${chip(kindLabel(kindOf(node)), KIND_TONE[kindOf(node)] || 'neutral')}
            ${node.id === pending ? chip('Next', 'info') : visited.has(node.id) ? chip('Visited', 'ok') : ''}
          </div>
        </div>`)}
        </div>
      </div>
    </div>
    <ul class="plain small muted" aria-label="Flow links">
      ${draft.graph.edges.map((edge) => html`<li>${leadsTo(edge, labels)} <button type="button" class="btn btn--quiet" data-action="workflow-edge-edit" data-id="${edge.id}">Edit label</button></li>`)}
    </ul>
    ${edgeDraft ? html`<form data-form="workflow-edge-label" data-id="${edgeDraft.edgeId}" class="row" aria-label="Edit edge label">
      <label for="wf-edge-label">Edge label</label>
      <input id="wf-edge-label" name="label" value="${edgeDraft.label || 'then'}" maxlength="40" />
      <button type="submit" class="btn">Save label</button>
      <button type="button" class="btn btn--quiet" data-action="workflow-edge-edit-cancel">Cancel</button>
    </form>` : ''}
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
  const { change, draft, voice } = state.workflow
  const labels = labelsOf(draft)
  const voiceStatus = voice?.status || 'idle'
  const voiceText = voice?.message || 'Voice input fills this box; review the proposal before you apply it.'
  return html`<section class="card" aria-labelledby="wf-change-h">
    <h3 id="wf-change-h">Ask for a change in plain English</h3>
    <p class="small muted">The change is shown as a list of differences first. Nothing changes in the draft until you apply it.</p>
    <form id="wf-change-form" data-form="workflow-change" class="stack">
      <label for="wf-change-text">Describe the change</label>
      <textarea id="wf-change-text" name="request" maxlength="280" required></textarea>
      <button type="button" class="btn btn--quiet" data-action="workflow-voice-input" aria-describedby="wf-voice-status">Use voice input</button>
      <p id="wf-voice-status" class="small muted" aria-live="polite">${chip(VOICE_LABEL[voiceStatus] || VOICE_LABEL.idle, VOICE_TONE[voiceStatus] || VOICE_TONE.idle)} ${voiceText}</p>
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
    <div class="grid">
      ${renderCanvas(state)}
    </div>
    <div class="grid grid--2">
      ${renderOutline(state)}
      ${renderInspector(state)}
    </div>
    <div class="grid grid--3">
      ${renderChecks(state)}
      ${renderChangeRequest(state)}
      ${renderReview(state)}
    </div>
  </section>`
}
