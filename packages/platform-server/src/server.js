import http from 'node:http'

/**
 * HTTP binding for the platform API.
 *
 * Defaults are conservative: bind to loopback, JSON only, a small body limit,
 * no CORS unless an origin is listed, security headers on every response, and
 * no stack traces or internal messages in error bodies. TLS is expected to be
 * terminated in front of this (a reverse proxy or platform ingress); never
 * expose it on a network without that.
 */
const SECURITY_HEADERS = Object.freeze({
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
})

/** The only browser form posts accepted (an LMS posts the login initiation and the launch as a form, as LTI 1.3 requires; the page that links an LMS person to their record posts one back to this site). Everything else is JSON. */
const FORM_PATHS = Object.freeze(['/v1/platform/lti/login', '/v1/platform/lti/launch', '/v1/platform/lti/link/confirm'])
const MAX_FORM_FIELDS = 30

const MUTATING = Object.freeze(['POST', 'PUT', 'PATCH', 'DELETE'])
/**
 * Exactly the routes that receive legitimate cross-site form posts. A learning management system posts the LTI login initiation and the
 * signed launch from its own site, so neither can pass an Origin check; each carries its own state, nonce and cookie checks (lti-launch.js).
 * Every other mutating route, including the same-site link confirmation form, is checked.
 */
const CROSS_SITE_EXEMPT = Object.freeze(['/v1/platform/lti/login', '/v1/platform/lti/launch'])

/**
 * Defence in depth against a cross-site browser request on a route that changes something (the session cookie is SameSite and the
 * API needs a bearer token or cookie as well). A request with an Origin must name a configured origin (the same list CORS uses) or be
 * same-origin as the browser reports it. With no Origin, only a browser that declares Sec-Fetch-Site: cross-site (or an unknown value)
 * is refused; clients that send neither header (bearer-token and server-to-server callers) pass.
 */
export const mutationOriginAllowed = ({ method, path, origin, fetchSite, allowedOrigins = [] }) => {
  if (!MUTATING.includes(method) || CROSS_SITE_EXEMPT.includes(path)) return true
  const site = typeof fetchSite === 'string' ? fetchSite.toLowerCase() : ''
  if (typeof origin === 'string' && origin !== '') return allowedOrigins.includes(origin) || site === 'same-origin'
  return site === '' || site === 'same-origin' || site === 'none'
}

/** A form body as a plain object of strings. A repeated field, too many fields or a field that is not text is refused. */
const parseForm = (raw) => {
  const params = new URLSearchParams(raw)
  const out = {}
  let count = 0
  for (const [name, value] of params) {
    count += 1
    if (count > MAX_FORM_FIELDS || Object.hasOwn(out, name) || name === '__proto__') return null
    out[name] = value
  }
  return out
}

const send = (res, status, headers, body) => {
  // A page the platform itself builds (the stand-in sign-in's account chooser) goes out as HTML; everything else is JSON.
  const html = typeof body === 'string' && /^text\/html\b/i.test(String(headers?.['content-type'] ?? ''))
  const payload = body === undefined ? '' : html ? body : JSON.stringify(body)
  // A route may drop a default header by naming it with no value (a page an LMS frames cannot carry x-frame-options: DENY).
  const merged = { ...SECURITY_HEADERS, ...headers, 'content-length': Buffer.byteLength(payload) }
  for (const name of Object.keys(merged)) if (merged[name] === undefined || merged[name] === null) delete merged[name]
  res.writeHead(status, merged)
  res.end(payload)
}

const problem = (res, status, code, message, headers = {}) => send(res, status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }, { error: { code, message } })

const readBody = (req, limit) => new Promise((resolve, reject) => {
  const chunks = []
  let size = 0
  req.on('data', (chunk) => {
    size += chunk.length
    if (size > limit) { reject(Object.assign(new Error('too large'), { code: 'BODY_TOO_LARGE' })); req.destroy(); return }
    chunks.push(chunk)
  })
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  req.on('error', reject)
})

/** Paths that carry more than a small JSON body. The ID photo is up to 5 MB, sent as base64. */
export const BODY_LIMITS = Object.freeze({ '/v1/platform/id-photo': 8 * 1024 * 1024 })

export const createPlatformServer = ({ api, bodyLimit = 64 * 1024, bodyLimits = BODY_LIMITS, allowedOrigins = [], trustProxy = false, requestTimeoutMs = 15_000 } = {}) => {
  const server = http.createServer(async (req, res) => {
    try {
      const origin = req.headers.origin
      const corsHeaders = origin && allowedOrigins.includes(origin)
        ? { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', vary: 'Origin' }
        : {}
      if (req.method === 'OPTIONS') {
        return send(res, corsHeaders['access-control-allow-origin'] ? 204 : 403, {
          ...corsHeaders,
          'access-control-allow-methods': 'GET, POST, PUT',
          'access-control-allow-headers': 'authorization, content-type, x-channel',
          'access-control-max-age': '600',
        })
      }

      let url
      try { url = new URL(req.url, 'http://localhost') } catch { return problem(res, 400, 'URL_INVALID', 'The request URL is not valid.') }
      if (!mutationOriginAllowed({ method: req.method, path: url.pathname, origin, fetchSite: req.headers['sec-fetch-site'], allowedOrigins })) {
        return problem(res, 403, 'ORIGIN_NOT_ALLOWED', 'This request came from a site that is not allowed.')
      }
      let body = null
      if (['POST', 'PUT'].includes(req.method)) {
        const limit = Object.hasOwn(bodyLimits, url.pathname) ? bodyLimits[url.pathname] : bodyLimit
        const declared = Number(req.headers['content-length'] || 0)
        if (declared > limit) return problem(res, 413, 'BODY_TOO_LARGE', 'The request body is too large.')
        const type = String(req.headers['content-type'] || '')
        if (FORM_PATHS.includes(url.pathname) && /^application\/x-www-form-urlencoded(;|$)/i.test(type)) {
          body = parseForm(await readBody(req, limit))
          if (!body) return problem(res, 400, 'BODY_INVALID', 'The form is not valid.')
        } else {
          if (!/^application\/json(;|$)/i.test(type)) return problem(res, 415, 'JSON_REQUIRED', 'Send application/json.')
          const raw = await readBody(req, limit)
          try { body = raw ? JSON.parse(raw) : {} } catch { return problem(res, 400, 'BODY_INVALID', 'The body is not valid JSON.') }
        }
      }

      // The last hop is the one the trusted proxy appended; earlier entries are client-supplied.
      const forwarded = trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').map((part) => part.trim()).filter(Boolean).at(-1) || '' : ''
      const result = await api.handle({
        method: req.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        headers: { authorization: req.headers.authorization, cookie: req.headers.cookie, 'x-channel': req.headers['x-channel'], 'x-internal-token': req.headers['x-internal-token'] },
        body,
        ip: forwarded || req.socket.remoteAddress || 'unknown',
      })
      return send(res, result.status, { ...result.headers, ...corsHeaders }, result.body)
    } catch (error) {
      if (error?.code === 'BODY_TOO_LARGE') return problem(res, 413, 'BODY_TOO_LARGE', 'The request body is too large.')
      return problem(res, 500, 'INTERNAL_ERROR', 'The request could not be completed.')
    }
  })
  server.requestTimeout = requestTimeoutMs
  server.headersTimeout = requestTimeoutMs
  return server
}
