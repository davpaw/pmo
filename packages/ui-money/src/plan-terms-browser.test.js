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
    const { aidDirectorModule, aidReviewerModule, accountsModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    store.setRole('student-accounts')
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button, #app meter')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const saved = store.setPlanTerms({ maxInstallments: 6, minBalanceCents: 200000 }, 'Review')
    check(saved.changed, 'the terms could not be saved')
    for (const [language, dir, title, effect, history, refused] of [['en-US', 'ltr', 'Plan terms', 'under the terms you typed', 'Change history', 'Nothing was saved'], ['es-US', 'ltr', 'Condiciones del plan de pagos', 'con las condiciones escritas', 'Historial de cambios', 'No se guardó nada'], ['es-US', 'rtl', 'Condiciones del plan de pagos', 'con las condiciones escritas', 'Historial de cambios', 'No se guardó nada'], ['en-US', 'rtl', 'Plan terms', 'under the terms you typed', 'Change history', 'Nothing was saved']]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('accounts'); store.navigate('plan-terms')
      store.draftPlanTerms({ maxInstallments: '8', minBalance: '3000', reason: 'A long reason that explains why the smallest balance moves up for this term' })
      await until(() => document.querySelector('[data-plan-terms]') && document.querySelector('#terms-h')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      check(document.querySelector('[data-terms-effect=preview]')?.textContent.includes(effect), `${label}: the preview before saving is missing`)
      check(document.querySelector('[data-terms-history]')?.textContent.includes(history) && document.querySelectorAll('[data-terms-history] li').length === 1, `${label}: the history is missing`)
      check(document.querySelectorAll('[data-terms-chart] tbody tr').length === 7 && document.querySelectorAll('[data-band-marked]').length === 1 && document.querySelectorAll('[data-terms-chart] meter').length === 7, `${label}: the balance chart is incomplete`)
      check(document.querySelector('[data-terms-approval]') && document.querySelector('[data-terms-assistant]'), `${label}: approval or assistant note is missing`)
      check(document.querySelectorAll('#app form[data-form=plan-terms] input').length === 3, `${label}: the three fields are not there`)
      fits(label); named(label)
      let box = document.querySelector('[data-terms-chart] .table-wrap').getBoundingClientRect()
      check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: the chart leaves the viewport`)
      store.draftPlanTerms({ maxInstallments: '12', minBalance: '9000', reason: '' })
      await until(() => document.querySelector('[data-terms-issues]'), `${label}: the refusal did not draw`)
      check(document.querySelector('[data-terms-issues]').textContent.includes(refused), `${label}: the reason is missing`)
      check(document.querySelectorAll('[data-terms-issue]').length === 2, `${label}: both reasons are not shown`)
      fits(label + '/refused'); named(label + '/refused')
      store.draftPlanTerms({ maxInstallments: '', minBalance: '', reason: '' })
      await until(() => document.querySelector('[data-terms-effect=refused]'), `${label}: blank values are not refused`)
      // A person typing: the change event on a field drives the same preview.
      const field = document.querySelector('#terms-floor'); field.value = '2500'
      field.dispatchEvent(new Event('change', { bubbles: true }))
      await until(() => document.querySelector('#terms-floor')?.value === '2500', `${label}: the typed value was lost`)
      check(document.querySelector('[data-terms-effect]'), `${label}: no effect area after typing`)
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the student-accounts Plan terms screen fits at 200% text in English and Spanish, left to right and right to left, with a preview, a refusal and a history, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/plan-terms-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/plan-terms-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'money-plan-terms-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/plan-terms-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
