import { isRouteLabel, routeLabelText } from './route-label.js'
import { shellMessage } from './shell-copy.js'

/**
 * Mobile cards (step 8.2.7). A role module may declare the few cards its mobile home shows:
 *
 *   mobile: { cards: [{ id, route, title, summary, questions, reads?, grant? }] }
 *
 *   id         unique in the module
 *   route      a route of the module; the card opens it
 *   title      text or a route label message (routeLabel(...)), shown as the card heading
 *   summary    text, a route label message, or (state, meta) => text | label message, the one line under the heading
 *   questions  1 to 3 suggested questions, each text or a route label message; the assistant answers them (G-037)
 *   reads      optional ids of the read units behind the card; the card is withheld while any is denied to the person
 *   grant      optional capability the role must hold; the card is withheld without it
 *
 * A module with no `mobile` gets one condensed fallback card from its landing route: the route's label, a fixed sentence
 * and one suggested question. The fallback holds no record data, and it is withheld when a read behind the landing route
 * was denied, so replacing a module never breaks mobile and never shows what the role is not granted.
 * The kernel rejects more than MAX_MOBILE_CARDS cards when the module is defined.
 */
export const MAX_MOBILE_CARDS = 5
export const MAX_MOBILE_QUESTIONS = 3
/** Read states that mean the person may not see the read; a card behind one is withheld, never summarised. */
const WITHHOLD_STATUSES = Object.freeze(['denied', 'session-expired', 'step-up-required'])

const isText = (value) => isRouteLabel(value)

/** Throws a clear error when a module's mobile declaration is not valid. Called by definePart for role modules. */
export const checkMobile = (module) => {
  if (module.mobile === undefined) return
  const where = `Module ${module.id}`
  const cards = module.mobile?.cards
  if (!Array.isArray(cards)) throw new Error(`${where} declares mobile without a cards list`)
  if (!cards.length) throw new Error(`${where} declares mobile with no cards; declare at least one or leave mobile out for the automatic card`)
  if (cards.length > MAX_MOBILE_CARDS) throw new Error(`${where} declares ${cards.length} mobile cards; the most a module may declare is ${MAX_MOBILE_CARDS}`)
  const seen = new Set()
  for (const [index, card] of cards.entries()) {
    const name = `${where} mobile card ${card?.id || index + 1}`
    if (!card || typeof card.id !== 'string' || !card.id) throw new Error(`${where} mobile card ${index + 1} needs an id`)
    if (seen.has(card.id)) throw new Error(`${where} declares two mobile cards with the id ${card.id}`)
    seen.add(card.id)
    if (!(module.routes || []).some((route) => route.id === card.route)) throw new Error(`${name} opens a route the module does not have: ${card.route}`)
    if (!isText(card.title)) throw new Error(`${name} needs a title that is text or a route label message`)
    if (!isText(card.summary) && typeof card.summary !== 'function') throw new Error(`${name} needs a summary that is text, a route label message or a function`)
    const questions = card.questions
    if (!Array.isArray(questions) || !questions.length || questions.length > MAX_MOBILE_QUESTIONS || !questions.every(isText)) throw new Error(`${name} needs 1 to ${MAX_MOBILE_QUESTIONS} suggested questions, each text or a route label message`)
    if (card.reads !== undefined && (!Array.isArray(card.reads) || !card.reads.every((id) => typeof id === 'string' && id))) throw new Error(`${name} lists reads that are not read unit ids`)
    if (card.grant !== undefined && (typeof card.grant !== 'string' || !card.grant)) throw new Error(`${name} names a grant that is not a capability`)
  }
}

const unitIds = (resources = []) => resources.map((resource) => resource?.id).filter(Boolean)
const landingReads = (module) => [...new Set([...unitIds(module.platform?.routes?.[module.role.landing]), ...unitIds(module.platform?.screens?.[module.role.landing]?.reads)])]

/** What the kernel keeps of a role module to build its mobile cards; put in meta.mobile[roleId] by both hosts. */
export const mobileSpecOf = (module) => Object.freeze({
  id: module.id,
  role: module.role.id,
  landing: module.role.landing,
  routes: module.routes,
  grants: module.grants || [],
  declared: module.mobile?.cards ?? null,
  landingReads: Object.freeze(landingReads(module)),
})

const statusOf = (state, id) => state?.reads?.[id]?.status ?? state?.resources?.[id]?.status
const text = (value, state) => routeLabelText(value, state)

/**
 * The mobile cards for the person's current role: { cards, withheld }.
 * cards:    [{ id, kind: 'declared' | 'fallback', route, title, summary, questions, context }] in declaration order, at most 5.
 *           `context` ({ module, role, card, route }) is what an "ask about this card" action hands to the assistant.
 * withheld: [{ id, reason: 'grant' | 'denied' }] cards left out because the role lacks the grant or a read was denied,
 *           so a mobile home can say so instead of showing nothing.
 * Titles, summaries and questions are in the person's language: plain strings, or the shell's safe markup for the fallback
 * sentences. Render every one inside html`` (never as an attribute-free string concatenation); a string is escaped there.
 */
export const mobileCardsOf = (spec, state, meta) => {
  const cards = [], withheld = []
  const denied = (ids) => (ids || []).some((id) => WITHHOLD_STATUSES.includes(statusOf(state, id)))
  const context = (id, route) => Object.freeze({ module: spec.id, role: spec.role, card: id, route })
  if (spec.declared) {
    for (const card of spec.declared) {
      if (card.grant && !spec.grants.includes(card.grant)) { withheld.push({ id: card.id, reason: 'grant' }); continue }
      if (denied(card.reads)) { withheld.push({ id: card.id, reason: 'denied' }); continue }
      const summary = typeof card.summary === 'function' ? card.summary(state, meta) : card.summary
      cards.push({ id: card.id, kind: 'declared', route: card.route, title: text(card.title, state), summary: text(summary, state), questions: card.questions.map((q) => text(q, state)), context: context(card.id, card.route) })
    }
    return { cards, withheld }
  }
  const id = `fallback:${spec.landing}`
  if (denied(spec.landingReads)) return { cards, withheld: [{ id, reason: 'denied' }] }
  const screen = text(spec.routes.find((route) => route.id === spec.landing)?.label, state) || spec.landing
  cards.push({ id, kind: 'fallback', route: spec.landing, title: screen, summary: shellMessage(state, 'mobile.fallback.summary', { screen }), questions: [shellMessage(state, 'mobile.fallback.ask', { screen })], context: context(id, spec.landing) })
  return { cards, withheld }
}

/** The cards for a state and its meta (the store's `meta`), for one role, by default the current one. */
export const mobileCards = (state, meta, role = state.role) => meta.mobile?.[role] ? mobileCardsOf(meta.mobile[role], state, meta) : { cards: [], withheld: [] }
