import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { FLOW_NODE_KINDS, diffFlowDesignerWorkspaces } from '@highered/flow-designer'
import { WIZARD_MESSAGES } from '@highered/shared-ui'
import { workflowDesignerModule, workflowReviewerModule } from './index.js'
import { STEP_WIZARD_ACTIONS, STEP_WIZARD_PREFIX, stepSteps, valuesFromAnswers } from './step-wizard.js'
import { STEP_MESSAGES } from './step-copy.js'

// Step 8.2.34: adding a workflow step is a wizard; editing a step stays inline. These tests drive the real click bindings and compare
// the draft and the proposed differences with what the old forms (the new-step form, then the inspector form) produced.

const clock = () => new Date('2026-12-04T14:00:00Z')
const standalone = (preferences) => createHost({ modules: [workflowDesignerModule, workflowReviewerModule], clock, ...(preferences ? { preferences } : {}) })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const wizardHtml = (store) => /<div class="stack" data-step-wizard[\s\S]*?<\/section><\/div>/.exec(page(store))?.[0] ?? ''
const stepOf = (store) => /data-wizard-step="([^"]+)"/.exec(wizardHtml(store))?.[1]
const draft = (store) => store.getState().workflow.draft
let typed = null
const click = (store, action, data = {}) => store.meta.bindings.click[action](store, {
  dataset: { action, ...data },
  closest: () => ({ querySelector: () => (typed ? { dataset: { wizardInput: typed.id }, value: typed.value } : null) }),
}, { focusAfter() {}, focusMain() {} })
const wz = (store, name, data) => click(store, `${STEP_WIZARD_PREFIX}${name}`, data)
const typeNext = (store, value) => { typed = { id: stepOf(store), value }; const result = wz(store, 'next'); typed = null; return result }
const ready = (preferences) => { const store = standalone(preferences); click(store, 'workflow-step-wizard-start'); return store }
const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: (key) => (key in values ? { value: values[key] } : null) } })
const answerAll = (store, { label, kind, owner = '', description = '' }) => {
  typeNext(store, label)
  wz(store, 'pick', { value: kind }); wz(store, 'next')
  if (owner) typeNext(store, owner); else wz(store, 'skip')
  if (description) typeNext(store, description); else wz(store, 'skip')
}
const added = (store, id) => draft(store).graph.nodes.find((node) => node.id === id)

test('adding a step is a wizard: a start card, progress, one question per step, Back, Skip on the optional ones and a Review step', () => {
  const store = standalone()
  const first = page(store)
  assert.match(first, /data-action="workflow-step-wizard-start">Start adding a step</)
  assert.doesNotMatch(first, /data-form="workflow-new-step"|id="wf-new-label"/)
  assert.match(first, /data-form="workflow-step"/, 'editing an existing step stays inline')
  click(store, 'workflow-step-wizard-start')
  assert.equal(stepOf(store), 'label')
  assert.match(wizardHtml(store), /Step 1 of 5/); assert.match(wizardHtml(store), /role="progressbar"/)
  assert.doesNotMatch(wizardHtml(store), /data-action="wz-/, 'the buttons are namespaced')
  assert.equal(click(store, `${STEP_WIZARD_PREFIX}next`).ok, true)
  assert.match(wizardHtml(store), /Answer this question to continue/, 'Next cannot pass an empty name')
  assert.equal(stepOf(store), 'label')
  typeNext(store, 'Wait for the instructor')
  assert.equal(stepOf(store), 'kind')
  assert.match(wizardHtml(store), /aria-pressed="true"[^>]*>Task</, 'the kind starts where the old list started')
  assert.equal((wizardHtml(store).match(/data-action="wf-step-wz-pick"/g) ?? []).length, FLOW_NODE_KINDS.length)
  wz(store, 'next'); assert.equal(stepOf(store), 'owner')
  assert.match(wizardHtml(store), /Optional/); assert.match(wizardHtml(store), /wf-step-wz-skip/)
  wz(store, 'back'); assert.equal(stepOf(store), 'kind')
  wz(store, 'next'); wz(store, 'skip'); wz(store, 'skip')
  assert.equal(stepOf(store), 'review')
  assert.match(wizardHtml(store), /Wait for the instructor/); assert.match(wizardHtml(store), /Not answered/)
  assert.match(wizardHtml(store), /after “[^”]+”/)
  wz(store, 'edit', { id: 'label' }); assert.equal(stepOf(store), 'label')
})

test('the wizard buttons use the package prefix and every shared wizard action is bound', () => {
  assert.equal(STEP_WIZARD_ACTIONS.length, 9)
  const store = standalone()
  for (const action of STEP_WIZARD_ACTIONS) assert.equal(typeof store.meta.bindings.click[action], 'function', action)
  assert.ok(STEP_WIZARD_ACTIONS.every((action) => action.startsWith('wf-step-wz-')))
  assert.ok(!STEP_WIZARD_ACTIONS.some((action) => action.startsWith('wz-')), 'no bare wz-* action that another wizard in the host could share')
})

test('Submit adds exactly the step the old new-step form added, for every kind', () => {
  for (const kind of FLOW_NODE_KINDS) {
    const old = standalone(), wizard = ready(), count = draft(wizard).graph.nodes.length
    old.meta.bindings.submit['workflow-new-step'](old, form({ label: ' Wait for the instructor ', kind }))
    answerAll(wizard, { label: ' Wait for the instructor ', kind })
    assert.equal(stepOf(wizard), 'review')
    assert.equal(draft(wizard).graph.nodes.length, count, 'nothing is added before Submit')
    const result = click(wizard, `${STEP_WIZARD_PREFIX}submit`)
    assert.equal(result.ok, true)
    assert.equal(JSON.stringify(draft(wizard)), JSON.stringify(draft(old)), kind)
    assert.equal(wizard.getState().workflow.selectedId, old.getState().workflow.selectedId)
    assert.equal(wizard.getState().workflow.stepWizard, null, 'the wizard closes after the step is added')
    assert.deepEqual(diffFlowDesignerWorkspaces(wizard.getState().workflow.baseline, draft(wizard)), diffFlowDesignerWorkspaces(old.getState().workflow.baseline, draft(old)))
  }
})

test('owner and description give the node the old new-step form plus the inspector save gave, as one edit', () => {
  const old = standalone(), wizard = ready()
  old.meta.bindings.submit['workflow-new-step'](old, form({ label: 'Check the room', kind: 'approval' }))
  old.meta.bindings.submit['workflow-step'](old, form({ label: 'Check the room', kind: 'approval', owner: 'Registrar office', description: 'Look at the seat map first' }, { id: 'check-the-room' }))
  answerAll(wizard, { label: 'Check the room', kind: 'approval', owner: 'Registrar office', description: 'Look at the seat map first' })
  assert.equal(click(wizard, `${STEP_WIZARD_PREFIX}submit`).ok, true)
  assert.equal(JSON.stringify(draft(wizard)), JSON.stringify(draft(old)))
  assert.deepEqual(added(wizard, 'check-the-room'), { id: 'check-the-room', label: 'Check the room', kind: 'approval', owner: 'Registrar office', description: 'Look at the seat map first' })
  assert.equal(wizard.getState().workflow.change, null)
})

test('valuesFromAnswers matches what the old controls held, and a skipped step is empty', () => {
  assert.deepEqual(valuesFromAnswers({ label: ' A ', kind: 'task' }), { label: 'A', kind: 'task', owner: '', description: '' })
  assert.deepEqual(valuesFromAnswers({}), { label: '', kind: 'task', owner: '', description: '' })
})

test('validation is the old form: a blank name cannot be added, and a refused edit changes nothing', () => {
  const wizard = ready()
  typed = { id: 'label', value: '   ' }; wz(wizard, 'next'); typed = null
  assert.equal(stepOf(wizard), 'label', 'a blank name cannot pass Next')
  const before = JSON.stringify(draft(wizard))
  assert.equal(JSON.stringify(draft(wizard)), before)
  // Submit with no name stays on Review, marks the name Needed and changes nothing, as the old form's refusal changed nothing.
  assert.equal(click(wizard, `${STEP_WIZARD_PREFIX}submit`).ok, false)
  assert.equal(stepOf(wizard), 'review'); assert.match(wizardHtml(wizard), /Needed/); assert.match(wizardHtml(wizard), /Some required answers are missing/)
  assert.equal(JSON.stringify(draft(wizard)), before)
  const old = standalone()
  assert.equal(old.meta.bindings.submit['workflow-new-step'](old, form({ label: ' ', kind: 'task' })).code, 'WORKFLOW_EDIT_REJECTED')
  assert.equal(JSON.stringify(draft(old)), before)
  const bad = standalone()
  assert.equal(bad.addWorkflowStep({ label: 'X', kind: 'not-a-kind' }).code, 'WORKFLOW_EDIT_REJECTED')
})

test('the registrar having the draft still blocks adding a step, and the wizard keeps its answers', () => {
  const store = ready()
  const sent = store.submitWorkflowForReview(); assert.equal(sent.ok, true)
  answerAll(store, { label: 'Late step', kind: 'task' })
  const before = JSON.stringify(draft(store))
  const result = click(store, `${STEP_WIZARD_PREFIX}submit`)
  assert.equal(result.ok, false); assert.equal(result.code, 'WORKFLOW_IN_REVIEW')
  assert.equal(JSON.stringify(draft(store)), before)
  assert.equal(stepOf(store), 'review', 'the answers are kept')
})

test('Save and finish later keeps the answers in memory, closes the wizard, and Continue resumes it', () => {
  const store = ready(), count = draft(store).graph.nodes.length
  typeNext(store, 'Half done')
  wz(store, 'later')
  assert.equal(wizardHtml(store), '')
  assert.match(page(store), /Your answers are kept in this session only\. Nothing has been added\./)
  assert.match(page(store), />Continue adding a step</)
  assert.equal(draft(store).graph.nodes.length, count)
  click(store, 'workflow-step-wizard-start')
  assert.equal(stepOf(store), 'kind')
  assert.match(wizardHtml(store), /Half done|Step 2 of 5/)
})

test('Help me choose explains and never picks (G-037)', () => {
  const store = ready()
  typeNext(store, 'Decide')
  const before = store.getState().workflow.stepWizard.answers
  wz(store, 'help')
  assert.match(wizardHtml(store), /Help with this question/); assert.match(wizardHtml(store), /Which fits is your decision/)
  assert.deepEqual(store.getState().workflow.stepWizard.answers, before)
  assert.equal((wizardHtml(store).match(/aria-pressed="true"/g) ?? []).length, 1)
  wz(store, 'help-close'); assert.doesNotMatch(wizardHtml(store), /Help with this question/)
})

test('the words are en-US and es-US keys with the same names, and Spanish renders', () => {
  const en = STEP_MESSAGES['en-US'], es = STEP_MESSAGES['es-US']
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  assert.deepEqual(Object.keys(es.kinds).sort(), Object.keys(en.kinds).sort())
  for (const kind of FLOW_NODE_KINDS) assert.ok(en.kinds[kind] && es.kinds[kind], kind)
  const store = ready({ language: 'es-US', locale: 'es-US' })
  assert.match(wizardHtml(store), /Paso 1 de 5/); assert.match(wizardHtml(store), /¿Cómo se llama el paso\?/)
  typeNext(store, 'Esperar'); assert.match(wizardHtml(store), />Tarea</); assert.match(wizardHtml(store), new RegExp(WIZARD_MESSAGES['es-US'].next))
  assert.deepEqual(stepSteps('es-US').map((step) => step.id), ['label', 'kind', 'owner', 'description'])
  assert.doesNotMatch(page(store), /undefined|\[object Object\]|NaN/)
})

test('typed text is escaped and the field limits are the old form limits', () => {
  const store = ready()
  typeNext(store, '<img src=x onerror=alert(1)>')
  assert.doesNotMatch(wizardHtml(store), /<img src=x/)
  const steps = stepSteps('en-US')
  assert.deepEqual(steps.map((step) => [step.id, step.required, step.maxLength ?? null]), [['label', true, 120], ['kind', true, null], ['owner', false, 120], ['description', false, 500]])
  assert.match(page(ready()), /maxlength="120"/)
})
