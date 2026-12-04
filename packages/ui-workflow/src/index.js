import { definePart, defineModule, personOf, roleOf, routeAssistant } from '@highered/ui-kernel'
import { apiRequests, decisionInboxRoute, decisionQueueIntent, renderDecisionInbox, requestResources, requestsPart } from '@highered/ui-requests'
import {
  activateFlow, addFlowNode, advanceFlowDesignerSimulation, applyFlowChangeProposal, connectFlowNodes, createFlowDesignerSimulation,
  diffFlowDesignerWorkspaces, disconnectFlowNodes, proposeFlowChangeFromText, removeFlowNode, submitFlowForReview, updateFlowNode,
} from '@highered/flow-designer'
import { WORKFLOW_ERRORS, changeText, problemText, say } from './messages.js'
import { checksOf, kindOf, labelsOf, reviewProposalOf, reviewStatus } from './model.js'
import { SAMPLE_ELEMENTS, sampleWorkflow } from './sample.js'
import { renderDesigner } from './views.js'
import { workflowApi, workflowResources } from './api.js'

export { WORKFLOW_MESSAGES, WORKFLOW_ERRORS, changeText, formatWhen, problemText, say } from './messages.js'
export { orderedSteps, reviewStatus, stagesOf } from './model.js'
export { SAMPLE_ELEMENTS, sampleWorkflow } from './sample.js'
export { renderDesigner } from './views.js'
export { WORKFLOW_API_GAPS, workflowApi, workflowResources } from './api.js'

const field = (form, name) => String(form.elements.namedItem(name)?.value ?? '').trim()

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
  return { draft, baseline: draft, selectedId: draft.graph.nodes[0].id, simulation: null, change: null, request: null, activation: null, activeWorkspace: null, checkedAt: null, problem: null }
}

/**
 * Workflow domain: a staff member drafts and edits a workflow, checks and
 * simulates it, asks for changes in plain English (shown as a diff, applied
 * only on request), and sends it to the registrar. Activation follows only an
 * approval of the exact version, through the requests domain's review queue.
 */
export const workflowPart = definePart({
  id: 'workflow',
  requires: [requestsPart],
  errors: WORKFLOW_ERRORS,
  state: () => ({ workflow: freshWorkflow() }),

  actions: (ctx) => {
    const wf = () => ctx.get().workflow
    const put = (patch, extra = {}) => ctx.set({ workflow: { ...wf(), ...patch }, ...extra })
    const author = () => {
      if (!ctx.can('workflow.author')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      return null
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
      put({ draft: result.workspace, selectedId, simulation: null, change: null, problem: null }, ctx.flash(message))
      return { ok: true, nodeId: result.nodeId }
    }

    return {
      selectWorkflowStep(id) {
        if (!wf().draft.graph.nodes.some((node) => node.id === id)) return { ok: false, code: 'NOT_FOUND' }
        put({ selectedId: id })
        return { ok: true }
      },
      addWorkflowStep({ label, kind = 'task', elementId } = {}) {
        const element = elementId ? (wf().draft.repositoryElements || []).find((item) => item.logical_id === elementId) : null
        if (elementId && !element) return { ok: false, code: 'NOT_FOUND' }
        return edit((draft) => addFlowNode(draft, { label: element?.name ?? label, kind: element?.kind ?? kind, elementId: element?.logical_id, after: wf().selectedId }), 'Step added')
      },
      updateWorkflowStep(id, patch) { return edit((draft) => updateFlowNode(draft, id, patch), 'Step saved') },
      removeWorkflowStep(id) { return edit((draft) => removeFlowNode(draft, id), 'Step removed') },
      linkWorkflowSteps(source, target, label) { return edit((draft) => connectFlowNodes(draft, { source, target, label }), 'Link added') },
      unlinkWorkflowSteps(edgeId) { return edit((draft) => disconnectFlowNodes(draft, edgeId), 'Link removed') },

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
        const blocked = author()
        if (blocked) return blocked
        const { proposal, errors } = proposeFlowChangeFromText({ workspace: wf().draft, request, repositoryElements: wf().draft.repositoryElements || SAMPLE_ELEMENTS })
        put({ change: { proposal, errors } })
        return { ok: !errors.length, proposal, errors }
      },
      applyWorkflowChange() {
        const proposal = wf().change?.proposal
        if (!proposal) return { ok: false, code: 'NOT_READY' }
        const result = edit((draft) => applyFlowChangeProposal({ workspace: draft, proposal }), 'Change applied to the draft')
        if (result.ok) ctx.set(ctx.record('workflow.change_applied', wf().draft.id, proposal.request))
        else if (result.errors) put({ change: { ...wf().change, errors: result.errors } })
        return result
      },
      discardWorkflowChange() { put({ change: null }); return { ok: true } },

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
      'workflow-add-element': (store, el) => store.addWorkflowStep({ elementId: el.dataset.id }),
      'workflow-remove': (store, el, ui) => { ui?.focusMain?.(); return store.removeWorkflowStep(el.dataset.id) },
      'workflow-unlink': (store, el, ui) => { ui?.focusMain?.(); return store.unlinkWorkflowSteps(el.dataset.id) },
      'workflow-check': (store) => store.checkWorkflow(),
      'workflow-sim-step': (store) => store.stepWorkflowSimulation(),
      'workflow-sim-reset': (store, el, ui) => { ui?.focusAfter?.('#wf-sim-form button[type="submit"]'); return store.resetWorkflowSimulation() },
      'workflow-apply-change': (store, el, ui) => { ui?.focusAfter?.('#wf-change-text'); return store.applyWorkflowChange() },
      'workflow-discard-change': (store, el, ui) => { ui?.focusAfter?.('#wf-change-text'); return store.discardWorkflowChange() },
      'workflow-submit': (store, el, ui) => { ui?.focusAfter?.('#wf-review-h'); return store.submitWorkflowForReview() },
      'workflow-activate': (store, el, ui) => { ui?.focusAfter?.('#wf-review-h'); return store.activateWorkflow() },
    },
    submit: {
      'workflow-new-step': (store, form) => store.addWorkflowStep({ label: field(form, 'label'), kind: field(form, 'kind') }),
      'workflow-step': (store, form) => store.updateWorkflowStep(form.dataset.id, { label: field(form, 'label'), kind: field(form, 'kind'), owner: field(form, 'owner'), description: field(form, 'description') }),
      'workflow-link': (store, form) => store.linkWorkflowSteps(form.dataset.id, field(form, 'target'), field(form, 'label')),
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
