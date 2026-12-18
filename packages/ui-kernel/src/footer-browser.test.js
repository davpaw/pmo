import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((path) => { try { accessSync(path); return true } catch { return false } })

// Runs in the browser with synthetic content only. ?tall=1 makes the page longer than the screen.
const probe = async () => {
  globalThis.__HIGHERED_INSTALLABLE__ = true
  const { bootstrap } = await import('/src/bootstrap.js')
  const { defineModule, html } = await import('/src/index.js')
  const tall = new URL(location.href).searchParams.has('tall')
  const module = defineModule({ id: 'footer', role: { id: 'footer', label: 'Fixture role', person: 'Synthetic person', title: 'Fixture', landing: 'home' }, routes: [{ id: 'home', label: 'Fixture page' }],
    views: { home: () => html`<h1>Fixture</h1><div id="content-end" style="${tall ? 'block-size:2400px' : 'block-size:40px'}">Synthetic content</div>` } })
  bootstrap({ modules: [module], root: document.querySelector('#app') })
  window.footerMetrics = () => {
    const foot = document.querySelector('.proto-foot').getBoundingClientRect(), end = document.querySelector('#content-end').getBoundingClientRect()
    const doc = document.documentElement
    return { footBottom: Math.round(foot.bottom + scrollY), footTop: Math.round(foot.top + scrollY), contentBottom: Math.round(end.bottom + scrollY), pageHeight: doc.scrollHeight, viewport: innerHeight,
      install: /install/i.test(document.body.textContent), displayWord: [...document.querySelectorAll('.theme-menu__toggle > span:not(.theme-menu__icon)')].some(el => el.getBoundingClientRect().width > 1), displayName: (toggle => toggle?.getAttribute('aria-label') || toggle?.textContent.trim())(document.querySelector(innerWidth < 768 ? '#header-menu-toggle' : '.rail-prefs-link .rail-item')), toggle: (() => { const r = document.querySelector(innerWidth < 768 ? '#header-menu-toggle' : '.rail-prefs-link .rail-item')?.getBoundingClientRect(); return r ? [Math.round(r.width), Math.round(r.height)] : null })(), details: document.querySelectorAll('.mobile-status details').length, overflow: doc.scrollWidth > doc.clientWidth + 1 }
  }
  document.title = 'ready'
}

test('the shared footer sits at the bottom of the screen on a short page, follows a long page, and no Install option shows', { skip: !chrome, timeout: 60000 }, async (t) => {
  const root = fileURLToPath(new URL('..', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'kernel-footer-'))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'footer-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/footer-probe') return next()
    const source = `<!doctype html><html lang="en-US"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module">(${probe.toString()})()</script></html>`
    res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/footer-probe', source))
  }) } }] })
  let child, socket
  t.after(async () => {
    socket?.close()
    if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise((resolve) => child.once('exit', resolve)); child.kill(); await stopped }
    await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  })
  await server.listen(); const port = server.httpServer.address().port
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async (fn) => { for (let n = 0; n < 300; n++) { const value = await fn(); if (value) return value; await new Promise((resolve) => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const debugPort = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  socket = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', (event) => { const data = JSON.parse(event.data); const handlers = pending.get(data.id); if (handlers) { pending.delete(data.id); data.error ? handlers.reject(Error(data.error.message)) : handlers.resolve(data.result) } })
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
  const metrics = async () => (await call('Runtime.evaluate', { expression: 'JSON.stringify(window.footerMetrics())', returnByValue: true })).result.value
  const open = async (tall, width, height) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/footer-probe${tall ? '?tall=1' : ''}` })
    await until(async () => (await call('Runtime.evaluate', { expression: 'typeof window.footerMetrics === "function"', returnByValue: true })).result.value)
    await new Promise((resolve) => setTimeout(resolve, 150))
    return JSON.parse(await metrics())
  }
  for (const [width, height] of [[320, 700], [768, 900], [1280, 800]]) {
    const short = await open(false, width, height)
    assert.equal(short.pageHeight, short.viewport, `short page does not scroll at ${width}px`)
    assert.ok(short.viewport - short.footBottom <= 40, `footer at the bottom edge at ${width}px (gap ${short.viewport - short.footBottom})`)
    assert.ok(short.footTop >= short.contentBottom, `footer below the content at ${width}px`)
    assert.equal(short.displayWord, false, `no visible Display word at ${width}px`); assert.equal(short.displayName, width < 768 ? 'Menu' : 'Preferences', 'the menu keeps its accessible name'); assert.ok(short.toggle[0] >= 44 && short.toggle[1] >= 44, `tap target ${short.toggle} at ${width}px`)
    assert.equal(short.install, false, 'no Install option'); assert.equal(short.details, 0); assert.equal(short.overflow, false)
    const long = await open(true, width, height)
    assert.ok(long.footTop >= long.contentBottom, `footer follows a long page at ${width}px`)
    assert.ok(long.pageHeight - long.footBottom <= 40, `footer ends the long page at ${width}px`)
    assert.ok(long.pageHeight > long.viewport)
  }
})
