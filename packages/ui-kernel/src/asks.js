import { isRouteLabel, routeLabelText, routeLabelTexts } from './route-label.js'
import { shellText } from './shell-copy.js'

/**
 * Common asks (step 8.2.20). A role module may declare the few things a person in that role commonly asks the assistant:
 *
 *   asks: [{ id, title, example, kind?, route?, grant?, reads? }]
 *
 *   id       unique in the module
 *   title    the pill text: text or a route label message (routeLabel(...)), so it is translated
 *   example  the ask the pill runs, in the same two forms; it goes through the module's own assistant (G-037)
 *   kind     'answer' (the default: the ask only explains) or 'change' (the ask may propose a change that the person must confirm)
 *   route    optional route of the module the ask is about; it must be one of the module's routes
 *   grant    optional capability the role must hold; the pill is withheld without it
 *   reads    optional ids of the read units behind the ask; the pill is withheld while any is denied to the person
 *   box      optional (step 8.2.21): `true` or { title?, explain?, values?, relevant? } draws the ask as an answer or change box
 *            (kind decides which) on the screen the ask is about (its route, else the landing screen), but only while the ask is
 *            permitted (grant and reads, as for the pill) and `relevant(state)` is true. `values(state)` returns the few
 *            figures the box shows, [{ label, value }] as text already formatted for the person's locale; `title` and `explain` are
 *            text or routeLabel messages. A box with no rule is relevant whenever it is permitted. The rule and the figures come from
 *            the module's own records, so the box says only what is true now; a rule that throws counts as not relevant.
 *
 * "What can I do?" answers with these as option pills. The kernel filters them by the role's grants and reads every time it
 * draws them and again when one is run, so a pill never appears (and cannot be run) for something the person may not do.
 * A module with no `asks` gets one pill per route the role has, each answering with a button that opens that screen; a route
 * whose reads were denied is left out. A role with nothing permitted sees no pills.
 * The kernel rejects more than MAX_ASKS asks when the module is defined.
 */
export const MAX_ASKS = 8
export const MAX_FALLBACK_ASKS = 6
const KINDS = Object.freeze(['answer', 'change'])
/** Read states that mean the person may not see the read; an ask behind one is withheld. */
const WITHHOLD_STATUSES = Object.freeze(['denied', 'session-expired', 'step-up-required'])

/**
 * Page explanation (step 8.2.35). A module route may declare `explain`: text or a route label message (en-US and es-US) of at most
 * MAX_EXPLAIN_WORDS words that "About this page" returns for that screen, so prose can leave the screen and stay reachable by
 * asking. It only explains; it adds no authority (G-037). A notice the person must read before acting stays on screen. A route
 * with no explanation keeps the generic line. The text is escaped when drawn (G-010).
 */
export const MAX_EXPLAIN_WORDS = 80
const wordsIn = (value) => String(value).split(/\s+/).filter(Boolean).length

/** Throws a clear error when a module route's explanation is not valid. Called by definePart for role modules. */
export const checkExplanations = (module) => {
  for (const route of module.routes || []) {
    if (route.explain === undefined) continue
    const name = `Module ${module.id} route ${route.id}`
    if (!isRouteLabel(route.explain)) throw new Error(`${name} has an explanation that is neither text nor a route label message`)
    for (const value of routeLabelTexts(route.explain)) {
      if (!value.trim()) throw new Error(`${name} has an empty explanation`)
      if (wordsIn(value) > MAX_EXPLAIN_WORDS) throw new Error(`${name} has an explanation of ${wordsIn(value)} words; the most is ${MAX_EXPLAIN_WORDS}`)
    }
  }
}

/** The explanation the current route declares, in the person's language, or '' when it declares none. */
export const explanationOf = (routes, routeId, state) => {
  const route = (routes || []).find((item) => item.id === routeId)
  return route?.explain === undefined ? '' : routeLabelText(route.explain, state).trim()
}

/** Throws a clear error when a module's asks declaration is not valid. Called by definePart for role modules. */
export const checkAsks = (module) => {
  if (module.asks === undefined) return
  const where = `Module ${module.id}`
  if (!Array.isArray(module.asks)) throw new Error(`${where} declares asks that are not a list`)
  if (module.asks.length > MAX_ASKS) throw new Error(`${where} declares ${module.asks.length} asks; the most a module may declare is ${MAX_ASKS}`)
  const seen = new Set()
  for (const [index, ask] of module.asks.entries()) {
    const name = `${where} ask ${ask?.id || index + 1}`
    if (!ask || typeof ask.id !== 'string' || !ask.id) throw new Error(`${where} ask ${index + 1} needs an id`)
    if (seen.has(ask.id)) throw new Error(`${where} declares two asks with the id ${ask.id}`)
    seen.add(ask.id)
    if (!isRouteLabel(ask.title)) throw new Error(`${name} needs a title that is text or a route label message`)
    if (!isRouteLabel(ask.example)) throw new Error(`${name} needs an example ask that is text or a route label message`)
    if (ask.kind !== undefined && !KINDS.includes(ask.kind)) throw new Error(`${name} has the kind ${ask.kind}; use answer or change`)
    if (ask.route !== undefined && !(module.routes || []).some((route) => route.id === ask.route)) throw new Error(`${name} is about a route the module does not have: ${ask.route}`)
    if (ask.reads !== undefined && (!Array.isArray(ask.reads) || !ask.reads.every((id) => typeof id === 'string' && id))) throw new Error(`${name} lists reads that are not read unit ids`)
    if (ask.grant !== undefined && (typeof ask.grant !== 'string' || !ask.grant)) throw new Error(`${name} names a grant that is not a capability`)
    if (ask.box !== undefined && ask.box !== true) {
      const box = ask.box
      if (!box || typeof box !== 'object' || Array.isArray(box)) throw new Error(`${name} has a box that is not true or an object`)
      for (const key of ['relevant', 'values']) if (box[key] !== undefined && typeof box[key] !== 'function') throw new Error(`${name} has a box ${key} that is not a function of the state`)
      for (const key of ['title', 'explain']) if (box[key] !== undefined && !isRouteLabel(box[key])) throw new Error(`${name} has a box ${key} that is not text or a route label message`)
    }
  }
}

const unitIds = (resources = []) => resources.map((resource) => resource?.id).filter(Boolean)
const routeReads = (module, routeId) => [...new Set([...unitIds(module.platform?.routes?.[routeId]), ...unitIds(module.platform?.screens?.[routeId]?.reads)])]

/** What the kernel keeps of a role module to build its asks; put in meta.asks[roleId] by both hosts. */
export const asksSpecOf = (module) => Object.freeze({
  id: module.id,
  role: module.role.id,
  landing: module.role.landing,
  routes: module.routes,
  grants: module.grants || [],
  declared: module.asks ?? null,
  routeReads: Object.freeze(Object.fromEntries(module.routes.map((route) => [route.id, Object.freeze(routeReads(module, route.id))]))),
})

const statusOf = (state, id) => state?.reads?.[id]?.status ?? state?.resources?.[id]?.status
const text = (value, state) => routeLabelText(value, state)

/**
 * The asks for the person's current role: { asks, withheld }.
 * asks:     [{ id, kind: 'answer' | 'change', source: 'declared' | 'route', route, title, example, context }] in declaration order.
 *           `context` ({ module, role, ask }) is what a pill hands to the host's ask action; the host resolves it again, so a
 *           forged context for an ask that is not in this list does nothing.
 * withheld: [{ id, reason: 'grant' | 'denied' }] asks left out, so a caller can say so instead of showing a hole.
 * Texts are plain strings in the person's language; render them inside html`` so they are escaped.
 */
export const asksOf = (spec, state) => {
  const asks = [], withheld = []
  if (!spec) return { asks, withheld }
  const denied = (ids) => (ids || []).some((id) => WITHHOLD_STATUSES.includes(statusOf(state, id)))
  const context = (id) => Object.freeze({ module: spec.id, role: spec.role, ask: id })
  if (spec.declared) {
    for (const ask of spec.declared) {
      if (ask.grant && !spec.grants.includes(ask.grant)) { withheld.push({ id: ask.id, reason: 'grant' }); continue }
      if (denied(ask.reads) || denied(ask.route && spec.routeReads[ask.route])) { withheld.push({ id: ask.id, reason: 'denied' }); continue }
      asks.push({ id: ask.id, kind: ask.kind || 'answer', source: 'declared', route: ask.route || null, title: text(ask.title, state), example: text(ask.example, state), context: context(ask.id) })
    }
    return { asks, withheld }
  }
  for (const route of spec.routes.slice(0, MAX_FALLBACK_ASKS)) {
    const id = `route:${route.id}`
    if (denied(spec.routeReads[route.id])) { withheld.push({ id, reason: 'denied' }); continue }
    const screen = text(route.label, state) || route.id
    asks.push({ id, kind: 'answer', source: 'route', route: route.id, title: shellText(state, 'asks.open', { screen }), example: shellText(state, 'asks.open', { screen }), screen, context: context(id) })
  }
  return { asks, withheld }
}

/** The asks for a state and its meta (the store's `meta`), for one role, by default the current one. */
export const asksFor = (state, meta, role = state.role) => meta.asks?.[role] ? asksOf(meta.asks[role], state) : { asks: [], withheld: [] }

/** The ask a pill's context names, when it is one of the current role's own permitted asks; anything else is null. */
export const resolveAsk = (state, meta, context) => context && typeof context === 'object' && context.ask
  ? asksFor(state, meta).asks.find((ask) => ['module', 'role', 'ask'].every((key) => ask.context[key] === context[key])) || null
  : null

const norm = (value) => String(value ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim()
const OPTIONS = /^(?:so )?(?:what can i do|what do i do|what are my options|what are my choices|my options|options|que puedo hacer|que hago|cuales son mis opciones|mis opciones|opciones)(?: here| now| today| ahora| aqui)?$/
const ABOUT = /^(?:what is this(?: page| screen)?|about this page|about this screen|explain this page|explain this screen|que es esto|que es esta pagina|que es esta pantalla|acerca de esta pagina|sobre esta pagina|explica esta pagina)$/

/** True when the text is the person asking what they can do, in en-US or es-US. */
export const isOptionsAsk = (value) => OPTIONS.test(norm(value))
/** True when the text is the person asking about the page they are on. */
export const isAboutAsk = (value) => ABOUT.test(norm(value))

/** Most boxes drawn at once, so the screen keeps the few things that matter now. */
export const MAX_BOXES = 4

const guard = (fn, fallback) => { try { return fn() } catch { return fallback } }

/**
 * The answer and change boxes that are relevant to this person now (8.2.21): [{ id, kind, title, explain, values, route, context, example }].
 * A box is drawn only when its ask is permitted (grant and reads, the same filter as the pill), it is about the current screen
 * (its route, else the landing screen) and its relevance rule does not say no. An ask without `box` never becomes a box, so with
 * nothing relevant the list is empty and the home shows the ask box and pills only.
 */
export const boxesOf = (spec, state) => {
  if (!spec?.declared) return []
  const permitted = new Map(asksOf(spec, state).asks.map((ask) => [ask.id, ask]))
  const out = []
  for (const declared of spec.declared) {
    const ask = permitted.get(declared.id)
    if (!declared.box || !ask) continue
    if ((declared.route || spec.landing) !== (state.route || spec.landing)) continue
    const rule = declared.box === true ? {} : declared.box
    if (rule.relevant && !guard(() => Boolean(rule.relevant(state)), false)) continue
    const values = rule.values ? guard(() => rule.values(state), []) : []
    out.push({
      id: ask.id, kind: ask.kind, title: rule.title ? text(rule.title, state) : ask.title, explain: rule.explain ? text(rule.explain, state) : '',
      values: Array.isArray(values) ? values.filter((item) => item && item.label !== undefined && item.value !== undefined).map((item) => ({ label: String(item.label), value: String(item.value) })).slice(0, 3) : [],
      route: ask.route, context: ask.context, example: ask.example,
    })
    if (out.length === MAX_BOXES) break
  }
  return out
}

/** The boxes for a state and its meta, for the current role. */
export const boxesFor = (state, meta, role = state.role) => meta.asks?.[role] ? boxesOf(meta.asks[role], state) : []
