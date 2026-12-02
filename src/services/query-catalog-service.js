/**
 * Catalog retrieval client.
 *
 * HigherEd owns the student context and catalog UI. Query owns authorization-aware document discovery and retrieval.
 * The browser never talks to Query and never holds its token: it calls the platform's catalog-knowledge routes with the
 * person's own platform session. The platform holds the Query token, applies the person's guidance consent and the
 * egress allowlist, masks identifiers and audits refusals without the question.
 */

const REQUEST_TIMEOUT_MS = 15_000
export const CATALOG_DOCUMENTS_PATH = '/v1/platform/catalog-knowledge/documents'
export const CATALOG_SEARCH_PATH = '/v1/platform/catalog-knowledge/search'

/**
 * Live retrieval needs the platform address and VITE_CATALOG_RETRIEVAL_ENABLED=true; otherwise the workspace shows its
 * labelled demo evidence. The address and session come from the same hook the other platform calls use.
 */
export const getQueryCatalogRuntimeConfig = (environment = import.meta.env || {}, hook = globalThis.HIGHERED_PLATFORM || {}) => {
  const apiBaseUrl = String(hook.baseUrl || environment.VITE_PLATFORM_API_URL || '').trim().replace(/\/$/, '')
  const enabled = environment.VITE_CATALOG_RETRIEVAL_ENABLED === 'true'
  const configured = Boolean(enabled && apiBaseUrl)
  return {
    apiBaseUrl,
    configured,
    getToken: typeof hook.getToken === 'function' ? hook.getToken : () => (environment.DEV ? environment.VITE_PLATFORM_DEV_TOKEN : null),
    mode: configured ? 'live' : 'demo',
  }
}

const requestJson = async ({ config, path, method = 'GET', body, fetcher = globalThis.HIGHERED_PLATFORM?.fetchImpl || fetch }) => {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  // The only credential the browser sends is the person's own platform session.
  const session = typeof config.getToken === 'function' ? config.getToken() : null
  try {
    const response = await fetcher(`${config.apiBaseUrl}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(session ? { authorization: `Bearer ${session}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(payload?.error?.message || `Catalog retrieval returned HTTP ${response.status}.`)
    return payload
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('Catalog retrieval timed out. Try again.')
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

/** List only catalog documents the platform lets this person discover. */
export const discoverCatalogKnowledge = async ({ config = getQueryCatalogRuntimeConfig(), fetcher } = {}) => {
  if (!config.configured) return []
  const payload = await requestJson({ config, path: CATALOG_DOCUMENTS_PATH, fetcher })
  if (!Array.isArray(payload?.documents)) throw new Error('Catalog retrieval returned an invalid document list.')
  return payload.documents
}

/** Retrieve a small, cited evidence set; the full catalog corpus never enters the browser. */
export const searchCatalogKnowledge = async (query, {
  config = getQueryCatalogRuntimeConfig(),
  fetcher,
  documentIds = null,
  limit = 4,
} = {}) => {
  const normalizedQuery = String(query || '').trim()
  if (!normalizedQuery) return []
  if (!config.configured) throw new Error('Catalog retrieval is not connected. Set VITE_PLATFORM_API_URL and VITE_CATALOG_RETRIEVAL_ENABLED=true to use the platform.')
  const payload = await requestJson({
    config,
    path: CATALOG_SEARCH_PATH,
    method: 'POST',
    fetcher,
    body: { query: normalizedQuery, documentIds: Array.isArray(documentIds) && documentIds.length ? documentIds : null, limit },
  })
  if (!Array.isArray(payload?.results)) throw new Error('Catalog retrieval returned an invalid response.')
  return payload.results
}
