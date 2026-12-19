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
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { registrarSchedulerModule, schedulerModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [schedulerModule, registrarSchedulerModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    store.setRole('registrar'); check(store.setScenarioGate({ maxUnassignedPct: 10 }).ok, 'the gate was not widened'); store.setRole('scheduler')
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const cell = (metric, which) => document.querySelector(`[data-metric=${metric}] [data-${which}]`)?.textContent.trim()
    let run = 0
    for (const [language, dir, title, base, diffWord, sentence] of [['en-US', 'ltr', 'Scenario', 'Current schedule', 'No change', 'What if Benedum loses two rooms and demand is 5% higher?'], ['es-US', 'ltr', 'Escenario', 'Horario actual', 'Sin cambios', '¿Qué pasa si Benedum pierde dos aulas y la demanda es 5% mayor?'], ['es-US', 'rtl', 'Escenario', 'Horario actual', 'Sin cambios', '¿Qué pasa si Benedum pierde dos aulas y la demanda es 5% mayor?'], ['en-US', 'rtl', 'Scenario', 'Current schedule', 'No change', 'What if Benedum loses two rooms and demand is 5% higher?']]) {
      const label = `${language}/${dir}/2`
      store.setWhatIf({ demandPct: 100, roomOutages: [] })
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('inbox'); store.navigate('scenario')
      await until(() => document.querySelector('[data-scenario-screen]') && document.querySelector('h1')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(!document.querySelector('[data-compare]') && !document.querySelector('[data-measure-defs]'), `${label}: nothing changed, so no comparison should be drawn`)
      check(document.querySelector('[data-box=scenario]') && document.querySelector('[data-box=rules]') && document.querySelector('[data-box=send]'), `${label}: the scenario boxes are missing`)
      store.ask('About this page')
      await until(() => /not available right now|no está disponible ahora/.test(document.querySelector('main')?.textContent ?? ''), `${label}: About this page did not say the explanation is unavailable`)
      fits(label); named(label)
      // A sentence fills a draft; nothing is applied.
      document.querySelector('#what-sentence').value = sentence
      document.querySelector('[data-form=what-if-sentence]').requestSubmit()
      await until(() => document.querySelector('[data-draft-note]'), `${label}: the sentence made no draft`)
      check(store.getState().whatIf.demandPct === 100 && store.getState().whatIf.roomOutages.length === 0, `${label}: the sentence changed the assumptions before Update`)
      check(document.querySelector('#what-demand').value === '105' && document.querySelectorAll('[data-room-option]:checked').length === 2, `${label}: the draft did not fill demand and two rooms`)
      fits(label + '/draft'); named(label + '/draft')
      // The room list filters by building, keeps ticked rooms and takes several.
      const search = document.querySelector('#room-search')
      search.value = 'sennott'; search.dispatchEvent(new Event('change', { bubbles: true }))
      await until(() => document.querySelector('[data-room^=SENSQ]') && !document.querySelector('[data-room=CL-100]'), `${label}: the search did not filter the rooms`)
      check(document.querySelectorAll('[data-room-option]:checked').length === 2 && document.querySelector('[data-room=BENEDUM-100] input').checked, `${label}: ticked rooms were lost by the search`)
      check(document.querySelector('[data-room^=SENSQ]').textContent.match(/\d/), `${label}: a room has no capacity shown`)
      document.querySelector('[data-room^=SENSQ] input').click()
      fits(label + '/search'); named(label + '/search')
      document.querySelector('[data-form=what-if]').requestSubmit()
      await until(() => store.getState().whatIf.roomOutages.length === 3 && store.getState().whatIf.demandPct === 105, `${label}: Update did not apply the draft and the three rooms`)
      await until(() => !cell('unassigned', 'diff').includes(diffWord), `${label}: the difference did not change`)
      const table = document.querySelector('[data-compare]')
      check(table && table.querySelectorAll('tbody tr').length === 5 && table.textContent.includes(base), `${label}: the comparison is missing or not in the person's language`)
      check(document.querySelector('[data-affected=unassigned] li'), `${label}: affected sections are not listed`)
      fits(label + '/updated'); named(label + '/updated')
      // Sending needs a confirmation, and only the first run sends.
      document.querySelector('[data-action=request-approval]').click()
      await until(() => document.querySelector('[data-send-confirm]'), `${label}: no send confirmation`)
      check(store.getState().scenarios.length === (run === 0 ? 0 : 1), `${label}: the scenario was sent before it was confirmed`)
      fits(label + '/confirm'); named(label + '/confirm')
      if (run === 0) {
        document.querySelector('[data-action=confirm-send]').click()
        await until(() => store.getState().scenarios.length === 1 && !document.querySelector('[data-send-confirm]'), `${label}: confirming did not send`)
      } else {
        document.querySelector('[data-action=cancel-send]').click()
        await until(() => !document.querySelector('[data-send-confirm]'), `${label}: cancel did not close the confirmation`)
        check(store.getState().scenarios.length === 1, `${label}: cancel sent a scenario`)
      }
      run += 1
      fits(label + '/done'); named(label + '/done')
      store.navigate('inbox')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the scheduler Scenario screen fits at 200% text in English and Spanish, left to right and right to left, with its comparison, room picker, sentence draft and send confirmation, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/scenario-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/scenario-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'scheduler-scenario-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/scenario-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
