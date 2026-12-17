import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { digestFlowWorkspace } from '@highered/flow-designer'
import {
  VOICE_APPLY_PATTERNS,
  WORKFLOW_API_GAPS,
  WORKFLOW_MESSAGES,
  isVoiceApplyConfirmation,
  reviewStatus,
  say,
  stepMatchesForPhrase,
  workflowApi,
  workflowDesignerModule,
  workflowReviewerModule,
  workflowResources,
} from './index.js'

const clock = () => new Date('2026-12-04T14:00:00Z')
const modules = [workflowDesignerModule, workflowReviewerModule]
const standalone = () => createHost({ modules, clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }
const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: (key) => (key in values ? { value: values[key] } : null) } })
const draft = (store) => store.getState().workflow.draft
const node = (store, id) => draft(store).graph.nodes.find((item) => item.id === id)

/** Send the draft to the registrar and record the registrar's decision. */
const review = (store, decision = 'approve') => {
  const sent = store.submitWorkflowForReview()
  assert.equal(sent.ok, true, JSON.stringify(sent))
  as(store, 'registrar')
  assert.equal(store.decide(sent.proposalId, decision, 'Read every difference').ok, true)
  as(store, 'admin')
  return sent.proposalId
}

test('the designer runs alone in demonstration mode and opens on the three panels', () => {
  const store = standalone()
  assert.equal(store.meta.mode, 'demo')
  assert.equal(store.getState().role, 'admin')
  const html = page(store)
  for (const heading of ['Outline', 'Step palette', 'Canvas', 'Step inspector', 'Check and simulate', 'Ask for a change in plain English', 'Review and activation']) assert.match(html, new RegExp(heading))
  assert.match(html, /aria-label="Workflow flowchart"/)
  assert.doesNotMatch(html, /undefined|\[object Object\]|NaN/)
  as(store, 'registrar')
  assert.doesNotMatch(page(store), /undefined|\[object Object\]|NaN/)
})

test('a staff user drafts and edits steps and links through the bindings, and a failed edit changes nothing', () => {
  const store = standalone()
  const { click, submit } = store.meta.bindings
  click['workflow-select'](store, { dataset: { id: 'seats' } })
  assert.equal(store.getState().workflow.selectedId, 'seats')
  click['workflow-add-element'](store, { dataset: { id: 'check-prerequisites' } })
  assert.equal(store.getState().workflow.selectedId, 'check-prerequisites')
  assert.ok(draft(store).graph.edges.some((edge) => edge.source === 'seats' && edge.target === 'check-prerequisites'))
  submit['workflow-new-step'](store, form({ label: 'Wait for the instructor', kind: 'task' }))
  assert.equal(node(store, 'wait-for-the-instructor').kind, 'task')
  submit['workflow-step'](store, form({ label: 'Check open seats', kind: 'task', owner: 'Registrar office', description: 'Seats in the section' }, { id: 'seats' }))
  assert.equal(node(store, 'seats').label, 'Check open seats')
  submit['workflow-link'](store, form({ target: 'done', label: 'full' }, { id: 'seats' }))
  const link = draft(store).graph.edges.find((edge) => edge.source === 'seats' && edge.target === 'done')
  assert.equal(link.label, 'full')
  click['workflow-unlink'](store, { dataset: { id: link.id } })
  assert.ok(!draft(store).graph.edges.some((edge) => edge.id === link.id))
  const before = JSON.stringify(draft(store))
  assert.equal(submit['workflow-step'](store, form({ label: ' ', kind: 'task', owner: '', description: '' }, { id: 'seats' })).code, 'WORKFLOW_EDIT_REJECTED')
  assert.equal(JSON.stringify(draft(store)), before)
  assert.match(page(store), /Give the step a name/)
  click['workflow-remove'](store, { dataset: { id: 'wait-for-the-instructor' } })
  assert.equal(node(store, 'wait-for-the-instructor'), undefined)

  // Graph gestures: start link from selected node, click target node, then edit link label inline.
  click['workflow-select'](store, { dataset: { id: 'advisor' } })
  click['workflow-link-start'](store)
  submit['workflow-link-draft'](store, form({ label: 'escalate' }))
  click['workflow-canvas-node'](store, { dataset: { id: 'done' } })
  assert.equal(store.getState().workflow.canvasZoom, 1)
  click['workflow-zoom-in'](store)
  assert.equal(store.getState().workflow.canvasZoom, 1.2)
  click['workflow-zoom-out'](store)
  assert.equal(store.getState().workflow.canvasZoom, 1)
  click['workflow-zoom-reset'](store)
  assert.equal(store.getState().workflow.canvasZoom, 1)
  const added = draft(store).graph.edges.find((edge) => edge.source === 'advisor' && edge.target === 'done')
  assert.ok(added)
  assert.equal(added.label, 'escalate')
  click['workflow-edge-edit'](store, { dataset: { id: added.id } })
  submit['workflow-edge-label'](store, form({ label: 'approved path' }, { id: added.id }))
  assert.equal(draft(store).graph.edges.find((edge) => edge.id === added.id).label, 'approved path')

  // Drag gesture on canvas updates node placement offsets.
  const dragEl = { dataset: { id: 'request' }, setPointerCapture() {}, releasePointerCapture() {} }
  store.meta.bindings.pointerdown['workflow-drag-start'](store, dragEl, { pointerId: 7, clientX: 120, clientY: 120 })
  store.meta.bindings.pointermove['workflow-drag-move'](store, dragEl, { pointerId: 7, clientX: 190, clientY: 170 })
  store.meta.bindings.pointerup['workflow-drag-end'](store, dragEl, { pointerId: 7, clientX: 190, clientY: 170 })
  const offset = store.getState().workflow.nodePositions.request
  assert.equal(offset, undefined)
  const persisted = store.getState().workflow.draft.ui?.nodePositions?.request
  assert.ok(persisted.x > 0)
  assert.ok(persisted.y > 0)
})

test('the simulation steps the draft one step at a time, follows the chosen approval outcome and changes nothing', () => {
  const store = standalone()
  const before = JSON.stringify(draft(store))
  store.meta.bindings.submit['workflow-sim-start'](store, form({ outcome: 'declined' }))
  for (let index = 0; index < 10 && store.getState().workflow.simulation.run.state !== 'complete'; index++) store.meta.bindings.click['workflow-sim-step'](store)
  assert.deepEqual(store.getState().workflow.simulation.log.map((entry) => entry.nodeId), ['request', 'seats', 'advisor', 'declined'])
  assert.equal(JSON.stringify(draft(store)), before)
  assert.match(page(store), /The simulation reached the end of the workflow/)
  store.startWorkflowSimulation('approved')
  while (store.getState().workflow.simulation.run.state !== 'complete') store.stepWorkflowSimulation()
  assert.deepEqual(store.getState().workflow.simulation.log.map((entry) => entry.nodeId), ['request', 'seats', 'advisor', 'registrar', 'enroll', 'tell', 'done'])
  assert.equal(store.startWorkflowSimulation('maybe').code, 'NOT_READY')
})

test('a plain-English change request shows a reviewable diff and is applied only when the person applies it', () => {
  const store = standalone()
  const before = JSON.stringify(draft(store))
  const result = store.meta.bindings.submit['workflow-change'](store, form({ request: 'Add notify the advisor after advisor approves' }))
  assert.equal(result.ok, true)
  assert.equal(JSON.stringify(draft(store)), before, 'nothing applied automatically')
  const html = page(store)
  assert.match(html, /A new notification step “Notify the advisor” is added\./)
  assert.match(html, /“Advisor approves” now leads to “Notify the advisor”\./)
  assert.match(html, /data-action="workflow-apply-change"/)
  store.meta.bindings.click['workflow-apply-change'](store)
  assert.ok(node(store, 'notify-the-advisor'))
  assert.equal(store.getState().ledger.at(-1).action, 'workflow.change_applied')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  // Discarding leaves the draft as it was.
  store.requestWorkflowChange('Rename done to Closed')
  const kept = JSON.stringify(draft(store))
  store.discardWorkflowChange()
  assert.equal(JSON.stringify(draft(store)), kept)
  assert.equal(store.getState().workflow.change, null)
})

test('voice assist control is present and safely falls back when speech APIs are unavailable', () => {
  const store = standalone()
  const html = page(store)
  assert.match(html, /data-action="workflow-voice-input"/)
  const out = store.meta.bindings.click['workflow-voice-input'](store)
  assert.equal(out.ok, false)
  assert.equal(out.code, 'VOICE_NOT_AVAILABLE')
  assert.match(page(store), /Voice input is not available in this environment\./)
})

test('voice transcript proposes a change and requires an explicit confirmation phrase to apply', () => {
  const store = standalone()
  assert.equal(isVoiceApplyConfirmation('Apply this change'), true)
  assert.equal(isVoiceApplyConfirmation('confirm apply'), true)
  assert.equal(isVoiceApplyConfirmation('yes apply.'), true)
  assert.equal(isVoiceApplyConfirmation('apply'), false)
  assert.ok(VOICE_APPLY_PATTERNS.includes('apply this change'))

  const before = JSON.stringify(draft(store))
  const proposed = store.handleWorkflowVoiceTranscript('Add notify the advisor after advisor approves')
  assert.equal(proposed.ok, true)
  assert.equal(JSON.stringify(draft(store)), before, 'proposal from voice does not auto-apply')
  assert.match(page(store), /Proposed change ready\. Say “Apply this change” or use the Apply button\./)
  assert.ok(store.getState().workflow.change?.proposal)

  const applied = store.handleWorkflowVoiceTranscript('Apply this change')
  assert.equal(applied.ok, true)
  assert.ok(node(store, 'notify-the-advisor'))
  assert.match(page(store), /Applied the proposed change from voice confirmation\./)
})

test('voice disambiguation prompts when a step phrase matches multiple labels', () => {
  const store = standalone()
  const matches = stepMatchesForPhrase(draft(store), 'tell the student')
  assert.ok(matches.length > 1)

  const ambiguous = store.handleWorkflowVoiceTranscript('Remove student')
  assert.equal(ambiguous.ok, false)
  assert.equal(ambiguous.code, 'VOICE_AMBIGUOUS_STEP')
  assert.match(page(store), /I found multiple step matches for/)
})

test('a change request that would skip or route around an approval is refused or blocked and cannot be applied', () => {
  const store = standalone()
  store.requestWorkflowChange('Skip the registrar approves step')
  assert.match(page(store), /cannot remove or skip an approval/)
  store.requestWorkflowChange('Connect check seats to add the course to the schedule')
  assert.equal(store.getState().workflow.change.proposal.blocked, true)
  assert.match(page(store), /The step “Add the course to the schedule” can run without passing an approval\./)
  assert.match(page(store), /data-action="workflow-apply-change" disabled/)
  const before = JSON.stringify(draft(store))
  assert.equal(store.applyWorkflowChange().ok, false)
  assert.equal(JSON.stringify(draft(store)), before)
})

test('a workflow is sent for review, cannot be edited while the registrar has it, and activates only after approval', () => {
  const store = standalone()
  assert.equal(store.activateWorkflow().code, 'WORKFLOW_REVIEW_REQUIRED', 'no activation without review')
  assert.doesNotMatch(page(store), /data-action="workflow-activate"/)
  const sent = store.meta.bindings.click['workflow-submit'](store)
  assert.equal(sent.ok, true)
  assert.equal(reviewStatus(store.getState()), 'in_review')
  assert.equal(store.updateWorkflowStep('seats', { label: 'Sneaky edit' }).code, 'WORKFLOW_IN_REVIEW')
  assert.equal(store.activateWorkflow().code, 'WORKFLOW_REVIEW_REQUIRED', 'no activation while in review')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Looks right').code, 'POLICY_DENIED', 'the designer cannot approve their own workflow')
  as(store, 'registrar')
  assert.match(page(store), /Review the workflow “Late course add”/)
  assert.equal(store.activateWorkflow().code, 'POLICY_DENIED', 'the reviewer cannot activate')
  assert.equal(store.decide(sent.proposalId, 'approve', 'The registrar gate is in place').ok, true)
  as(store, 'admin')
  assert.equal(reviewStatus(store.getState()), 'approved')
  assert.match(page(store), /data-action="workflow-activate"/)
  const activated = store.meta.bindings.click['workflow-activate'](store)
  assert.equal(activated.ok, true)
  assert.equal(activated.activation.digest, digestFlowWorkspace(draft(store)))
  assert.equal(reviewStatus(store.getState()), 'active')
  assert.equal(store.getState().ledger.at(-1).action, 'workflow.activated')
})

test('an edit after approval needs a new review, and a declined version cannot activate', () => {
  const store = standalone()
  review(store)
  store.updateWorkflowStep('done', { label: 'Closed' })
  assert.equal(reviewStatus(store.getState()), 'stale')
  const refused = store.activateWorkflow()
  assert.equal(refused.code, 'WORKFLOW_REVIEW_REQUIRED')
  assert.equal(refused.errors[0].code, 'REVIEW_STALE')
  const declined = standalone()
  review(declined, 'reject')
  assert.equal(reviewStatus(declined.getState()), 'rejected')
  assert.equal(declined.activateWorkflow().code, 'WORKFLOW_REVIEW_REQUIRED')
  assert.match(page(declined), /Declined: Read every difference/)
})

test('a draft that bypasses an approval gate cannot be sent for review or activated', () => {
  const store = standalone()
  store.linkWorkflowSteps('seats', 'enroll', 'fast track')
  assert.match(page(store), /can run without passing an approval/)
  assert.equal(store.submitWorkflowForReview().code, 'WORKFLOW_INVALID')
  assert.equal(store.getState().workflow.request, null)
  assert.equal(store.activateWorkflow().code, 'WORKFLOW_REVIEW_REQUIRED')
  // Demoting the required registrar gate to a task is caught the same way.
  const demoted = standalone()
  demoted.updateWorkflowStep('registrar', { kind: 'task' })
  assert.equal(demoted.submitWorkflowForReview().code, 'WORKFLOW_INVALID')
  assert.match(page(demoted), /The required approval “Registrar approves” is no longer an approval\./)
})

test('keyboard operation: every control is a native button, field or form, and nothing depends on a pointer', () => {
  const store = standalone()
  store.requestWorkflowChange('Add notify the advisor after advisor approves')
  store.startWorkflowSimulation('approved')
  const html = page(store)
  // Every element with an action is a button, so Enter and Space operate it.
  const actions = [...html.matchAll(/<(\w+)[^>]*data-action="workflow-[^"]+"/g)].map((match) => match[1])
  assert.ok(actions.length > 10)
  assert.deepEqual([...new Set(actions)], ['button'])
  assert.ok(!/<button(?![^>]*type=)[^>]*data-action="workflow-/.test(html), 'action buttons declare type="button"')
  // Every form submits with Enter through its own submit button.
  for (const [whole, name] of html.matchAll(/<form[^>]*data-form="(workflow-[^"]+)"[\s\S]*?<\/form>/g)) assert.match(whole, /type="submit"/, name)
  // No pointer-only handlers, no positive tabindex, nothing clickable that is not focusable.
  assert.doesNotMatch(html, /onclick|onmousedown|tabindex="[1-9]/)
  assert.doesNotMatch(html, /<(div|span|li)[^>]*data-action=/)
  // The selected step is announced, not only coloured.
  assert.match(html, /data-action="workflow-select" data-id="request" aria-current="true"/)
  assert.match(html, /data-id="request"[^>]*aria-pressed="true"/)
})

test('labels: every field has a visible label, every button has a name, and every panel has a heading', () => {
  const store = standalone()
  store.requestWorkflowChange('Add notify the advisor after advisor approves')
  const html = page(store)
  const main = html.slice(html.indexOf('id="wf-h"'))
  const fields = [...main.matchAll(/<(input|select|textarea)\b([^>]*)>/g)]
  assert.ok(fields.length >= 8)
  for (const [, tag, attrs] of fields) {
    const id = /id="([^"]+)"/.exec(attrs)?.[1]
    assert.ok(id, `${tag} has an id`)
    assert.match(main, new RegExp(`<label for="${id}">[^<]+</label>`), `${id} has a label`)
  }
  for (const [, attrs, content] of main.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)) {
    assert.ok(content.replace(/<[^>]+>/g, '').trim() || /aria-label="[^"]+"/.test(attrs), `button has a name: ${attrs}`)
  }
  for (const id of ['wf-outline-h', 'wf-canvas-h', 'wf-inspector-h', 'wf-checks-h', 'wf-change-h', 'wf-review-h']) assert.match(main, new RegExp(`aria-labelledby="${id}"`))
  assert.match(main, /aria-label="Remove the link to [^"]+"/)
})

test('the bootstrap restores focus to the same control after a re-render', () => {
  // The kernel finds a control again by data-action plus its key attributes; every designer control carries a stable one.
  const html = page(standalone())
  for (const match of html.matchAll(/<button[^>]*data-action="(workflow-(?:select|add-element|remove|unlink))"([^>]*)>/g)) assert.match(match[2], /data-id="[^"]+"/, match[1])
  for (const id of ['wf-change-text', 'wf-step-label', 'wf-sim-outcome']) assert.match(html, new RegExp(`id="${id}"`))
  // Adding a step is now the wizard (8.2.34): its start button replaces the old new-step name field.
  assert.match(html, /<button type="button" class="btn btn--primary" data-action="workflow-step-wizard-start">Start adding a step<\/button>/)
})

test('every sentence comes from the message catalog with whole-sentence templates and locale dates', () => {
  assert.equal(say('view.stage', { number: 2 }), 'Stage 2')
  assert.equal(say('view.stage', { number: 2 }, 'fr-CA'), 'Stage 2', 'an untranslated language falls back to English')
  assert.equal(say('no.such.key'), 'no.such.key')
  for (const template of Object.values(WORKFLOW_MESSAGES.en)) assert.ok(!/\{\w+\}\{\w+\}/.test(template), template)
  const store = standalone()
  store.checkWorkflow()
  assert.match(page(store), /Last checked Dec 4, 2026/)
})

test('platform mode reads owned drafts and work units and offers explicit server commands', async () => {
  const calls = []
  const fetchImpl = async (url, options = {}) => {
    calls.push([options.method || 'GET', new URL(url).pathname])
    if (url.endsWith('/v1/platform/auth/session')) return { status: 200, json: async () => ({ actor: { id: 'staff-1', roles: ['institution-admin'] } }) }
    if (url.endsWith('/v1/platform/workflows/drafts')) return { status: 200, json: async () => ({ drafts: [] }) }
    if (url.endsWith('/v1/platform/work-units')) return { status: 200, json: async () => ({ workUnits: [{ id: 'registration.add', label: '<b>Add a course</b>', effect: 'write', implemented: true }] }) }
    return { status: 404, json: async () => ({ error: { code: 'NOT_FOUND' } }) }
  }
  const store = createHost({ modules, platform: { url: 'https://college.example', fetchImpl } })
  await store.ready
  assert.equal(store.meta.mode, 'platform')
  const html = page(store)
  assert.match(html, /&lt;b&gt;Add a course&lt;\/b&gt;/, 'server text is escaped')
  assert.match(html, /Create a workflow draft/)
  assert.deepEqual(WORKFLOW_API_GAPS, [])
  assert.equal(calls.length, 3)
  assert.ok(calls.every(([method]) => method === 'GET'))
  assert.equal(workflowApi.allows('/v1/platform/workflows/drafts', 'POST'), true)
  assert.equal(workflowApi.allows('/v1/platform/ai/route', 'POST'), true)
  for (const path of ['/v1/platform/proposals', '/v1/platform/state/workflow', '/v1/platform/workflows/drafts/id/execute']) assert.equal(workflowApi.allows(path, 'POST'), false)

})

test('platform mode gives the reviewer the server decision inbox, where proposals are decided', async () => {
  const fetchImpl = async (url) => {
    if (url.endsWith('/v1/platform/auth/session')) return { status: 200, json: async () => ({ actor: { id: 'registrar-1', roles: ['registrar'] } }) }
    return { status: 200, json: async () => ({ queue: [], recent: [] }) }
  }
  const store = createHost({ modules, platform: { url: 'https://college.example', fetchImpl } })
  await store.ready
  assert.equal(store.getState().role, 'registrar')
  assert.match(page(store), /No decisions are waiting/)
  assert.equal(store.meta.platform.registrar.domain.allows('/v1/platform/proposals/p-1/approve', 'POST'), true)
})

test('the package draws no page itself, holds no colour and keeps nothing in browser storage', () => {
  for (const name of readdirSync(new URL('.', import.meta.url)).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js'))) {
    const src = readFileSync(new URL(name, import.meta.url), 'utf8')
    assert.ok(!/\.innerHTML\s*=/.test(src), `${name} writes innerHTML`)
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(src.replace(/\/\/.*$/gm, '')), `${name} holds a colour value`)
    assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(src), `${name} uses browser storage`)
  }
})
