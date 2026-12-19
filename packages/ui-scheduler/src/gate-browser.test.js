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
    // The scheduler sends one scenario, then the registrar opens the gate screen.
    store.setWhatIf({ demandPct: 100, roomOutage: 'CL-100' })
    check(store.requestApproval().ok, 'the scenario was not sent')
    store.setRole('registrar')
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    for (const [language, dir, title, hardTerm, noRoom] of [['en-US', 'ltr', 'Scenario gate', 'review-only handoff', 'its room is out of service'], ['es-US', 'ltr', 'Condición del escenario', 'traspaso solo de revisión', 'su aula está fuera de servicio'], ['es-US', 'rtl', 'Condición del escenario', 'traspaso solo de revisión', 'su aula está fuera de servicio'], ['en-US', 'rtl', 'Scenario gate', 'review-only handoff', 'its room is out of service']]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('inbox'); store.navigate('scenario-gate')
      await until(() => document.querySelector('[data-gate-screen=registrar]') && document.querySelector('h1')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(!document.querySelector('[data-def]'), `${label}: the definitions are still on the screen`)
      check(document.querySelector('[data-box=gate]') && document.querySelector('[data-box=limit]'), `${label}: the gate boxes are missing`)
      store.ask('About this page')
      await until(() => /not available right now|no está disponible ahora/.test(document.querySelector('main')?.textContent ?? ''), `${label}: About this page did not say the explanation is unavailable`)
      const card = document.querySelector('[data-scenario]')
      check(card && card.querySelector('[data-unassigned]')?.textContent.match(/\d/) && card.querySelector('[data-hard]') && card.querySelector('[data-sent-by]')?.textContent.trim(), `${label}: the sent scenario lacks its facts`)
      check(card.querySelector('details[data-why]').textContent.includes(noRoom), `${label}: the reasons are not in the person's language`)
      check(document.querySelector('[data-gate-assist]'), `${label}: no assistant suggestion`)
      fits(label); named(label)
      // Save is a proposal until the registrar confirms it.
      const before = store.getState().scenarioGate.maxUnassignedPct, next = before === 2 ? 4 : 2
      const input = document.querySelector('#rule-unassigned')
      input.value = String(next)
      document.querySelector('[data-form=scenario-gate]').requestSubmit()
      await until(() => document.querySelector('[data-gate-confirm]'), `${label}: no confirmation`)
      check(store.getState().scenarioGate.maxUnassignedPct === before, `${label}: the limit changed before it was confirmed`)
      fits(label + '/confirm'); named(label + '/confirm')
      document.querySelector('[data-action=gate-cancel]').click()
      await until(() => !document.querySelector('[data-gate-confirm]'), `${label}: cancel did not close the confirmation`)
      check(store.getState().scenarioGate.maxUnassignedPct === before, `${label}: cancel changed the limit`)
      document.querySelector('#rule-unassigned').value = String(next)
      document.querySelector('[data-form=scenario-gate]').requestSubmit()
      await until(() => document.querySelector('[data-action=gate-confirm]'), `${label}: no second confirmation`)
      document.querySelector('[data-action=gate-confirm]').click()
      await until(() => store.getState().scenarioGate.maxUnassignedPct === next && !document.querySelector('[data-gate-confirm]'), `${label}: the limit was not saved on confirmation`)
      check(document.querySelectorAll('[data-gate-history] li').length >= 1, `${label}: the change is not in the history`)
      fits(label + '/saved'); named(label + '/saved')
      store.navigate('inbox')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the registrar Scenario gate screen fits at 200% text in English and Spanish, left to right and right to left, with its confirmation, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/gate-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/gate-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'scheduler-gate-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/gate-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
