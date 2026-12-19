import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async (fn, label = 'Preferences did not settle') => { for (let n = 0; n < 400; n++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 10)) } throw Error(label) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const rail = document.querySelector('[data-route="map"]')
    check(rail, 'The rail has no Campus map entry')
    rail.click()
    await until(() => document.querySelector('[data-campus-map]'))
    check(document.querySelector('[data-map-state]').dataset.mapState === 'all', 'The map does not start on the whole campus')
    const buttons = () => [...document.querySelectorAll('[data-map-list] button')]
    check(buttons().length === 13, 'The list is not 13 buttons')
    // The keyboard path: a list button takes focus, and activating it (Enter or Space on a button is a click) highlights the building.
    const posvar = buttons().find(b => b.textContent.includes('Posvar'))
    posvar.focus(); check(document.activeElement === posvar, 'A list button cannot take focus')
    posvar.click()
    await until(() => document.querySelector('[data-map-state]').dataset.mapState === 'building')
    check(document.querySelector('[data-map-highlighted]').textContent.includes('Wesley W. Posvar Hall'), 'The highlighted place is not named as text')
    check(document.querySelectorAll('.map__b--on').length === 1, 'More or fewer than one building is highlighted')
    const fill = el => getComputedStyle(el).fill
    check(fill(document.querySelector('.map__b--on')) !== fill(document.querySelector('.map__b:not(.map__b--on)')), 'The highlight looks the same as the others')
    // The map follows the theme: changing the accent token changes the highlight.
    const before = fill(document.querySelector('.map__b--on'))
    document.documentElement.style.setProperty('--accent', '#b4501e')
    check(fill(document.querySelector('.map__b--on')) !== before, 'The highlight does not follow the theme accent')
    check(document.documentElement.scrollWidth <= innerWidth, 'The map screen overflows horizontally: ' + (document.documentElement.scrollWidth - innerWidth))
    // An unknown building shows the note and the whole campus.
    const unknown = document.querySelector('[data-action="map-focus"][data-building=""]')
    check(unknown, 'There is no way back to the whole campus')
    unknown.click()
    await until(() => document.querySelector('[data-map-state]').dataset.mapState === 'all')
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Campus map: rail entry, keyboard path, highlight, theme and no overflow in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/map-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/map-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-preferences-browser-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 600; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/map-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
