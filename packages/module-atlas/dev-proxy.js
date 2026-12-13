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
        if (headers.location && request.url.startsWith('/v1/platform/auth/login')) {
          const advertised = new URL(headers.location, target).searchParams.get('redirect_uri')
          if (advertised) {
            const callback = new URL(advertised)
            if (['localhost', '127.0.0.1', '[::1]'].includes(callback.hostname) && callback.pathname.endsWith('/v1/platform/auth/callback') && !callback.username && !callback.password) localCallbacks.add(callback.origin + callback.pathname)
          }
        }
        if (headers.location) headers.location = localPath(headers.location)
        response.writeHead(upstream.statusCode || 502, headers)
        upstream.pipe(response)
        upstream.on('error', () => { if (!response.writableEnded) response.destroy() })
      })
    },
  }
}
