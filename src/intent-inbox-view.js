import {
  APPROVER_ACTORS, bindInbox, bindIntentBar, createDemoExperience, createApproverInbox, defaultApproverFor, renderInbox, renderIntentBar, escapeHtml,
} from '@highered/intent-experience'

const SUGGESTIONS = Object.freeze(['What needs my approval?', 'Which students are at risk of not graduating on time?'])
/** Same precedence as state sync; a configured server never falls back to the demo queue when signed out. */
export const inboxPlatform = ({ hook = globalThis.HIGHERED_PLATFORM || {}, env = import.meta.env || {} } = {}) => ({
  baseUrl: hook.baseUrl || env.VITE_PLATFORM_API_URL || '',
  getToken: typeof hook.getToken === 'function' ? hook.getToken : () => env.DEV ? env.VITE_PLATFORM_DEV_TOKEN : null,
  ...(hook.fetchImpl ? { fetchImpl: hook.fetchImpl } : {}),
})
export const createIntentInboxState = () => ({ experience: null, loading: null, approverId: null, forUser: null, flash: null, intentResult: null, intentValue: '', adapter: null, queue: null, error: null, drafts: {}, busy: false, generation: 0, platform: null, token: null })
const state = createIntentInboxState()
const approverById = (id) => Object.values(APPROVER_ACTORS).find((actor) => actor.id === id) || null

export const loadIntentInbox = async (view, actor, rerender) => {
  if (view.loading) return view.loading
  const generation = ++view.generation
  view.error = null
  const pending = (async () => {
    try {
      const queue = await view.adapter.inbox(actor)
      if (generation !== view.generation) return
      view.queue = queue
      view.error = queue.error || null
    } catch { if (generation === view.generation) view.error = { message: 'The inbox could not be loaded. Try again.' } }
    finally { if (generation === view.generation) { view.loading = null; rerender?.() } }
  })()
  view.loading = pending
  return pending
}

export const buildIntentInboxModel = ({ state: view, user }) => {
  const actor = (view.platform?.baseUrl ? null : approverById(view.approverId)) || defaultApproverFor(user)
  if (!actor) return { kind: 'not-an-approver' }
  if (view.platform?.baseUrl) {
    if (!view.token) return { kind: 'signed-out', actor }
    if (view.error) return { kind: 'error', actor, error: view.error }
    if (view.loading || !view.queue) return { kind: 'loading', actor }
    return { kind: 'ready', actor, inbox: view.queue }
  }
  if (!view.experience) return { kind: 'loading', actor }
  view.experience.sync()
  return { kind: 'ready', actor, inbox: view.experience.desk.inbox(actor), metricsSummary: view.experience.metrics.summary() }
}

export const renderIntentInbox = ({ user, rerender, view = state, platform = inboxPlatform() } = {}) => {
  const token = platform.baseUrl ? platform.getToken?.() : null
  if (view.forUser !== user.id || (view.platform?.baseUrl || '') !== platform.baseUrl || view.token !== token) {
    // A generation invalidates requests belonging to a previous person or credential.
    Object.assign(view, { forUser: user.id, approverId: null, flash: null, intentResult: null, intentValue: '', adapter: null, queue: null, error: null, drafts: {}, busy: false, loading: null, generation: view.generation + 1, platform, token })
    if (platform.baseUrl) {
      try { view.adapter = createApproverInbox({ platform }) }
      catch { view.error = { message: 'The platform address is invalid.' } }
    }
  }
  if (platform.baseUrl) {
    if (token && view.adapter && !view.queue && !view.loading && !view.error && defaultApproverFor(user)) loadIntentInbox(view, defaultApproverFor(user), rerender)
  } else if (!view.experience && !view.loading && defaultApproverFor(user)) {
    view.loading = createDemoExperience({ storage: globalThis.localStorage }).then((experience) => { view.experience = experience; rerender?.() })
  }
  const model = buildIntentInboxModel({ state: view, user })
  if (model.kind === 'not-an-approver') return '<section class="panel ix-inbox"><h2>Inbox</h2><p>The approver inbox is for staff. Switch the session scenario to a staff or administrator persona to see decisions waiting on you.</p></section>'
  if (model.kind === 'signed-out') return '<section class="ix-inbox" role="status"><h2>Inbox</h2><p>Sign in to the platform to see your inbox.</p><button data-ix-refresh>Check sign-in</button></section>'
  if (model.kind === 'error') return `<section class="ix-inbox" role="alert"><h2>Inbox unavailable</h2><p>${escapeHtml(model.error.message)}</p><button data-ix-refresh>Try again</button></section>`
  const bar = platform.baseUrl ? '' : renderIntentBar({ value: view.intentValue, result: view.intentResult, suggestions: SUGGESTIONS, channel: 'web' })
  const inbox = model.kind === 'loading' ? renderInbox({ loading: true }) : renderInbox({ inbox: model.inbox, approvers: platform.baseUrl ? [] : Object.values(APPROVER_ACTORS), activeApproverId: model.actor.id, metricsSummary: model.metricsSummary, flash: view.flash, drafts: view.drafts, busy: view.busy })
  return `<div class="ix-page">${bar}${inbox}${platform.baseUrl ? '<button data-ix-refresh>Refresh inbox</button>' : ''}</div>`
}

export const decideIntentInbox = async (view, request, rerender) => {
  if (view.busy) return
  const generation = view.generation
  const userId = view.forUser
  const adapter = view.adapter
  view.drafts[request.proposalId] = request.rationale
  view.busy = true
  rerender?.()
  try {
    const result = view.platform?.baseUrl
      ? await view.adapter.decide(request)
      : request.action === 'run' ? await view.experience.desk.run(request) : await createApproverInbox({ desk: view.experience.desk }).decide(request)
    if (generation !== view.generation) return
    if (result.ok) delete view.drafts[request.proposalId]
    view.flash = { ok: result.ok, message: result.ok ? `Done: ${request.action === 'reject' ? 'declined' : request.action === 'modify' ? 'adjusted and sent back for approval' : request.action === 'run' ? 'carried out' : 'approved'}.` : result.message }
    if (view.platform?.baseUrl && (result.ok || result.conflict)) await loadIntentInbox(view, request.actor, rerender)
  } catch { if (generation === view.generation) view.flash = { ok: false, message: 'The decision could not be recorded. Your reason has been kept; try again.' } }
  finally { if (view.forUser === userId && view.adapter === adapter) view.busy = false; rerender?.() }
}

const boundRoots = new WeakSet()
export const bindIntentInbox = (rerender, { root = globalThis.document?.querySelector('#app'), view = state, getUser } = {}) => {
  if (!root || boundRoots.has(root)) return
  boundRoots.add(root)
  const currentActor = () => (view.platform?.baseUrl ? null : approverById(view.approverId)) || defaultApproverFor(getUser())
  root.addEventListener('click', (event) => {
    if (event.target.closest?.('[data-ix-refresh]') && !view.busy) {
      if (view.platform?.getToken?.()) loadIntentInbox(view, currentActor(), rerender)
      rerender()
    }
  })
  bindInbox(root, {
    onDraft: (id, value) => { view.drafts[id] = value },
    onApprover: (id) => { if (view.platform?.baseUrl) return; view.approverId = id; view.flash = null; view.intentResult = null; rerender() },
    onDecide: (request) => { const actor = currentActor(); if (actor && (view.adapter || view.experience)) return decideIntentInbox(view, { ...request, actor, userId: view.forUser }, rerender) },
  })
  bindIntentBar(root, {
    onSubmit: async (utterance) => {
      const actor = currentActor()
      if (!actor || !view.experience || !utterance || view.platform?.baseUrl) return
      view.intentValue = ''
      view.intentResult = await view.experience.desk.submit({ utterance, subject: { id: actor.id, role: actor.role, roles: [...actor.roles] }, channel: 'web' })
      rerender()
    },
  })
}
