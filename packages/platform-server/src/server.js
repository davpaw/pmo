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

const send = (res, status, headers, body) => {
  // A page the platform itself builds (the stand-in sign-in's account chooser) goes out as HTML; everything else is JSON.
  const html = typeof body === 'string' && /^text\/html\b/i.test(String(headers?.['content-type'] ?? ''))
  const payload = body === undefined ? '' : html ? body : JSON.stringify(body)
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers, 'content-length': Buffer.byteLength(payload) })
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

export const createPlatformServer = ({ api, bodyLimit = 64 * 1024, allowedOrigins = [], trustProxy = false, requestTimeoutMs = 15_000 } = {}) => {
  const server = http.createServer(async (req, res) => {
    try {
      const origin = req.headers.origin
      const corsHeaders = origin && allowedOrigins.includes(origin)
        ? { 'access-control-allow-origin': origin, vary: 'Origin' }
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
      let body = null
      if (['POST', 'PUT'].includes(req.method)) {
        const declared = Number(req.headers['content-length'] || 0)
        if (declared > bodyLimit) return problem(res, 413, 'BODY_TOO_LARGE', 'The request body is too large.')
        if (!/^application\/json(;|$)/i.test(String(req.headers['content-type'] || ''))) return problem(res, 415, 'JSON_REQUIRED', 'Send application/json.')
        const raw = await readBody(req, bodyLimit)
        try { body = raw ? JSON.parse(raw) : {} } catch { return problem(res, 400, 'BODY_INVALID', 'The body is not valid JSON.') }
      }

      // The last hop is the one the trusted proxy appended; earlier entries are client-supplied.
      const forwarded = trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').map((part) => part.trim()).filter(Boolean).at(-1) || '' : ''
      const result = await api.handle({
        method: req.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        headers: { authorization: req.headers.authorization, cookie: req.headers.cookie, 'x-channel': req.headers['x-channel'] },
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
