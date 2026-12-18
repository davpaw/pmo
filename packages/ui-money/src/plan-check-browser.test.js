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
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    store.setRole('student-accounts')
    const submit = (form) => document.querySelector(`form[data-form=${form}]`).requestSubmit()
    for (const [language, dir, title, rule, nearest, due] of [['en-US', 'ltr', 'Check a plan request', 'Rule: at most 4 installments', 'Nearest allowed option', 'due'], ['es-US', 'ltr', 'Comprobar una solicitud de plan', 'Regla: como máximo 4 cuotas', 'Opción permitida más cercana', 'vence'], ['es-US', 'rtl', 'Comprobar una solicitud de plan', 'Regla: como máximo 4 cuotas', 'Opción permitida más cercana', 'vence'], ['en-US', 'rtl', 'Check a plan request', 'Rule: at most 4 installments', 'Nearest allowed option', 'due']]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('accounts'); store.navigate('plan-check')
      await until(() => document.querySelector('[data-plan-check]') && document.querySelector('#check-h')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(document.querySelector('[data-plan-result]').getAttribute('aria-live') === 'polite' && document.querySelector('[data-plan-result]').getAttribute('role') === 'status', `${label}: the result is not announced`)
      check(/\$\s?500|500\s?\$/.test(document.querySelector('[data-plan-terms]').textContent), `${label}: the terms in force are not shown`)
      fits(label); named(label)
      // A sentence fills the fields; nothing is checked.
      document.querySelector('#check-sentence').value = language === 'en-US' ? 'a 1200 dollar balance in 12 installments' : 'un saldo de 1200 dólares en 12 cuotas'
      submit('plan-check-sentence')
      await until(() => document.querySelector('#check-balance')?.value === '1200' && document.querySelector('#check-count')?.value === '12', `${label}: the sentence did not fill the fields`)
      check(store.getState().planCheck === null, `${label}: filling checked the request`)
      // Out-of-range input is named before any check.
      const balance = document.querySelector('#check-balance')
      balance.value = '2000000'; balance.dispatchEvent(new Event('change', { bubbles: true }))
      await until(() => document.querySelector('[data-input-error=balance]'), `${label}: no error for an out-of-range balance`)
      check(store.getState().planCheck === null, `${label}: an out-of-range input was checked`)
      fits(label + '/error'); named(label + '/error')
      document.querySelector('#check-balance').value = '1200'
      document.querySelector('#check-balance').dispatchEvent(new Event('change', { bubbles: true }))
      await until(() => !document.querySelector('[data-input-error]'), `${label}: the error did not clear`)
      submit('plan-check')
      await until(() => document.querySelector('[data-plan-result-card=nofit]'), `${label}: no result`)
      const result = document.querySelector('[data-plan-result]').textContent
      check(result.includes(rule) && result.includes(nearest), `${label}: the rule or the nearest option is missing`)
      fits(label + '/nofit'); named(label + '/nofit')
      document.querySelector('[data-action=plan-check-use]').click()
      await until(() => document.querySelector('#check-count')?.value === '4', `${label}: the suggestion did not fill the field`)
      submit('plan-check')
      await until(() => document.querySelector('[data-plan-result-card=fits]'), `${label}: no fitting result`)
      check(document.querySelectorAll('[data-plan-schedule] li').length === 4 && document.querySelector('[data-plan-schedule]').textContent.includes(due), `${label}: no schedule with due dates`)
      fits(label + '/fits'); named(label + '/fits')
      store.setRole('aid-reviewer'); store.setRole('student-accounts')
    }
    document.documentElement.dir = 'ltr'
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Plan check screen fits at 200% text in English and Spanish, left to right and right to left, through sentence fill, input errors, a failing and a fitting result, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/plan-check-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/plan-check-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'money-plan-check-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/plan-check-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
