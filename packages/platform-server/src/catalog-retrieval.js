/**
 * Catalog retrieval through Query. The platform server holds the Query token; the browser sends its platform session
 * only. What leaves for Query is an allowlist: the search text (identifiers masked), the catalog domain, document ids
 * and a result limit. Nothing about the person is sent, and their question is sent only with the guidance consent
 * they hold on the server.
 *
 * Settings, read on the server only:
 *   HIGHERED_QUERY_SERVICE_URL   https address of the Query REST service (http is accepted for localhost only)
 *   HIGHERED_QUERY_ACCESS_TOKEN  bearer token, read from the deployment's secret store (setup records its reference)
 */

export const CATALOG_DOMAIN = 'catalog'
export const CATALOG_SEARCH_CONSENT = 'ai-context:guidance'
export const CATALOG_SEARCH_FIELDS = Object.freeze(['query', 'documentIds', 'limit'])
const MAX_QUERY = 500
const MAX_DOCUMENT_IDS = 100
const MAX_LIMIT = 10
const DOCUMENT_ID = /^[A-Za-z0-9_.:-]{1,120}$/
const DEFAULT_TIMEOUT_MS = 15_000

const text = (value) => (typeof value === 'string' ? value.trim() : '')

/** The address Query is reached at, or a reason it cannot be used. Only https leaves the machine. */
export const queryAddress = (value) => {
  const raw = text(value)
  if (!raw) return { ok: false, reason: 'not_configured' }
  let url
  try { url = new URL(raw) } catch { return { ok: false, reason: 'invalid_address' } }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return { ok: false, reason: 'insecure_address' }
  if (url.username || url.password || url.search || url.hash) return { ok: false, reason: 'invalid_address' }
  return { ok: true, baseUrl: url.href.replace(/\/ai\/complete\/?$/i, '').replace(/\/$/, '') }
}

export const catalogRetrievalSettings = (env = globalThis.process?.env ?? {}) => {
  const address = queryAddress(env.HIGHERED_QUERY_SERVICE_URL)
  const token = text(env.HIGHERED_QUERY_ACCESS_TOKEN)
  return { address, token }
}

/**
 * Cuts a browser search request down to what may leave. Returns the outbound body and the names of fields that were
 * dropped; a problem means nothing is sent.
 */
export const minimizeCatalogSearch = (body = {}) => {
  const source = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
  const withheld = Object.keys(source).filter((key) => !CATALOG_SEARCH_FIELDS.includes(key)).sort()
  const query = text(source.query)
  if (!query) return { problem: 'QUERY_REQUIRED', withheld }
  if (query.length > MAX_QUERY) return { problem: 'QUERY_TOO_LONG', withheld }
  let documentIds = null
  if (source.documentIds !== undefined && source.documentIds !== null) {
    if (!Array.isArray(source.documentIds) || source.documentIds.length > MAX_DOCUMENT_IDS || !source.documentIds.every((id) => typeof id === 'string' && DOCUMENT_ID.test(id))) {
      return { problem: 'DOCUMENT_IDS_INVALID', withheld }
    }
    documentIds = source.documentIds.length ? [...new Set(source.documentIds)] : null
  }
  const limit = Number.isInteger(source.limit) ? Math.min(Math.max(source.limit, 1), MAX_LIMIT) : 4
  return { request: { query, domainId: CATALOG_DOMAIN, documentIds, limit }, withheld }
}

/** Only the fields the catalog view shows come back to the browser. */
const documentView = (document) => ({ id: document.id, title: typeof document.title === 'string' ? document.title : null, status: document.status, domain_id: document.domain_id })

/**
 * The Query client the routes use. `configured` is false without an https address and a token; every call then
 * answers NOT_CONFIGURED and nothing is sent.
 */
export const createCatalogRetrieval = ({ settings = catalogRetrievalSettings(), fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) => {
  const configured = Boolean(settings.address?.ok && settings.token && typeof fetchImpl === 'function')
  const call = async (path, { method = 'GET', body } = {}) => {
    if (!configured) return { ok: false, code: 'NOT_CONFIGURED' }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(`${settings.address.baseUrl}${path}`, {
        method,
        signal: controller.signal,
        headers: { accept: 'application/json', authorization: `Bearer ${settings.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) return { ok: false, code: 'UPSTREAM_FAILED', status: response.status }
      return { ok: true, payload }
    } catch (error) {
      return { ok: false, code: error?.name === 'AbortError' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNREACHABLE' }
    } finally {
      clearTimeout(timer)
    }
  }
  return {
    configured,
    status: () => ({ configured, reason: settings.address?.ok ? (settings.token ? null : 'token_missing') : settings.address?.reason ?? 'not_configured' }),
    async documents() {
      const done = await call('/documents?limit=100&offset=0')
      if (!done.ok) return done
      if (!Array.isArray(done.payload)) return { ok: false, code: 'UPSTREAM_INVALID' }
      return { ok: true, documents: done.payload.filter((item) => item && item.status === 'active' && item.domain_id === CATALOG_DOMAIN).map(documentView) }
    },
    async search(request) {
      const done = await call('/ai/rag-search', { method: 'POST', body: request })
      if (!done.ok) return done
      if (!Array.isArray(done.payload?.results)) return { ok: false, code: 'UPSTREAM_INVALID' }
      return { ok: true, results: done.payload.results }
    },
  }
}
