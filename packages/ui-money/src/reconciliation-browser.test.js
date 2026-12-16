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
    const { aidDirectorModule, aidReviewerModule, accountsModule, renderReconciliation } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { toHtml } = await import('@highered/shared-ui')
    const store = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    store.setRole('student-accounts')
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const kinds = ['aid-disbursed-not-posted', 'aid-posted-without-award', 'aid-posted-above-award', 'plan-payments-differ', 'credit-balance']
    const populated = { asOf: '2026-12-10T09:30:00.000Z', accounts: 389, accountsWithExceptions: 4, awardsChecked: true, ledger: { chargesCents: 588890000, aidCents: 51370000, paymentsCents: 399869800, otherCreditsCents: 0, balanceCents: 137650200 }, byKind: Object.fromEntries(kinds.map((kind, index) => [kind, { accounts: index + 1, differenceCents: 123456 * (index + 1) }])) }
    for (const [language, dir, title, again, ask] of [['en-US', 'ltr', 'Reconciliation', 'Check again', 'Open these accounts, with a reason'], ['es-US', 'ltr', 'Conciliación', 'Comprobar de nuevo', 'Abrir estas cuentas, con un motivo'], ['es-US', 'rtl', 'Conciliación', 'Comprobar de nuevo', 'Abrir estas cuentas, con un motivo'], ['en-US', 'rtl', 'Reconciliation', 'Check again', 'Open these accounts, with a reason']]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('accounts'); store.navigate('reconciliation')
      await until(() => document.querySelector('[data-reconciliation]') && document.querySelector('#recon-h')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      check(document.querySelector('[data-recon-agree]'), `${label}: the all-agree state is missing`)
      check(document.querySelectorAll('[data-check-count]').length === 5 && document.querySelectorAll('[data-check-amount]').length === 5 && document.querySelectorAll('[data-check-meaning]').length === 5, `${label}: a check lacks count, amount or meaning`)
      check(document.querySelector('[data-recon-asof-value]')?.textContent.trim(), `${label}: no as-of time`)
      const refresh = [...document.querySelectorAll('[data-action=reconciliation-refresh]')][0]
      check(refresh && refresh.textContent.trim() === again, `${label}: the check-again button is missing`)
      const box44 = refresh.getBoundingClientRect(); check(box44.height >= 44 - 1 && box44.width >= 44 - 1, `${label}: the button is smaller than 44px`)
      refresh.click()
      await until(() => document.querySelector('[data-recon-refreshed]') && document.querySelector('[data-check-change]'), `${label}: checking again did not show the change column`)
      fits(label); named(label)
      let box = document.querySelector('[data-recon-checks] .table-wrap').getBoundingClientRect()
      check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: the checks table leaves the viewport`)
      const holder = document.createElement('div'); holder.id = 'populated'
      holder.innerHTML = toHtml(renderReconciliation(store.getState(), { result: populated }))
      document.querySelector('[data-reconciliation]').append(holder)
      check(holder.querySelectorAll('[data-kind] button[data-route=plan-check]').length === 5, `${label}: a check with accounts has no reason-gated link`)
      check([...holder.querySelectorAll('[data-kind] button')].every(b => b.textContent.trim() === ask), `${label}: the link text is wrong`)
      check(!holder.querySelector('[data-recon-agree]'), `${label}: all-agree shown with mismatches`)
      fits(label + '/populated')
      for (const wrap of holder.querySelectorAll('.table-wrap')) { box = wrap.getBoundingClientRect(); check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: a table leaves the viewport`) }
      holder.remove()
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the student-accounts Reconciliation screen fits at 200% text in English and Spanish, left to right and right to left, all agreeing and with mismatches, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/reconciliation-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/reconciliation-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'money-reconciliation-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/reconciliation-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
