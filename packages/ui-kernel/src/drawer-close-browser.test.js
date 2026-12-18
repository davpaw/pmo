import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.12: the drawer close button is the shared button(). Runs as a real module in Chrome with the real bootstrap; synthetic fixture data only.
const probe = async () => {
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  const wait = async (fn, label = fn.toString()) => { for (let n = 0; n < 500; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 10)) } throw Error('Shell did not settle: ' + label + ' | ' + document.body.innerText.slice(0, 200)) }
  try {
    const { bootstrap } = await import('/src/bootstrap.js')
    const { defineModule, html } = await import('/src/index.js')
    const language = new URL(location.href).searchParams.get('language')
    const dir = new URL(location.href).searchParams.get('dir')
    const module = defineModule({ id: 'drawer-fixture-module', drawers: { note: () => ({ title: 'Fixture note', body: html`<p>Body</p>` }) }, headerLayout: 'rail', role: { id: 'fixture', label: 'Fixture role', person: 'Synthetic person', title: 'Fixture', landing: 'home' }, routes: [{ id: 'home', label: 'Fixture page' }], views: { home: () => html`<h1>Fixture</h1><button type="button" class="ds-button" id="opener" data-action="open-drawer" data-topic="note">Open note</button>` } })
    const store = bootstrap({ modules: [module], root: document.querySelector('#app') })
    await wait(() => document.querySelector('#opener'))
    store.setPreferences({ language, dir, textSize: 2 })
    await wait(() => document.documentElement.dir === dir && document.documentElement.lang === language)
    const opener = document.querySelector('#opener')
    opener.focus(); opener.click()
    await wait(() => document.querySelector('#drawer-close'))
    const close = document.querySelector('#drawer-close')
    const style = getComputedStyle(close)
    const found = { tag: close.tagName, id: close.id, name: close.getAttribute('aria-label'), text: close.textContent.trim(), shared: close.classList.contains('ds-button') && close.classList.contains('ds-button--quiet'), legacy: close.classList.contains('btn'), radius: style.borderTopLeftRadius, height: close.getBoundingClientRect().height, focused: document.activeElement === close, overflow: document.documentElement.scrollWidth > innerWidth + 1, lang: document.documentElement.lang, dir: document.documentElement.dir }
    close.click()
    await wait(() => !document.querySelector('#drawer-close'))
    await wait(() => document.activeElement && document.activeElement.id === 'opener')
    found.closed = true; found.returned = document.activeElement.id === 'opener'
    result(found)
  } catch (error) { result({ error: error.message }) }
}

test('the drawer close button is the shared button, keeps its id and name in en-US and es-US, closes and returns focus', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'kernel-drawer-'))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'drawer-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname !== '/drawer-probe') return next()
    const source = '<!doctype html><html lang="en-US"><meta name="viewport" content="width=device-width"><style>#result{display:none}</style><div id="app"></div><pre id="result">PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'
    res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/drawer-probe', source))
  }) } }] })
  let child, socket
  t.after(async () => {
    socket?.close()
    if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped }
    await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  })
  await server.listen(); const port = server.httpServer.address().port
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--window-size=500,1200', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 300; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser probe did not finish') }
  const debugPort = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), handlers = pending.get(data.id); if (handlers) { pending.delete(data.id); data.error ? handlers.reject(Error(data.error.message)) : handlers.resolve(data.result) } })
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
  for (const [language, name] of [['en-US', 'Close'], ['es-US', 'Cerrar']]) for (const dir of ['ltr', 'rtl']) {
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/drawer-probe?language=${language}&dir=${dir}` })
    const encoded = await until(async () => { const value = await call('Runtime.evaluate', { expression: 'document.querySelector("#result")?.textContent', returnByValue: true }); const text = value.result?.value; return text && text !== 'PENDING' ? text : null })
    const found = JSON.parse(encoded), label = `${language} ${dir}`
    assert.equal(found.error, undefined, `${label}: ${found.error}`)
    assert.deepEqual({ tag: found.tag, id: found.id, shared: found.shared, legacy: found.legacy, radius: found.radius, closed: found.closed, returned: found.returned, lang: found.lang, dir: found.dir }, { tag: 'BUTTON', id: 'drawer-close', shared: true, legacy: false, radius: '10px', closed: true, returned: true, lang: language, dir }, label)
    assert.equal(found.name, name, `${label}: accessible name`)
    assert.equal(found.text, name, `${label}: visible text`)
    assert.ok(found.height >= 44, `${label}: 44px target (${found.height})`)
    assert.ok(!found.overflow, `${label}: no horizontal overflow at 200% text`)
  }
})
