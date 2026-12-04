import { createHash } from 'node:crypto'
import { deflateSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const crc = (bytes) => { let value = -1; for (const byte of bytes) { value ^= byte; for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0) } return (value ^ -1) >>> 0 }
const chunk = (type, bytes) => { const name = Buffer.from(type), length = Buffer.alloc(4), check = Buffer.alloc(4); length.writeUInt32BE(bytes.length); check.writeUInt32BE(crc(Buffer.concat([name, bytes]))); return Buffer.concat([length, name, bytes, check]) }
/** Rasterize the existing H brand mark from shared default-theme tokens; no new palette. */
export const appIcon = (size) => {
  const css = readFileSync(createRequire(import.meta.url).resolve('@highered/shared-personalization/tokens.css'), 'utf8')
  const color = (token) => { const value = new RegExp(`--${token}:\\s*#([a-fA-F0-9]{6})`).exec(css)?.[1]; if (!value) throw new Error(`Missing icon token ${token}`); return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) }
  const background = color('accent'), foreground = color('on-accent'), rows = Buffer.alloc(size * (size * 3 + 1))
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size
    const mark = v >= 0.28 && v <= 0.72 && ((u >= 0.29 && u <= 0.41) || (u >= 0.59 && u <= 0.71) || (v >= 0.44 && v <= 0.56 && u >= 0.29 && u <= 0.71))
    const offset = y * (size * 3 + 1) + 1 + x * 3
    rows.set(mark ? foreground : background, offset)
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(size); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

/** This function is serialized into the worker. Only build-pinned public bytes may enter CacheStorage. */
export function publicAssetWorker({ cacheName, prefix, base, assets }) {
  const origin = self.location.origin
  const entries = new Map(assets.map((entry) => [new URL(entry.path, origin).href, entry]))
  self.addEventListener('install', (event) => event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName)
      for (const [url, entry] of entries) {
        const response = await fetch(url, { credentials: 'omit', redirect: 'error', cache: 'reload' })
        if (!response.ok || response.redirected || response.type === 'opaque') throw new Error('Public asset unavailable')
        const reader = response.body.getReader(), chunks = []; let size = 0
        while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > entry.size) { await reader.cancel(); throw new Error('Asset size mismatch') } chunks.push(value) }
        const bytes = new Uint8Array(size); let offset = 0; for (const part of chunks) { bytes.set(part, offset); offset += part.byteLength }
        const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
        if (size !== entry.size || digest !== entry.hash) throw new Error('Public asset integrity mismatch')
        await cache.put(url, new Response(bytes, { headers: { 'content-type': response.headers.get('content-type') || 'application/octet-stream' } }))
      }
      // Preserve the oldest (active) cache and this waiting build; discard superseded waiting builds.
      const keys = (await caches.keys()).filter((key) => key.startsWith(prefix))
      await Promise.all(keys.slice(1).filter((key) => key !== cacheName).map((key) => caches.delete(key)))
    } catch (error) { await caches.delete(cacheName); throw error }
  })()))
  // No skipWaiting, background sync or automatic reload: open decision forms keep their build.
  self.addEventListener('activate', (event) => event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter((key) => key.startsWith(prefix) && key !== cacheName).map((key) => caches.delete(key)))
    await self.clients.claim()
  })()))
  self.addEventListener('fetch', (event) => {
    const request = event.request, url = new URL(request.url)
    url.hash = '' // Hash routes select a view inside the same public app shell.
    if (request.method !== 'GET' || url.origin !== origin || url.search || !entries.has(url.href)) return
    if (request.mode === 'navigate' && ![base, `${base}index.html`].includes(url.pathname)) return
    event.respondWith(caches.open(cacheName).then(async (cache) => (await cache.match(url.href)) || fetch(request)))
  })
}

export const installablePilot = ({ id, name }) => {
  if (!/^[a-z][a-z-]+$/.test(id) || typeof name !== 'string') throw new Error('Installable pilot identity required')
  let base = '/'
  const icons = [180, 192, 512].map((size) => ({ name: `app-icon-${size}.png`, source: appIcon(size), size }))
  const manifest = () => JSON.stringify({ id: base, name, short_name: 'HigherEd', start_url: base, scope: base, display: 'standalone', prefer_related_applications: false, icons: icons.filter((i) => i.size !== 180).map((i) => ({ src: `${base}${i.name}`, sizes: `${i.size}x${i.size}`, type: 'image/png', purpose: 'any maskable' })) })
  return {
    name: 'highered-installable-pilot', enforce: 'post',
    config: () => ({ define: { __HIGHERED_INSTALLABLE__: 'true' } }),
    configResolved(config) { base = config.base; if (!base.startsWith('/') || base.startsWith('//') || !base.endsWith('/') || /[?#]/.test(base)) throw new Error('Installable builds require an absolute application base path') },
    transformIndexHtml: () => [
      { tag: 'link', attrs: { rel: 'manifest', href: `${base}manifest.webmanifest` }, injectTo: 'head' },
      { tag: 'link', attrs: { rel: 'apple-touch-icon', href: `${base}app-icon-180.png` }, injectTo: 'head' },
      { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' }, injectTo: 'head' },
    ],
    configureServer(server) { server.middlewares.use((req, res, next) => {
      if (req.method !== 'GET') return next()
      const icon = icons.find((i) => req.url === `${base}${i.name}`)
      if (req.url === `${base}manifest.webmanifest`) { res.setHeader('Content-Type', 'application/manifest+json'); return res.end(manifest()) }
      if (icon) { res.setHeader('Content-Type', 'image/png'); return res.end(icon.source) }
      next()
    }) },
    generateBundle(_options, bundle) {
      const publicFiles = [...icons.map((icon) => ({ name: icon.name, bytes: icon.source })), { name: 'manifest.webmanifest', bytes: Buffer.from(manifest()) }, ...Object.entries(bundle).filter(([file]) => file === 'index.html' || /^assets\/[^/]+\.(js|css|woff2?|ttf|png|svg|webp|jpg|jpeg|gif)$/.test(file)).map(([file, value]) => ({ name: file, bytes: Buffer.from(value.type === 'chunk' ? value.code : value.source) }))]
      if (!publicFiles.some((f) => f.name === 'index.html')) throw new Error('Missing public application shell')
      const total = publicFiles.reduce((size, f) => size + f.bytes.length, 0)
      if (publicFiles.length + 1 > 256 || total > 16 * 1024 * 1024) throw new Error('Public offline shell exceeds 256 assets or 16 MiB')
      const assets = publicFiles.map((f) => ({ path: `${base}${f.name}`, hash: hash(f.bytes), size: f.bytes.length }))
      // Root navigation and index.html contain exactly the same public build bytes.
      assets.push({ ...assets.find((f) => f.path === `${base}index.html`), path: base })
      const prefix = `highered-public-${id}-${hash(base).slice(0, 8)}-`
      const version = hash(JSON.stringify(assets) + publicAssetWorker.toString()).slice(0, 20)
      for (const file of publicFiles.filter((f) => !bundle[f.name])) this.emitFile({ type: 'asset', fileName: file.name, source: file.bytes })
      this.emitFile({ type: 'asset', fileName: 'service-worker.js', source: `(${publicAssetWorker.toString()})(${JSON.stringify({ prefix, cacheName: prefix + version, base, assets })});` })
    },
  }
}
