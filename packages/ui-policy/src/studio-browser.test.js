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
    const { policyModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [policyModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label') || control.getAttribute('aria-labelledby'), `${label}: a control has no name`) }
    const inside = label => { for (const control of document.querySelectorAll('#app main .stack button, #app main .stack input')) { if (!control.offsetParent) continue; const box = control.getBoundingClientRect(); check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: a control leaves the viewport (${control.outerHTML.slice(0, 80)})`); check(box.height >= 43, `${label}: a control is under 44px (${box.height}): ${control.outerHTML.slice(0, 80)}`) } }
    const EN = ['en-US', 'Policy studio', 'Synthetic standalone demonstration', 'Owner: Registrar', 'Start a draft', 'The assistant did not draft a proposal', 'a standing', 'allow 20 credits for seniors in good standing', 'raise the credit overload limit to 20', 'Proposed by the assistant', 'Take this proposal as my draft', 'Simulation cited', 'Requests above 20 credits would be held for advisor review instead of requests above 18 credits.']
    const ES = ['es-US', 'Estudio de políticas', 'Demostración independiente con datos sintéticos', 'Responsable: Registro académico', 'Iniciar un borrador', 'El asistente no redactó una propuesta', 'un año de estudios', 'permitir 20 créditos a estudiantes de último año', 'subir el límite de sobrecarga de créditos a 20', 'Propuesto por el asistente', 'Tomar esta propuesta como mi borrador', 'Simulación citada', 'Las solicitudes por encima de 20 créditos quedarían retenidas para revisión de un asesor, en lugar de las que superan 18 créditos.']
    const cases = [['ltr', ...EN], ['ltr', ...ES], ['rtl', ...ES], ['rtl', ...EN]]
    const tap = selector => document.querySelector(selector).click()
    for (const [dir, language, title, banner, owner, start, refusedHead, cue, refusedWords, okWords, badge, take, cited, effect] of cases) {
      const label = `${language}/${dir}/2/${W}`
      document.documentElement.dir = dir
      store.reset()
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('studio')
      document.querySelector('[data-action="policy-details"][aria-expanded="false"]')?.click()
      await until(() => document.querySelector('#app h1')?.textContent.includes(title), `${label}: the screen did not draw`)
      check(document.documentElement.dir === dir, `${label}: direction not applied`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      check(document.querySelector('[data-source=synthetic]')?.textContent.includes(banner), `${label}: the synthetic banner is missing`)
      check(document.body.textContent.includes(owner), `${label}: owner is missing`)
      check(document.body.textContent.includes(start), `${label}: the start-a-draft control is missing`)
      check(document.querySelectorAll('[data-preview]').length === 3, `${label}: the past-case preview is missing`)
      check(!/\[object|undefined|NaN/.test(document.querySelector('#app main').textContent), `${label}: a value leaked into the text`)
      fits(label); named(label); inside(label)
      const ask = words => { document.querySelector('[data-form=propose-draft] input').value = words; document.querySelector('[data-form=propose-draft]').requestSubmit() }
      // A condition the policies cannot hold is refused with its reason, and nothing is drafted.
      ask(refusedWords)
      await until(() => document.querySelector('[data-assistant=refused]'), `${label}: no refusal`)
      const refused = document.querySelector('[data-assistant=refused]').textContent
      check(refused.includes(refusedHead) && refused.includes(cue), `${label}: the refusal does not say why (${refused})`)
      check(store.getState().drafts.length === 0, `${label}: a refused request drafted something`)
      fits(label + '/refused'); named(label + '/refused'); inside(label + '/refused')
      // A supported request is a proposal that waits for the author: no simulate, send or publish control until it is taken.
      ask(okWords)
      await until(() => document.querySelector('[data-origin=assistant]'), `${label}: no proposal`)
      check(document.querySelector('[data-origin=assistant]').textContent.includes(badge), `${label}: the proposal is not labelled`)
      check(document.querySelector('[data-effect]').textContent.includes(effect), `${label}: the plain-language effect is missing (${document.querySelector('[data-effect]').textContent})`)
      check(document.querySelector('[data-effect]').dataset.effectRecorded === 'no', `${label}: the effect is not marked as a preview`)
      check(document.body.textContent.includes(take), `${label}: the take control is missing`)
      check(!document.querySelector('[data-action=publish-draft], [data-action=submit-draft], [data-action=simulate-draft]'), `${label}: the proposal can be simulated, sent or published by the assistant`)
      check(store.getState().drafts[0].status === 'proposed' && store.getState().policies.find((entry) => entry.id === 'pol-overload').value === 18, `${label}: the proposal moved on or changed a policy`)
      fits(label + '/proposal'); named(label + '/proposal'); inside(label + '/proposal')
      // The author takes it, simulates it and sends it: the effect then cites the recorded simulation.
      tap('[data-action=adopt-proposal]')
      await until(() => document.querySelector('[data-action=simulate-draft]'), `${label}: taking the proposal did not open the draft`)
      tap('[data-action=simulate-draft]')
      await until(() => document.querySelector('[data-effect][data-effect-recorded=yes]'), `${label}: the simulation was not recorded`)
      check(document.querySelector('[data-effect]').textContent.includes(cited), `${label}: the effect does not cite the simulation`)
      fits(label + '/simulated'); named(label + '/simulated'); inside(label + '/simulated')
      tap('[data-action=submit-draft]')
      await until(() => store.getState().drafts[0].status === 'in-review', `${label}: the draft was not sent to the review queue`)
      check(!document.querySelector('[data-action=publish-draft]'), `${label}: a control publishes an unapproved draft`)
      fits(label + '/review'); named(label + '/review'); inside(label + '/review')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the policy studio overview fits at 200% text in English and Spanish, left to right and right to left, at desktop and 320px, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'studio-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/studio-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/studio-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'policy-studio-browser-'))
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
  for (const width of [1024, 320]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/studio-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('innerWidth === ' + width + ' ? document.querySelector("#result")?.textContent : null'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, `${width}px: ${result.error}`)
    assert.equal(result.ok, true)
  }
})
