import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { ENTRY_ID } from './allowlist.js'
import { LAUNCHER_HOST, checkRequest } from './guard.js'
import { PAGE_CSS, PAGE_HTML, PAGE_JS } from './page.js'
import { LauncherError } from './processes.js'

/**
 * The launcher's HTTP server. It listens on 127.0.0.1 only; the address is not a parameter. A request must pass
 * checkRequest (own Host, own Origin, startup token) before anything else, and it can only name a module id and one
 * of start, stop, log or status: the command that runs comes from the allowlist, never from the request.
 */
export const DEFAULT_PORT = 5198
const SECURITY_HEADERS = Object.freeze({
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'x-frame-options': 'DENY',
})
const PAGE_HEADERS = Object.freeze({
  ...SECURITY_HEADERS,
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
})
const ASSETS = Object.freeze({
  '/': { body: PAGE_HTML, type: 'text/html; charset=utf-8' },
  '/launcher.css': { body: PAGE_CSS, type: 'text/css; charset=utf-8' },
  '/launcher.js': { body: PAGE_JS, type: 'text/javascript; charset=utf-8' },
})
const ROUTE = /^\/api\/modules(?:\/([^/]+)\/(start|stop|log|status))?$/

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { ...SECURITY_HEADERS, 'content-type': 'application/json; charset=utf-8', ...headers })
  res.end(JSON.stringify(body))
}
const failure = (res, status, code, message) => send(res, status, { error: { code, message } })

/**
 * @param {{ manager: object, entries: readonly object[], port?: number, token?: string }} options
 */
export const createLauncherServer = ({ manager, entries, port = DEFAULT_PORT, token = randomBytes(24).toString('base64url') } = {}) => {
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  const view = (entry, status) => ({
    id: entry.id, title: entry.title, kind: entry.kind, port: entry.port, startable: entry.startable,
    url: entry.port ? `http://localhost:${entry.port}${entry.base}` : null, ...status,
  })

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${LAUNCHER_HOST}`)
      const asset = ASSETS[url.pathname]
      const guard = checkRequest({ method: req.method, headers: req.headers }, { port: server.address()?.port ?? port, token, needsToken: !asset })
      if (!guard.ok) return failure(res, guard.status, guard.code, 'This request is not from the launcher page.')
      if (asset) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return failure(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET.')
        res.writeHead(200, { ...PAGE_HEADERS, 'content-type': asset.type })
        return res.end(req.method === 'HEAD' ? undefined : asset.body)
      }
      const match = ROUTE.exec(url.pathname)
      if (!match) return failure(res, 404, 'NOT_FOUND', 'There is nothing here.')
      const [, rawId, action] = match
      if (!rawId) {
        if (req.method !== 'GET') return failure(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET.')
        const statuses = new Map((await manager.list()).map((item) => [item.id, item]))
        return send(res, 200, { modules: entries.map((entry) => view(entry, statuses.get(entry.id))) })
      }
      let id
      try { id = decodeURIComponent(rawId) } catch { id = '' }
      if (!ENTRY_ID.test(id) || !byId.has(id)) return failure(res, 404, 'UNKNOWN_MODULE', 'There is no such module.')
      const wantsPost = action === 'start' || action === 'stop'
      if ((req.method === 'POST') !== wantsPost) return failure(res, 405, 'METHOD_NOT_ALLOWED', wantsPost ? 'Use POST.' : 'Use GET.')
      if (action === 'start') return send(res, 200, view(byId.get(id), await manager.start(id)))
      if (action === 'stop') return send(res, 200, view(byId.get(id), await manager.stop(id)))
      if (action === 'log') return send(res, 200, { lines: manager.log(id) })
      return send(res, 200, view(byId.get(id), await manager.status(id)))
    } catch (error) {
      if (error instanceof LauncherError) return failure(res, error.status, error.code, error.message)
      return failure(res, 500, 'LAUNCHER_ERROR', 'The launcher could not do that.')
    }
  })
  server.requestTimeout = 10_000
  server.headersTimeout = 5_000

  return {
    server,
    token,
    /** Listens on 127.0.0.1; resolves with the port actually bound (0 asks for a free one, for tests). */
    listen: (wanted = port) => new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(wanted, LAUNCHER_HOST, () => { server.off('error', reject); resolve(server.address().port) })
    }),
    close: () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections?.() }),
  }
}
