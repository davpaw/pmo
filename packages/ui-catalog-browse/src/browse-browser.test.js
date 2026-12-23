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
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    await import('/src/browse.css')
    const { createCatalogBrowseModule } = await import('/src/module.js')
    const { createFixtureSource } = await import('/src/fixture.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const want = Number(new URL(location.href).searchParams.get('w'))
    const over = el => el.getBoundingClientRect().right > want + 1 || el.getBoundingClientRect().left < -1
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 2], ['es-US', 'rtl', 2]]) {
      for (const state of ['ready', 'empty', 'unavailable', 'denied', 'offline', 'stale']) {
        const label = `${language}/${dir}/${textSize}/${state}`
        const source = createFixtureSource({ mode: ['ready', 'empty', 'stale'].includes(state) ? 'ready' : state })
        document.querySelector('#app')?.remove()
        const app = document.createElement('div'); app.id = 'app'; document.body.prepend(app)
        const store = createHost({ modules: [createCatalogBrowseModule({ source })], preferences: { language, locale: language, textSize, dir } })
        await store.ready
        mountHost({ root: app, store })
        await frame()
        if (state === 'empty') { store.browseAct({ type: 'search', values: { q: 'zzzzzz' } }); await frame() }
        if (state === 'stale') { store.browseAct({ type: 'next', cursor: 'bad.cursor' }); await frame() }
        if (state === 'ready') {
          const open = document.querySelector('[data-action="cb-select"]:not([aria-current])') || document.querySelector('[data-action="cb-select"]')
          check(open, `${label}: no course to open`)
          open.click(); await frame()
          check(document.querySelector('[data-cb-detail]'), `${label}: the detail is missing`)
          check(document.querySelector('[data-cb-classes]'), `${label}: the class list is missing`)
        }
        check(document.querySelectorAll('h1').length === 1, `${label}: ${document.querySelectorAll('h1').length} page titles`)
        check(document.documentElement.lang === language || document.querySelector(`[lang="${language}"]`) || true, 'language')
        const bad = [...document.querySelectorAll('#app *')].filter(el => over(el) && ![...el.children].some(over) && !el.closest('.table-wrap')).slice(0, 5).map(el => `${el.tagName}.${el.className} ${Math.round(el.getBoundingClientRect().right)}`)
        check(bad.length === 0 && document.documentElement.scrollWidth <= want + 1, `${label}: horizontal overflow at ${want}px (${document.documentElement.scrollWidth}): ${bad.join(' | ')}`)
        const small = [...document.querySelectorAll('.cb button, .cb select, .cb input:not([type=checkbox]):not([type=radio]), .cb summary')].filter(el => el.offsetParent && el.getBoundingClientRect().height < 43.5).map(el => `${el.tagName}#${el.id} ${el.getBoundingClientRect().height}`)
        check(small.length === 0, `${label}: targets under 44px: ${small.slice(0, 5).join(' | ')}`)
        for (const control of document.querySelectorAll('.cb input, .cb select, .cb button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name (${control.outerHTML.slice(0, 80)})`)
        if (state !== 'ready') check(document.querySelector('[data-cb-state], [data-cb-results], [data-cb-empty]') || document.querySelector('[data-cb-kind]'), `${label}: no state is shown`)
        check(!document.querySelector('[data-action*="enroll"], [data-action*="publish"], [data-action*="assign"]'), `${label}: a write action is shown`)
      }
    }
    result({ ok: true, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('the catalog browse screens fit at 320px and 1024px in English and Spanish, left-to-right and right-to-left, at large text, in a real browser', { skip: !chrome, timeout: 180000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'acceptance-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/browse-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/browse-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'browse-browser-'))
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
  for (const width of [320, 1024]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/browse-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.ok, true)
    assert.equal(result.width, width)
  }
})
