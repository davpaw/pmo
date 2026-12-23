import { ATLAS_SESSION_PATH } from '../../../src/contracts/atlas-access.js'
import { headerLayoutOf } from './part.js'
import { mobileCards, mobileSpecOf } from './mobile-cards.js'
import { asksSpecOf, resolveAsk, isOptionsAsk, isAboutAsk } from './asks.js'
import { createApiClient } from './api-client.js'
import { classifyRead } from './reads.js'
import { checkHostViews } from './host-views.js'
import { roleStateLabels } from './state-label.js'
import { mobileMessage } from './mobile-copy.js'
import { routeLabelText } from './route-label.js'
import { routeAllowed } from './route-access.js'
import { followableNext } from './log-out.js'
import { initialHostPreferences, validatePreferencePatch } from './preferences.js'
import { pageRuntimeId } from './runtime-id.js'
import { THEME_IDS } from '@highered/shared-personalization'
import { toProfileDisplay, fromProfileDisplay } from './display-sync.js'
import { readUrl, subjectNeedsReason, validateReadQuery } from '../../../src/contracts/contextual-read.js'

/** A suggestion for one of these services goes to the server agent that owns it; the browser never interprets the request itself. */
export const AGENT_SERVICES = Object.freeze({ '/v1/schedule-optimizer/scenario-approval': 'scheduling' })

/** Configured hosts never construct local state, services, assistants or mutation actions. */
export const createApiHost = ({ modules = [], platform, theme = 'daylight', preferences, hostViews = [] }) => {
  const client = createApiClient({ ...platform, ...(!modules.length && hostViews.some(view => view.keyChallenge) ? { devToken: undefined } : {}) })
  const listeners = new Set()
  // The link that turns face unlock on for this device: the college login, then the offer page that ignores an earlier "Not now" (3.4.11).
  const turnOnUrl = (() => {
    const url = new URL(client.loginUrl)
    const page = `/v1/platform/auth/sign-in?${new URLSearchParams({ offer: '1', ask: '1', returnTo: url.searchParams.get('returnTo') || '/' })}`
    url.pathname = '/v1/platform/auth/login'
    url.search = new URLSearchParams({ returnTo: page }).toString()
    return url.href
  })()
  const eligible = modules.filter((module) => module.role)
  const first = eligible[0]
  let epoch = 0
  let pending = false
  let mutationInFlight = false
  const now = platform.now || (() => new Date().toISOString())
  const initialPreferences = initialHostPreferences(preferences, theme, platform.locale || 'en')
  const locale = initialPreferences.locale
  checkHostViews(hostViews, eligible.map((module) => module.role.id))
  let wantedView = first ? null : hostViews[0]?.id
  let lastActorId = null
  // Display preferences are kept on the person's profile (step 7.10.58) when the page opts in with platform.displayProfile. Best-effort: a person with no profile, or a failed save, stays local.
  let profileVersion = null
  let saving = Promise.resolve()
  const sync = (status) => emit({ displaySync: { status, at: now() } })
  const loadDisplay = async (actorId) => {
    const response = await client.request('/v1/platform/profile', { sessionOnly: state.atlasAuthenticated })
    if (state.actor?.id !== actorId) return
    if (response.status !== 200 || !Number.isInteger(response.body?.version)) { profileVersion = null; sync('local'); return }
    profileVersion = response.body.version
    const patch = fromProfileDisplay(response.body.profile?.display)
    const result = Object.keys(patch).length ? validatePreferencePatch(state.preferences, patch) : null
    if (result?.ok) emit({ preferences: result.preferences, locale: result.preferences.locale, theme: result.preferences.theme, displaySync: { status: 'applied', at: now() } })
    else sync('ready')
  }
  const saveDisplay = async () => {
    if (profileVersion === null || !state.actor) return
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await client.request('/v1/platform/profile', { sessionOnly: state.atlasAuthenticated, method: 'PUT', body: { changes: { display: toProfileDisplay(state.preferences) }, expectedVersion: profileVersion } })
      if (response.status === 200) { profileVersion = Number.isInteger(response.body?.version) ? response.body.version : profileVersion; sync('saved'); return }
      if (response.status !== 409) break
      const fresh = await client.request('/v1/platform/profile', { sessionOnly: state.atlasAuthenticated })
      if (fresh.status !== 200 || !Number.isInteger(fresh.body?.version)) break
      profileVersion = fresh.body.version
    }
    sync('failed')
  }
  const queueSave = () => {
    if (profileVersion === null || !state.actor) return
    sync('saving')
    saving = saving.then(saveDisplay, saveDisplay)
  }
  const initialChallenge = !first && hostViews.find(view => view.keyChallenge)
  let state = { atlasAuthenticated: false, atlasChallenge: initialChallenge ? { id: initialChallenge.id, open: true, status: 'checking', error: null } : null, viewState: {}, remote: true, role: first?.role.id ?? null, route: first?.role.landing ?? null, hostView: null, theme: initialPreferences.theme, preferences: initialPreferences, drawer: null, flash: null, answer: null, actor: null, identity: { status: 'loading' }, resources: {}, detail: null, suggestion: null, submission: null, platform: { mode: 'normal' }, session: null, busy: false, locale, connection: { online: platform.online !== false, needsRefresh: false, uncertain: false, lastCheckedAt: null }, displaySync: { status: 'local' }, runtime: { debugMode: false, uatMode: false, uatId: pageRuntimeId() } }
  const emit = (patch) => { state = { ...state, ...patch }; listeners.forEach((fn) => fn(state)) }
  const current = () => eligible.find((module) => module.role.id === state.role)
  const permitted = (module) => Boolean(state.actor && module?.platform?.roles?.some((role) => state.actor.roles.includes(role)))
  /** A host view opens only for an actor holding one of its audience roles; with no audience it never opens here. */
  const viewPermitted = (view) => Boolean((!view.keyChallenge || state.atlasAuthenticated) && state.actor && (view.audience || []).some((role) => state.actor.roles.includes(role)))
  const meta = { asks: Object.fromEntries(eligible.map(module => [module.role.id, asksSpecOf(module)])), mobile: Object.fromEntries(eligible.map(module => [module.role.id, mobileSpecOf(module)])), headerLayouts: Object.fromEntries(eligible.map(module => [module.role.id, headerLayoutOf(module)])), loginUrl: client.loginUrl, roles: eligible.map((module) => module.role), routes: Object.fromEntries(eligible.map((module) => [module.role.id, module.routes])), bindings: { click: {}, change: {}, submit: {}, pointerdown: {}, pointermove: {}, pointerup: {}, keyAttrs: [] }, platform: Object.fromEntries(eligible.map((module) => [module.role.id, module.platform || {}])), views: Object.fromEntries(eligible.map((module) => [module.role.id, module.views || {}])), stateLabels: roleStateLabels(eligible), hostViews: hostViews.map(({ id, label, view, audience = [], stateLabel, keyChallenge }) => ({ id, label, view, audience, stateLabel, keyChallenge })), drawers: {}, mode: 'platform' }
  // A refusal may say why (a contract's reason and field): only short text keys are kept, never the rest of the error body.
  const refusalOf = (details) => {
    if (!details || typeof details !== 'object' || Array.isArray(details)) return null
    const kept = Object.fromEntries(['contract', 'reason', 'field'].filter((key) => typeof details[key] === 'string' && details[key]).map((key) => [key, details[key].slice(0, 120)]))
    return Object.keys(kept).length ? kept : null
  }
  const record = (response) => ({ ...classifyRead(response), ...(response.status >= 200 && response.status < 300 ? { data: response.body } : { code: response.body?.error?.code, ...(refusalOf(response.body?.error?.details) ? { refusal: refusalOf(response.body.error.details) } : {}) }) })
  const markStale = (uncertain = false) => emit({ connection: { ...state.connection, needsRefresh: true, uncertain: state.connection.uncertain || uncertain }, resources: Object.fromEntries(Object.entries(state.resources).map(([id, read]) => [id, { ...read, stale: true }])), detail: state.detail ? { ...state.detail, stale: true } : null })
  const blocked = () => !state.connection.online ? { ok: false, code: 'OFFLINE' } : state.connection.needsRefresh || state.connection.uncertain ? { ok: false, code: 'RECONCILIATION_REQUIRED' } : null
  const busy = (value) => { pending = value; emit({ busy: value }) }
  const request = async (...args) => {
    const generation = epoch
    const response = await client.request(args[0], { sessionOnly: state.atlasAuthenticated, ...args[1] })
    if (response.status === 0 && generation === epoch) markStale(mutationInFlight)
    if (response.status === 401 && generation === epoch) {
      ++epoch
      emit({ viewState: {}, actor: null, hostView: null, drawer: null, identity: record(response), atlasAuthenticated: false, ...(wantedView && hostViews.find(view => view.id === wantedView)?.keyChallenge ? { atlasChallenge: { id: wantedView, open: true, status: 'idle', error: state.atlasAuthenticated ? 'expired' : null } } : {}), resources: {}, detail: null, answer: null, submission: null, suggestion: null, flash: null })
      // Nobody has signed in on this page yet, so go straight to the login page, once (sign-in-redirect.js). A session that ends
      // while a person is working (someone was signed in on this page) keeps its notice, which protects what they were writing.
      const redirect = platform.signInRedirect
      const keyChallenge = wantedView && hostViews.find(view => view.id === wantedView)?.keyChallenge
      if (redirect && !lastActorId && !keyChallenge && !redirect.recentlyRedirected()) { redirect.mark(); emit({ identity: { status: 'signing-in' } }); redirect.navigate(client.loginUrl) }
    }
    return response
  }
  const deny = () => ({ ok: false, code: 'ROLE_REQUIRED' })
  const store = {
    meta,
    getState: () => state,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
    setViewState(patch) {
      if (!permitted(current()) || !current().platform.domain?.viewState || pending) return deny()
      if (!patch || Object.getPrototypeOf(patch) !== Object.prototype) return { ok: false, code: 'INVALID_VIEW_STATE' }
      let next
      try { next = JSON.parse(JSON.stringify({ ...state.viewState, ...patch })); if (JSON.stringify(next).length > 50000) throw Error('Bound exceeded') } catch { return { ok: false, code: 'INVALID_VIEW_STATE' } }
      emit({ viewState: next })
      return { ok: true }
    },
    setTheme(id) { if (!THEME_IDS.includes(id)) return { ok: false }; emit({ theme: id, preferences: { ...state.preferences, theme: id } }); queueSave(); return { ok: true } },
    setPreferences(patch) {
      const result = validatePreferencePatch(state.preferences, patch)
      if (!result.ok) return { ok: false, code: 'INVALID_PREFERENCES' }
      emit({ preferences: result.preferences, locale: result.preferences.locale, theme: result.preferences.theme })
      queueSave()
      return { ok: true }
    },
    setDebugMode(enabled) {
      emit({ runtime: { ...state.runtime, debugMode: Boolean(enabled) } })
      return { ok: true }
    },
    setUatMode(enabled) {
      emit({ runtime: { ...state.runtime, uatMode: Boolean(enabled), uatId: state.runtime?.uatId || pageRuntimeId() } })
      return { ok: true }
    },
    setConnection(online) {
      const connected = online !== false
      if (connected === state.connection.online) return
      if (!connected) {
        ++epoch
        const view = hostViews.find(view => view.id === (wantedView || state.hostView) && view.keyChallenge)
        emit({ ...(view ? { actor: null, hostView: null, atlasAuthenticated: false, atlasChallenge: { id: view.id, open: true, status: 'idle', error: 'unavailable' } } : {}), connection: { ...state.connection, online: false }, ...(mutationInFlight ? { submission: { status: 'failed', code: 'OUTCOME_UNKNOWN' }, flash: { tone: 'warn', text: mobileMessage('uncertain', state.preferences.language) } } : {}) })
        markStale(mutationInFlight)
      } else emit({ connection: { ...state.connection, online: true, needsRefresh: true } })
    },
    requireRecordRefresh() {
      ++epoch
      if (mutationInFlight) emit({ submission: { status: 'failed', code: 'OUTCOME_UNKNOWN' }, flash: { tone: 'warn', text: mobileMessage('uncertain', state.preferences.language) } })
      markStale(mutationInFlight)
    },
    reconcileConnection() {
      if (!state.connection.online || state.connection.needsRefresh || pending || !state.connection.uncertain) return { ok: false, code: 'NOT_READY' }
      emit({ connection: { ...state.connection, uncertain: false }, flash: { tone: 'warn', text: mobileMessage('acknowledged', state.preferences.language) } })
      return { ok: true }
    },
    async refresh({ fromKeyExchange = false } = {}) {
      const previousKeyError = ['invalid', 'session', 'expired', 'origin'].includes(state.atlasChallenge?.error) ? state.atlasChallenge.error : null
      const keyView = hostViews.find(view => view.id === (wantedView || state.hostView) && view.keyChallenge)
      if (pending && !keyView) return { ok: false, code: 'BUSY' }
      if (!state.connection.online) { const view = hostViews.find(view => view.id === (wantedView || state.hostView) && view.keyChallenge); if (view) emit({ atlasAuthenticated: false, actor: null, hostView: null, atlasChallenge: { id: view.id, open: true, status: 'idle', error: 'unavailable' } }); if (!state.actor) emit({ identity: { status: 'failed', code: 'OFFLINE', message: mobileMessage('offline', state.preferences.language) } }); return { ok: false, code: 'OFFLINE' } }
      if (keyView) wantedView = keyView.id
      const generation = ++epoch
      emit({ atlasAuthenticated: false, atlasChallenge: keyView ? { id: keyView.id, open: true, status: 'checking', error: null } : null, viewState: {}, actor: null, hostView: null, drawer: null, answer: null, submission: null, flash: null, identity: { status: 'loading' }, resources: {}, detail: null, suggestion: null })
      const response = keyView ? await client.request(ATLAS_SESSION_PATH, { sessionOnly: true }) : await request('/v1/platform/auth/session')
      if (keyView && response.status === 0 && generation === epoch) markStale(mutationInFlight)
      if (generation !== epoch) return
      const identity = record(response)
      const actor = response.body?.actor
      if (identity.status !== 'loaded' || !actor?.id || !Array.isArray(actor.roles)) { if (keyView) { emit({ identity, actor: null, atlasChallenge: { id: keyView.id, open: true, status: 'idle', error: response.status === 401 ? (fromKeyExchange ? 'session' : previousKeyError) : response.status === 403 ? 'invalid' : 'unavailable' } }); return { ok: false } } emit({ identity: identity.status === 'loaded' ? { status: 'failed' } : identity, actor: null }); return }
      if (keyView) {
        if (identity.status !== 'loaded' || response.body.authentication !== 'atlas-key' || !keyView.audience?.some(role => actor.roles.includes(role))) {
          emit({ actor: null, identity, atlasChallenge: { id: keyView.id, open: true, status: 'idle', error: response.status === 401 ? (fromKeyExchange ? 'session' : previousKeyError) : response.status === 403 ? 'invalid' : 'unavailable' } })
          return { ok: false }
        }
        lastActorId = actor.id
        emit({ actor, identity, atlasAuthenticated: true, atlasChallenge: null, hostView: keyView.id, connection: { ...state.connection, needsRefresh: false, lastCheckedAt: now() } })
        if (platform.displayProfile) loadDisplay(actor.id).catch(() => sync('local'))
        return { ok: true }
      }
      if (lastActorId && lastActorId !== actor.id) emit({ connection: { ...state.connection, uncertain: false, needsRefresh: true } })
      lastActorId = actor.id
      platform.signInRedirect?.clear()
      emit({ actor, identity })
      if (platform.displayProfile) loadDisplay(actor.id).catch(() => sync('local'))
      const allowed = eligible.filter(permitted)
      if (!eligible.length) {
        const view = hostViews.find((item) => item.id === wantedView && viewPermitted(item)) || hostViews.find(viewPermitted)
        if (!view) { emit({ identity: { status: 'denied' } }); return }
        wantedView = view.id
        emit({ hostView: view.id, connection: { ...state.connection, needsRefresh: false, lastCheckedAt: now() } })
        return { ok: true }
      }
      if (!allowed.length) { emit({ identity: { status: 'denied' } }); return }
      if (!permitted(current())) emit({ role: allowed[0].role.id, route: allowed[0].role.landing })
      if (wantedView) { const id = wantedView; wantedView = null; store.openHostView(id) }
      return store.load({ revalidating: true })
    },
    async load({ revalidating = false } = {}) {
      if (!permitted(current())) return deny()
      // A route the person may not use (step 8.23.36) is left for the role's landing route before anything is read.
      if (state.actor && !routeAllowed(current().routes.find((item) => item.id === state.route), state.actor)) emit({ route: current().role.landing })
      if (!state.connection.online || (state.connection.needsRefresh && !revalidating)) return { ok: false, code: 'OFFLINE' }
      const generation = ++epoch
      const platformRoutes = current().platform
      const resources = platformRoutes.routes?.[state.route] || platformRoutes.screens?.[state.route]?.reads || []
      emit({ resources: Object.fromEntries(resources.map((resource) => [resource.id, { status: 'loading' }])) })
      await Promise.all(resources.map(async (resource) => {
        const chosen = current().platform.domain?.readPath?.(resource, state)
        // A domain may answer false (null still means the default path) for a read it does not need this time (a detail with nothing selected): nothing is requested.
        if (chosen === false) { if (generation === epoch) emit({ resources: { ...state.resources, [resource.id]: { status: 'idle' } } }); return }
        const path = chosen || resource.path
        if (path !== resource.path && !current().platform.domain?.allows?.(path, 'GET')) {
          emit({ resources: { ...state.resources, [resource.id]: { status: 'denied', code: 'READ_PATH_REQUIRED' } } })
          return
        }
        const response = await request(path)
        if (generation !== epoch) return
        const result = record(response)
        if (result.status === 'session-expired') { ++epoch; emit({ viewState: {}, actor: null, resources: {}, detail: null, answer: null, submission: null, identity: result, suggestion: null }); return }
        emit({ resources: { ...state.resources, [resource.id]: result } })
      }))
      // A quiet read only feeds a summary and shows its own unavailable state, so it does not hold the refresh-needed state (8.27.54).
      if (generation === epoch && state.connection.online && (!state.connection.uncertain || resources.length) && resources.filter((resource) => !resource.quiet).every((resource) => ['loaded', 'partial', 'no-result', 'idle'].includes(state.resources[resource.id]?.status))) emit({ connection: { ...state.connection, needsRefresh: false, lastCheckedAt: now() } })
      // A domain whose next read depends on what this one found (the first result's detail) says so here; it runs only for the load that is still current.
      if (generation === epoch) await current()?.platform.domain?.afterLoad?.(store, state)
    },
    setRole(id) {
      const module = eligible.find((item) => item.role.id === id)
      if (!module || !permitted(module) || pending) return deny()
      ++epoch
      wantedView = null
      emit({ atlasChallenge: null, atlasAuthenticated: false, viewState: {}, role: id, route: module.role.landing, hostView: null, drawer: null, resources: {}, detail: null, suggestion: null, submission: null, flash: null })
      void store.load()
      return { ok: true }
    },
    navigate(route) {
      if (pending) return { ok: false, code: 'BUSY' }
      if (!current()?.routes.some((item) => item.id === route && routeAllowed(item, state.actor))) return { ok: false, code: 'UNKNOWN_ROUTE' }
      emit({ route, hostView: null, drawer: null, resources: {}, detail: null, flash: null })
      void store.load()
      return { ok: true }
    },
    /**
     * `context` ({ module, role, card, route }) is what a mobile card's ask hands over (8.2.11). It is kept only when it is exactly one
     * of the current role's own resolved cards; anything else is ignored. It adds no authority: the same guards and the same route apply.
     */
    async ask(text, context) {
      if (blocked()) return blocked()
      if (current()?.platform?.readOnly) return { ok: false, code: 'READ_ONLY' }
      if (!permitted(current()) || pending) return deny()
      let utterance = String(text ?? '').trim().slice(0, 280)
      if (!utterance) return { ok: false, code: 'EMPTY' }
      // "What can I do?" and "About this page" are answered here from the role's permitted asks; nothing is sent to the server (8.2.20).
      if (isOptionsAsk(utterance)) { emit({ suggestion: null, submission: null, answer: { status: 'options', utterance } }); return { ok: true } }
      // "About this page" and "Explain this" go to the platform's assistant, which explains from only what this role may read (8.2.66).
      // It changes nothing; when it cannot answer, the person is told so and shown what the screen can do.
      if (isAboutAsk(utterance)) {
        const generation = epoch
        busy(true)
        emit({ suggestion: null, submission: null, answer: { status: 'loading' } })
        try {
          const screen = routeLabelText(current()?.routes.find((route) => route.id === state.route)?.label, state) || state.route
          const response = await request('/v1/platform/ai/explain', { method: 'POST', body: { route: String(state.route ?? ''), screen: String(screen ?? ''), language: /^es/.test(state.preferences?.language ?? '') ? 'es-US' : 'en-US' } })
          if (generation !== epoch) return { ok: false, code: 'STALE' }
          const done = response.status === 200 && typeof response.body?.explanation === 'string'
          emit({ suggestion: null, submission: null, answer: { status: 'about', utterance, ...(done ? { explanation: response.body.explanation, sources: (response.body.sources ?? []).map((item) => String(item.label)) } : { unavailable: response.body?.error?.code ?? 'UNAVAILABLE' }) } })
          return { ok: done, ...(done ? {} : { code: response.body?.error?.code }) }
        } finally { busy(false) }
      }
      // A pill runs only while its ask is still one of the role's permitted asks, and a declared ask runs its own example text.
      const pillContext = context?.ask ? context : null
      const pill = resolveAsk(state, meta, pillContext)
      if (pillContext && !pill) return deny()
      if (pill?.source === 'route') { emit({ suggestion: null, submission: null, answer: { status: 'route', utterance, route: pill.route } }); return { ok: true } }
      if (pill) utterance = String(pill.example).slice(0, 280)
      const about = !pillContext && context && mobileCards(state, meta).cards.find((card) => ['module', 'role', 'card', 'route'].every((key) => card.context[key] === context[key]))?.context
      const generation = epoch
      busy(true)
      emit({ suggestion: null, submission: null, answer: { status: 'loading' } })
      try {
        const response = await request('/v1/platform/ai/route', { method: 'POST', body: { text: utterance } })
        if (generation !== epoch) return
        const result = record(response)
        const service = response.body?.service
        // A route is a suggestion only. The person explicitly submits before any proposal is made.
        emit({ answer: about ? { ...result, about } : result, suggestion: result.status === 'loaded' && service ? { ...service, utterance } : null })
      } finally { mutationInFlight = false; busy(false) }
    },
    async submitSuggestion(values = {}) {
      if (blocked()) return blocked()
      if (current()?.platform?.readOnly) return { ok: false, code: 'READ_ONLY' }
      if (!permitted(current()) || pending || !state.suggestion || state.submission) return { ok: false, code: 'NOT_READY' }
      const suggestion = state.suggestion
      const generation = epoch
      if (!['GET', 'POST'].includes(suggestion.method) || !suggestion.path?.startsWith('/v1/') || suggestion.path.includes('?')) return { ok: false, code: 'INVALID_SERVICE' }
      // A read with declared inputs is called only with those inputs, checked here and again by the server. Nothing the model
      // or the page supplied can become another path: the base path is the registered one and only declared names are sent.
      let target = suggestion.path
      if (suggestion.effect === 'read' && suggestion.method === 'GET' && suggestion.parameters?.length) {
        const typed = validateReadQuery(suggestion.workUnitId, values)
        const errors = typed.ok ? (subjectNeedsReason(typed.query) ? [{ field: 'accessReason', code: 'READ_PARAMETER_REQUIRED' }] : []) : typed.errors
        if (errors.length) { emit({ suggestion: { ...suggestion, values, errors } }); return { ok: false, code: 'READ_PARAMETER_INVALID', fields: errors } }
        target = readUrl(suggestion.path, typed.query)
      }
      mutationInFlight = suggestion.method !== 'GET'
      busy(true)
      emit({ submission: { status: 'loading' } })
      try {
        const agent = suggestion.method === 'POST' && Object.hasOwn(AGENT_SERVICES, suggestion.path) ? AGENT_SERVICES[suggestion.path] : null
        const response = agent
          ? await request(`/v1/platform/agents/${agent}/ask`, { method: 'POST', body: { request: suggestion.utterance } })
          : await request(target, { method: suggestion.method, ...(suggestion.method === 'GET' ? {} : { body: { utterance: suggestion.utterance, goal: suggestion.label } }) })
        if (generation !== epoch) return response
        // The ask answers with the proposal's id and status; its rationale and citations are read back from the stored proposal.
        let stored = null
        const proposalId = agent && response.status >= 200 && response.status < 300 ? response.body?.proposal?.id : null
        if (typeof proposalId === 'string') {
          const read = await request(`/v1/platform/proposals/${encodeURIComponent(proposalId)}`, { method: 'GET' })
          if (generation !== epoch) return response
          if (read.status === 200 && read.body?.proposal) stored = { rationale: read.body.proposal.rationale, citations: read.body.proposal.citations }
        }
        emit({ submission: { ...record(response), workUnitId: suggestion.workUnitId, ...(agent ? { agent } : {}), ...(stored ? { stored } : {}) } })
        // Preserve uncertain outcomes. A new submission is a new explicit intent, never a network retry.
        return response
      } finally { mutationInFlight = false; busy(false) }
    },
    async inspect(path, body) {
      if (blocked()) return blocked()
      if (!permitted(current()) || pending || !current().platform.domain?.allowsRead?.(path, 'POST')) return deny()
      const generation=epoch
      busy(true)
      emit({detail:{status:'loading'}})
      try {
        const response=await request(path,{method:'POST',body})
        if(generation===epoch)emit({detail:record(response)})
        return response
      } finally {busy(false)}
    },
    async loadDetail(path) {
      if (!state.connection.online || state.connection.needsRefresh || pending) return { ok: false, code: 'OFFLINE' }
      if (!permitted(current()) || !current().platform.domain?.allows?.(path, 'GET')) return deny()
      const generation = epoch
      emit({ detail: { status: 'loading' } })
      const response = await request(path)
      if (generation === epoch) emit({ detail: record(response) })
    },
    async change(path, body, method = 'POST') {
      if (blocked()) return blocked()
      if (current()?.platform?.readOnly) return { ok: false, code: 'READ_ONLY' }
      if (!permitted(current()) || pending) return deny()
      // Only paths declared by the owning domain can be used by its controls.
      const domain = current().platform.domain
      if (!domain?.allows?.(path, method)) return deny()
      const generation = epoch
      mutationInFlight = method !== 'GET'
      busy(true)
      emit({ flash: null })
      try {
        const response = await request(path, { method, body })
        if (generation !== epoch) return response
        mutationInFlight = false // The decision response arrived; later read failures are stale evidence, not a lost acknowledgement.
        const result = record(response)
        emit({ flash: { tone: result.status === 'loaded' ? 'ok' : 'warn', text: result.status === 'loaded' ? 'The server recorded the change.' : `Nothing is confirmed: ${result.code || result.status}.` } })
        emit({ detail: null })
        if (result.status === 'loaded' && !state.connection.needsRefresh) await store.load()
        return response
      } finally { mutationInFlight = false; busy(false) }
    },
    dismissAnswer() { emit({ answer: null, suggestion: null }) },
    openHostView(id) {
      const view = hostViews.find((item) => item.id === id)
      if (!view) return { ok: false, code: 'UNKNOWN_VIEW' }
      if (view.keyChallenge) { if (state.atlasChallenge?.id === id) return { ok: false, code: 'PENDING' }; wantedView = id; return store.refresh() }
      if (!state.actor && state.identity.status === 'loading') { wantedView = id; return { ok: false, code: 'PENDING' } }
      if (!viewPermitted(view)) return deny()
      emit({ hostView: id, drawer: null, flash: null })
      return { ok: true }
    },
    async verifyAtlasSession() {
      if (!state.atlasAuthenticated) return
      const generation = epoch, id = state.hostView
      const response = await client.request(ATLAS_SESSION_PATH, { sessionOnly: true })
      if (generation !== epoch || !state.atlasAuthenticated) return
      if (response.status !== 200 || response.body?.authentication !== 'atlas-key' || !response.body?.actor?.roles?.includes('institution-admin')) {
        ++epoch
        emit({ actor: null, hostView: null, atlasAuthenticated: false, atlasChallenge: { id, open: true, status: 'idle', error: response.status === 401 ? 'expired' : response.status === 403 ? 'invalid' : 'unavailable' } })
      }
    },
    // The Face unlock section of Preferences (3.4.11). A platform without passkeys answers 404, which hides the section.
    async loadFaceUnlock() {
      emit({ faceUnlock: { status: 'loading', passkeys: state.faceUnlock?.passkeys ?? [], notice: null, turnOnUrl } })
      const generation = epoch
      const response = await request('/v1/platform/auth/passkeys')
      if (generation !== epoch) return
      if (response.status === 404) return emit({ faceUnlock: { status: 'disabled', passkeys: [], notice: null } })
      if (response.status !== 200 || !Array.isArray(response.body?.passkeys)) return emit({ faceUnlock: { status: 'failed', passkeys: [], notice: null, turnOnUrl } })
      emit({ faceUnlock: { status: 'ready', passkeys: response.body.passkeys, notice: null, turnOnUrl } })
    },
    async removeFaceUnlock(id) {
      if (typeof id !== 'string' || !id) return { ok: false }
      const response = await request('/v1/platform/auth/passkeys/remove', { method: 'POST', body: { id } })
      if (response.status !== 200) { emit({ faceUnlock: { ...state.faceUnlock, notice: 'removeFailed' } }); return { ok: false } }
      await store.loadFaceUnlock()
      emit({ faceUnlock: { ...state.faceUnlock, notice: 'removed' } })
      return { ok: true }
    },
    requestAtlasKey() { if (!wantedView) wantedView = hostViews.find(view => view.keyChallenge)?.id; return store.refresh() },
    cancelAtlasKey() { ++epoch; emit({ atlasChallenge: state.atlasChallenge ? { ...state.atlasChallenge, open: false, status: 'idle', error: null } : null, actor: null, hostView: null, atlasAuthenticated: false }); return { ok: true } },
    async signInAtlasKey(key) {
      const id = state.atlasChallenge?.id
      if (!id || state.atlasChallenge.status === 'submitting') return { ok: false }
      if (typeof key !== 'string' || !key.trim()) { emit({ atlasChallenge: { ...state.atlasChallenge, error: 'required', status: 'idle' } }); return { ok: false } }
      if (!state.connection.online) { key = null; return store.refresh() }
      const generation = ++epoch
      emit({ atlasChallenge: { id, open: true, status: 'submitting', error: null } })
      const response = await client.request(ATLAS_SESSION_PATH, { method: 'POST', body: {}, bearer: key.trim(), sessionOnly: true })
      key = null
      if (generation !== epoch) return { ok: false }
      if (response.status !== 200) { emit({ atlasChallenge: { id, open: true, status: 'idle', error: response.body?.error?.code === 'ORIGIN_NOT_ALLOWED' ? 'origin' : [400,401,403].includes(response.status) ? 'invalid' : 'unavailable' } }); return { ok: false } }
      return store.refresh({ fromKeyExchange: true })
    },
    openDrawer(topic, ref = null) { if (meta.drawers[topic]) emit({ drawer: { topic, ref } }) },
    closeDrawer() { emit({ drawer: null }) },
    reset() { return store.refresh() },
    resumeSession() { return store.refresh() },
    /**
     * Ends the session on the server (POST /v1/platform/auth/logout), forgets what this page holds about the person, and goes to the
     * login page (8.2.61). If the server cannot be reached the person stays signed in and is told so. An answer of 401 means the
     * session had already ended, which is the state they asked for.
     */
    async logOut() {
      if (!state.actor?.id) return { ok: false, code: 'NOT_SIGNED_IN' }
      // The route insists on a JSON content type even though it takes no input, so send an empty object.
      const response = await client.request('/v1/platform/auth/logout', { method: 'POST', body: {} })
      const ended = (response.status >= 200 && response.status < 300) || response.status === 401
      if (!ended) { emit({ flash: { tone: 'warn', text: mobileMessage('logOutFailed', state.preferences.language) } }); return { ok: false, code: 'LOGOUT_FAILED' } }
      ++epoch
      lastActorId = null
      platform.signInRedirect?.clear()
      emit({ actor: null, identity: { status: 'signing-in' }, resources: {}, detail: null, answer: null, submission: null, suggestion: null, viewState: {}, drawer: null, hostView: null, atlasAuthenticated: false, flash: null, connection: { ...state.connection, needsRefresh: false, uncertain: false } })
      const next = followableNext(response.body?.next)
      return { ok: true, loginUrl: client.loginUrl, ...(next ? { next } : {}) }
    },
    can: () => false,
  }
  meta.bindings.click = {
    'api-refresh': () => store.refresh(),
    'log-out': async () => { const result = await store.logOut(); if (result.ok) (platform.signInRedirect?.navigate || ((url) => globalThis.location?.replace(url)))(result.next ?? result.loginUrl) },
    'api-reconcile': () => store.reconcileConnection(),
    'api-submit': () => store.submitSuggestion(),
    'face-unlock-load': () => store.loadFaceUnlock(),
    'face-unlock-remove': (_store, el) => store.removeFaceUnlock(el.dataset.id),
  }
  meta.bindings.submit['read-inputs'] = (_store, form) => store.submitSuggestion(Object.fromEntries([...new FormData(form).entries()].filter(([, value]) => typeof value === 'string')))
  for (const module of eligible) {
    const bindings = module.platform?.domain?.bindings || {}
    Object.assign(meta.bindings.click, bindings.click)
    Object.assign(meta.bindings.submit, bindings.submit)
    Object.assign(meta.bindings.change, bindings.change)
    Object.assign(meta.bindings.pointerdown, bindings.pointerdown)
    Object.assign(meta.bindings.pointermove, bindings.pointermove)
    Object.assign(meta.bindings.pointerup, bindings.pointerup)
  }
  // A host view's part runs here with a small context: it may read and set its own state, nothing else.
  const viewCtx = { get: () => state, set: (patch) => emit(patch) }
  for (const part of hostViews.flatMap((view) => (view.part ? [view.part] : []))) {
    const slice = part.state ? part.state(viewCtx) : {}
    for (const key of Object.keys(slice)) if (key in state) throw new Error(`State key ${key} is declared by two parts (${part.id} and the host)`)
    state = { ...state, ...slice }
    const actions = part.actions ? part.actions(viewCtx) : {}
    for (const name of Object.keys(actions)) if (name in store) throw new Error(`Action ${name} clashes with a host action`)
    Object.assign(store, actions)
    for (const kind of ['click', 'change', 'submit', 'pointerdown', 'pointermove', 'pointerup']) {
      for (const name of Object.keys(part.bindings?.[kind] || {})) if (name in meta.bindings[kind]) throw new Error(`${kind} binding ${name} is declared twice`)
      Object.assign(meta.bindings[kind], part.bindings?.[kind])
    }
    meta.bindings.keyAttrs = [...new Set([...meta.bindings.keyAttrs, ...(part.bindings?.keyAttrs || [])])]
    Object.assign(meta.drawers, part.drawers)
  }
  store.ready = store.refresh()
  return store
}
