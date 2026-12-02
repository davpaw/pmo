import { createApiClient } from './api-client.js'
import { classifyRead } from './reads.js'
import { THEME_IDS } from '@highered/shared-personalization'

/** Configured hosts never construct local state, services, assistants or mutation actions. */
export const createApiHost = ({ modules, platform, theme = 'daylight' }) => {
  const client = createApiClient(platform)
  const listeners = new Set()
  const eligible = modules.filter((module) => module.role)
  const first = eligible[0]
  let epoch = 0
  let pending = false
  let state = { remote: true, role: first.role.id, route: first.role.landing, theme, drawer: null, flash: null, answer: null, actor: null, identity: { status: 'loading' }, resources: {}, detail: null, suggestion: null, submission: null, platform: { mode: 'normal' }, session: null }
  const emit = (patch) => { state = { ...state, ...patch }; listeners.forEach((fn) => fn(state)) }
  const current = () => eligible.find((module) => module.role.id === state.role)
  const permitted = (module) => Boolean(state.actor && module.platform?.roles?.some((role) => state.actor.roles.includes(role)))
  const meta = { loginUrl: client.loginUrl, roles: eligible.map((module) => module.role), routes: Object.fromEntries(eligible.map((module) => [module.role.id, module.routes])), bindings: { click: {}, change: {}, submit: {}, keyAttrs: [] }, platform: Object.fromEntries(eligible.map((module) => [module.role.id, module.platform || {}])) }
  const record = (response) => ({ ...classifyRead(response), ...(response.status >= 200 && response.status < 300 ? { data: response.body } : { code: response.body?.error?.code }) })
  const request = async (...args) => {
    const generation = epoch
    const response = await client.request(...args)
    if (response.status === 401 && generation === epoch) {
      ++epoch
      emit({ actor: null, identity: record(response), resources: {}, detail: null, answer: null, submission: null, suggestion: null, flash: null })
    }
    return response
  }
  const deny = () => ({ ok: false, code: 'ROLE_REQUIRED' })
  const store = {
    meta,
    getState: () => state,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
    setTheme(id) { if (!THEME_IDS.includes(id)) return { ok: false }; emit({ theme: id }); return { ok: true } },
    async refresh() {
      const generation = ++epoch
      emit({ actor: null, answer: null, submission: null, flash: null, identity: { status: 'loading' }, resources: {}, detail: null, suggestion: null })
      const response = await request('/v1/platform/auth/session')
      if (generation !== epoch) return
      const identity = record(response)
      const actor = response.body?.actor
      if (identity.status !== 'loaded' || !actor?.id || !Array.isArray(actor.roles)) { emit({ identity: identity.status === 'loaded' ? { status: 'failed' } : identity, actor: null }); return }
      emit({ actor, identity })
      const allowed = eligible.filter(permitted)
      if (!allowed.length) { emit({ identity: { status: 'denied' } }); return }
      if (!permitted(current())) emit({ role: allowed[0].role.id, route: allowed[0].role.landing })
      return store.load()
    },
    async load() {
      if (!permitted(current())) return deny()
      const generation = ++epoch
      const resources = current().platform.routes?.[state.route] || []
      emit({ resources: Object.fromEntries(resources.map((resource) => [resource.id, { status: 'loading' }])) })
      await Promise.all(resources.map(async (resource) => {
        const response = await request(resource.path)
        if (generation !== epoch) return
        const result = record(response)
        if (result.status === 'session-expired') { ++epoch; emit({ actor: null, resources: {}, detail: null, answer: null, submission: null, identity: result, suggestion: null }); return }
        emit({ resources: { ...state.resources, [resource.id]: result } })
      }))
    },
    setRole(id) {
      const module = eligible.find((item) => item.role.id === id)
      if (!module || !permitted(module) || pending) return deny()
      ++epoch
      emit({ role: id, route: module.role.landing, resources: {}, detail: null, suggestion: null, submission: null, flash: null })
      void store.load()
      return { ok: true }
    },
    navigate(route) {
      if (!current().routes.some((item) => item.id === route)) return { ok: false, code: 'UNKNOWN_ROUTE' }
      emit({ route, resources: {}, detail: null, flash: null })
      void store.load()
      return { ok: true }
    },
    async ask(text) {
      if (current().platform?.readOnly) return { ok: false, code: 'READ_ONLY' }
      if (!permitted(current()) || pending) return deny()
      const utterance = String(text ?? '').trim().slice(0, 280)
      if (!utterance) return { ok: false, code: 'EMPTY' }
      const generation = epoch
      pending = true
      emit({ suggestion: null, submission: null, answer: { status: 'loading' } })
      try {
        const response = await request('/v1/platform/ai/route', { method: 'POST', body: { text: utterance } })
        if (generation !== epoch) return
        const result = record(response)
        const service = response.body?.service
        // A route is a suggestion only. The person explicitly submits before any proposal is made.
        emit({ answer: result, suggestion: result.status === 'loaded' && service ? { ...service, utterance } : null })
      } finally { pending = false }
    },
    async submitSuggestion() {
      if (current().platform?.readOnly) return { ok: false, code: 'READ_ONLY' }
      if (!permitted(current()) || pending || !state.suggestion || state.submission) return { ok: false, code: 'NOT_READY' }
      const suggestion = state.suggestion
      const generation = epoch
      if (!['GET', 'POST'].includes(suggestion.method) || !suggestion.path?.startsWith('/v1/')) return { ok: false, code: 'INVALID_SERVICE' }
      pending = true
      emit({ submission: { status: 'loading' } })
      try {
        const response = await request(suggestion.path, { method: suggestion.method, ...(suggestion.method === 'GET' ? {} : { body: { utterance: suggestion.utterance, goal: suggestion.label } }) })
        if (generation !== epoch) return response
        emit({ submission: record(response) })
        // Preserve uncertain outcomes. A new submission is a new explicit intent, never a network retry.
        return response
      } finally { pending = false }
    },
    async loadDetail(path) {
      if (!permitted(current()) || !current().platform.domain?.allows?.(path, 'GET')) return deny()
      const generation = epoch
      emit({ detail: { status: 'loading' } })
      const response = await request(path)
      if (generation === epoch) emit({ detail: record(response) })
    },
    async change(path, body, method = 'POST') {
      if (current().platform?.readOnly) return { ok: false, code: 'READ_ONLY' }
      if (!permitted(current()) || pending) return deny()
      // Only paths declared by the owning domain can be used by its controls.
      const domain = current().platform.domain
      if (!domain?.allows?.(path, method)) return deny()
      const generation = epoch
      pending = true
      emit({ flash: null })
      try {
        const response = await request(path, { method, body })
        if (generation !== epoch) return response
        const result = record(response)
        emit({ flash: { tone: result.status === 'loaded' ? 'ok' : 'warn', text: result.status === 'loaded' ? 'The server recorded the change.' : `Nothing is confirmed: ${result.code || result.status}.` } })
        emit({ detail: null })
        await store.load()
        return response
      } finally { pending = false }
    },
    dismissAnswer() { emit({ answer: null, suggestion: null }) },
    closeDrawer() {},
    reset() { return store.refresh() },
    resumeSession() { return store.refresh() },
    can: () => false,
  }
  meta.bindings.click = {
    'api-refresh': () => store.refresh(),
    'api-submit': () => store.submitSuggestion(),
  }
  for (const module of eligible) {
    const bindings = module.platform?.domain?.bindings || {}
    Object.assign(meta.bindings.click, bindings.click)
    Object.assign(meta.bindings.submit, bindings.submit)
  }
  store.ready = store.refresh()
  return store
}
