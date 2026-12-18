import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((path) => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.10: one page h1 on every connected route, resource-drawn or module-drawn, in real Chrome with the real kernel stylesheet. Synthetic content only.
const probe = async () => {
  window.addEventListener('unhandledrejection', (event) => { window.probeError = String(event.reason?.stack || event.reason) })
  window.addEventListener('error', (event) => { window.probeError = String(event.message) })
  const query = new URL(location.href).searchParams
  const language = query.get('language'), dir = query.get('dir'), textSize = Number(query.get('size')), route = query.get('route')
  document.documentElement.dir = dir
  const original = window.fetch.bind(window)
  const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  window.fetch = async (url, options = {}) => {
    if (!String(url).startsWith('https://college.example')) return original(url, options)
    const path = new URL(url).pathname
    if (path.endsWith('session')) return answer({ actor: { id: 'synthetic-person', roles: ['reader'] } })
    return answer({ data: { name: 'Synthetic record', status: 'active', terms: [{ term: 'Fall', credits: 12 }, { term: 'Spring', credits: 15 }] } })
  }
  const { bootstrap } = await import('/src/bootstrap.js')
  const { defineModule, html, routeLabel } = await import('/src/index.js')
  const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
  const module = defineModule({ id: 'heading-probe', role: { id: 'probe', label: 'Fixture student', person: 'Synthetic person', title: 'Fixture', landing: 'home' },
    routes: [{ id: 'home', label: label('r.home', 'My records', 'Mis registros'), icon: 'H' }, { id: 'own', label: 'Own screen', icon: 'O' }, { id: 'plain', label: label('r.plain', 'Plain screen', 'Pantalla simple'), icon: 'P' }],
    views: { home: () => html`<p>Home</p>`, own: () => html`<h1>Own screen title</h1><p>Body</p>`, plain: () => html`<p>Body without a heading</p>` },
    platform: { roles: ['reader'], routes: { home: [{ id: 'records', label: 'Your record', path: '/v1/records' }] }, screens: { own: true, plain: true } } })
  localStorage.clear()
  const store = bootstrap({ modules: [module], platformUrl: 'https://college.example', root: document.querySelector('#app') })
  await store.ready
  store.setPreferences({ language, locale: language, dir, textSize })
  if (route !== 'home') store.navigate(route)
  window.probeReady = true
}

test('every connected route has one page h1 at 320 and 1024px, en/es, ltr/rtl and 200% text, in a real browser', { skip: !chrome, timeout: 240000 }, async (t) => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'kernel-page-heading-'))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'page-heading-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/page-heading-probe') return next()
    const source = `<!doctype html><html lang="en-US"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module">(${probe.toString()})()</script></body></html>`
    res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/page-heading-probe', source))
  }) } }] })
  let child, socket
  t.after(async () => {
    socket?.close()
    if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise((resolve) => child.once('exit', resolve)); child.kill(); await stopped }
    await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  })
  await server.listen(); const port = server.httpServer.address().port
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async (fn) => { for (let n = 0; n < 400; n++) { const value = await fn(); if (value) return value; await new Promise((resolve) => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const debugPort = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  socket = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', (event) => { const data = JSON.parse(event.data); const handlers = pending.get(data.id); if (handlers) { pending.delete(data.id); data.error ? handlers.reject(Error(data.error.message)) : handlers.resolve(data.result) } })
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async (expression) => { const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text); return result.value }
  const frame = () => evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  const open = async (width, language, dir, size, route) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false })
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/page-heading-probe?language=${language}&dir=${dir}&size=${size}&route=${route}` })
    await until(async () => { if (await evaluate('window.probeReady === true')) return true; const failed = await evaluate('window.probeError || ""'); if (failed) throw Error(failed); return false })
    await until(async () => evaluate("Boolean(document.querySelector('main h1'))"))
    await frame()
  }
  const inspect = `(() => ({ h1: [...document.querySelectorAll('h1')].map((el) => el.textContent.trim()), overflow: document.documentElement.scrollWidth - innerWidth, bad: [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().width > 0 && (el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1)).slice(0, 4).map((el) => el.tagName + '.' + el.className), levels: [...document.querySelectorAll('main h1, main h2, main h3')].map((el) => el.tagName) }))()`
  const expected = { home: { 'en-US': 'My records', 'es-US': 'Mis registros' }, own: { 'en-US': 'Own screen title', 'es-US': 'Own screen title' }, plain: { 'en-US': 'Plain screen', 'es-US': 'Pantalla simple' } }
  for (const width of [320, 1024]) for (const language of ['en-US', 'es-US']) for (const dir of ['ltr', 'rtl']) for (const size of [1, 2]) for (const route of ['home', 'own', 'plain']) {
    const where = `${width}px ${language} ${dir} x${size} ${route}`
    await open(width, language, dir, size, route)
    const got = await evaluate(inspect)
    assert.deepEqual(got.h1, [expected[route][language]], `${where}: one h1`)
    assert.equal(got.levels[0], 'H1', `${where}: the h1 comes first`)
    assert.ok(got.overflow <= 1, `${where}: horizontal overflow ${got.overflow} ${got.bad}`)
    if (process.env.PAGE_HEADING_SHOTS && size === 1 && dir === 'ltr' && language === 'en-US') {
      const { data } = await call('Page.captureScreenshot', { format: 'png' })
      writeFileSync(join(process.env.PAGE_HEADING_SHOTS, `heading-${route}-${width}.png`), Buffer.from(data, 'base64'))
    }
  }
})
