#!/usr/bin/env node
/**
 * Serve every HigherEd surface from ONE origin.
 *
 * This exists for a specific reason: localStorage and BroadcastChannel are
 * scoped to an origin, and a port is part of an origin. Running the four
 * surfaces on 4170-4173 meant they could share nothing — reading another
 * surface's storage threw SecurityError — so cross-surface state was
 * impossible and neither demo narrative could show a hand-off.
 *
 * Mounted under one port, @highered/demo-state works: an action on one surface
 * is visible on the others, live.
 *
 *   node scripts/serve-demo.mjs [--port 4180]
 *
 * Each app is built with a matching `base` so its asset URLs resolve here.
 */

import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createDiningCatalogService, handleDiningCatalogRequest } from '../src/services/dining-catalog-service.js'
import { handleShowcaseServiceRequest } from '../src/services/showcase-service-registry.js'

const REPO = fileURLToPath(new URL('..', import.meta.url))

/** Longest prefix wins, so /portal/ is matched before /. */
const MOUNTS = [
  { prefix: '/portal/', dist: 'packages/student-portal/dist', label: 'Student portal' },
  { prefix: '/campus/', dist: 'packages/campus-life/dist', label: 'Campus Life' },
  { prefix: '/ingest/', dist: 'packages/file-ingestion-manager/dist', label: 'File ingestion' },
  { prefix: '/showcase/', dist: 'packages/suite-showcase/dist', label: 'Suite showcase' },
  { prefix: '/', dist: 'dist', label: 'Opening portal' },
].sort((a, b) => b.prefix.length - a.prefix.length)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.pdf': 'application/pdf',
  '.csv': 'text/csv; charset=utf-8',
  '.tsv': 'text/tab-separated-values; charset=utf-8',
}

// The demo server intentionally owns no production identity provider. These
// explicit headers make its authorization boundary visible while keeping the
// framework-neutral Dining service independently testable.
const diningCatalogService = createDiningCatalogService()
const readJsonBody = async (request) => {
  if (!['POST', 'PUT', 'PATCH'].includes(request.method || '')) return undefined
  let raw = ''
  for await (const chunk of request) {
    raw += chunk
    if (raw.length > 1_000_000) throw new Error('Request body exceeds 1 MB.')
  }
  if (!raw.trim()) return undefined
  try { return JSON.parse(raw) } catch { throw new Error('Request body must be valid JSON.') }
}

const diningRequestContext = (headers) => ({
  subjectId: String(headers['x-highered-demo-subject'] || ''),
  authenticated: Boolean(String(headers['x-highered-demo-subject'] || '').trim()),
  scopes: String(headers['x-highered-scopes'] || '').split(',').map((scope) => scope.trim()).filter(Boolean),
  stepUpVerified: String(headers['x-highered-step-up'] || '').toLowerCase() === 'true',
})

const sendJson = (response, status, body) => {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  response.end(JSON.stringify(body, null, 2))
}

const portFromArgv = () => {
  const index = process.argv.indexOf('--port')
  const value = index >= 0 ? Number(process.argv[index + 1]) : Number(process.env.PORT)
  return Number.isInteger(value) && value > 0 ? value : 4180
}

// The interactive demo ships as a second entry of the root build (demo.html).
// Serve it at a clean /demo path in addition to /demo.html, so the demo has its
// own address off the root path and the root index.html is free to become
// something else.
//
// The marketing site's dedicated topic pages ship as their own static entries
// (platform.html, ai.html, …). Serve each one at both its clean path (/platform)
// and its .html path, so the shared navigation works however a page is reached.
const MARKETING_PAGES = ['platform', 'ai', 'policy', 'workflow', 'integration', 'features']

const rewriteForDemoEntry = (pathname) => {
  if (pathname === '/demo' || pathname === '/demo/') return '/demo.html'
  for (const page of MARKETING_PAGES) {
    if (pathname === `/${page}` || pathname === `/${page}/`) return `/${page}.html`
  }
  return pathname
}

const resolveFile = async (pathname) => {
  const mount = MOUNTS.find((entry) => pathname.startsWith(entry.prefix))
  if (!mount) return null

  let relative = pathname.slice(mount.prefix.length) || 'index.html'
  if (relative.endsWith('/')) relative += 'index.html'

  // reject any traversal before it touches the filesystem
  const safe = normalize(relative).replace(/^(\.\.[/\\])+/, '')
  if (safe.startsWith('..') || safe.includes('\0')) return null

  const full = join(REPO, mount.dist, safe)
  if (!full.startsWith(join(REPO, mount.dist))) return null

  try {
    const info = await stat(full)
    if (info.isDirectory()) {
      return resolveFile(`${pathname.replace(/\/?$/, '/')}index.html`)
    }
    return full
  } catch {
    // a client-side route: fall back to that mount's index.html
    const fallback = join(REPO, mount.dist, 'index.html')
    try {
      await stat(fallback)
      return fallback
    } catch {
      return null
    }
  }
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost')
  const showcaseServiceResult = handleShowcaseServiceRequest({
    method: request.method || 'GET',
    pathname: url.pathname,
    query: Object.fromEntries(url.searchParams),
    context: diningRequestContext(request.headers),
  })
  if (showcaseServiceResult) {
    sendJson(response, showcaseServiceResult.status, showcaseServiceResult.body)
    return
  }
  if (url.pathname.startsWith('/v1/dining/')) {
    try {
      const result = handleDiningCatalogRequest({
        service: diningCatalogService,
        method: request.method || 'GET',
        pathname: url.pathname,
        query: Object.fromEntries(url.searchParams),
        body: await readJsonBody(request),
        context: diningRequestContext(request.headers),
      })
      sendJson(response, result.status, result.body)
    } catch (error) {
      sendJson(response, 400, { code: 'DINING_REQUEST_INVALID', message: error instanceof Error ? error.message : 'Dining request could not be processed.' })
    }
    return
  }
  const file = await resolveFile(rewriteForDemoEntry(decodeURIComponent(url.pathname)))

  if (!file) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    response.end('Not found')
    return
  }

  try {
    const body = await readFile(file)
    response.writeHead(200, {
      'content-type': MIME[extname(file)] || 'application/octet-stream',
      // a demo should never serve a stale bundle after a rebuild
      'cache-control': 'no-store',
    })
    response.end(body)
  } catch (error) {
    response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
    response.end(`Failed to read ${file}: ${error.message}`)
  }
})

const port = portFromArgv()
server.listen(port, '127.0.0.1', () => {
  const base = `http://127.0.0.1:${port}`
  process.stdout.write('\nHigherEd demo — one origin, shared state\n\n')
  for (const mount of [...MOUNTS].reverse()) {
    process.stdout.write(`  ${mount.label.padEnd(16)} ${base}${mount.prefix}\n`)
  }
  process.stdout.write(`  ${'Interactive demo'.padEnd(16)} ${base}/demo\n`)
  process.stdout.write('\n  Ctrl+C to stop\n\n')
})
