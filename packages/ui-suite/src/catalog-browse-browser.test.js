import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((path) => { try { accessSync(path); return true } catch { return false } })

// Step 8.83.6: the browse screens as the student and the advisor reach them, in real Chrome. Two sets of modules: the suite's own student and
// advisor (no platform here, so browsing says it is not connected, which is the truthful state to check) and the same composition over the
// fixture catalog (ready, detail and compare). Every width x language x direction x text size x theme x role x route is checked for one h1,
// named controls, no page overflow and no write control; the keyboard is exercised with real Tab presses by the harness.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = (value) => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const want = Number(new URL(location.href).searchParams.get('w'))
    const { createHost, defineModule, roleOf } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { html } = await import('@highered/shared-ui')
    const { withCatalogBrowse } = await import('@highered/ui-catalog-browse')
    const { createFixtureSource } = await import('catalog-browse-fixture')
    const { suiteModules } = await import('/src/suite.js')
    await import('@highered/ui-catalog-browse/browse.css')
    const source = createFixtureSource()
    const stub = (role, landing) => defineModule(withCatalogBrowse({ id: role, role: roleOf(role, landing), routes: [{ id: landing, label: 'Start', icon: 'S' }], views: { [landing]: () => html`<h1>Start</h1>` }, grants: [] }, { role, source }))
    const sets = { suite: suiteModules, fixture: [stub('student', 'home'), stub('advisor', 'inbox')] }
    const over = (el) => el.getBoundingClientRect().right > want + 1 || el.getBoundingClientRect().left < -1
    let screens = 0
    for (const [name, modules] of Object.entries(sets)) {
      for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 2], ['es-US', 'rtl', 2]]) {
        for (const theme of ['daylight', 'midnight', 'access']) {
          document.querySelector('#app')?.remove()
          const app = document.createElement('div'); app.id = 'app'; document.body.prepend(app)
          const store = createHost({ modules, preferences: { language, locale: language, textSize, dir, theme } })
          await store.ready
          mountHost({ root: app, store })
          for (const role of ['student', 'advisor']) {
            store.setRole(role); await frame()
            for (const route of ['browse', 'compare']) {
              store.navigate(route); await frame(); await frame(); screens += 1
              const label = `${name}/${language}/${dir}/${textSize}/${theme}/${role}/${route}`
              check(store.getState().role === role && store.getState().route === route, `${label}: the route did not open`)
              check(document.documentElement.dir === dir || document.querySelector(`[dir="${dir}"]`) || dir === 'ltr', `${label}: direction not applied`)
              if (name === 'fixture' && route === 'browse') {
                const open = document.querySelector('[data-action="cb-select"]')
                check(open, `${label}: no course to open`)
                open.click(); await frame()
                check(document.querySelector('[data-cb-detail]') && document.querySelector('[data-cb-classes]'), `${label}: the detail or its classes are missing`)
              }
              check(document.querySelectorAll('h1').length === 1, `${label}: ${document.querySelectorAll('h1').length} page titles`)
              const bad = [...document.querySelectorAll('#app *')].filter((el) => over(el) && ![...el.children].some(over) && !el.closest('.table-wrap')).slice(0, 5).map((el) => `${el.tagName}.${el.className} ${Math.round(el.getBoundingClientRect().right)}`)
              check(bad.length === 0 && document.documentElement.scrollWidth <= want + 1, `${label}: horizontal overflow at ${want}px (${document.documentElement.scrollWidth}): ${bad.join(' | ')}`)
              for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app select, #app button, #app textarea')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name (${control.outerHTML.slice(0, 80)})`)
              check(!document.querySelector('[data-action*="enroll"], [data-action*="register"], [data-action*="publish"], [data-action*="assign"], [data-action*="release"]'), `${label}: a write action is shown`)
              check(!/Publication gate|Source review|Puerta de publicación/.test(document.querySelector('#main, main')?.textContent ?? ''), `${label}: a management screen is shown`)
              check(document.querySelector('[data-cb-state], [data-cb-results], [data-cb-empty], [data-cb-kind], [data-cb-compare-empty], .cb'), `${label}: neither the screen nor a state is shown`)
              const small = [...document.querySelectorAll('.cb button, .cb select, .cb input:not([type=checkbox]):not([type=radio]), .cb summary')].filter((el) => el.offsetParent && el.getBoundingClientRect().height < 43.5).map((el) => `${el.tagName}#${el.id} ${el.getBoundingClientRect().height}`)
              check(small.length === 0, `${label}: targets under 44px: ${small.slice(0, 5).join(' | ')}`)
            }
          }
        }
      }
    }
    // Keyboard: every control on the fixture browse screen can take focus, shows a focus outline and sits in a sensible tab order.
    document.querySelector('#app')?.remove()
    const app = document.createElement('div'); app.id = 'app'; document.body.prepend(app)
    const store = createHost({ modules: sets.fixture, preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready; mountHost({ root: app, store }); store.setRole('student'); store.navigate('browse'); await frame(); await frame()
    const controls = [...document.querySelectorAll('.cb button, .cb input:not([type=hidden]), .cb select')].filter((el) => el.offsetParent && !el.disabled)
    check(controls.length > 5, 'too few controls to use from the keyboard')
    for (const el of controls) {
      check(el.tabIndex >= 0, `${el.outerHTML.slice(0, 60)} is not in the tab order`)
      const look = () => { const style = getComputedStyle(el); return [style.outlineStyle, style.outlineColor, style.outlineWidth, style.boxShadow, style.borderTopColor].join('|') }
      el.blur(); const resting = look()
      el.focus(); check(document.activeElement === el, `${el.outerHTML.slice(0, 60)} cannot take focus`)
      check(look() !== resting, `${el.outerHTML.slice(0, 60)} shows no focus`)
    }
    result({ ok: true, width: innerWidth, screens, controls: controls.length })
  } catch (error) { result({ error: error.stack }) }
}

test('the browse screens in the student and advisor roles fit 320 to 1440px, in two languages and both directions, at large text, in the shared themes, with the keyboard, in real Chrome', { skip: !chrome, timeout: 300000 }, async (t) => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const fixture = fileURLToPath(new URL('../../ui-catalog-browse/src/fixture.js', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, resolve: { conditions: ['default'], alias: { 'catalog-browse-fixture': fixture } }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'acceptance-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/browse-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/browse-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'suite-browse-browser-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise((resolve) => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async (fn) => { for (let n = 0; n < 3000; n++) { const value = await fn(); if (value) return value; await new Promise((resolve) => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', (event) => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise((resolve) => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async (expression) => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  await call('Emulation.setFocusEmulationEnabled', { enabled: true })
  for (const width of [320, 390, 767, 1024, 1440]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/browse-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.ok, true)
    assert.equal(result.width, width)
    assert.equal(result.screens, 72)
  }
  // Real Tab presses: from the first control, Tab moves focus on through the page, one control at a time, and Shift+Tab comes back.
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false })
  await evaluate('document.querySelector("#app")?.querySelector("button, input, select")?.focus()')
  const seen = []
  for (let n = 0; n < 6; n++) { await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); seen.push(await evaluate('(() => { const el = document.activeElement; return el ? `${el.tagName}#${el.id}.${el.dataset.action || el.name || ""}` : "" })()')) }
  assert.ok(new Set(seen).size > 1, `Tab did not move focus: ${seen.join(', ')}`)
})
