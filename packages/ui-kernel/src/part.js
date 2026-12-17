import { isRouteLabel } from './route-label.js'
import { checkMobile } from './mobile-cards.js'
import { checkAsks, checkExplanations } from './asks.js'

/**
 * A part is the unit of composition. A role module is a part that also owns a
 * role: its routes, views, grants and assistant. A domain is a part with no
 * role: shared state, rules and views that several modules use.
 *
 * Part shape (every field optional except `id`):
 *   requires    ids of the domain parts this one needs; supplied as objects
 *   errors      { CODE: { title, message, action } } merged into the host
 *   state       (ctx) => slice of state this part owns
 *   service     (ctx) => helpers other parts can call as ctx.services[id]
 *   actions     (ctx) => { name: fn } added to the store API
 *   onRoleChange (ctx) => patch applied when the role changes
 *   ledgerSeed  [{ ago, actor, action, subject, summary }] history for a fresh ledger
 *   drawers     { topic: (state, drawer, meta) => ({ title, body }) }
 *   bindings    { click, change, submit, pointerdown, pointermove, pointerup, keyAttrs } event handlers for this part's views
 *   role, routes, views, grants, assistant, answerExtras, tour   module-only fields
 *   stateLabel  module-only, optional: text (or (state) => text) saying whether the module's screens are live, sample data
 *               or demo only; the shell shows it in the View-as entry and the page header (see state-label.js)
 *   mobile      module-only, optional: { cards: [...] }, at most 5 mobile cards (see mobile-cards.js); without it the kernel builds one condensed card from the landing route
 *   asks        module-only, optional: [{ id, title, example, kind?, route?, grant?, reads? }], at most 8 common asks that "What can I do?" answers with as pills (see asks.js); without it the kernel offers one pill per route
 *   routes[].explain  optional: text or a route label message, at most 80 words, that "About this page" returns for that screen (see asks.js)
 *   reads       module-only: { unitId: { label, notLoaded?, noResult?, partial? } } the
 *               platform reads this module's screens show, and how to word each
 */
/**
 * The one desktop layout (8.2.9): the rail, a demo bar and an ask box from 768px; below 768px the compact header (or the mobile shell).
 * A module needs no header option, so a module that names none gets it. 'rail' is still accepted so existing modules keep working;
 * the retired 'standard' and 'compact' desktop headers are rejected.
 */
export const HEADER_LAYOUTS = Object.freeze(['rail'])
export const DEFAULT_HEADER_LAYOUT = 'rail'
export const headerLayoutOf = (module) => module?.headerLayout ?? DEFAULT_HEADER_LAYOUT

export const definePart = (part) => {
  if (!part || typeof part.id !== 'string' || !part.id) throw new Error('A part needs an id')
  const frozen = { requires: [], errors: {}, bindings: {}, ...part }
  if (frozen.role) {
    const { role, routes = [], views = {} } = frozen
    if (!routes.length) throw new Error(`Module ${frozen.id} needs at least one route`)
    if (!routes.some((route) => route.id === role.landing)) throw new Error(`Module ${frozen.id} lands on a route it does not have: ${role.landing}`)
    for (const route of routes) {
      if (route.label !== undefined && !isRouteLabel(route.label)) throw new Error(`Module ${frozen.id} gives route ${route.id} a label that is neither text nor a route label message`)
      if (typeof views[route.id] !== 'function') throw new Error(`Module ${frozen.id} has no view for route ${route.id}`)
    }
    checkMobile(frozen)
    checkAsks(frozen)
    checkExplanations(frozen)
    for (const [unitId, unit] of Object.entries(frozen.reads || {})) {
      if (typeof unit?.label !== 'string' || !unit.label) throw new Error(`Module ${frozen.id} reads ${unitId} but gives it no label`)
    }
  }
  return Object.freeze(frozen)
}

/** A role module. Same as a part, but it must name a role. */
export const defineModule = (module) => {
  if (module?.headerLayout !== undefined && !HEADER_LAYOUTS.includes(module.headerLayout)) throw new Error('Unknown header layout')
  if (!module?.role?.id) throw new Error('A module needs a role')
  return definePart(module)
}
