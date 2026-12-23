import { defineModule, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { catalogBrowsePlatform } from './api.js'
import { routeMessages } from './copy.js'
import { createCatalogBrowsePart } from './part.js'
import { renderBrowse, renderCompare } from './views.js'

export { catalogBrowseApi, catalogBrowsePlatform, catalogBrowseResources } from './api.js'
export { createCatalogBrowsePart } from './part.js'
export { renderBrowse, renderCompare, renderSection, renderState } from './views.js'
export { afterLoad, bindings as catalogBrowseBindings, settle } from './controller.js'
export { BROWSE_MESSAGES } from './copy.js'
export { browseOf, outcomeOf, recordOf, readsOf } from './model.js'
export * from './query.js'
export { connectBrowseUrl } from './url.js'
export { BROWSE_ROLES, BROWSE_ROUTE_IDS, composeDomain, withCatalogBrowse } from './compose.js'

export const ROUTES = Object.freeze({
  browse: { id: 'browse', label: routeLabel('catalog-browse.route.browse', routeMessages('route.browse')), icon: 'B' },
  compare: { id: 'compare', label: routeLabel('catalog-browse.route.compare', routeMessages('route.compare')), icon: 'C' },
})

/**
 * Read-only discovery of the approved catalog (steps 8.83.1 to 8.83.4): guided search, a course's description and class
 * schedule, and a comparison of up to three courses. The module holds no write grant. Conversational query help (8.83.5) is the
 * "Ask about this search" box on the browse screen: the server turns a sentence into a proposed change that the person applies, and it
 * never replaces the controls. The kernel's ask box only points there.
 */
export const createCatalogBrowseModule = ({ source = null, assist = null } = {}) => defineModule({
  headerLayout: 'rail',
  id: 'catalog-browse',
  platform: catalogBrowsePlatform,
  requires: [createCatalogBrowsePart({ source, assist })],
  // Existing role: no "catalog browser" role exists. The suite composes these routes into the student and advisor entrypoints (8.83.6).
  role: roleOf('student', 'browse'),
  routes: [ROUTES.browse, ROUTES.compare],
  views: { browse: renderBrowse, compare: renderCompare },
  grants: ['catalog.browse'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Compare calculus courses”',
    hint: 'Use the search and filters, or “Ask about this search”, to find courses, or open the comparison.',
    intents: [
      { id: 'compare', match: /compare|side by side|versus/, route: 'compare' },
      { id: 'browse', match: /course|class|search|find|filter|schedule|instructor|description|calculus|writing|evening|online/, route: 'browse', describe: (ctx, item) => ({ title: 'Use the search and filters', lines: ['Use the “Ask about this search” box on this screen to propose a change to the search. It only proposes; you choose whether to apply it, and search and filters work on their own.'], action: { label: 'Open the course search', route: item.id } }) },
    ],
  }),
  tour: [
    'Search by course, subject, credits, delivery, days, times, building or instructor. Every filter applies to the same class.',
    'Open a course to read its description and its classes. A missing detail is shown as not provided, never guessed.',
    'Add up to three courses to compare them side by side. Browsing never registers you or changes the catalog.',
  ],
})

export const catalogBrowseModule = createCatalogBrowseModule()
