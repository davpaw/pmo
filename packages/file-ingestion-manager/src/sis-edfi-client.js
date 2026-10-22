/**
 * Ed-Fi ODS/API client (Data Standard 4.x resource names, OAuth 2.0 client credentials).
 *
 * This runs where credentials may live (Node, the platform server). It is never bundled into the
 * browser console: the key and secret come from `credentials()`, are sent only to the token
 * endpoint, and are never put in a message, a log line or a returned value.
 *
 * What it does, and nothing more: obtain a bearer token, read the allow-listed resources a page at
 * a time (`limit`/`offset`), optionally bounded by change versions, and list the ids deleted since
 * a change version. It retries what is safe to retry (HTTP 429 and 5xx, network errors) and refreshes
 * a rejected token once. It does not write to the SIS.
 */

/** Resources the connector may read. Anything else is refused before a request is made. */
export const ED_FI_RESOURCES = Object.freeze([
  'students',
  'studentEducationOrganizationAssociations',
  'studentSchoolAssociations',
  'studentProgramAssociations',
  'sessions',
  'sections',
  'studentSectionAssociations',
])

export const ED_FI_MAX_PAGE_SIZE = 500
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])
const RETRYABLE = new Set([429, 502, 503, 504])
const TOKEN_EARLY_MS = 60_000

/** An Ed-Fi failure. The message names the resource and status only; never a body, URL query or credential. */
export class EdFiError extends Error {
  constructor(code, message, { status = 0, resource = '' } = {}) {
    super(message)
    this.name = 'EdFiError'
    this.code = code
    this.status = status
    this.resource = resource
  }
}

const normalizeBase = (baseUrl) => {
  let url
  try { url = new URL(String(baseUrl)) } catch { throw new RangeError('baseUrl must be an absolute URL') }
  const local = LOOPBACK.has(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new RangeError('baseUrl must use https (http is allowed only for localhost)')
  }
  if (url.username || url.password) throw new RangeError('baseUrl must not carry credentials')
  if (url.search || url.hash) throw new RangeError('baseUrl must not carry a query or fragment')
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
}

const retryAfterMs = (headers, fallback) => {
  const seconds = Number.parseInt(headers?.get?.('retry-after') ?? '', 10)
  return Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds * 1000, 30_000) : fallback
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * @param {{
 *   baseUrl: string,
 *   credentials: () => ({ clientId: string, clientSecret: string } | Promise<{ clientId: string, clientSecret: string }>),
 *   fetchImpl?: typeof fetch, pageSize?: number, maxRows?: number, maxRetries?: number,
 *   retryDelayMs?: number, timeoutMs?: number, sleep?: (ms: number) => Promise<void>, now?: () => number,
 *   dataPath?: string, tokenPath?: string, changeQueriesPath?: string,
 * }} options
 */
export const createEdFiClient = ({
  baseUrl,
  credentials,
  fetchImpl = globalThis.fetch,
  pageSize = 100,
  maxRows = 200_000,
  maxRetries = 3,
  retryDelayMs = 250,
  timeoutMs = 30_000,
  sleep = defaultSleep,
  now = Date.now,
  dataPath = '/data/v3/ed-fi',
  tokenPath = '/oauth/token',
  changeQueriesPath = '/changeQueries/v1',
} = {}) => {
  const base = normalizeBase(baseUrl)
  if (typeof credentials !== 'function') throw new TypeError('credentials must be a function')
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl is required')
  const limit = Math.min(ED_FI_MAX_PAGE_SIZE, Math.max(1, Math.trunc(Number(pageSize)) || 100))
  const rowCap = Math.max(1, Math.trunc(Number(maxRows)) || 200_000)

  let token = null
  let tokenUntil = 0

  const send = async (url, init, resource) => {
    for (let attempt = 0; ; attempt += 1) {
      let response
      try {
        response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
      } catch {
        if (attempt >= maxRetries) throw new EdFiError('unreachable', `Ed-Fi request could not be completed (${resource || 'token'})`, { resource })
        await sleep(retryDelayMs * 2 ** attempt)
        continue
      }
      if (RETRYABLE.has(response.status) && attempt < maxRetries) {
        await sleep(retryAfterMs(response.headers, retryDelayMs * 2 ** attempt))
        continue
      }
      return response
    }
  }

  const accessToken = async (resource) => {
    if (token && now() < tokenUntil) return token
    const { clientId, clientSecret } = (await credentials()) ?? {}
    if (!clientId || !clientSecret) throw new EdFiError('no_credentials', 'Ed-Fi credentials are not configured')
    const response = await send(`${base}${tokenPath}`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: 'grant_type=client_credentials',
    }, resource)
    if (response.status === 401 || response.status === 400) throw new EdFiError('auth_rejected', 'Ed-Fi rejected the credentials', { status: response.status })
    if (!response.ok) throw new EdFiError('auth_failed', `Ed-Fi token request failed (HTTP ${response.status})`, { status: response.status })
    const body = await response.json().catch(() => null)
    if (!body || typeof body.access_token !== 'string' || !body.access_token) throw new EdFiError('bad_payload', 'Ed-Fi token response was not understood')
    const lifetime = Number(body.expires_in)
    token = body.access_token
    tokenUntil = now() + Math.max(0, (Number.isFinite(lifetime) ? lifetime * 1000 : 0) - TOKEN_EARLY_MS)
    return token
  }

  const getJson = async (path, params, resource) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null))
    const url = `${base}${path}${query.size ? `?${query}` : ''}`
    for (let refreshed = false; ; refreshed = true) {
      const bearer = await accessToken(resource)
      const response = await send(url, { method: 'GET', headers: { authorization: `Bearer ${bearer}`, accept: 'application/json' } }, resource)
      if (response.status === 401 && !refreshed) { token = null; continue }
      if (response.status === 401 || response.status === 403) throw new EdFiError('forbidden', `Ed-Fi denied access to ${resource}`, { status: response.status, resource })
      if (!response.ok) throw new EdFiError('request_failed', `Ed-Fi request failed (HTTP ${response.status}) for ${resource}`, { status: response.status, resource })
      const body = await response.json().catch(() => null)
      if (body === null) throw new EdFiError('bad_payload', `Ed-Fi response for ${resource} was not JSON`, { resource })
      return body
    }
  }

  const allowed = (resource) => {
    if (!ED_FI_RESOURCES.includes(resource)) throw new RangeError(`Resource ${String(resource).slice(0, 60)} is not on the allow-list`)
  }

  /** Pages of one resource, in order. Stops at the first short page; throws rather than truncating at the row cap. */
  async function* pages(resource, { minChangeVersion, maxChangeVersion, path } = {}) {
    allowed(resource)
    let offset = 0
    for (;;) {
      const page = await getJson(path ?? `${dataPath}/${resource}`, { limit, offset, minChangeVersion, maxChangeVersion }, resource)
      if (!Array.isArray(page)) throw new EdFiError('bad_payload', `Ed-Fi response for ${resource} was not a list`, { resource })
      if (offset + page.length > rowCap) throw new EdFiError('row_limit', `${resource} has more than ${rowCap} rows; narrow the change-version window`, { resource })
      if (page.length) yield page
      if (page.length < limit) return
      offset += page.length
    }
  }

  const collect = async (generator) => {
    const rows = []
    for await (const page of generator) rows.push(...page)
    return rows
  }

  return {
    pageSize: limit,
    /** Every record of a resource (optionally within a change-version window). */
    list: (resource, options) => collect(pages(resource, options)),
    pages,
    /** `{ oldestChangeVersion, newestChangeVersion }`, or null when the server has change queries switched off. */
    availableChangeVersions: async () => {
      try {
        const body = await getJson(`${changeQueriesPath}/availableChangeVersions`, {}, 'changeQueries')
        const oldest = Number(body?.oldestChangeVersion)
        const newest = Number(body?.newestChangeVersion)
        return Number.isFinite(oldest) && Number.isFinite(newest) ? { oldestChangeVersion: oldest, newestChangeVersion: newest } : null
      } catch (error) {
        if (error instanceof EdFiError && error.status === 404) return null
        throw error
      }
    },
    /** Ids of records deleted at or after a change version. */
    deletedIds: async (resource, { minChangeVersion, maxChangeVersion } = {}) => {
      allowed(resource)
      const rows = await collect(pages(resource, { minChangeVersion, maxChangeVersion, path: `${dataPath}/${resource}/deletes` }))
      return rows.map((row) => String(row?.id ?? '')).filter(Boolean)
    },
    /** Forget the cached token, for example right after the secret is rotated. */
    invalidate: () => { token = null; tokenUntil = 0 },
  }
}

/**
 * The connection's configuration is names of environment variables (secret references), never values.
 * `credentialsFromEnv` reads them when a request needs them.
 */
export const EDFI_SETUP = Object.freeze({
  id: 'sis-edfi-ods',
  title: 'Ed-Fi ODS/API student information system',
  references: Object.freeze({
    baseUrl: 'EDFI_BASE_URL',
    clientId: 'EDFI_CLIENT_ID',
    clientSecret: 'EDFI_CLIENT_SECRET',
  }),
  access: 'read-only: students, student associations, sessions, sections and section associations',
  rotation: 'Create a new key and secret in the Ed-Fi Admin App, store them in the secret store or .env.local under the same names, '
    + 'call client.invalidate() or restart the process, run one sync to confirm, then delete the old key.',
})

export const credentialsFromEnv = (env = process.env) => () => ({
  clientId: env[EDFI_SETUP.references.clientId] ?? '',
  clientSecret: env[EDFI_SETUP.references.clientSecret] ?? '',
})
