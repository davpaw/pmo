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
    for (const [language, dir, title, owing, total, unsupplied] of [['en-US', 'ltr', 'Accounts', 'Accounts with a balance', 'Total owed', 'has not supplied'], ['es-US', 'ltr', 'Cuentas', 'Cuentas con saldo', 'Total adeudado', 'no ha enviado'], ['es-US', 'rtl', 'Cuentas', 'Cuentas con saldo', 'Total adeudado', 'no ha enviado'], ['en-US', 'rtl', 'Accounts', 'Accounts with a balance', 'Total owed', 'has not supplied']]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('reconciliation'); store.navigate('accounts')
      await until(() => document.querySelector('[data-accounts]') && document.querySelector('#acct-h')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      const text = document.querySelector('[data-accounts]').textContent
      check(text.includes(owing) && text.includes(total), `${label}: the distinct labels are missing`)
      check(/\$\s?\d[\d,.]*\d|\d[\d,.]*\d\s?\$/.test(document.querySelector('[data-count=total]').textContent), `${label}: the total is not a currency amount`)
      check(document.querySelectorAll('[data-count-link]').length === 5, `${label}: not one link per count`)
      check(document.querySelector('[data-unsupplied=ageing]')?.textContent.includes(unsupplied) && document.querySelector('[data-unsupplied=trend]'), `${label}: ageing and trend are not marked as not supplied`)
      check(document.querySelector('[data-accounts-terms] [data-route=plan-terms]'), `${label}: no link to Plan terms`)
      check(!/S1\d{6}/.test(text), `${label}: an account id is shown`)
      fits(label); named(label)
      document.querySelector('[data-count-link=eligible]').click()
      await until(() => store.getState().route === 'plan-check', `${label}: the count link did not open the reason-gated check`)
      fits(label + '/plan-check')
    }
    document.documentElement.dir = 'ltr'
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Accounts screen fits at 200% text in English and Spanish, left to right and right to left, with its count links and unsupplied ageing and trend, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/accounts-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/accounts-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'money-accounts-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/accounts-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
