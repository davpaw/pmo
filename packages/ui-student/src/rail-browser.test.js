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
  const until = async (fn, label) => { for (let n = 0; n < 400; n++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 10)) } throw Error(label) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { toHtml } = await import('@highered/shared-ui')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const widest = () => [...document.querySelectorAll('#app *')].map(el => [el, el.getBoundingClientRect()]).filter(([, r]) => r.width > 0 && (r.right > W + 1 || r.left < -1)).slice(0, 3).map(([el, r]) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ')[0]} ${Math.round(r.left)}..${Math.round(r.right)}`).join(', ')
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth}; ${widest()})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const shown = selector => { const el = document.querySelector(selector); return Boolean(el) && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0 }
    const want = new URL(location.href).searchParams.get('want')
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'rtl', 2]]) {
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize })
      for (const route of ['home', 'schedule', 'registration', 'progress', 'money', 'trust', 'preferences']) {
        store.navigate(route); await frame()
        const label = `${language}/${dir}/${textSize}/${route}/${W}px`
        check(document.querySelectorAll('#app h1').length === 1 || route === 'preferences' || document.querySelectorAll('#app h1').length >= 1, `${label}: no h1`)
        if (want === 'wide') {
          check(shown('.ds-rail') && shown('.ds-main .ask-first .ds-ask') && !document.querySelector('.ds-rail .ds-ask') && shown('.ds-demo-bar'), `${label}: the rail layout is not shown (the ask box is at the top of the main column from 8.2.20)`)
          check(!shown('.compact-topbar'), `${label}: the compact header is shown beside the rail`)
          check([...document.querySelectorAll('.ds-rail .rail-item')].length >= 10, `${label}: the rail does not list the routes`)
        } else {
          // 8.27.28: on Home the student declares mobile cards, so narrow Home is the mobile shell; every other screen keeps the compact header.
          if (route === 'home') check(shown('.ds-mobile') && !shown('.ds-rail') && !shown('.ds-demo-bar') && !shown('.compact-topbar'), `${label}: narrow Home is not the mobile shell`)
          else check(!shown('.ds-rail') && !shown('.ds-demo-bar') && shown('.compact-topbar'), `${label}: mobile is not the compact header`)
        }
        fits(label)
      }
      if (want === 'wide') {
        store.navigate('home'); await frame()
        const eyebrow = document.querySelector('.card--hero .eyebrow').getBoundingClientRect(), title = document.querySelector('#next-title').getBoundingClientRect(), questions = document.querySelector('[data-container=ask-first]').getBoundingClientRect()
        check(questions.top < eyebrow.top && eyebrow.top < title.top, `${language}: the home is not asks and boxes, eyebrow, title in order`)
        // 8.2.20: the ask box left the rail and opens the main column; it submits the same way the header does.
        check(document.querySelector('#main #ask-first-input') && !document.querySelector('.ds-rail .ds-ask'), `${language}: the ask box is not at the top of the main column`)
        const label = document.querySelector('label[for=ask-first-input]'); check(label, `${language}: the ask box has no label`)
      }
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

for (const [want, width] of [['wide', 768], ['wide', 1024], ['wide', 1440], ['narrow', 320], ['narrow', 390], ['narrow', 767]]) test(`the student ${want} view at ${width}px is the ${want === 'wide' ? 'rail layout' : 'mobile home with the compact header on other screens'}, in two languages and both directions, in a real browser`, { skip: !chrome, timeout: 90000 }, async t => {
  const WIDTH = width
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/rail-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/rail-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-rail-browser-'))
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
  await call('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 900, deviceScaleFactor: 1, mobile: false })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/rail-probe?want=${want}` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
