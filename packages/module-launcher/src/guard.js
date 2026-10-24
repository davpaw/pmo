import { timingSafeEqual } from 'node:crypto'

/**
 * The launcher is for a developer's machine. It listens on 127.0.0.1 only (there is no address setting), refuses to
 * start where it looks like a server, and answers a request only if the request is plainly from its own page: the
 * Host is its own, an Origin if sent is its own, and a token generated at startup is present. A web page open in
 * the same browser can reach localhost, so being on loopback is not enough.
 */
export const LAUNCHER_HOST = '127.0.0.1'
export const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

/** Environment variables that can name an address to listen on. */
const ADDRESS_VARIABLES = ['LAUNCHER_HOST', 'HOST', 'HOSTNAME', 'BIND', 'BIND_ADDRESS']
const SERVER_MARKERS = ['VERCEL', 'VERCEL_ENV', 'VERCEL_URL', 'NOW_REGION', 'CI']

/** Why the launcher must not start in this environment; null when it may. */
export const startRefusal = (env = {}, platform = process.platform) => {
  if (env.NODE_ENV === 'production') return 'It starts processes, so it does not run when NODE_ENV is production.'
  const marker = SERVER_MARKERS.find((name) => env[name] !== undefined && env[name] !== '' && env[name] !== 'false')
  if (marker) return `It is for a developer machine only and does not run where ${marker} is set (a hosted build or CI).`
  const address = ADDRESS_VARIABLES.find((name) => env[name] && !LOOPBACK.has(String(env[name]).trim().toLowerCase()))
  if (address) return `${address} asks for an address other than this machine's. The launcher listens on ${LAUNCHER_HOST} only and has no setting for that.`
  if (platform === 'win32') return 'Stopping a module with its children needs process groups, which this platform lacks.'
  return null
}

export const ownOrigins = (port) => new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`])

const same = (a, b) => {
  const left = Buffer.from(String(a ?? ''))
  const right = Buffer.from(String(b ?? ''))
  return left.length === right.length && timingSafeEqual(left, right)
}

/**
 * @returns {{ ok: true } | { ok: false, status: number, code: string }}
 */
export const checkRequest = ({ method, headers = {} }, { port, token, needsToken }) => {
  const origins = ownOrigins(port)
  const hosts = new Set([...origins].map((origin) => origin.slice('http://'.length)))
  if (!hosts.has(String(headers.host ?? '').toLowerCase())) return { ok: false, status: 403, code: 'FOREIGN_HOST' }
  if (headers.origin !== undefined && !origins.has(headers.origin)) return { ok: false, status: 403, code: 'FOREIGN_ORIGIN' }
  if (method !== 'GET' && method !== 'HEAD' && headers.origin === undefined) return { ok: false, status: 403, code: 'ORIGIN_REQUIRED' }
  if (needsToken && !same(headers['x-launcher-token'], token)) return { ok: false, status: 401, code: 'TOKEN_REQUIRED' }
  return { ok: true }
}
