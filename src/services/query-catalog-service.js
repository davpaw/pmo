/**
 * Query-compatible catalog retrieval client.
 *
 * HigherEd owns the student context and catalog UI. Query/AIRouter owns
 * authorization-aware document discovery and retrieval. This deliberately
 * calls the documented REST boundary instead of importing Query frontend code
 * into the HigherEd application.
 */

const REQUEST_TIMEOUT_MS = 15_000

const readEnv = (name, environment = import.meta.env || {}) => String(environment[name] || '').trim()

export const normalizeQueryServiceUrl = (value = '') => String(value)
  .trim()
  .replace(/\/ai\/complete\/?$/i, '')
  .replace(/\/$/, '')

export const getQueryCatalogRuntimeConfig = (environment = import.meta.env || {}) => {
  const apiBaseUrl = normalizeQueryServiceUrl(
    readEnv('VITE_QUERY_SERVICE_URL', environment)
    || readEnv('VITE_QUERY_AI_PROXY_URL', environment),
  )
  const accessToken = readEnv('VITE_QUERY_ACCESS_TOKEN', environment)
    || readEnv('VITE_AIROUTER_API_TOKEN', environment)
  const configured = Boolean(apiBaseUrl)

  return {
    apiBaseUrl,
    accessToken,
    configured,
    mode: configured ? 'live' : 'demo',
  }
}

const requestJson = async ({ url, method = 'GET', body, accessToken, fetcher = fetch }) => {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetcher(url, {
      method,
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(payload?.detail || `Query service returned HTTP ${response.status}.`)
    return payload
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('Query service timed out. Try again.')
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

/** List only catalog documents the current user is allowed to discover. */
export const discoverCatalogKnowledge = async ({ config = getQueryCatalogRuntimeConfig(), fetcher = fetch } = {}) => {
  if (!config.configured) return []
  const payload = await requestJson({
    url: `${config.apiBaseUrl}/documents?limit=100&offset=0`,
    accessToken: config.accessToken,
    fetcher,
  })
  if (!Array.isArray(payload)) throw new Error('Query service returned an invalid document catalog.')
  return payload.filter((document) => document?.status === 'active' && document?.domain_id === 'catalog')
}

/** Retrieve a small, cited evidence set; the full catalog corpus never enters the browser. */
export const searchCatalogKnowledge = async (query, {
  config = getQueryCatalogRuntimeConfig(),
  fetcher = fetch,
  documentIds = null,
  limit = 4,
} = {}) => {
  const normalizedQuery = String(query || '').trim()
  if (!normalizedQuery) return []
  if (!config.configured) throw new Error('Query service is not configured. Set VITE_QUERY_SERVICE_URL to enable live catalog retrieval.')

  const payload = await requestJson({
    url: `${config.apiBaseUrl}/ai/rag-search`,
    method: 'POST',
    accessToken: config.accessToken,
    fetcher,
    body: {
      query: normalizedQuery,
      domainId: 'catalog',
      documentIds: Array.isArray(documentIds) && documentIds.length ? documentIds : null,
      limit,
    },
  })
  if (!Array.isArray(payload?.results)) throw new Error('Query service returned an invalid retrieval response.')
  return payload.results
}
