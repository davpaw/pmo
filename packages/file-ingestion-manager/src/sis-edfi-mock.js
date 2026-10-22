/**
 * An in-memory stand-in for an Ed-Fi ODS/API, for tests and offline demonstrations.
 *
 * It speaks the parts of the protocol the connector uses: the OAuth 2.0 client-credentials token endpoint,
 * `limit`/`offset` paging (limit 1..500, as the real API enforces), `totalCount`, change versions
 * (`minChangeVersion`/`maxChangeVersion`, `availableChangeVersions`, `/deletes`) and the 401/429/503
 * answers the client has to survive. It is a test double: a green run against it says the client and
 * mapping agree with this reading of the API, not that a particular SIS behaves the same way.
 */

const VERSION = Symbol('changeVersion')

/**
 * @param {{
 *   data: Record<string, object[]>, clientId?: string, clientSecret?: string, tokenLifetimeSeconds?: number,
 *   changeVersions?: Record<string, number[]> | null, deleted?: Record<string, Array<{ id: string, changeVersion: number }>>,
 *   newestChangeVersion?: number, oldestChangeVersion?: number, faults?: Array<{ match: RegExp, status: number, times: number, headers?: object }>,
 *   basePath?: string,
 * }} options
 */
export const createEdFiMock = ({
  data, clientId = 'mock-client', clientSecret = 'mock-secret', tokenLifetimeSeconds = 1800,
  changeVersions = {}, deleted = {}, newestChangeVersion = 100, oldestChangeVersion = 1, faults = [], basePath = '',
} = {}) => {
  const calls = []
  const tokens = new Set()
  let issued = 0
  const remaining = faults.map((fault) => ({ ...fault }))

  const reply = (status, body, headers = {}) => ({ status, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
  const versionOf = (resource, index) => (changeVersions ?? {})[resource]?.[index] ?? 1

  const handle = ({ method, url, headers, body = '' }) => {
    const full = decodeURIComponent(url.pathname)
    const path = full.startsWith(`${basePath}/`) ? full.slice(basePath.length) : full
    calls.push({ method, path, query: Object.fromEntries(url.searchParams) })

    const fault = remaining.find((item) => item.times > 0 && item.match.test(path))
    if (fault) { fault.times -= 1; return reply(fault.status, { message: 'injected fault' }, fault.headers) }

    if (path === '/oauth/token') {
      const expected = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`
      if (method !== 'POST' || headers.get('authorization') !== expected || !/(^|&)grant_type=client_credentials(&|$)/.test(body)) {
        return reply(401, { error: 'invalid_client' })
      }
      issued += 1
      const token = `mock-token-${issued}`
      tokens.add(token)
      return reply(200, { access_token: token, token_type: 'bearer', expires_in: tokenLifetimeSeconds })
    }

    const bearer = /^Bearer (.+)$/.exec(headers.get('authorization') ?? '')?.[1]
    if (!bearer || !tokens.has(bearer)) return reply(401, { message: 'Authorization has been denied for this request.' })

    if (path === '/changeQueries/v1/availableChangeVersions') {
      return changeVersions === null
        ? reply(404, { message: 'change queries are not enabled' })
        : reply(200, { oldestChangeVersion, newestChangeVersion })
    }

    const match = /^\/data\/v3\/ed-fi\/([A-Za-z]+)(\/deletes)?$/.exec(path)
    if (!match || method !== 'GET') return reply(404, { message: 'not found' })
    const [, resource, deletes] = match
    if (!(resource in data)) return reply(404, { message: 'not found' })

    const limit = Number(url.searchParams.get('limit') ?? 25)
    const offset = Number(url.searchParams.get('offset') ?? 0)
    if (!Number.isInteger(limit) || limit < 1 || limit > 500 || !Number.isInteger(offset) || offset < 0) return reply(400, { message: 'invalid paging' })
    const min = url.searchParams.has('minChangeVersion') ? Number(url.searchParams.get('minChangeVersion')) : -Infinity
    const max = url.searchParams.has('maxChangeVersion') ? Number(url.searchParams.get('maxChangeVersion')) : Infinity

    const rows = deletes
      ? (deleted[resource] ?? []).filter((item) => item.changeVersion >= min && item.changeVersion <= max)
      : data[resource].map((record, index) => ({ record, [VERSION]: versionOf(resource, index) })).filter((item) => item[VERSION] >= min && item[VERSION] <= max).map((item) => item.record)
    const extra = url.searchParams.get('totalCount') === 'true' ? { 'total-count': String(rows.length) } : {}
    return reply(200, rows.slice(offset, offset + limit), extra)
  }

  /** A `fetch`-compatible function over the mock, so the client runs unchanged without a network. */
  const fetch = async (input, init = {}) => {
    const result = handle({ method: init.method ?? 'GET', url: new URL(String(input)), headers: new Headers(init.headers ?? {}), body: init.body ?? '' })
    return new Response(result.body, { status: result.status, headers: result.headers })
  }

  return { fetch, handle, calls, tokensIssued: () => issued, expireTokens: () => tokens.clear() }
}
