import { LOCAL_LOGIN_PAGE, LOCAL_LOGIN_CSP } from './login-page.js'

/** Keep local browser cookies and callback paths on the Atlas origin. Upstream cookie flags stay intact. */
export const localPlatformProxy = (platformUrl) => {
  if (!platformUrl) return null
  const url = new URL(platformUrl)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return null
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Error('Use a loopback platform URL without credentials, query or fragment')
  const target = url.href.replace(/\/+$/, '').replace(/\/v1\/platform$/, '')
  const localCallbacks = new Set()
  const localPath = location => {
    if (typeof location !== 'string') return location
    if (location.startsWith(`${target}/`)) return location.slice(target.length)
    const address = new URL(location, target)
    return localCallbacks.has(address.origin + address.pathname) ? `/v1/platform/auth/callback${address.search}${address.hash}` : location
  }
  return {
    target,
    changeOrigin: true,
    selfHandleResponse: true,
    configure(proxy) {
      proxy.on('proxyReq', (upstream, request) => {
        if (request.url.startsWith('/v1/platform/stub-idp/')) upstream.setHeader('accept-encoding', 'identity')
      })
      proxy.on('proxyRes', (upstream, request, response) => {
        const headers = { ...upstream.headers }
        const requestUrl = new URL(request.url, target)
        const providerRedirect = headers.location ? new URL(headers.location, target) : null
        const simulatedLogin = requestUrl.pathname === '/v1/platform/auth/login' && !requestUrl.searchParams.get('login_hint') && providerRedirect?.pathname.endsWith('/v1/platform/stub-idp/authorize')
        if (headers.location && request.url.startsWith('/v1/platform/auth/login')) {
          const advertised = new URL(headers.location, target).searchParams.get('redirect_uri')
          if (advertised) {
            const callback = new URL(advertised)
            if (['localhost', '127.0.0.1', '[::1]'].includes(callback.hostname) && callback.pathname.endsWith('/v1/platform/auth/callback') && !callback.username && !callback.password) localCallbacks.add(callback.origin + callback.pathname)
          }
        }
        if (headers.location) headers.location = localPath(headers.location)
        const simulatedChooser = requestUrl.pathname === '/v1/platform/stub-idp/authorize' && String(headers['content-type']).startsWith('text/html')
        if (simulatedLogin || simulatedChooser) {
          upstream.resume()
          delete headers.location
          headers['content-type'] = 'text/html; charset=utf-8'
          headers['content-security-policy'] = LOCAL_LOGIN_CSP
          headers['cache-control'] = 'no-store'
          headers['content-length'] = String(Buffer.byteLength(LOCAL_LOGIN_PAGE))
          response.writeHead(200, headers)
          response.end(LOCAL_LOGIN_PAGE)
          return
        }
        response.writeHead(upstream.statusCode || 502, headers)
        upstream.pipe(response)
        upstream.on('error', () => { if (!response.writableEnded) response.destroy() })
      })
    },
  }
}
