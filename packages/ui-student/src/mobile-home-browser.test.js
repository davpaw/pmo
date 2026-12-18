import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.28: the student's mobile home through the real host, in real Chrome. The demonstration data only.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const W = innerWidth
    let root
    const visible = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
    const widest = () => [...root.querySelectorAll('*')].filter(el => visible(el) && (el.getBoundingClientRect().right > W + 1 || el.getBoundingClientRect().left < -1)).slice(0, 3).map(el => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`).join(', ')
    const out = []
    const cases = [['en-US', 'ltr', 1], ['en-US', 'ltr', 2], ['en-US', 'rtl', 2], ['es-US', 'ltr', 1], ['es-US', 'rtl', 1], ['es-US', 'rtl', 2]]
    for (const [language, dir, textSize] of cases) {
      // A fresh host for each case: the assistant allows only a few questions a minute, so one host cannot ask them all.
      document.documentElement.dir = dir
      const store = createHost({ modules: [studentModule], preferences: { language, locale: language, timeZone: 'America/New_York', textSize, dir } })
      await store.ready
      root = document.createElement('div'); root.id = 'app'; document.body.append(root)
      const mounted = mountHost({ root, store }); await frame()
      const label = `${language}/${dir}/x${textSize}/${W}px`
      check(root.querySelector('.ds-mobile'), `${label}: the mobile shell is not shown`)
      check(!root.querySelector('.compact-topbar') && !root.querySelector('.ds-rail'), `${label}: the compact header or rail is shown`)
      const h1 = [...root.querySelectorAll('h1')].filter(visible)
      check(h1.length === 1, `${label}: ${h1.length} h1`)
      check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow ${document.documentElement.scrollWidth} at ${W}px (${widest()})`)
      for (const control of root.querySelectorAll('button, input:not([type=hidden]), select')) if (visible(control)) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: an unnamed control ${control.outerHTML.slice(0, 80)}`)
      const ai = root.querySelector('.ds-mobile__ai'), list = root.querySelector('.ds-mobile__cards')
      check(ai && list && (ai.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING), `${label}: the AI section is not before the cards`)
      const cards = [...root.querySelectorAll('.mobile-card')]
      check(cards.length === 5, `${label}: ${cards.length} cards`)
      const ids = cards.map(card => card.dataset.cardId)
      for (const id of ids) {
        const sel = `.mobile-card[data-card-id=${id}]`
        const title = root.querySelector(`${sel} h2`)?.textContent.trim()
        check(title && root.querySelector(`${sel} .ds-summary`).textContent.trim().length > title.length, `${label}/${id}: the card has no summary`)
        check(/Demonstration data|Datos de demostración/.test(root.querySelector(`${sel} .ds-summary`).textContent), `${label}/${id}: the demonstration card does not say its figures are demonstration`)
        root.querySelector(`${sel} [data-action=ask-preset]`).click(); await frame()
        const about = root.querySelector('.mobile-about')?.textContent ?? ''
        check(about.includes(title), `${label}/${id}: the answer does not say which card it is about (${about})`)
        check(root.querySelector('.ds-mobile__answer .answer'), `${label}/${id}: no answer is shown`)
        check(document.documentElement.scrollWidth <= W + 1, `${label}/${id}: overflow after the answer (${widest()})`)
        check(root.querySelectorAll('h1').length === 1, `${label}/${id}: h1 after the answer`)
        const route = root.querySelector(`${sel} [data-action=navigate]`).dataset.route
        root.querySelector(`${sel} [data-action=navigate]`).click(); await frame()
        check(store.getState().route === route, `${label}/${id}: open did not go to ${route}`)
        check(root.querySelector('.compact-topbar') && document.documentElement.scrollWidth <= W + 1, `${label}/${id}: the opened screen has no compact header or overflows (${widest()})`)
        store.navigate('home'); await frame()
      }
      mounted.stop(); root.remove()
      out.push(label)
    }
    result({ ok: true, out })
  } catch (error) { result({ error: error.stack }) }
}

for (const width of [320, 390, 767]) test(`the student mobile home at ${width}px, in two languages, both directions and 200% text, in a real browser`, { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'mobile-home-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/mobile-home-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/mobile-home-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-mobile-home-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 1200; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/mobile-home-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
  assert.equal(result.out.length, 6)
})
