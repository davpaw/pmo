import { createCatalogBrowsePart } from './part.js'
import { catalogBrowseApi, catalogBrowseResources } from './api.js'
import { routeMessages } from './copy.js'
import { renderBrowse, renderCompare } from './views.js'
import { routeLabel } from '@highered/ui-kernel'

/**
 * Composing the one browse implementation into an existing role (step 8.83.6). Browsing is not a role: a student and an
 * advisor already exist, so each of those role modules takes the two read-only routes, their views, the one part that holds
 * the page's choices and the `catalog.browse` grant, through `withCatalogBrowse(spec, { role })`. Nothing here adds a role,
 * an endpoint or a write; each route lists the one platform role it is for, so nobody else sees it in the rail, and the
 * platform still decides every read (the audience check is the server's, 8.83.2).
 *
 * A learner's identity is never part of the page address; an advisor's chosen student is passed in by the host with
 * `browseAct({ type: 'learner', id })`.
 */
export const BROWSE_ROUTE_IDS = Object.freeze(['browse', 'compare'])
export const BROWSE_ROLES = Object.freeze(['student', 'advisor'])

const routesOf = (role) => Object.freeze([
  { id: 'browse', label: routeLabel('catalog-browse.route.browse', routeMessages('route.browse')), icon: 'B', roles: [role] },
  { id: 'compare', label: routeLabel('catalog-browse.route.compare', routeMessages('route.compare')), icon: 'C', roles: [role] },
])

/**
 * One part per source: the student and the advisor are loaded into one host in the suite, and a part id may be declared by only one
 * part there, so both roles are given the same object. A page with no platform passes its `source` and `assist`; each pair has its own.
 */
const NONE = {}
const parts = new WeakMap()
export const partFor = (source = null, assist = null) => {
  const bySource = parts.get(source ?? NONE) ?? new Map()
  parts.set(source ?? NONE, bySource)
  if (!bySource.has(assist)) bySource.set(assist, createCatalogBrowsePart({ source, assist }))
  return bySource.get(assist)
}

const merge = (a = {}, b = {}) => ({ ...a, ...b })
const mergeBindings = (a = {}, b = {}) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((kind) => [kind, merge(a[kind], b[kind])]))

/** One domain answering for the role's own reads and the browse reads; the browse side only answers on the browse routes' reads. */
export const composeDomain = (base = {}) => {
  const browseRead = (resource) => Object.values(catalogBrowseResources).some((item) => item.id === resource?.id)
  return Object.freeze({
    ...base,
    viewState: true,
    allows: (path, method) => Boolean(catalogBrowseApi.allows(path, method) || base.allows?.(path, method)),
    allowsRead: (path, method) => Boolean(catalogBrowseApi.allowsRead(path, method) || base.allowsRead?.(path, method)),
    readPath: (resource, state) => (browseRead(resource) ? catalogBrowseApi.readPath(resource, state) : base.readPath?.(resource, state)),
    afterLoad: async (store, state) => {
      if (BROWSE_ROUTE_IDS.includes(state.route)) await catalogBrowseApi.afterLoad(store, state)
      else await base.afterLoad?.(store, state)
    },
    bindings: mergeBindings(base.bindings, catalogBrowseApi.bindings),
  })
}

/**
 * The module spec with browsing added. `role` is the platform role the routes are for ('student' or 'advisor'); any other is refused,
 * so a new audience cannot be implied. `source` and `assist` serve a page with no platform (tests and the standalone page).
 */
export const withCatalogBrowse = (spec, { role, source = null, assist = null } = {}) => {
  if (!BROWSE_ROLES.includes(role)) throw new Error(`Catalog browsing is for ${BROWSE_ROLES.join(' and ')}, not ${String(role)}`)
  if (spec.role?.id !== role) throw new Error(`Module ${spec.id} serves ${spec.role?.id}, not ${role}`)
  const taken = BROWSE_ROUTE_IDS.filter((id) => spec.routes.some((route) => route.id === id) || spec.views?.[id])
  if (taken.length) throw new Error(`Module ${spec.id} already has the route ${taken[0]}`)
  const platform = spec.platform ?? {}
  return {
    ...spec,
    platform: {
      ...platform,
      roles: platform.roles ?? [role],
      domain: composeDomain(platform.domain),
      routes: { ...platform.routes, browse: [...(platform.routes?.browse ?? []), catalogBrowseResources.capabilities, catalogBrowseResources.results, catalogBrowseResources.instructors], compare: [catalogBrowseResources.capabilities] },
      sections: { ...platform.sections, browse: { render: renderBrowse }, compare: { render: renderCompare } },
    },
    requires: [...(spec.requires ?? []), partFor(source, assist)],
    routes: [...spec.routes, ...routesOf(role)],
    views: { ...spec.views, browse: renderBrowse, compare: renderCompare },
    grants: [...new Set([...(spec.grants ?? []), 'catalog.browse'])],
  }
}
