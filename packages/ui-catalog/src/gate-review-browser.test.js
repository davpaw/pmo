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
    const { catalogManagerModule, registrarCatalogModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [catalogManagerModule, registrarCatalogModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const inside = label => { for (const box of document.querySelectorAll('#app .card, #app input, #app button')) { const r = box.getBoundingClientRect(); check(r.left >= -1 && r.right <= innerWidth + 1, `${label}: a block leaves the viewport`) } }
    const submit = async (values, intent, confirm) => {
      const form = document.querySelector('[data-form=publication-rules]')
      form.querySelector('#rule-conflicts').value = values[0]; form.querySelector('#rule-drop').value = values[1]
      form.querySelector('[name=confirm]').checked = Boolean(confirm)
      form.querySelector(`button[value=${intent}]`).click()
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    for (const [language, dir, title, define, ceiling, proposal, held, whole] of [
      ['en-US', 'ltr', 'Publication gate', 'A source conflict is a course fact', '9 is more than the platform allows. The most is 5 open source conflicts.', 'Assistant proposal (draft)', '1 draft is held back at the present limits', 'Enter a whole number of zero or more.'],
      ['es-US', 'ltr', 'Puerta de publicación', 'Un conflicto de fuentes es un dato', '9 es más de lo que permite la plataforma. Lo máximo es 5 conflictos de fuentes abiertos.', 'Propuesta del asistente (borrador)', '1 borrador está retenido con los límites actuales', 'Escriba un número entero de cero o más.'],
      ['es-US', 'rtl', 'Puerta de publicación', 'Un conflicto de fuentes es un dato', '9 es más de lo que permite la plataforma. Lo máximo es 5 conflictos de fuentes abiertos.', 'Propuesta del asistente (borrador)', '1 borrador está retenido con los límites actuales', 'Escriba un número entero de cero o más.'],
      ['en-US', 'rtl', 'Publication gate', 'A source conflict is a course fact', '9 is more than the platform allows. The most is 5 open source conflicts.', 'Assistant proposal (draft)', '1 draft is held back at the present limits', 'Enter a whole number of zero or more.'],
    ]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setRole('registrar')
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('inbox'); store.navigate('publication-gate')
      await until(() => document.querySelector('[data-form=publication-rules]') && document.querySelector('#gate-h')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      const text = () => document.querySelector('#main').innerText.replace(/\s+/g, ' ')
      check(text().includes(define), `${label}: a source conflict is not defined`)
      check(text().includes(held), `${label}: the held-back count is missing`)
      check(text().toLowerCase().includes(proposal.toLowerCase()), `${label}: the assistant proposal is not labelled a draft`)
      check(document.querySelector('[data-gate-history]') && document.querySelector('[data-gate-current]'), `${label}: current limits or history missing`)
      fits(label); named(label); inside(label)
      // A value above the ceiling shows its reason before Save.
      await submit(['9', '1.5'], 'check', false)
      await until(() => document.querySelector('[data-error=maxOpenConflicts]'), `${label}: no inline reason for a value above the ceiling`)
      check(text().includes(ceiling), `${label}: the ceiling reason is wrong`)
      check(text().includes(whole), `${label}: the whole-number reason is missing`)
      check(document.querySelector('#rule-conflicts').getAttribute('aria-invalid') === 'true', `${label}: the field is not marked invalid`)
      check(store.getState().publicationRules.maxOpenConflicts === 0 && store.getState().ledger.every(entry => entry.action !== 'policy.publication_gate_changed'), `${label}: a check changed the gate`)
      fits(label + '/errors'); named(label + '/errors'); inside(label + '/errors')
      // A valid value shows what it would do, and still changes nothing.
      await submit(['3', '1'], 'check', false)
      await until(() => document.querySelector('[data-preview]'), `${label}: no what-would-happen answer`)
      check(document.querySelector('[data-preview]').textContent.includes('v2026.10.18-draft'), `${label}: the answer does not cite the draft`)
      check(store.getState().publicationRules.maxOpenConflicts === 0, `${label}: a check changed the gate`)
      fits(label + '/preview'); named(label + '/preview'); inside(label + '/preview')
      // Save without the confirmation is refused.
      await submit(['3', '1'], 'save', false)
      await until(() => document.querySelector('[data-error=confirm]'), `${label}: save without a confirmation was not refused`)
      check(store.getState().publicationRules.maxOpenConflicts === 0, `${label}: saved without a confirmation`)
    }
    // Confirmed, it saves and the history names who and when.
    document.documentElement.dir = 'ltr'
    store.setPreferences({ language: 'en-US', locale: 'en-US', dir: 'ltr', textSize: 2 })
    store.navigate('inbox'); store.navigate('publication-gate')
    await until(() => document.querySelector('[data-form=publication-rules]'), 'the form did not draw')
    await submit(['3', '2'], 'save', true)
    await until(() => store.getState().publicationRules.maxOpenConflicts === 3 && document.querySelector('[data-gate-history] li'), 'the confirmed save did not apply')
    check(/set 3 open source conflicts and 2% of the published courses/.test(document.querySelector('[data-gate-history]').textContent), 'the history does not show the change')
    fits('saved'); named('saved')
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Publication gate screen fits at 200% text in English and Spanish, left to right and right to left, with inline reasons, its what-would-happen answer and a confirmed save, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/gate-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/gate-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'catalog-gate-browser-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true }) })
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
