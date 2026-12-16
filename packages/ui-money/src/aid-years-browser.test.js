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
    const { aidDirectorModule, aidReviewerModule, accountsModule, aidData } = await import('/src/index.js')
    const { renderAidYears } = await import('/src/aid-years.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { toHtml } = await import('@highered/shared-ui')
    const store = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    store.setRole('aid-reviewer')
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const service = aidData()
    const real = service.multiYearOverview()
    const several = { ...service, tables: service.tables, disbursementOverview: () => service.disbursementOverview(), multiYearOverview: () => ({ ...real, years: [{ aidYear: '2024-25', awards: 301, totalCents: 120000000 }, { aidYear: '2025-26', awards: 340, totalCents: 150000000 }, ...real.years] }) }
    for (const [language, dir, title, modeled, firstYear, rateLabel] of [['en-US', 'ltr', 'Aid by year', 'Modeled', 'First year listed', 'Share of renewable aid that renews, in percent'], ['es-US', 'ltr', 'Ayuda por año', 'Modelado', 'Primer año de la lista', 'Parte de la ayuda renovable que se renueva, en porcentaje'], ['es-US', 'rtl', 'Ayuda por año', 'Modelado', 'Primer año de la lista', 'Parte de la ayuda renovable que se renueva, en porcentaje'], ['en-US', 'rtl', 'Aid by year', 'Modeled', 'First year listed', 'Share of renewable aid that renews, in percent']]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('eligibility'); store.navigate('aid-multi-year')
      await until(() => document.querySelector('[data-aid-years]') && document.querySelector('#years-h')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      check(document.querySelector('[data-modeled]').textContent.includes(modeled), `${label}: the modeled label is missing`)
      check(document.querySelector('label[for=renewal-rate]').textContent === rateLabel, `${label}: the rate label is missing`)
      check(document.querySelectorAll('[data-year]').length >= 1 && document.querySelector('[data-years-recon]'), `${label}: years or reconciliation missing`)
      fits(label); named(label)
      const input = document.querySelector('#renewal-rate')
      const target = document.querySelector('[data-form=renewal-rate] button[type=submit]').getBoundingClientRect()
      check(target.height >= 44 && target.width >= 44, `${label}: the submit button is under 44px (${target.width}x${target.height})`)
      check(input.getBoundingClientRect().height >= 44, `${label}: the rate field is under 44px`)
      input.value = '80'
      document.querySelector('[data-form=renewal-rate]').requestSubmit()
      await until(() => document.querySelector('[data-model-result]')?.textContent.includes('80'), `${label}: the 80% model did not draw`)
      check(document.querySelector('#renewal-rate').value === '80', `${label}: the rate was not kept`)
      fits(label + '/modeled')
      store.setRenewalRate(100)
      const holder = document.createElement('div'); holder.id = 'populated'
      holder.innerHTML = toHtml(renderAidYears(store.getState(), several))
      document.querySelector('#app').append(holder)
      check(holder.querySelectorAll('[data-year]').length === real.years.length + 2, `${label}: the earlier years are not listed`)
      check(holder.textContent.includes(firstYear), `${label}: the trend column is missing`)
      fits(label + '/populated')
      for (const wrap of holder.querySelectorAll('.table-wrap')) { const box = wrap.getBoundingClientRect(); check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: a table leaves the viewport`) }
      holder.remove()
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the aid-reviewer Aid by year screen fits at 200% text in English and Spanish, left to right and right to left, with one year and several, through a modeled rate, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/aid-years-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/aid-years-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'money-aid-years-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/aid-years-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
