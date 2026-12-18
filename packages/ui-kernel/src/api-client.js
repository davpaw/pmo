/** One credential boundary for configured experiences. No browser persistence or automatic write retries. */
export const createApiClient = ({ url, development = false, devToken, fetchImpl = globalThis.fetch, timeoutMs = 15000, returnPath = '/' } = {}) => {
  const base = new URL(url)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)
  if (base.username || base.password || base.search || base.hash || (base.protocol !== 'https:' && !(development && local && base.protocol === 'http:'))) throw new Error('Use HTTPS, or a loopback HTTP URL for local development.')
  if (devToken && !(development && local)) throw new Error('Developer credentials require a local development server.')
  // Configuration may name the server origin or its platform endpoint. All request paths already include /v1.
  const root = base.href.replace(/\/+$/, '').replace(/\/v1\/platform$/, '')
  return Object.freeze({
    loginUrl: `${root}/v1/platform/auth/sign-in?${new URLSearchParams({ returnTo: returnPath })}`,
    async request(path, { method = 'GET', body, bearer, sessionOnly = false } = {}) {
      if (!path.startsWith('/v1/') || path.includes('..') || path.includes('\\') || path.startsWith('//')) throw new Error('Only platform API paths are allowed.')
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const response = await fetchImpl(`${root}${path}`, { method, credentials: 'include', redirect: 'error', cache: 'no-store', signal: controller.signal,
          headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...((bearer || (!sessionOnly && devToken)) ? { authorization: `Bearer ${bearer || devToken}` } : {}) },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
        const data = await response.json()
        return { status: response.status, body: data }
      } catch { return { status: 0, body: { error: { code: 'CONNECTION_FAILED', message: 'The service could not be reached. Check the current request state before submitting again.' } } } }
      finally { clearTimeout(timer) }
    },
  })
}
