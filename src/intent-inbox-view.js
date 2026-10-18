import {
  APPROVER_ACTORS, bindInbox, bindIntentBar, createDemoExperience, defaultApproverFor, renderInbox, renderIntentBar,
} from '@highered/intent-experience'

/**
 * Root-shell host for the intent bar and approver inbox. Staff land here; the
 * module workspaces stay one click away as drill-down. All behaviour lives in
 * @highered/intent-experience; this file only holds view state and connects it
 * to the shell's renderer, following the studio convention of a pure model,
 * an HTML renderer, and a bind function.
 */
const SUGGESTIONS = Object.freeze(['What needs my approval?', 'Which students are at risk of not graduating on time?'])

export const createIntentInboxState = () => ({ experience: null, loading: null, approverId: null, forUser: null, flash: null, intentResult: null, intentValue: '' })
const state = createIntentInboxState()

const approverById = (id) => Object.values(APPROVER_ACTORS).find((actor) => actor.id === id) || null

/** Pure: everything the renderer needs, given the state and the portal user. */
export const buildIntentInboxModel = ({ state: view, user }) => {
  const defaultActor = defaultApproverFor(user)
  const actor = approverById(view.approverId) || defaultActor
  if (!actor) return { kind: 'not-an-approver' }
  if (!view.experience) return { kind: 'loading', actor }
  view.experience.sync()
  return {
    kind: 'ready',
    actor,
    inbox: view.experience.desk.inbox(actor),
    metricsSummary: view.experience.metrics.summary(),
  }
}

export const renderIntentInbox = ({ user, rerender, view = state } = {}) => {
  if (view.forUser !== user.id) Object.assign(view, { forUser: user.id, approverId: null, flash: null, intentResult: null, intentValue: '' })
  if (!view.experience && !view.loading && defaultApproverFor(user)) {
    view.loading = createDemoExperience({ storage: globalThis.localStorage }).then((experience) => { view.experience = experience; rerender?.() })
  }
  const model = buildIntentInboxModel({ state: view, user })
  if (model.kind === 'not-an-approver') {
    return `<section class="panel ix-inbox"><h2>Inbox</h2><p>The approver inbox is for staff. Switch the session scenario to a staff or administrator persona to see decisions waiting on you.</p></section>`
  }
  const bar = renderIntentBar({ value: view.intentValue, result: view.intentResult, suggestions: SUGGESTIONS, channel: 'web' })
  const inbox = model.kind === 'loading'
    ? renderInbox({ loading: true })
    : renderInbox({ inbox: model.inbox, approvers: Object.values(APPROVER_ACTORS), activeApproverId: model.actor.id, metricsSummary: model.metricsSummary, flash: view.flash })
  return `<div class="ix-page">${bar}${inbox}</div>`
}

let bound = false
/** Idempotent: handlers are delegated from the app root, so a re-render never loses them. */
export const bindIntentInbox = (rerender, { root = globalThis.document?.querySelector('#app'), view = state, getUser } = {}) => {
  if (bound || !root) return
  bound = true
  const currentActor = () => approverById(view.approverId) || defaultApproverFor(getUser())
  bindInbox(root, {
    onApprover: (id) => { view.approverId = id; view.flash = null; view.intentResult = null; rerender() },
    onDecide: async ({ action, proposalId, rationale, changes }) => {
      const actor = currentActor()
      if (!actor || !view.experience) return
      const { desk } = view.experience
      const result = action === 'run'
        ? await desk.run({ proposalId, actor })
        : await desk.decide({ proposalId, action, actor, rationale, changes })
      view.flash = { ok: result.ok, message: result.ok ? `Done: ${action === 'reject' ? 'declined' : action === 'modify' ? 'adjusted and sent back for approval' : action === 'run' ? 'carried out' : 'approved'}.` : result.message }
      rerender()
    },
  })
  bindIntentBar(root, {
    onSubmit: async (utterance) => {
      const actor = currentActor()
      if (!actor || !view.experience || !utterance) return
      view.intentValue = ''
      view.intentResult = await view.experience.desk.submit({ utterance, subject: { id: actor.id, role: actor.role, roles: [...actor.roles] }, channel: 'web' })
      rerender()
    },
  })
}
