// The local app (npm run start:app, the demo stack) is served on 127.0.0.1 and the sign-in provider returns people there.
// The sign-in cookie belongs to one host name, so a page opened at any other name (localhost, an IPv6 name, a machine name)
// would start sign-in with a cookie the return never sends back, and the platform refuses it (SIGN_IN_REFUSED).
// This gives the one address to use: the same path on 127.0.0.1, or null when the request is already there.
export const LOOPBACK_ADDRESS = '127.0.0.1'

const hostName = (host) => {
  const text = String(host ?? '').trim().toLowerCase()
  if (text.startsWith('[')) return text.slice(0, text.indexOf(']') + 1)
  return text.split(':')[0]
}

/**
 * @param {string | undefined} hostHeader the request's Host header
 * @param {string} [url] the request path and query, as the server sees it
 * @returns {string | null} where to send the browser, or null when the request is already on 127.0.0.1
 */
export const loopbackRedirect = (hostHeader, url = '/') => {
  if (!hostHeader || hostName(hostHeader) === LOOPBACK_ADDRESS) return null
  const port = String(hostHeader).trim().startsWith('[') ? String(hostHeader).split(']:')[1] : String(hostHeader).split(':')[1]
  const path = typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : '/'
  return `http://${LOOPBACK_ADDRESS}${port ? `:${port}` : ''}${path}`
}
