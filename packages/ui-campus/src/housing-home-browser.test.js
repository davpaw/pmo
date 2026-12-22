import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// 8.14.40/8.14.33: existing target plus the shared card Home; fixture data only.
const probe = async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { housingCoordinatorModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const connected = new URL(location.href).searchParams.get('mode') === 'connected'
    const evidence = new URL(location.href).searchParams.get('evidence') || 'populated'
    const writes = []
    const platform = connected ? { url: location.origin, development: true, fetchImpl: async (url, options) => {
      if (options.method !== 'GET') writes.push(options.method)
      const path = new URL(url).pathname
      if (path.endsWith('/auth/session')) return { status: 200, json: async () => ({ actor: { id: 'fixture-housing-office', roles: ['housing-coordinator'] } }) }
      if (evidence === 'unavailable') return { status: 503, json: async () => ({ error: { code: 'UNAVAILABLE' } }) }
      if (evidence === 'denied' && path.endsWith('/roommate-matches')) return { status: 403, json: async () => ({ error: { code: 'DENIED' } }) }
      const empty = evidence === 'empty'
      const request = { id: 'SECRET-review', revision: 'r1', status: 'awaiting_approval', workUnitIds: ['highered.housing.visitor-registration'], intent: { goal: 'SECRET-person' } }
      return { status: 200, json: async () => path.endsWith('/inbox') ? { queue: empty ? [] : [request], recent: [request] } : { data: path.endsWith('/roommate-matches') ? { found: true, pairCount: empty ? 0 : 7, unmatched: empty ? 0 : 3, pairs: [['SECRET-student', 'SECRET-peer']] } : { open: empty ? 0 : 24, generalOpen: empty ? 0 : 20, byBuilding: [{ name: 'SECRET-building' }] } } }
    } } : undefined
    const store = createHost({ modules: [housingCoordinatorModule], platform })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    window.housingFixtureStore = store
    const problems = []; let screens = 0
    const inspect = label => {
      if (document.documentElement.scrollWidth > innerWidth + 1) problems.push(`${label}: overflow ${document.documentElement.scrollWidth}/${innerWidth}`)
      for (const control of document.querySelectorAll('#app button, #app input:not([type=hidden]), #app select, #app textarea')) {
        if (!control.labels?.length && !control.textContent.trim() && !control.getAttribute('aria-label') && !control.title) problems.push(`${label}: unnamed ${control.tagName}`)
      }
    }
    for (const language of ['en-US', 'es-US']) for (const dir of ['ltr', 'rtl']) for (const textSize of [1, 2]) for (const theme of ['daylight', 'midnight', 'access']) {
      store.setPreferences({ language, locale: language, dir, textSize }); store.setTheme(theme)
      store.navigate('housing-home'); if (connected) await store.load(); await frame()
      const label = `${innerWidth}/${connected ? 'connected' : 'demo'}/${language}/${dir}/${textSize}/${theme}`
      inspect(label + '/Home')
      if (getComputedStyle(document.querySelector('#app')).direction !== dir) problems.push(`${label}: direction was not applied`)
      if (store.getState().preferences.textSize !== textSize) problems.push(`${label}: text-size preference was not applied`)
      if (document.querySelectorAll('#app h1').length !== 1) problems.push(`${label}: Home needs one h1`)
      const narrow = innerWidth < 768
      const heading = document.querySelector('#app h1'), ask = document.querySelector(narrow ? '#app .mobile-home form[data-form="ask"]' : '#app main .ask-first')
      const cards = [...document.querySelectorAll('#app .mobile-card')]
      if (!heading || !ask || !(ask.compareDocumentPosition(narrow ? cards[0] : heading) & Node.DOCUMENT_POSITION_FOLLOWING)) problems.push(`${label}: AI must precede Home/cards`)
      if (heading?.textContent !== (narrow ? 'Housing coordinator' : language === 'es-US' ? 'Inicio' : 'Home')) problems.push(`${label}: Home language/header`)
      if (cards.length !== (narrow ? evidence === 'denied' ? 2 : 3 : 0)) problems.push(`${label}: card count`)
      if (document.querySelector('#app').textContent.includes('SECRET')) problems.push(`${label}: a private record reached Home`)
      if (narrow) {
        const text = cards.map(card => card.textContent).join(' ')
        if (!text.includes(language === 'es-US' ? 'Disponibilidad de alojamiento' : 'Housing availability')) problems.push(`${label}: card language`)
        if (evidence === 'unavailable' && !text.includes(language === 'es-US' ? 'La información actual no está disponible' : 'Current information is unavailable')) problems.push(`${label}: unavailable message`)
        if (evidence === 'empty' && !text.includes(language === 'es-US' ? 'No hay solicitudes asignadas pendientes' : 'No assigned requests are waiting')) problems.push(`${label}: empty message`)
        if (connected && /Demonstration data|Datos de demostración/.test(text)) problems.push(`${label}: connected fixture fallback`)
        if (!connected && !text.includes(language === 'es-US' ? 'Datos de demostración:' : 'Demonstration data:')) problems.push(`${label}: missing demo provenance`)
        if (evidence === 'denied' && document.querySelector('[data-card-id="roommates"]')) problems.push(`${label}: denied card exposed`)
        if (connected && ['populated', 'denied'].includes(evidence)) {
          if (!text.includes(language === 'es-US' ? '24 camas libres · 20 de disponibilidad general' : '24 open beds · 20 in general availability')) problems.push(`${label}: server availability`)
          if (!text.includes(language === 'es-US' ? '1 solicitud pendiente de esta oficina' : '1 request awaiting this office')) problems.push(`${label}: assigned count included recent records`)
          if (evidence === 'populated' && !text.includes(language === 'es-US' ? '7 parejas propuestas · 3 sin pareja' : '7 proposed pairs · 3 unmatched')) problems.push(`${label}: server roommate totals`)
        }
        if (evidence === 'empty' && (!text.includes(language === 'es-US' ? '0 camas libres · 0 de disponibilidad general' : '0 open beds · 0 in general availability') || !text.includes(language === 'es-US' ? '0 parejas propuestas · 0 sin pareja' : '0 proposed pairs · 0 unmatched'))) problems.push(`${label}: genuine zero counts`)
        if (evidence === 'unavailable' && !cards.every(card => card.textContent.includes(language === 'es-US' ? 'La información actual no está disponible' : 'Current information is unavailable'))) problems.push(`${label}: unavailable evidence became a count`)

      }
      if (document.documentElement.dataset.theme !== theme) problems.push(`${label}: theme was not applied`)
      if (document.querySelector('#app [data-form="housing-rule"], #app [data-form="campus-decision"]')) problems.push(`${label}: Home exposed target controls`)
      store.navigate('housing'); if (connected) await store.load(); await frame()
      inspect(label + '/Housing')
      const reviewExpected = connected && ['populated', 'denied'].includes(evidence)
      if (!connected && !document.querySelector('[data-form="housing-rule"]')) problems.push(`${label}: Housing rule missing`)
      if (Boolean(document.querySelector('[data-form="campus-decision"]')) !== reviewExpected) problems.push(`${label}: assigned review controls`)
      if (!connected && !document.querySelector('[data-form="roommate-rule"]')) problems.push(`${label}: roommate form missing`)
      screens += 2
    }
    store.setPreferences({ language: 'en-US', locale: 'en-US', dir: 'ltr', textSize: 1 }); store.setTheme('daylight'); store.navigate('housing-home'); if (connected) await store.load(); await frame()
    result({ problems: problems.slice(0, 20), screens, width: innerWidth, connected, evidence, writes })
  } catch (error) { result({ error: error.stack }) }
}

test('Housing card Home preserves navigation, read states and preferences in real Chrome', { skip: !chrome, timeout: 180000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'housing-home-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/housing-home-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/housing-home-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'housing-home-browser-'))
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
  const cases = [320, 390, 767, 1024, 1440].flatMap(width => ['demo', 'connected'].map(mode => ({ width, mode, evidence: 'populated' })))
  cases.push(...[320, 390, 767].flatMap(width => ['empty', 'unavailable', 'denied'].map(evidence => ({ width, mode: 'connected', evidence }))))
  for (const { width, mode, evidence } of cases) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 768 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/housing-home-probe?mode=${mode}&evidence=${evidence}` })
    const found = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(found.error, undefined, found.error)
    assert.deepEqual(found.problems, [], JSON.stringify({ width, mode, evidence }))
    assert.deepEqual(found.writes, [])
    assert.equal(found.width, width)
    assert.equal(found.connected, mode === 'connected')
    assert.equal(found.evidence, evidence)
    screens += found.screens
    // Use native Enter for the entry and the existing visible Home navigation.
    const entry = width < 768 ? '#app .mobile-card button[data-action="navigate"][data-route="housing"]' : '#app .card button[data-route="housing"]'
    assert.equal(await evaluate(`(() => { const b = document.querySelector('${entry}'); b?.focus(); return b && document.activeElement === b })()`), true)
    await enter()
    const target = mode === 'demo' ? '[data-form="housing-rule"]' : ['populated', 'denied'].includes(evidence) ? '[data-form="campus-decision"]' : 'h1'
    await until(() => evaluate(`housingFixtureStore.getState().route === 'housing' && Boolean(document.querySelector('${target}'))`)).catch(async () => { throw Error(`${width}/${mode}/${evidence}: keyboard entry failed: ${await evaluate('JSON.stringify({route:housingFixtureStore.getState().route,active:document.activeElement?.outerHTML})')}`) })
    assert.equal(await evaluate(`(() => { const b = [...document.querySelectorAll('#app button[data-route="housing-home"]')].find(el => el.offsetParent !== null); b?.focus(); return b && document.activeElement === b })()`), true)
    await enter()
    await until(() => evaluate(`housingFixtureStore.getState().route === 'housing-home' && Boolean(document.querySelector('h1'))`))
  }
  assert.equal(screens, 912)
})
