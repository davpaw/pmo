import { headerLayoutOf } from './part.js'
import { mobileCards, mobileSpecOf } from './mobile-cards.js'
import { asksSpecOf, resolveAsk, isOptionsAsk, isAboutAsk } from './asks.js'
import { createApiHost } from './api-host.js'
import { checkHostViews } from './host-views.js'
import { ROLE_DIRECTORY } from './roles.js'
import { roleStateLabels } from './state-label.js'
import { platformPart } from './platform.js'
import { appendEntry } from './ledger.js'
import { sourceText } from './shell-copy.js'
import { initialHostPreferences, validatePreferencePatch } from './preferences.js'
import { pageRuntimeId } from './runtime-id.js'
import { THEME_IDS } from '@highered/shared-personalization'

const MAX_UTTERANCE = 280
const RATE_LIMIT = { count: 8, windowMs: 10_000 }
const CORE_KEYS = Object.freeze(['role', 'route', 'hostView', 'drawer', 'theme', 'preferences', 'locale', 'answer', 'flash', 'runtime', 'atlasChallenge'])
const CORE_ACTIONS = Object.freeze(['getState', 'subscribe', 'setRole', 'navigate', 'setTheme', 'setPreferences', 'setDebugMode', 'setUatMode', 'openDrawer', 'closeDrawer', 'dismissAnswer', 'dismissFlash', 'ask', 'reset', 'interpret', 'can', 'meta', 'openHostView', 'requestAtlasKey', 'cancelAtlasKey', 'signInAtlasKey'])

const resolveParts = (modules) => {
  const ordered = []
  const seen = new Map()
  const visit = (part) => {
    if (seen.has(part.id)) {
      if (seen.get(part.id) !== part) throw new Error(`Two different parts share the id ${part.id}`)
      return
    }
    seen.set(part.id, part)
    for (const required of part.requires) visit(required)
    ordered.push(part)
  }
  visit(platformPart)
  modules.forEach(visit)
  return ordered
}

const mergeUnique = (label, parts, pick) => {
  const merged = {}
  for (const part of parts) {
    for (const [key, value] of Object.entries(pick(part) || {})) {
      if (key in merged) throw new Error(`${label} ${key} is declared by two parts (${part.id} and another)`)
      merged[key] = value
    }
  }
  return merged
}

/**
 * Composes parts into one store. Hosts are how a module runs alone (one
 * module plus the domains it needs) and how the pilot runs all of them.
 * A clash in state keys, actions, drawer topics or bindings throws, so two
 * modules can never silently overwrite each other.
 */
export const createHost = ({ modules = [], clock = () => new Date(), theme = 'daylight', role, tour, platform, preferences, hostViews = [] } = {}) => {
  if (!modules.length && !hostViews.length) throw new Error('A host needs at least one module or host view')
  if (platform?.url) return createApiHost({ modules, platform, theme, preferences, hostViews })
  const roleModules = modules.filter((module) => module.role)
  if (!roleModules.length && modules.length) throw new Error('A host needs at least one module with a role')
  const byRole = new Map()
  for (const module of roleModules) {
    if (byRole.has(module.role.id)) throw new Error(`Two modules claim the role ${module.role.id}`)
    byRole.set(module.role.id, module)
  }

  checkHostViews(hostViews, [...byRole.keys()])
  const hostViewById = new Map(hostViews.map((view) => [view.id, view]))
  const parts = resolveParts([...modules, ...hostViews.flatMap((view) => (view.part ? [view.part] : []))])
  const isReadUnit = (id) => roleModules.some((module) => Object.hasOwn(module.reads || {}, id))
  const errors = mergeUnique('Error code', parts, (part) => part.errors)
  const ledgerSeed = parts.flatMap((part) => part.ledgerSeed || []).sort((a, b) => b.ago - a.ago)
  const initialRole = role && byRole.has(role) ? role : roleModules[0]?.role.id ?? null
  const initialPreferences = initialHostPreferences(preferences, theme)
  const themeId = initialPreferences.theme

  let seq = 0
  let meta
  let state
  let asks = []
  const listeners = new Set()
  const services = {}

  const moduleFor = () => byRole.get(state.role)
  const nowIso = () => clock().toISOString()
  const emit = () => listeners.forEach((listener) => listener(state))
  const set = (patch) => { state = { ...state, ...patch }; emit() }
  const newId = (prefix) => `${prefix}-${++seq}`
  const flash = (text, tone = 'ok') => ({ flash: { text, tone, id: newId('flash') } })
  const fail = (code, patch = {}) => { set(patch); return { ok: false, code } }
  const refuse = (code) => { const patch = flash(`${errors[code].title}. ${errors[code].message}`, 'warn'); patch.flash.code = code; return fail(code, patch) }
  const actorFor = (id) => `${ROLE_DIRECTORY[id]?.person || id} (${ROLE_DIRECTORY[id]?.label || id})`

  const ctx = {
    clock, nowIso, newId, set, flash, fail, refuse, errors, ledgerSeed, services, isReadUnit,
    get: () => state,
    readMeta: (unitId) => meta?.reads?.[state.role]?.[unitId] || null,
    role: () => state.role,
    routes: () => moduleFor()?.routes || [],
    can: (capability) => (moduleFor()?.grants || []).includes(capability),
    degraded: () => state.platform?.mode === 'degraded',
    denied: () => ({ ok: false, code: 'POLICY_DENIED' }),
    paused: () => refuse('LEDGER_INTEGRITY'),
    reasonOf: (value) => String(value ?? '').trim().slice(0, 500),
    actorFor,
    actor: () => actorFor(state.role),
    record: (action, subject, summary, extra = {}) => ({
      ledger: appendEntry(state.ledger, { at: nowIso(), actor: extra.actor || actorFor(state.role), action, subject, summary, restricted: extra.restricted }),
    }),
  }

  const freshState = () => {
    const core = { role: initialRole, route: byRole.get(initialRole)?.role.landing ?? null, hostView: initialRole || hostViews[0].keyChallenge ? null : hostViews[0].id, atlasChallenge: !initialRole && hostViews[0].keyChallenge ? { id: hostViews[0].id, open: true, status: 'idle', error: 'unavailable' } : null, drawer: null, theme: state?.theme ?? themeId, preferences: state?.preferences ?? initialPreferences, locale: state?.preferences?.locale ?? initialPreferences.locale, answer: null, flash: null, runtime: state?.runtime || { debugMode: false, uatMode: false, uatId: pageRuntimeId() } }
    const slices = parts.map((part) => (part.state ? part.state(ctx) : {}))
    const merged = { ...core }
    parts.forEach((part, index) => {
      for (const [key, value] of Object.entries(slices[index])) {
        if (key in merged) throw new Error(`State key ${key} is declared by two parts (${part.id} and ${CORE_KEYS.includes(key) ? 'the kernel' : 'another'})`)
        merged[key] = value
      }
    })
    return merged
  }

  state = freshState()
  parts.forEach((part) => { if (part.service) services[part.id] = part.service(ctx) })
  const partActions = mergeUnique('Action', parts, (part) => (part.actions ? part.actions(ctx) : {}))
  for (const name of Object.keys(partActions)) {
    if (CORE_ACTIONS.includes(name)) throw new Error(`Action ${name} clashes with a kernel action`)
  }

  const drawers = mergeUnique('Drawer topic', parts, (part) => part.drawers)
  const bindings = {
    click: mergeUnique('Click binding', parts, (part) => part.bindings.click),
    change: mergeUnique('Change binding', parts, (part) => part.bindings.change),
    submit: mergeUnique('Form binding', parts, (part) => part.bindings.submit),
    pointerdown: mergeUnique('Pointer-down binding', parts, (part) => part.bindings.pointerdown),
    pointermove: mergeUnique('Pointer-move binding', parts, (part) => part.bindings.pointermove),
    pointerup: mergeUnique('Pointer-up binding', parts, (part) => part.bindings.pointerup),
    keyAttrs: [...new Set(parts.flatMap((part) => part.bindings.keyAttrs || []))],
  }

  meta = Object.freeze({
    headerLayouts: Object.freeze(Object.fromEntries(roleModules.map(module => [module.role.id, headerLayoutOf(module)]))),
    mobile: Object.freeze(Object.fromEntries(roleModules.map((module) => [module.role.id, mobileSpecOf(module)]))),
    asks: Object.freeze(Object.fromEntries(roleModules.map((module) => [module.role.id, asksSpecOf(module)]))),
    roles: Object.freeze(roleModules.map((module) => module.role)),
    stateLabels: roleStateLabels(roleModules),
    moduleIds: Object.freeze(Object.fromEntries(roleModules.map((module) => [module.role.id, module.id]))),
    routes: Object.freeze(Object.fromEntries(roleModules.map((module) => [module.role.id, module.routes]))),
    views: Object.freeze(Object.fromEntries(roleModules.map((module) => [module.role.id, module.views]))),
    placeholders: Object.freeze(Object.fromEntries(roleModules.map((module) => [module.role.id, module.assistant?.placeholder || sourceText('askPlaceholder')]))),
    grants: Object.freeze(Object.fromEntries(roleModules.map((module) => [module.role.id, module.grants || []]))),
    answerExtras: Object.freeze(Object.fromEntries(roleModules.filter((module) => module.answerExtras).map((module) => [module.role.id, module.answerExtras]))),
    reads: Object.freeze(Object.fromEntries(roleModules.map((module) => [module.role.id, module.reads || {}]))),
    drawers: Object.freeze(drawers),
    errors: Object.freeze(errors),
    bindings,
    tour: Object.freeze(tour || roleModules.flatMap((module) => module.tour || [])),
    hostViews: Object.freeze(hostViews.map(({ id, label, view, stateLabel }) => Object.freeze({ id, label, view, stateLabel }))),
    mode: 'demo',
  })

  const actions = {
    getState: () => state,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
    meta,
    can: (capability, id = state.role) => (byRole.get(id)?.grants || []).includes(capability),
    interpret: (text, id = state.role) => byRole.get(id)?.assistant?.interpret?.(text) ?? 'unknown',

    setRole(id) {
      const module = byRole.get(id)
      if (!module) return { ok: false, code: 'UNKNOWN_ROLE' }
      const reset = parts.reduce((patch, part) => ({ ...patch, ...(part.onRoleChange ? part.onRoleChange(ctx) : {}) }), {})
      set({ ...reset, atlasChallenge: null, role: id, route: module.role.landing, hostView: null, drawer: null, answer: null, flash: null })
      return { ok: true }
    },

    /** Opens a host view. The current role and its grants stay as they are; choosing a role leaves the view. */
    openHostView(id) {
      if (!hostViewById.has(id)) return { ok: false, code: 'UNKNOWN_VIEW' }
      if (hostViewById.get(id).keyChallenge) { set({ hostView: null, atlasChallenge: { id, open: true, status: 'idle', error: 'unavailable' } }); return { ok: false, code: 'PLATFORM_REQUIRED' } }
      set({ hostView: id, drawer: null, answer: null, flash: null })
      return { ok: true }
    },

    requestAtlasKey() { set({ atlasChallenge: { id: hostViews.find(view => view.keyChallenge)?.id, open: true, status: 'idle', error: 'unavailable' } }); return { ok: false } },
    cancelAtlasKey() { set({ atlasChallenge: { ...state.atlasChallenge, open: false } }); return { ok: true } },
    signInAtlasKey() { return actions.requestAtlasKey() },

    navigate(route) {
      if (!moduleFor()?.routes.some((item) => item.id === route)) return { ok: false, code: 'UNKNOWN_ROUTE' }
      set({ route, hostView: null, drawer: null })
      return { ok: true }
    },

    setTheme(id) {
      if (!THEME_IDS.includes(id)) return { ok: false, code: 'UNKNOWN_THEME' }
      set({ theme: id, preferences: { ...state.preferences, theme: id } })
      return { ok: true }
    },

    setPreferences(patch) {
      const result = validatePreferencePatch(state.preferences, patch)
      if (!result.ok) return { ok: false, code: 'INVALID_PREFERENCES' }
      set({ preferences: result.preferences, locale: result.preferences.locale, theme: result.preferences.theme })
      return { ok: true }
    },

    setDebugMode(enabled) {
      set({ runtime: { ...state.runtime, debugMode: Boolean(enabled) } })
      return { ok: true }
    },

    setUatMode(enabled) {
      set({ runtime: { ...state.runtime, uatMode: Boolean(enabled), uatId: state.runtime?.uatId || pageRuntimeId() } })
      return { ok: true }
    },

    openDrawer(topic, ref = null) { set({ drawer: { topic, ref } }) },
    closeDrawer() { set({ drawer: null }) },
    dismissAnswer() { set({ answer: null }) },
    dismissFlash() { set({ flash: null }) },

    /**
     * `context` ({ module, role, card, route }) is what a mobile card's ask action hands over. It is used only when it is exactly
     * one of the current role's resolved cards; anything else is ignored. It adds no authority: the same assistant answers.
     */
    ask(text, context) {
      const pillContext = context?.ask ? context : null
      const about = !pillContext && context && mobileCards(state, meta).cards.find((card) => ['module', 'role', 'card', 'route'].every((key) => card.context[key] === context[key]))?.context
      let utterance = String(text ?? '').trim().slice(0, MAX_UTTERANCE)
      if (!utterance) return { ok: false, code: 'EMPTY' }
      const nowMs = clock().getTime()
      asks = asks.filter((at) => nowMs - at < RATE_LIMIT.windowMs)
      if (asks.length >= RATE_LIMIT.count) {
        return fail('RATE_LIMITED', { answer: { kind: 'blocked', utterance, code: 'RATE_LIMITED', missing: [], scopesUsed: [], at: nowIso() } })
      }
      asks.push(nowMs)
      // "What can I do?" is answered by the kernel from the role's own permitted asks (8.2.20). "About this page" and "Explain this" are explained
      // by the platform's assistant (8.2.66); the local demo has none, so it says so and lists what the screen can do. Nothing is run or changed.
      const kernelKind = isOptionsAsk(utterance) ? 'options' : isAboutAsk(utterance) ? 'about' : null
      if (kernelKind) { set({ answer: { kind: kernelKind, utterance, scopesUsed: [], at: nowIso() } }); return { ok: true } }
      // A pill hands over the ask it was drawn from. It runs only when that ask is still one of the role's permitted asks, and a declared
      // ask runs its own example, so a pill can never carry other text than the module declared.
      const pill = resolveAsk(state, meta, pillContext)
      if (pillContext && !pill) return fail('POLICY_DENIED', { answer: { kind: 'blocked', utterance, code: 'POLICY_DENIED', missing: [], scopesUsed: [], at: nowIso() } })
      if (pill?.source === 'route') { set({ answer: { kind: 'route', utterance, askId: pill.id, route: pill.route, scopesUsed: [], at: nowIso() } }); return { ok: true } }
      if (pill) utterance = String(pill.example).slice(0, MAX_UTTERANCE)
      const assistant = moduleFor()?.assistant
      if (!assistant?.ask) {
        set({ answer: { kind: 'info', utterance, ...(about ? { about } : {}), ...(pill ? { askId: pill.id } : {}), title: 'Try a screen', lines: ['Use the navigation to open a screen.'], scopesUsed: [], at: nowIso() } })
        return { ok: true }
      }
      const result = assistant.ask(ctx, utterance, about)
      const tagged = pill && result.patch?.answer ? { ...result.patch, answer: { ...result.patch.answer, askId: pill.id } } : result.patch
      set(about && tagged?.answer ? { ...tagged, answer: { ...tagged.answer, about } } : tagged)
      return { ok: result.ok !== false, code: result.code }
    },

    reset() {
      asks = []
      state = freshState()
      emit()
    },
  }

  return Object.assign(actions, partActions)
}
