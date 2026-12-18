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
  const until = async fn => { for (let n = 0; n < 300; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 10)) } throw Error('Request did not settle') }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { studentModule } = await import('/src/index.js')
    const { createHost, defineModule, html } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const mode = new URL(location.href).searchParams.get('mode')
    const other = defineModule({ id: 'header-other', role: { id: 'other', label: 'Other', person: 'Synthetic operator', title: 'Fixture', landing: 'home' }, routes: [{ id: 'home', label: 'Home' }], views: { home: () => html`<h1>Other role</h1>` } })
    let phase = 'first'
    const calls = []
    const module = mode === 'readonly' ? { ...studentModule, platform: { ...studentModule.platform, readOnly: true } } : studentModule
    const store = createHost({ modules: mode === 'demo' ? [module, other] : [module], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' }, ...(mode === 'demo' ? {} : { platform: {
      url: 'http://localhost:9876', development: true,
      fetchImpl: async (url, options) => {
        calls.push({ url, body: options.body })
        const session = url.endsWith('/auth/session')
        return { status: session && phase === 'expired' ? 401 : 200, json: async () => session ? { actor: { id: phase === 'second' ? 'synthetic-student-b' : 'synthetic-student-a', roles: ['student'] } } : url.endsWith('/ai/route') ? { clarify: 'Choose an existing service' } : { data: { found: false } } }
      },
    } }) })
    window.headerFixtureStore = store
    await store.ready
    const root = document.querySelector('#app')
    mountHost({ root, store })
    // 8.27.28: narrow Home is the mobile shell (mobile-home-browser.test.js); this test is about the compact header every other screen keeps.
    store.navigate('schedule'); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const input = () => document.querySelector('#intent-input')
    const menu = () => document.querySelector('#header-menu')
    check(innerWidth === 320, 'Fixture did not use the mobile viewport')
    check(document.querySelector('.compact-topbar').children.length === 3, 'Header has more than three groups')
    check(document.querySelectorAll('#intent-input').length === 1, 'Request field is duplicated')
    check(!document.querySelector('.layout > .rail'), 'Navigation remains outside the menu')
    check(document.querySelector('#theme-select').getClientRects().length === 0, 'Closed menu exposes preferences')
    check(!document.querySelector('#app > .mobile-status'), 'Install controls remain outside the menu')
    if (mode === 'readonly') {
      check(input().disabled, 'Read-only request field is enabled')
      const before = calls.length
      check((await store.ask('Do not send this')).code === 'READ_ONLY', 'Read-only guard changed')
      check(calls.length === before, 'Read-only input sent a request')
      result({ ok: true, mode }); return
    }
    input().value = 'A draft to preserve'
    input().setSelectionRange(3, 8)
    menu().querySelector('summary').click()
    const choose = (id, value) => { const field = document.getElementById(id); field.value = value; field.focus(); field.dispatchEvent(new Event('change', { bubbles: true })) }
    choose('theme-select', 'midnight')
    check(menu().open && document.activeElement.id === 'theme-select', 'Theme change lost menu focus')
    check(input().value === 'A draft to preserve' && input().selectionStart === 3 && input().selectionEnd === 8, 'Theme change lost request text or caret')
    choose('language-select', 'es-US')
    check(menu().open && document.documentElement.lang === 'es-US', 'Language change closed the menu')
    check(document.querySelector('#header-menu-toggle').getAttribute('aria-label') === 'Menú', 'Menu label was not translated')
    choose('text-size-select', '2')
    store.setPreferences({ dir: 'rtl' })
    const long = menu().querySelector('[data-route]')
    long.textContent = 'A much longer navigation label that must wrap within the menu'
    await frame()
    const bounds = menu().querySelector('.header-menu-panel').getBoundingClientRect()
    check(bounds.left >= -1 && bounds.right <= innerWidth + 1, 'RTL or enlarged menu exceeds viewport')
    check(document.documentElement.scrollWidth <= innerWidth + 1, 'Header creates horizontal overflow')
    check(menu().querySelector('.header-menu-panel').scrollWidth <= bounds.width + 1, 'Long menu text overflows')
    const motion = document.querySelector('#motion-select'); motion.checked = true; motion.dispatchEvent(new Event('change', { bubbles: true }))
    check(store.getState().preferences.reducedMotion && menu().open, 'Motion choice did not persist in open menu')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    check(!menu().open && document.activeElement.id === 'header-menu-toggle', 'Escape did not return focus')
    menu().querySelector('summary').click()
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    check(!menu().open && document.activeElement.id === 'header-menu-toggle', 'Outside dismissal did not return focus')
    store.setPreferences({ language: 'en-US', textSize: 1, dir: 'ltr' })
    if (mode === 'demo') {
      menu().querySelector('summary').click()
      menu().querySelector('[data-route="schedule"]').click()
      check(store.getState().route === 'schedule' && !menu().open && document.activeElement.id === 'main', 'Navigation did not close menu and focus content')
      input().value = 'What should I do next?'
      input().closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      check(store.getState().answer && input().value === '', 'Header did not use the existing assistant')
      store.setRole('other')
      check(document.querySelector('.compact-topbar #header-menu'), 'A module that names no layout did not get the default compact header (8.52.8)')
      store.setRole('student')
    } else {
      input().value = 'An authorized request'
      input().closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await until(() => !store.getState().busy && calls.some(call => call.url.endsWith('/ai/route')))
      const routed = calls.find(call => call.url.endsWith('/ai/route'))
      check(JSON.parse(routed.body).text === 'An authorized request', 'Header changed the authorized route payload')
      store.setConnection(false)
      check(input().disabled, 'Offline request field is enabled')
      const before = calls.length; await store.ask('Do not send offline'); check(calls.length === before, 'Offline input reached a service')
      store.setConnection(true); await store.refresh()
      input().value = 'PRIVATE draft from the previous actor'
      phase = 'expired'; await store.refresh()
      check(input().disabled && input().value.includes('PRIVATE'), 'Expired session lost its safe draft or enabled the field')
      phase = 'second'; await store.refresh()
      check(input().value === '' && !input().disabled, 'Identity change retained a private draft')
      check(!root.textContent.includes('Alex Rivera'), 'Connected menu contains a demo identity')
    }
    result({ ok: true, mode })
  } catch (error) { result({ error: error.stack }) }
}

test('student menu preserves drafts, focus and preferences and gates connected requests at 320px', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/header-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/header-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-header-browser-'))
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
  await call('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true })
  for (const mode of ['demo', 'api', 'readonly']) {
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/header-probe?mode=${mode}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.ok, true)
    if (mode === 'demo') {
      // 8.27.28: the probe may end on Home, which is the mobile shell on narrow screens; the compact header is on the other screens.
      await evaluate('window.headerFixtureStore.navigate("schedule"); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
      await evaluate('document.querySelector("#header-menu-toggle").focus()')
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r' })
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' })
      assert.equal(await evaluate('document.querySelector("#header-menu").open'), true)
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab' })
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab' })
      assert.equal(await evaluate('document.querySelector("#header-menu-panel").contains(document.activeElement)'), true)
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
      assert.equal(await evaluate('document.activeElement.id'), 'header-menu-toggle')
    }
  }
})
