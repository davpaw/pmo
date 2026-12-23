import { BROWSE_ASSIST_PATH } from '../../../src/contracts/catalog-browse.js'
import { afterLoad, bindings, readPath } from './controller.js'
import { RESOURCE_IDS } from './model.js'
import { DEFAULT_PATHS, allowsBrowsePath } from './query.js'
import { renderBrowse, renderCompare } from './views.js'

/**
 * What the browse screens read from a configured platform (step 8.83.4). Two catalog reads, both the versioned browse contract
 * (src/contracts/catalog-browse.js, step 8.83.2) on the existing work units: course search (results, capabilities and the
 * published instructor list) and course detail. All are GET reads, plus one POST read for the assistant (8.83.5); the module has no write path, so nothing here can edit,
 * publish, assign or enrol. A path is allowed only when the contract's own parser accepts it.
 */
const read = (id, label, path) => Object.freeze({ id, label, path, quiet: true })
export const catalogBrowseResources = Object.freeze({
  capabilities: read(RESOURCE_IDS.capabilities, 'catalog options', DEFAULT_PATHS.capabilities),
  results: read(RESOURCE_IDS.results, 'courses', DEFAULT_PATHS.results),
  instructors: read(RESOURCE_IDS.instructors, 'published instructors', DEFAULT_PATHS.instructors),
})

export const catalogBrowseApi = Object.freeze({
  viewState: true,
  allows: (path, method) => method === 'GET' && allowsBrowsePath(path),
  // The assistant is the one POST, and it is a read: it answers a proposal, a question or a cited answer and changes nothing.
  allowsRead: (path, method) => method === 'POST' && path === BROWSE_ASSIST_PATH,
  readPath,
  afterLoad,
  bindings,
})

/** Existing authorized roles only: a student, or an advisor reading the catalog. No new role and no anonymous read. */
export const catalogBrowsePlatform = Object.freeze({
  roles: ['student', 'advisor'],
  domain: catalogBrowseApi,
  routes: {
    browse: [catalogBrowseResources.capabilities, catalogBrowseResources.results, catalogBrowseResources.instructors],
    compare: [catalogBrowseResources.capabilities],
  },
  sections: { browse: { render: renderBrowse }, compare: { render: renderCompare } },
})
