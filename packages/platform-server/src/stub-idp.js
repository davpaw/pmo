import { createHash, generateKeyPairSync, randomBytes, sign, timingSafeEqual } from 'node:crypto'

/** Google's issuer. The simulation uses it so the platform's role map, claim handling and profile are the ones real Google will use. */
export const GOOGLE_ISSUER = 'https://accounts.google.com'

/**
 * A stand-in identity provider for tests and local runs: OpenID Connect discovery, a key set, an authorize
 * endpoint and a token endpoint, with signed ID tokens that carry whatever groups the test gives a person.
 *
 * It exists so sign-in can be built and proven before the college's own provider is known. It is not a
 * production provider: it signs in whoever the request names, keeps everything in memory, and never asks
 * for a password. The platform only mounts it when sign-in is started in stub mode (see sign-in-setup.js).
 *
 * It is strict where a real provider is permissive (state, a nonce and an S256 challenge are all required),
 * so a platform that skips one of them fails against it.
 *
 * Two flavors. `generic` signs ES256 tokens that carry a groups claim. `google` simulates Google OAuth: RS256 tokens
 * with Google's claims (sub, email, email_verified, hd, name, given_name, family_name, picture, locale, azp, nonce) and
 * no groups, and, when the request names no one, a Google-style account chooser listing the people it was given. A
 * person is named by `login_hint`, which matches a short login or an email address. No real Google account is involved.
 */
const CODE_TTL_MS = 60 * 1000
const MAX_OPEN_CODES = 1000
const VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/
const MAX_STATE_CHARS = 512

const sha256 = (value) => createHash('sha256').update(String(value)).digest()
const sameText = (a, b) => timingSafeEqual(sha256(a), sha256(b))
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const CHOOSER_STYLE = 'body{font:15px system-ui,sans-serif;max-width:420px;margin:48px auto;padding:0 16px;color:#202124}h1{font-size:24px;font-weight:400}p{color:#5f6368}ul{list-style:none;padding:0;border-top:1px solid #dadce0}li{border-bottom:1px solid #dadce0}a{display:block;padding:12px 4px;color:inherit;text-decoration:none}a:hover,a:focus{background:#f1f3f4}small{color:#5f6368}.note{font-size:13px}'
const CHOOSER_CSP = `default-src 'none'; style-src 'sha256-${createHash('sha256').update(CHOOSER_STYLE).digest('base64')}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`

const oauthError = (status, error, description) => ({
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  body: { error, error_description: description },
})

export const createStubIdentityProvider = ({
  issuer,
  baseUrl = issuer,
  clients = [],
  users = [],
  groupsClaim = 'groups',
  flavor = 'generic',
  tokenLifetimeSeconds = 300,
  now = () => new Date().toISOString(),
} = {}) => {
  if (typeof issuer !== 'string' || !issuer) throw new TypeError('The stub provider needs an issuer.')
  if (!Array.isArray(clients) || !clients.length) throw new TypeError('The stub provider needs at least one registered client.')
  for (const client of clients) {
    if (!client?.clientId || !Array.isArray(client.redirectUris) || !client.redirectUris.length) throw new TypeError('Each client needs a clientId and redirectUris.')
  }
  if (!Array.isArray(users) || !users.length) throw new TypeError('The stub provider needs at least one person to sign in.')
  if (!['generic', 'google'].includes(flavor)) throw new TypeError('The stub provider flavor is generic or google.')
  const google = flavor === 'google'
  for (const user of users) {
    if (google) {
      if (!user?.login || !user.sub || typeof user.email !== 'string' || !user.email.includes('@')) throw new TypeError('Each person needs a login, a sub and an email.')
    } else if (!user?.login || !user.sub || !Array.isArray(user.groups)) throw new TypeError('Each person needs a login, a sub and groups.')
  }

  // Google signs with RS256; the generic flavor keeps its short ES256 key.
  const { privateKey, publicKey } = google ? generateKeyPairSync('rsa', { modulusLength: 2048 }) : generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const alg = google ? 'RS256' : 'ES256'
  const kid = `${google ? 'sim-google' : 'stub'}-${randomBytes(6).toString('hex')}`
  const base = baseUrl.replace(/\/+$/, '')
  const codes = new Map()
  const nowSeconds = () => Math.floor(Date.parse(now()) / 1000)

  const purgeCodes = () => {
    const stamp = Date.parse(now())
    for (const [code, entry] of codes) if (entry.expiresAt <= stamp) codes.delete(code)
    // An attacker minting codes cannot make this grow without bound.
    while (codes.size >= MAX_OPEN_CODES) codes.delete(codes.keys().next().value)
  }

  const provider = {
    issuer,
    discovery: () => ({
      issuer,
      authorization_endpoint: `${base}/authorize`,
      token_endpoint: `${base}/token`,
      jwks_uri: `${base}/jwks`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code'],
      subject_types_supported: ['public'],
      scopes_supported: google ? ['openid', 'email', 'profile'] : ['openid', 'profile'],
      ...(google ? { claims_supported: ['aud', 'azp', 'email', 'email_verified', 'exp', 'family_name', 'given_name', 'hd', 'iat', 'iss', 'locale', 'name', 'nonce', 'picture', 'sub'] } : {}),
      code_challenge_methods_supported: ['S256'],
      id_token_signing_alg_values_supported: [alg],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'none'],
    }),
    jwks: () => ({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg }] }),

    /** The people the chooser offers, for the front door page's drop-down: the same list, in the same order, with the same marks. */
    people: () => users.map((user) => ({ login: user.login, name: user.name || user.email || user.login, email: user.email || '', label: user.label || '' })),

    /** A Google-style "Choose an account" page. Every value is escaped, and the page links back to authorize with the person named. */
    chooser(params) {
      const link = (user) => `${base}/authorize?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, value]) => typeof value === 'string')), login_hint: user.login })}`
      const items = users.map((user) => `<li><a href="${escapeHtml(link(user))}"><strong>${escapeHtml(user.name || user.email)}</strong><br>${escapeHtml(user.email)}${user.label ? `<br><small>${escapeHtml(user.label)}</small>` : ''}</a></li>`).join('')
      const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Choose an account</title><style>${CHOOSER_STYLE}</style></head><body><h1>Choose an account</h1><p>to continue to HigherEd</p><ul>${items}</ul><p class="note">Simulated Google sign-in for demonstrations and tests. No real Google account is involved.</p></body></html>`
      return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': CHOOSER_CSP, 'x-frame-options': 'DENY' }, body: html }
    },

    /**
     * What the browser reaches when it is sent to sign in. An unknown client or an unregistered redirect
     * address is never redirected to; every other mistake goes back to the client with an error code.
     * @returns {{ status: number, headers: object, body?: object }}
     */
    authorize(params = {}) {
      const client = clients.find((item) => item.clientId === params.client_id)
      if (!client) return oauthError(400, 'invalid_request', 'The client is not registered.')
      if (typeof params.redirect_uri !== 'string' || !client.redirectUris.includes(params.redirect_uri)) return oauthError(400, 'invalid_request', 'The redirect address is not registered.')
      const state = typeof params.state === 'string' ? params.state : ''
      const back = (values) => {
        const target = new URL(params.redirect_uri)
        for (const [name, value] of Object.entries({ ...values, ...(state ? { state } : {}), iss: issuer })) target.searchParams.set(name, value)
        return { status: 302, headers: { location: target.toString(), 'cache-control': 'no-store' } }
      }
      if (!state || state.length > MAX_STATE_CHARS) return back({ error: 'invalid_request', error_description: 'state is required' })
      if (params.response_type !== 'code') return back({ error: 'unsupported_response_type' })
      if (!String(params.scope || '').split(' ').includes('openid')) return back({ error: 'invalid_scope' })
      if (params.code_challenge_method !== 'S256' || !CHALLENGE.test(String(params.code_challenge || ''))) return back({ error: 'invalid_request', error_description: 'an S256 code challenge is required' })
      if (typeof params.nonce !== 'string' || !params.nonce || params.nonce.length > MAX_STATE_CHARS) return back({ error: 'invalid_request', error_description: 'nonce is required' })
      const hint = typeof params.login_hint === 'string' ? params.login_hint.trim().toLowerCase() : ''
      const named = hint ? users.find((item) => item.login.toLowerCase() === hint || (google && item.email.toLowerCase() === hint)) : users.length === 1 ? users[0] : null
      // Google asks who to sign in as when the request names no one; the generic flavor refuses.
      if (!named && !hint && google) return provider.chooser(params)
      const user = named
      if (!user) return back({ error: 'access_denied' })

      purgeCodes()
      const code = randomBytes(32).toString('base64url')
      codes.set(code, {
        clientId: client.clientId,
        redirectUri: params.redirect_uri,
        challenge: params.code_challenge,
        nonce: params.nonce,
        user,
        expiresAt: Date.parse(now()) + CODE_TTL_MS,
      })
      return back({ code })
    },

    /** The code is spent by the first request that presents it, whether or not that request succeeds. */
    token(form = {}) {
      if (form.grant_type !== 'authorization_code') return oauthError(400, 'unsupported_grant_type', 'Only authorization_code is supported.')
      const client = clients.find((item) => item.clientId === form.client_id)
      if (!client) return oauthError(401, 'invalid_client', 'The client is not registered.')
      if (client.clientSecret && !(typeof form.client_secret === 'string' && sameText(form.client_secret, client.clientSecret))) return oauthError(401, 'invalid_client', 'The client secret is wrong.')

      const entry = typeof form.code === 'string' ? codes.get(form.code) : undefined
      if (entry) codes.delete(form.code)
      if (!entry || entry.expiresAt <= Date.parse(now()) || entry.clientId !== client.clientId) return oauthError(400, 'invalid_grant', 'The code is not valid.')
      if (form.redirect_uri !== entry.redirectUri) return oauthError(400, 'invalid_grant', 'The redirect address does not match the sign-in.')
      const verifier = String(form.code_verifier || '')
      if (!VERIFIER.test(verifier) || !sameText(sha256(verifier).toString('base64url'), entry.challenge)) return oauthError(400, 'invalid_grant', 'The code verifier does not match.')

      const issuedAt = nowSeconds()
      const person = entry.user
      const claims = google
        ? {
          iss: issuer, azp: client.clientId, aud: client.clientId, sub: person.sub, ...(person.hd ? { hd: person.hd } : {}),
          email: person.email, email_verified: person.emailVerified !== false,
          ...(person.name ? { name: person.name } : {}), ...(person.givenName ? { given_name: person.givenName } : {}), ...(person.familyName ? { family_name: person.familyName } : {}),
          ...(person.picture ? { picture: person.picture } : {}), locale: 'en',
          iat: issuedAt, exp: issuedAt + tokenLifetimeSeconds, nonce: entry.nonce,
        }
        : { iss: issuer, sub: person.sub, aud: client.clientId, iat: issuedAt, auth_time: issuedAt, exp: issuedAt + tokenLifetimeSeconds, nonce: entry.nonce, [groupsClaim]: person.groups }
      const head = `${b64({ alg, kid, typ: 'JWT' })}.${b64(claims)}`
      const signature = (google ? sign('sha256', Buffer.from(head), privateKey) : sign('sha256', Buffer.from(head), { key: privateKey, dsaEncoding: 'ieee-p1363' })).toString('base64url')
      return {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        body: {
          token_type: 'Bearer',
          expires_in: tokenLifetimeSeconds,
          access_token: randomBytes(24).toString('base64url'),
          id_token: `${head}.${signature}`,
        },
      }
    },

    /** The provider as HTTP routes under its address, in the shape the platform API answers in. */
    handle({ method = 'GET', path = '/', query = {}, body = null } = {}) {
      const verb = String(method).toUpperCase()
      const json = (value) => ({ status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, body: value })
      if (verb === 'GET' && path === '/.well-known/openid-configuration') return json(provider.discovery())
      if (verb === 'GET' && path === '/jwks') return json(provider.jwks())
      if (verb === 'GET' && path === '/authorize') return provider.authorize(query)
      if (verb === 'POST' && path === '/token') return provider.token(body && typeof body === 'object' ? body : {})
      return oauthError(404, 'invalid_request', 'No such endpoint.')
    },

    /**
     * A fetch that reaches this provider in memory, for the platform's own requests to it (discovery, keys, the
     * token exchange), so a local run or a test needs no network and no certificate.
     */
    fetch: async (url, init = {}) => {
      const address = String(url)
      if (address !== base && !address.startsWith(`${base}/`) && !address.startsWith(`${base}?`)) throw new TypeError('The stub provider answers only its own address.')
      const target = new URL(address)
      const path = target.pathname.slice(new URL(base).pathname.replace(/\/+$/, '').length) || '/'
      const raw = init.body instanceof URLSearchParams ? init.body.toString() : typeof init.body === 'string' ? init.body : ''
      const result = provider.handle({
        method: init.method || 'GET',
        path,
        query: Object.fromEntries(target.searchParams),
        body: Object.fromEntries(new URLSearchParams(raw)),
      })
      return new Response(result.body === undefined ? null : JSON.stringify(result.body), { status: result.status, headers: result.headers })
    },
  }
  return provider
}
