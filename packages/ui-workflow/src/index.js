import { definePart, defineModule, personOf, roleOf, routeAssistant } from '@highered/ui-kernel'
import { apiRequests, decisionInboxRoute, decisionQueueIntent, renderDecisionInbox, requestResources, requestsPart } from '@highered/ui-requests'
import {
  activateFlow, addFlowNode, advanceFlowDesignerSimulation, applyFlowChangeProposal, connectFlowNodes, createFlowDesignerSimulation,
  diffFlowDesignerWorkspaces, disconnectFlowNodes, proposeFlowChangeFromText, removeFlowNode, submitFlowForReview, updateFlowNode, validateFlowDesignerWorkspace,
} from '@highered/flow-designer'
import { WORKFLOW_ERRORS, changeText, problemText, say } from './messages.js'
import { checksOf, kindOf, labelsOf, reviewProposalOf, reviewStatus } from './model.js'
import { SAMPLE_ELEMENTS, sampleWorkflow } from './sample.js'
import { renderDesigner } from './views.js'
import { STEP_WIZARD_ACTIONS, STEP_WIZARD_ID, STEP_WIZARD_PREFIX, STEP_WIZARD_START, buildStepWizard, nextStepWizard, submitStepWizard } from './step-wizard.js'
import { stepLocaleOf } from './step-copy.js'
import { workflowApi, workflowResources } from './api.js'

export { WORKFLOW_MESSAGES, WORKFLOW_ERRORS, changeText, formatWhen, problemText, say } from './messages.js'
export { orderedSteps, reviewStatus, stagesOf } from './model.js'
export { SAMPLE_ELEMENTS, sampleWorkflow } from './sample.js'
export { renderDesigner } from './views.js'
export { WORKFLOW_API_GAPS, workflowApi, workflowResources } from './api.js'
export { STEP_WIZARD_ACTIONS, STEP_WIZARD_ID, STEP_WIZARD_PREFIX, STEP_WIZARD_START, buildStepWizard, nextStepWizard, stepSteps, submitStepWizard, valuesFromAnswers } from './step-wizard.js'
export { STEP_MESSAGES, stepLocaleOf } from './step-copy.js'

const field = (form, name) => String(form.elements.namedItem(name)?.value ?? '').trim()
const normalizeVoice = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
const VOICE_APPLY_PATTERNS = Object.freeze(['apply this change', 'confirm apply', 'yes apply'])
const isVoiceApplyConfirmation = (text) => VOICE_APPLY_PATTERNS.includes(normalizeVoice(text))
const MIN_CANVAS_ZOOM = 0.6
const MAX_CANVAS_ZOOM = 1.8
const CANVAS_ZOOM_STEP = 0.2
const clampCanvasZoom = (value) => Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, Number(value) || 1))
const stepMatchesForPhrase = (draft, phrase) => {
  const tokens = normalizeVoice(phrase).split(' ').filter(Boolean)
  if (!tokens.length) return []
  const labels = draft?.graph?.nodes?.map((node) => String(node.label || '').trim()).filter(Boolean) || []
  return labels.filter((label) => tokens.every((token) => normalizeVoice(label).includes(token)))
}

const layoutPositions = (draft) => draft?.ui?.nodePositions || {}

export { isVoiceApplyConfirmation, VOICE_APPLY_PATTERNS, stepMatchesForPhrase }

/** What the registrar reads: the version, every difference from the active version, and the checks it passed. */
const reviewProposal = ({ id, workspace, baseline, review, now }) => {
  const changes = diffFlowDesignerWorkspaces(baseline, workspace)
  return {
    id, kind: 'workflow-change', title: say('proposal.title', { title: workspace.title }), subjectName: workspace.title, subjectIsYou: false,
    requestedAt: now, due: '5d', status: 'pending', approverRole: 'registrar', scopes: [],
    plan: changes.length ? changes.map(changeText) : [say('proposal.none')],
    rationale: [say('proposal.summary', { title: workspace.title, count: changes.length })],
    citations: [`Workflow ${workspace.id}`, `Version ${review.digest}`],
    impact: {
      steps: workspace.graph.nodes.length,
      approvals: workspace.graph.nodes.filter((node) => kindOf(node) === 'approval').length,
      'record changes': workspace.graph.nodes.filter((node) => kindOf(node) === 'action').length,
      differences: changes.length,
    },
    trace: [
      { rule: 'Every record change and notification sits behind an approval', outcome: 'pass' },
      { rule: 'The required approval steps are still approvals', outcome: 'pass' },
      { rule: 'The person who designs a workflow cannot approve it', outcome: 'pass' },
    ],
    decision: null, closedReason: null,
    timeline: [
      { at: now, label: say('proposal.asked', { person: personOf('admin') }) },
      { at: now, label: say('proposal.policy') },
    ],
  }
}

const freshWorkflow = () => {
  const draft = sampleWorkflow()
  return {
    draft,
    baseline: draft,
    selectedId: draft.graph.nodes[0].id,
    simulation: null,
    change: null,
    request: null,
    activation: null,
    activeWorkspace: null,
    nodePositions: {},
    canvasZoom: 1,
    drag: null,
    linkDraft: null,
    edgeDraft: null,
    checkedAt: null,
    problem: null,
    voice: { status: 'idle', message: '' },
    stepWizard: null,
  }
}

/**
 * Workflow domain: a staff member drafts and edits a workflow, checks and
 * simulates it, asks for changes in plain English (shown as a diff, applied
 * only on request), and sends it to the registrar. Activation follows only an
 * approval of the exact version, through the requests domain's review queue.
 */
const FOCUS_AFTER = ['next', 'back', 'skip', 'edit']
// A wizard button: it changes only the wizard's own state. Nothing is added until Submit on Review, and then through the same addWorkflowStep.
const stepWizardClick = (store, el, ui) => {
  const state = store.getState(), root = el.closest?.('[data-step-wizard]')
  const type = String(el.dataset.action).slice(STEP_WIZARD_PREFIX.length)
  const input = root?.querySelector?.('[data-wizard-input]')
  const text = input ? { id: input.dataset.wizardInput, value: input.value } : undefined
  if (type === 'submit') {
    const submitted = submitStepWizard(stepLocaleOf(state), state.workflow.stepWizard)
    if (!submitted.ok) return store.stepWizard({ type: 'invalid' })
    ui?.focusMain?.()
    const added = store.addWorkflowStep(submitted.values)
    if (added.ok) store.stepWizard({ type: 'clear' })
    return added
  }
  if (FOCUS_AFTER.includes(type)) ui?.focusAfter?.(`#${STEP_WIZARD_ID}-title`)
  return store.stepWizard({ type, value: el.dataset.value, id: el.dataset.id, text })
}

export const workflowPart = definePart({
  id: 'workflow',
  requires: [requestsPart],
  errors: WORKFLOW_ERRORS,
  state: () => ({ workflow: freshWorkflow() }),

  actions: (ctx) => {
    const wf = () => ctx.get().workflow
    const put = (patch, extra = {}) => ctx.set({ workflow: { ...wf(), ...patch }, ...extra })
    const setVoice = (status, message = '') => put({ voice: { status, message } })
    let activeRecognition = null
    const author = () => {
      if (!ctx.can('workflow.author')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      return null
    }
    const proposeChange = (request) => {
      const blocked = author()
      if (blocked) return blocked
      const { proposal, errors } = proposeFlowChangeFromText({ workspace: wf().draft, request, repositoryElements: wf().draft.repositoryElements || SAMPLE_ELEMENTS })
      put({ change: { proposal, errors } })
      return { ok: !errors.length, proposal, errors }
    }
    const applyProposedChange = () => {
      const proposal = wf().change?.proposal
      if (!proposal) return { ok: false, code: 'NOT_READY' }
      const result = edit((draft) => applyFlowChangeProposal({ workspace: draft, proposal }), 'Change applied to the draft')
      if (result.ok) ctx.set(ctx.record('workflow.change_applied', wf().draft.id, proposal.request))
      else if (result.errors) put({ change: { ...wf().change, errors: result.errors } })
      return result
    }
    const handleVoiceTranscript = (transcript) => {
      const blocked = author()
      if (blocked) return blocked
      const text = String(transcript || '').trim()
      if (!text) {
        setVoice('error', 'Voice input was not understood. Please try again.')
        return { ok: false, code: 'VOICE_EMPTY' }
      }
      if (isVoiceApplyConfirmation(text)) {
        const applied = applyProposedChange()
        setVoice(applied.ok ? 'applied' : 'error', applied.ok ? 'Applied the proposed change from voice confirmation.' : 'No proposed change is ready to apply.')
        return applied
      }
      const input = globalThis.document?.querySelector?.('#wf-change-text')
      if (input) {
        input.value = text
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.focus()
      }
      const proposed = proposeChange(text)
      if (!proposed.ok) {
        const first = proposed.errors?.[0]
        if (first?.code === 'REQUEST_STEP_UNKNOWN' && typeof first?.phrase === 'string') {
          const matches = stepMatchesForPhrase(wf().draft, first.phrase)
          if (matches.length > 1) {
            setVoice('confirm', `I found multiple step matches for "${first.phrase}": ${matches.slice(0, 5).join(', ')}. Say the exact step name.`)
            return { ok: false, code: 'VOICE_AMBIGUOUS_STEP', matches }
          }
        }
        setVoice('error', first ? problemText(first, labelsOf(wf().draft)) : 'Could not propose a change from that voice request.')
        return proposed
      }
      setVoice('confirm', 'Proposed change ready. Say “Apply this change” or use the Apply button.')
      return proposed
    }
    /** Every edit goes through here: never while the registrar has it, and a failed check changes nothing. */
    const edit = (change, message) => {
      const blocked = author()
      if (blocked) return blocked
      if (reviewStatus(ctx.get()) === 'in_review') return ctx.refuse('WORKFLOW_IN_REVIEW')
      const result = change(wf().draft)
      if (result.errors.length) {
        put({ problem: result.errors[0] }, ctx.flash(problemText(result.errors[0], labelsOf(wf().draft)), 'warn'))
        return { ok: false, code: 'WORKFLOW_EDIT_REJECTED', errors: result.errors }
      }
      const selectedId = result.nodeId || (result.workspace.graph.nodes.some((node) => node.id === wf().selectedId) ? wf().selectedId : result.workspace.graph.nodes[0].id)
      const positions = Object.fromEntries(Object.entries(wf().nodePositions || {}).filter(([id]) => result.workspace.graph.nodes.some((node) => node.id === id)))
      put({ draft: result.workspace, selectedId, simulation: null, change: null, problem: null, nodePositions: positions, drag: null, linkDraft: null, edgeDraft: null }, ctx.flash(message))
      return { ok: true, nodeId: result.nodeId }
    }

    return {
      selectWorkflowStep(id) {
        if (!wf().draft.graph.nodes.some((node) => node.id === id)) return { ok: false, code: 'NOT_FOUND' }
        put({ selectedId: id })
        return { ok: true }
      },
      addWorkflowStep({ label, kind = 'task', owner, description, elementId } = {}) {
        const element = elementId ? (wf().draft.repositoryElements || []).find((item) => item.logical_id === elementId) : null
        if (elementId && !element) return { ok: false, code: 'NOT_FOUND' }
        // One edit: the step is added, and a description (which addFlowNode does not take) is set on it by the same check the inspector uses.
        return edit((draft) => {
          const added = addFlowNode(draft, { label: element?.name ?? label, kind: element?.kind ?? kind, owner, elementId: element?.logical_id, after: wf().selectedId })
          if (added.errors.length || !String(description ?? '').trim()) return added
          return { ...updateFlowNode(added.workspace, added.nodeId, { description }), nodeId: added.nodeId }
        }, 'Step added')
      },
      /** The add-a-step wizard (8.2.34). It changes only its own state; the draft changes only on Submit, through addWorkflowStep. */
      stepWizard(event = {}) {
        const blocked = author()
        if (blocked) return blocked
        const state = ctx.get(), locale = stepLocaleOf(state), stored = wf().stepWizard
        if (event.type === 'clear') { put({ stepWizard: null }); return { ok: true } }
        if (event.type === 'start') {
          const kept = stored?.answers ? stored : { step: 'label', answers: buildStepWizard(locale, null).answers }
          put({ stepWizard: { ...kept, open: true, error: null, help: false } })
          return { ok: true }
        }
        if (event.type === 'invalid') { const done = submitStepWizard(locale, stored); put({ stepWizard: done.ok ? stored : done.wizard }); return { ok: false, code: 'INVALID_INPUT' } }
        put({ stepWizard: nextStepWizard(locale, stored, event) })
        return { ok: true }
      },
      updateWorkflowStep(id, patch) { return edit((draft) => updateFlowNode(draft, id, patch), 'Step saved') },
      removeWorkflowStep(id) { return edit((draft) => removeFlowNode(draft, id), 'Step removed') },
      linkWorkflowSteps(source, target, label) { return edit((draft) => connectFlowNodes(draft, { source, target, label }), 'Link added') },
      unlinkWorkflowSteps(edgeId) { return edit((draft) => disconnectFlowNodes(draft, edgeId), 'Link removed') },
      startWorkflowLinkFromSelected() {
        const blocked = author()
        if (blocked) return blocked
        const state = wf()
        if (!state.selectedId) return { ok: false, code: 'NOT_READY' }
        put({ linkDraft: { sourceId: state.selectedId, label: 'then' }, edgeDraft: null })
        return { ok: true }
      },
      cancelWorkflowLinkDraft() {
        put({ linkDraft: null })
        return { ok: true }
      },
      setWorkflowLinkDraftLabel(label) {
        const state = wf()
        if (!state.linkDraft) return { ok: false, code: 'NOT_READY' }
        put({ linkDraft: { ...state.linkDraft, label: String(label || '').trim() || 'then' } })
        return { ok: true }
      },
      selectWorkflowCanvasNode(id) {
        const state = wf()
        if (state.drag?.justMovedId === id) {
          put({ drag: null })
          return { ok: true }
        }
        if (state.linkDraft?.sourceId && state.linkDraft.sourceId !== id) {
          const linked = edit((draft) => connectFlowNodes(draft, { source: state.linkDraft.sourceId, target: id, label: state.linkDraft.label || 'then' }), 'Link added from canvas')
          if (linked.ok) put({ selectedId: id })
          return linked
        }
        return this.selectWorkflowStep(id)
      },
      editWorkflowEdgeLabel(edgeId) {
        const edge = wf().draft.graph.edges.find((item) => item.id === edgeId)
        if (!edge) return { ok: false, code: 'NOT_FOUND' }
        put({ edgeDraft: { edgeId, label: edge.label || 'then' }, linkDraft: null })
        return { ok: true }
      },
      cancelWorkflowEdgeEdit() {
        put({ edgeDraft: null })
        return { ok: true }
      },
      beginWorkflowNodeDrag(id, x, y, pointerId) {
        const blocked = author()
        if (blocked) return blocked
        const state = wf()
        const origin = state.nodePositions?.[id] || layoutPositions(state.draft)[id] || { x: 0, y: 0 }
        put({ drag: { nodeId: id, pointerId, startX: x, startY: y, originX: origin.x, originY: origin.y, moved: false }, linkDraft: null, edgeDraft: null })
        return { ok: true }
      },
      moveWorkflowNodeDrag(x, y, pointerId) {
        const state = wf()
        const drag = state.drag
        if (!drag || drag.pointerId !== pointerId) return { ok: false, code: 'NOT_READY' }
        const zoom = clampCanvasZoom(state.canvasZoom)
        const dx = (x - drag.startX) / zoom
        const dy = (y - drag.startY) / zoom
        const moved = drag.moved || Math.abs(x - drag.startX) + Math.abs(y - drag.startY) > 3
        const nodePositions = { ...state.nodePositions, [drag.nodeId]: { x: Math.max(0, drag.originX + dx), y: Math.max(0, drag.originY + dy) } }
        put({ nodePositions, drag: { ...drag, moved } })
        return { ok: true }
      },
      endWorkflowNodeDrag(pointerId) {
        const state = wf()
        const drag = state.drag
        if (!drag || drag.pointerId !== pointerId) return { ok: false, code: 'NOT_READY' }
        if (!drag.moved) {
          put({ drag: null })
          return { ok: true }
        }
        const position = state.nodePositions?.[drag.nodeId] || { x: drag.originX, y: drag.originY }
        const next = structuredClone(state.draft)
        next.ui = next.ui || {}
        next.ui.nodePositions = { ...(next.ui.nodePositions || {}), [drag.nodeId]: { x: Math.max(0, Number(position.x) || 0), y: Math.max(0, Number(position.y) || 0) } }
        const problems = validateFlowDesignerWorkspace(next)
        if (problems.length) return { ok: false, code: 'WORKFLOW_EDIT_REJECTED', errors: problems.map((message) => ({ code: 'WORKSPACE_INVALID', message })) }
        put({ draft: next, nodePositions: {}, drag: { justMovedId: drag.nodeId } })
        return { ok: true }
      },
      saveWorkflowEdgeLabel(edgeId, label) {
        return edit((draft) => {
          const next = structuredClone(draft)
          const edge = next.graph.edges.find((item) => item.id === edgeId)
          if (!edge) return { workspace: draft, errors: [{ code: 'NOT_FOUND' }] }
          edge.label = String(label || '').trim() || 'then'
          const problems = validateFlowDesignerWorkspace(next)
          return { workspace: next, errors: problems.map((message) => ({ code: 'WORKSPACE_INVALID', message })) }
        }, 'Link label saved')
      },

      zoomWorkflowCanvasIn() {
        put({ canvasZoom: clampCanvasZoom(wf().canvasZoom + CANVAS_ZOOM_STEP) })
        return { ok: true }
      },
      zoomWorkflowCanvasOut() {
        put({ canvasZoom: clampCanvasZoom(wf().canvasZoom - CANVAS_ZOOM_STEP) })
        return { ok: true }
      },
      resetWorkflowCanvasZoom() {
        put({ canvasZoom: 1 })
        return { ok: true }
      },

      checkWorkflow() {
        const checks = checksOf(wf().draft)
        const clean = !checks.structure.length && !checks.gates.length
        put({ checkedAt: ctx.nowIso() }, ctx.flash(clean ? 'The workflow passed every check' : 'The workflow has problems to fix', clean ? 'ok' : 'warn'))
        return { ok: clean, checks }
      },

      /** A simulation reads the draft and changes nothing. Approvals follow the outcome chosen for the run. */
      startWorkflowSimulation(outcome = 'approved') {
        if (!['approved', 'declined'].includes(outcome)) return { ok: false, code: 'NOT_READY' }
        const { simulation, errors } = createFlowDesignerSimulation({ workspace: wf().draft, scenario: { outcome } })
        if (errors.length) { put({}, ctx.flash(errors[0], 'warn')); return { ok: false, code: 'WORKFLOW_INVALID' } }
        put({ simulation: { outcome, run: simulation, log: [] } })
        return { ok: true }
      },
      stepWorkflowSimulation() {
        const current = wf().simulation
        if (!current) return { ok: false, code: 'NOT_READY' }
        const result = advanceFlowDesignerSimulation({
          workspace: wf().draft, simulation: current.run,
          evaluateNode: ({ node, scenario }) => (['approval', 'decision'].includes(kindOf(node)) ? { branch: scenario.outcome } : {}),
        })
        if (result.errors.length) return { ok: false, code: 'NOT_READY' }
        put({ simulation: { ...current, run: result.simulation, log: result.event ? [...current.log, { nodeId: result.event.nodeId, branch: result.event.result.branch || null }] : current.log } })
        return { ok: true, state: result.simulation.state }
      },
      resetWorkflowSimulation() { put({ simulation: null }); return { ok: true } },

      /** A plain-English request becomes a proposal with its diff. The draft is left exactly as it was. */
      requestWorkflowChange(request) {
        return proposeChange(request)
      },
      applyWorkflowChange() {
        return applyProposedChange()
      },
      discardWorkflowChange() { put({ change: null }); return { ok: true } },
      handleWorkflowVoiceTranscript(transcript) { return handleVoiceTranscript(transcript) },

      /**
       * Voice assist: transcribe a spoken request into a proposed change, then
       * require an explicit apply confirmation phrase before mutating the draft.
       */
      captureWorkflowVoiceInput() {
        const blocked = author()
        if (blocked) return blocked
        if (typeof globalThis.window === 'undefined' || typeof globalThis.document === 'undefined') {
          setVoice('error', 'Voice input is not available in this environment.')
          return { ok: false, code: 'VOICE_NOT_AVAILABLE' }
        }
        if (activeRecognition) {
          try { activeRecognition.stop() } catch {}
          activeRecognition = null
          setVoice('idle', 'Voice capture stopped.')
          return { ok: true, code: 'VOICE_STOPPED' }
        }
        const SpeechRecognitionCtor = globalThis.window.SpeechRecognition || globalThis.window.webkitSpeechRecognition
        if (!SpeechRecognitionCtor) {
          setVoice('error', 'Voice input is not available in this browser.')
          return { ok: false, code: 'VOICE_NOT_AVAILABLE' }
        }

        const recognition = new SpeechRecognitionCtor()
        activeRecognition = recognition
        recognition.lang = globalThis.document?.documentElement?.lang || 'en'
        recognition.interimResults = false
        recognition.maxAlternatives = 1

        recognition.onstart = () => setVoice('listening', 'Listening…')
        recognition.onerror = () => {
          activeRecognition = null
          setVoice('error', 'Voice input was not understood. Please try again.')
        }
        recognition.onend = () => {
          if (wf().voice.status === 'listening') setVoice('idle', '')
          activeRecognition = null
        }
        recognition.onresult = (event) => {
          handleVoiceTranscript(String(event?.results?.[0]?.[0]?.transcript || ''))
        }

        try {
          recognition.start()
          return { ok: true }
        } catch {
          activeRecognition = null
          setVoice('error', 'Voice input could not start. Please try again.')
          return { ok: false, code: 'VOICE_START_FAILED' }
        }
      },

      /** Send the exact draft to the registrar through the requests queue. A draft that fails a check is not sent. */
      submitWorkflowForReview() {
        const blocked = author()
        if (blocked) return blocked
        const status = reviewStatus(ctx.get())
        if (!['draft', 'rejected', 'stale'].includes(status)) return ctx.refuse(status === 'in_review' ? 'WORKFLOW_IN_REVIEW' : 'NOT_READY')
        const { review, errors } = submitFlowForReview({ workspace: wf().draft, author: personOf(ctx.role()), at: ctx.nowIso() })
        if (errors.length) return { ...ctx.refuse('WORKFLOW_INVALID'), errors }
        const proposal = reviewProposal({ id: ctx.newId('prop'), workspace: wf().draft, baseline: wf().activeWorkspace || wf().baseline, review, now: ctx.nowIso() })
        ctx.set({
          workflow: { ...wf(), request: { proposalId: proposal.id, digest: review.digest, author: review.author }, simulation: null, change: null },
          ...ctx.services.requests.propose(proposal),
          ...ctx.flash('Sent to the registrar for review'),
        })
        return { ok: true, proposalId: proposal.id }
      },

      /** Only an approved review of this exact content activates, and the checks run again at activation. */
      activateWorkflow() {
        if (!ctx.can('workflow.activate')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const state = ctx.get()
        const proposal = reviewProposalOf(state)
        const request = wf().request
        const review = proposal && request ? { status: proposal.status === 'approved' && reviewStatus(state) === 'approved' ? 'approved' : proposal.status, digest: request.digest, author: request.author, decisions: proposal.decision ? [{ reviewer: proposal.decision.by }] : [] } : null
        const { activation, errors } = activateFlow({ workspace: wf().draft, review, actor: personOf(ctx.role()), at: ctx.nowIso() })
        if (errors.length) return { ...ctx.refuse('WORKFLOW_REVIEW_REQUIRED'), errors }
        ctx.set({
          workflow: { ...wf(), activation, activeWorkspace: wf().draft },
          ...ctx.record('workflow.activated', wf().draft.id, say('view.active', { reviewer: activation.reviewedBy, when: activation.activatedAt })),
          ...ctx.flash('Workflow activated'),
        })
        return { ok: true, activation }
      },
    }
  },

  bindings: {
    click: {
      'workflow-select': (store, el) => store.selectWorkflowStep(el.dataset.id),
      'workflow-canvas-node': (store, el) => store.selectWorkflowCanvasNode(el.dataset.id),
      [STEP_WIZARD_START]: (store, el, ui) => { ui?.focusAfter?.(`#${STEP_WIZARD_ID}-title`); return store.stepWizard({ type: 'start' }) },
      ...Object.fromEntries(STEP_WIZARD_ACTIONS.map((action) => [action, stepWizardClick])),
      'workflow-add-element': (store, el) => store.addWorkflowStep({ elementId: el.dataset.id }),
      'workflow-remove': (store, el, ui) => { ui?.focusMain?.(); return store.removeWorkflowStep(el.dataset.id) },
      'workflow-unlink': (store, el, ui) => { ui?.focusMain?.(); return store.unlinkWorkflowSteps(el.dataset.id) },
      'workflow-link-start': (store) => store.startWorkflowLinkFromSelected(),
      'workflow-link-cancel': (store) => store.cancelWorkflowLinkDraft(),
      'workflow-edge-edit': (store, el) => store.editWorkflowEdgeLabel(el.dataset.id),
      'workflow-edge-edit-cancel': (store) => store.cancelWorkflowEdgeEdit(),
      'workflow-zoom-in': (store) => store.zoomWorkflowCanvasIn(),
      'workflow-zoom-out': (store) => store.zoomWorkflowCanvasOut(),
      'workflow-zoom-reset': (store) => store.resetWorkflowCanvasZoom(),
      'workflow-check': (store) => store.checkWorkflow(),
      'workflow-sim-step': (store) => store.stepWorkflowSimulation(),
      'workflow-sim-reset': (store, el, ui) => { ui?.focusAfter?.('#wf-sim-form button[type="submit"]'); return store.resetWorkflowSimulation() },
      'workflow-apply-change': (store, el, ui) => { ui?.focusAfter?.('#wf-change-text'); return store.applyWorkflowChange() },
      'workflow-discard-change': (store, el, ui) => { ui?.focusAfter?.('#wf-change-text'); return store.discardWorkflowChange() },
      'workflow-voice-input': (store, el, ui) => { ui?.focusAfter?.('#wf-change-text'); return store.captureWorkflowVoiceInput() },
      'workflow-submit': (store, el, ui) => { ui?.focusAfter?.('#wf-review-h'); return store.submitWorkflowForReview() },
      'workflow-activate': (store, el, ui) => { ui?.focusAfter?.('#wf-review-h'); return store.activateWorkflow() },
    },
    pointerdown: {
      'workflow-drag-start': (store, el, event) => {
        const id = el.dataset.id
        if (!id) return { ok: false, code: 'NOT_FOUND' }
        el.setPointerCapture?.(event.pointerId)
        return store.beginWorkflowNodeDrag(id, event.clientX, event.clientY, event.pointerId)
      },
    },
    pointermove: {
      'workflow-drag-move': (store, _el, event) => store.moveWorkflowNodeDrag(event.clientX, event.clientY, event.pointerId),
    },
    pointerup: {
      'workflow-drag-end': (store, el, event) => {
        el.releasePointerCapture?.(event.pointerId)
        return store.endWorkflowNodeDrag(event.pointerId)
      },
    },
    submit: {
      'workflow-new-step': (store, form) => store.addWorkflowStep({ label: field(form, 'label'), kind: field(form, 'kind') }),
      'workflow-step': (store, form) => store.updateWorkflowStep(form.dataset.id, { label: field(form, 'label'), kind: field(form, 'kind'), owner: field(form, 'owner'), description: field(form, 'description') }),
      'workflow-link': (store, form) => store.linkWorkflowSteps(form.dataset.id, field(form, 'target'), field(form, 'label')),
      'workflow-link-draft': (store, form) => store.setWorkflowLinkDraftLabel(field(form, 'label')),
      'workflow-edge-label': (store, form) => store.saveWorkflowEdgeLabel(form.dataset.id, field(form, 'label')),
      'workflow-sim-start': (store, form) => store.startWorkflowSimulation(field(form, 'outcome')),
      'workflow-change': (store, form) => store.requestWorkflowChange(field(form, 'request')),
    },
  },
})

export const WORKFLOW_ROUTES = Object.freeze({
  designer: Object.freeze({ id: 'designer', label: 'Workflow designer', icon: '⇄' }),
})

const designerIntent = { id: 'designer', match: /workflow|design|step|simulat|change|activate|review/, route: 'designer' }

/**
 * Workflow designer module. Without a platform API it runs the demonstration
 * workflow locally; with one, the platform owns drafts, simulation evidence,
 * independent review and configuration activation.
 */
export const workflowDesignerModule = defineModule({
  id: 'workflow-designer',
  requires: [workflowPart],
  role: roleOf('admin', 'designer'),
  routes: [WORKFLOW_ROUTES.designer],
  views: { designer: renderDesigner },
  grants: ['workflow.author', 'workflow.activate'],
  platform: { roles: ['institution-admin', 'policy-author'], routes: { designer: [workflowResources.drafts, workflowResources.elements] }, domain: workflowApi },
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Open the workflow designer”',
    hint: 'For example: open the designer, or simulate the workflow.',
    intents: [designerIntent],
  }),
  tour: [
    'Select a step in the outline or on the canvas, then change it in the inspector.',
    'Ask for a change in plain English. You see the differences first, and nothing changes until you apply it.',
    'Check and simulate the workflow, then send it to the registrar. It activates only after the registrar approves that exact version.',
  ],
})

/** The registrar reviews workflow versions in the decision inbox. On the platform API this is the server's decision inbox. */
export const workflowReviewerModule = defineModule({
  id: 'workflow-reviewer',
  requires: [workflowPart],
  role: roleOf('registrar', 'inbox'),
  routes: [decisionInboxRoute],
  views: { inbox: renderDecisionInbox },
  grants: [],
  platform: { roles: ['registrar', 'policy-reviewer'], routes: { inbox: [requestResources.inbox] }, domain: apiRequests },
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision.',
    intents: [decisionQueueIntent],
  }),
  tour: [
    'Open a workflow version from the inbox and read every difference from the active version.',
    'Approve or decline with a reason. The designer cannot approve their own workflow.',
  ],
})
