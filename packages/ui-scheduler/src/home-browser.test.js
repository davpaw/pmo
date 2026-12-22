import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// 8.25.14: real host fixtures, never a live credential or operation.
const probe = async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { schedulerModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const connected = new URL(location.href).searchParams.get('mode') === 'connected'
    const writes = []
    const platform = connected ? { url: location.origin, development: true, fetchImpl: async (url, options) => {
      if (options.method !== 'GET') writes.push(options.method)
      const u = new URL(url), path = u.pathname
      const data = u.searchParams.get('view') === 'gate' ? { found: true, gate: { maxHardViolations: 0, maxUnassignedPct: 2 }, policyVersions: [{ id: 'fixture-gate', version: 1 }] } : u.searchParams.get('view') === 'rooms' ? { rooms: [{ id: 'fixture-room', building: 'SECRET-building', capacity: 40 }] } : { basis: 'observed', term: 'SECRET-term', sections: 723, unassigned: 8, hardViolations: 0, unassignedPct: 1.1, seatsShort: 0, seatUtilisationPct: 60, unassignedSections: [] }
      return { status: 200, json: async () => path.endsWith('/auth/session') ? { actor: { id: 'fixture-scheduler', roles: ['scheduler'] } } : path.endsWith('/inbox') ? { queue: [], recent: [] } : path.endsWith('/proposals') ? { proposals: [] } : { data } }
    } } : undefined
    const store = createHost({ modules: [schedulerModule], platform })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    window.schedulerFixtureStore = store
    const problems = []; let screens = 0
    const inspect = label => {
      if (document.documentElement.scrollWidth > innerWidth + 1) problems.push(`${label}: overflow ${document.documentElement.scrollWidth}/${innerWidth}`)
      if (document.querySelectorAll('#app h1').length !== 1) problems.push(`${label}: needs one h1`)
      for (const control of document.querySelectorAll('#app button, #app input:not([type=hidden]), #app select, #app textarea')) {
        if (!control.labels?.length && !control.textContent.trim() && !control.getAttribute('aria-label') && !control.title) problems.push(`${label}: unnamed ${control.tagName}`)
      }
    }
    for (const language of ['en-US', 'es-US']) for (const dir of ['ltr', 'rtl']) for (const textSize of [1, 2]) for (const theme of ['daylight', 'midnight', 'access']) {
      store.setPreferences({ language, locale: language, dir, textSize }); store.setTheme(theme)
      store.navigate('scheduler-home'); if (connected) await store.load(); await frame()
      const label = `${innerWidth}/${connected ? 'connected' : 'demo'}/${language}/${dir}/${textSize}/${theme}`
      inspect(label + '/Home')
      const heading = document.querySelector('#scheduler-home-title'), ask = document.querySelector('#app main .ask-first')
      if (!heading || !ask || !(ask.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING)) problems.push(`${label}: AI must precede Home`)
      if (heading?.textContent !== (language === 'es-US' ? 'Inicio' : 'Home')) problems.push(`${label}: Home language`)
      if (document.documentElement.dataset.theme !== theme || document.documentElement.dir !== dir || store.getState().preferences.textSize !== textSize) problems.push(`${label}: preferences were not applied`)
      if (document.querySelector('#app [data-form="what-if"], #app [data-form="scheduler-simulate"]')) problems.push(`${label}: Home exposed target controls`)
      if (document.querySelector('#app').textContent.includes('SECRET')) problems.push(`${label}: Home exposed a record canary`)
      if (document.querySelector('#app .mobile-home')) problems.push(`${label}: cards declared before 8.25.12`)
      screens++
      for (const route of ['scenario', 'inbox', 'scenario-gate']) {
        store.navigate(route); if (connected) await store.load(); await frame()
        inspect(`${label}/${route}`)
        if (route === 'scenario' && !document.querySelector(connected ? '[data-form="scheduler-simulate"]' : '[data-form="what-if"]')) problems.push(`${label}: Scenario controls missing`)
        screens++
      }
    }
    store.setPreferences({ language: 'en-US', locale: 'en-US', dir: 'ltr', textSize: 1 }); store.setTheme('daylight'); store.navigate('scheduler-home'); if (connected) await store.load(); await frame()
    result({ problems: problems.slice(0, 20), screens, width: innerWidth, connected, writes })
  } catch (error) { result({ error: error.stack }) }
}

test('Scheduler Home preserves phone and desktop navigation across saved preferences in real Chrome', { skip: !chrome, timeout: 180000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'scheduler-home-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/scheduler-home-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/scheduler-home-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'scheduler-home-browser-'))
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
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value
  await call('Page.enable')
  await call('Page.bringToFront')
  await call('Emulation.setFocusEmulationEnabled', { enabled: true })
  const enter = async () => {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  }
  let screens = 0
  for (const width of [320, 390, 767, 1024, 1440]) for (const mode of ['demo', 'connected']) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 768 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/scheduler-home-probe?mode=${mode}` })
    const found = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(found.error, undefined, found.error)
    assert.deepEqual(found.problems, [], JSON.stringify({ width, mode }))
    assert.deepEqual(found.writes, [])
    assert.equal(found.width, width)
    assert.equal(found.connected, mode === 'connected')
    screens += found.screens
    // Use native Enter for the entry and the existing visible Home navigation.
    assert.equal(await evaluate(`(() => { const b = document.querySelector('#app .card button[data-route="scenario"]'); b?.focus(); return b && document.activeElement === b })()`), true)
    await enter()
    await until(() => evaluate(`schedulerFixtureStore.getState().route === 'scenario' && Boolean(document.querySelector('${mode === 'demo' ? '[data-form="what-if"]' : '[data-form="scheduler-simulate"]'}'))`)).catch(async () => { throw Error(`${width}/${mode}: keyboard entry failed: ${await evaluate('JSON.stringify({route:schedulerFixtureStore.getState().route,active:document.activeElement?.outerHTML})')}`) })
    assert.equal(await evaluate(`(() => { const b = [...document.querySelectorAll('#app button[data-route="scheduler-home"]')].find(el => el.offsetParent !== null); b?.focus(); return b && document.activeElement === b })()`), true)
    await enter()
    await until(() => evaluate(`schedulerFixtureStore.getState().route === 'scheduler-home' && Boolean(document.querySelector('#scheduler-home-title'))`))
  }
  assert.equal(screens, 960)
})
