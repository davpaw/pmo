import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.18: the Preferences page, preset gallery and theme editor in real Chrome with the real tokens, shared patterns and kernel
// stylesheet, driven through the real bootstrap. Only synthetic fixture data is rendered.
const page = () => {
  const params = new URL(location.href).searchParams
  const seed = JSON.parse(params.get('seed') || 'null')
  if (seed && sessionStorage.getItem('seeded') !== params.get('n')) { localStorage.clear(); localStorage.setItem('highered-preferences-v1', JSON.stringify({ version: 1, ...seed })); sessionStorage.setItem('seeded', params.get('n')) }
  const run = async () => {
    const { bootstrap } = await import('/src/bootstrap.js')
    const { defineModule, html, roleOf } = await import('/src/index.js')
    const mod = defineModule({ id: 'cid-advisor', headerLayout: 'rail', role: roleOf('advisor', 'inbox'), routes: [{ id: 'inbox', label: 'Inbox', icon: 'I' }, { id: 'more', label: 'More', icon: 'M' }], views: { inbox: () => html`<h1>Inbox</h1><p>Fixture inbox</p>`, more: () => html`<h1>More</h1>` } })
    window.__store = bootstrap({ modules: [mod], root: document.querySelector('#app') })
    window.__written = []
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.__written.push(text) } }, configurable: true })
    document.title = 'ready'
  }
  run().catch(error => { document.title = 'error: ' + error.message })
}

test('UAT container IDs: off outside UAT mode; stable, unique, copyable, logical end, no layout or tab-order change, in real Chrome', { skip: !chrome, timeout: 240000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'kernel-cid-'))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'cid-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/cid-probe') return next()
    const source = '<!doctype html><html lang="en-US"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module">(' + page.toString() + ')()</script></body></html>'
    res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/cid-probe', source))
  }) } }] })
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen(); const port = server.httpServer.address().port
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 300; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const debugPort = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  socket = new WebSocket(pages.find(item => item.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0
  const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data); const handlers = pending.get(data.id); if (handlers) { pending.delete(data.id); data.error ? handlers.reject(Error(data.error.message)) : handlers.resolve(data.result) } })
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => { const out = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (out.exceptionDetails) throw Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text); return out.result.value }
  const frame = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  let opened = 0
  const open = async (width, { language = 'en-US', dir = 'ltr', size = 1 } = {}) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    const prefs = { language, locale: language, dir, textSize: size }
    await call('Page.navigate', { url: 'about:blank' })
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/cid-probe?n=${++opened}&seed=${encodeURIComponent(JSON.stringify(prefs))}` })
    await until(async () => (await evaluate('document.title')) === 'ready')
    await evaluate('new Promise(resolve => setTimeout(resolve, 100))')
    await frame()
  }
  const ids = () => evaluate('[...document.querySelectorAll(".cid-badge")].map(b => b.dataset.text)')
  // The same layout and tab order with the badges off and on.
  const shape = () => evaluate(`JSON.stringify({
    tab: [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')].filter(el => !el.classList.contains('cid-badge') && !el.classList.contains('runtime-badge') && el.tabIndex >= 0 && el.getClientRects().length).map(el => el.id || el.dataset.action || el.tagName),
    boxes: [...document.querySelectorAll('.ds-rail > *, #main > *, .brand-bar')].filter(el => !el.classList.contains('cid-badge') && !el.hasAttribute('data-container-status')).map(el => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] }),
    scrollHeight: document.documentElement.scrollHeight })`)
  const NAMES = /\.(rail|main|ask|institution|person|session-tools)$/

  // 1. Off outside UAT mode: containers are marked, no badge, no status region.
  await open(1024)
  assert.equal(await evaluate('document.querySelectorAll("[data-container]").length > 3'), true, 'containers are marked')
  assert.deepEqual(await ids(), [], 'no badge outside UAT mode')
  assert.equal(await evaluate('document.querySelectorAll("[data-container-status]").length'), 0)
  const off = await shape()

  // 2. UAT on: every container has a badge, IDs are unique and carry module, role and route; layout and tab order are unchanged.
  await evaluate('window.__store.setUatMode(true)'); await frame()
  const first = await ids()
  assert.ok(first.length >= 6, `badges shown (${first.length})`)
  assert.equal(new Set(first).size, first.length, 'IDs are unique within the page')
  assert.ok(first.every(id => id.startsWith('cid-advisor.advisor.inbox.')), 'module, role and route lead every ID')
  for (const name of ['rail', 'main', 'ask', 'institution', 'person', 'session-tools']) assert.ok(first.includes(`cid-advisor.advisor.inbox.${name}`), name)
  assert.equal(await shape(), off, 'badges move nothing and add no tab stop')
  assert.equal(await evaluate('[...document.querySelectorAll(".cid-badge")].every(b => b.tabIndex === -1 && b.getAttribute("aria-label").includes(b.dataset.text) && b.title === b.getAttribute("aria-label"))'), true, 'accessible name, not in the tab order')
  // Stable across re-renders and routes: the route is part of the ID, and coming back gives the same IDs.
  await evaluate('window.__store.navigate("more")'); await frame()
  assert.ok((await ids()).every(id => id.startsWith('cid-advisor.advisor.more.')), 'the route is part of the ID')
  await evaluate('window.__store.navigate("inbox")'); await frame()
  assert.deepEqual(await ids(), first, 'IDs are the same after re-rendering')

  // 3. The badge is at the logical end: bottom right in ltr. Its target is at least 44px.
  const corner = () => evaluate(`(() => { const box = document.querySelector('[data-container="ask"]'), b = box.querySelector(':scope > .cid-badge'), r = box.getBoundingClientRect(), q = b.getBoundingClientRect(); return { right: Math.round(r.right - q.right), left: Math.round(q.left - r.left), bottom: Math.round(r.bottom - q.bottom), target: [Math.round(q.width + 16), Math.round(q.height + 16)] } })()`)
  const ltr = await corner()
  assert.ok(ltr.right <= 8 && ltr.right >= 0 && ltr.bottom <= 8 && ltr.bottom >= 0, `bottom right in ltr ${JSON.stringify(ltr)}`)
  assert.ok(ltr.target[0] >= 44 && ltr.target[1] >= 44, `44px target ${ltr.target}`)

  // 4. Click copies the ID and announces it politely.
  await evaluate('document.querySelector("[data-container=ask] > .cid-badge").click()'); await frame()
  assert.deepEqual(await evaluate('window.__written'), ['cid-advisor.advisor.inbox.ask'])
  assert.equal(await evaluate('document.querySelector("[data-container-status]").textContent'), 'Copied container ID cid-advisor.advisor.inbox.ask')
  assert.equal(await evaluate('document.querySelector("[data-container-status]").getAttribute("aria-live")'), 'polite')

  // 5. Off again.
  await evaluate('window.__store.setUatMode(false)'); await frame()
  assert.deepEqual(await ids(), []); assert.equal(await shape(), off)

  // 6. en-US and es-US give the same IDs; ltr and rtl, 100% and 200% text, 1024, 768 and 320px: no overflow, badge inside its container.
  for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl']]) for (const size of [1, 2]) for (const width of [1024, 768, 320]) {
    const where = `${language} ${dir} ${size * 100}% ${width}px`
    await open(width, { language, dir, size })
    await evaluate('window.__store.setUatMode(true)'); await frame()
    const got = await ids()
    assert.ok(await evaluate(`[...document.querySelectorAll('.cid-badge')].filter(b => b.getClientRects().length).length`) >= (width < 768 ? 2 : 6), `${where}: badges visible`)
    assert.deepEqual(got.filter(id => NAMES.test(id)).sort(), first.filter(id => NAMES.test(id)).sort(), `${where}: same IDs in every language`)
    assert.equal(await evaluate('document.documentElement.scrollWidth - innerWidth <= 0'), true, `${where}: no horizontal overflow`)
    assert.equal(await evaluate(`[...document.querySelectorAll('.cid-badge')].filter(b => b.getClientRects().length).every(b => { const p = b.parentElement.getBoundingClientRect(), q = b.getBoundingClientRect(); return q.left >= p.left - 1 && q.right <= p.right + 1 })`), true, `${where}: badge inside its container`)
    if (width >= 768) {
      const c = await corner()
      assert.ok(dir === 'rtl' ? c.left >= 0 && c.left <= 8 * size + 1 : c.right >= 0 && c.right <= 8 * size + 1, `${where}: logical end ${JSON.stringify(c)}`)
    }
    await evaluate('document.querySelector("[data-container=ask] > .cid-badge")?.click()'); await frame()
    if (language === 'es-US') assert.match(await evaluate('document.querySelector("[data-container-status]")?.textContent || ""'), /^ID del contenedor copiado: /, `${where}: announcement in Spanish`)
    assert.match(await evaluate('document.querySelector(".cid-badge").getAttribute("aria-label")'), language === 'es-US' ? /^Copiar el ID del contenedor / : /^Copy container ID /)
  }
})
