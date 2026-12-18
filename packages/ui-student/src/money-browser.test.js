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
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { studentModule } = await import('/src/index.js')
    const { renderMoney } = await import('/src/money-view.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { toHtml } = await import('@highered/shared-ui')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const account = { found: true, balanceCents: 124000, charges: [{ id: 'c1', description: 'Tuition, 15 credits and a long description that must wrap on a narrow screen', amountCents: 920000 }, { id: 'c2', description: 'Student fees', amountCents: 64000 }, { id: 'c3', description: 'Dining plan', amountCents: 180000 }],
      credits: [{ id: 'k1', kind: 'aid', description: 'Federal grant', amountCents: 310000 }, { id: 'k2', kind: 'aid', description: 'Scholarship', amountCents: 480000 }, { id: 'k3', kind: 'payment', description: 'Payment received', amountCents: 250000 }], plan: null }
    const check3 = { found: true, fits: true, schedule: [{ number: 1, dueOn: '2027-01-07', amountCents: 41333 }, { number: 2, dueOn: '2027-02-06', amountCents: 41333 }, { number: 3, dueOn: '2027-03-08', amountCents: 41334 }] }
    const connected = (language, dir, textSize, ui) => ({ role: 'student', remote: true, route: 'money', preferences: { language, locale: language, dir, textSize }, scheduleNow: '2026-12-08T14:00:00Z', consent: {}, viewState: { moneyUi: ui },
      resources: { 'highered.finances.account-balance': { status: 'loaded', data: { data: account } }, 'highered.student-aid.aid-summary': { status: 'loaded', data: { data: { found: true, receivedCents: 900000, disbursedCents: 790000, awards: [] } } }, 'highered.finances.plan-request-check': { status: 'loaded', data: { data: check3 } } } })
    const cases = [['en-US', 'ltr', 1, 'Money', /What you owe/, 'Pay \\$1,240\\.00 now'], ['es-US', 'ltr', 2, 'Dinero', /Lo que debe/, 'Pagar \\$1,240\\.00 ahora'], ['es-US', 'rtl', 2, 'Dinero', /Lo que debe/, 'Pagar \\$1,240\\.00 ahora']]
    for (const [language, dir, textSize, title, owe, pay] of cases) {
      const label = `${language}/${dir}/${textSize}`
      store.setPreferences({ language, locale: language, dir, textSize })
      store.navigate('home'); store.navigate('money')
      await until(() => document.querySelector('[data-money-source=demo]') && document.querySelector('h1')?.textContent === title, `${label}: the demonstration screen did not draw`)
      check(owe.test(document.querySelector('#owe-title').textContent), `${label}: not in the student's language`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(!document.querySelector('[data-money-actions]'), `${label}: the demonstration offered pay or a plan`)
      check(document.querySelector('[data-money-assistant=off]') && document.querySelector('[data-action=grant-and-ask]'), `${label}: the assistant does not explain the permission`)
      fits(label + '/demo'); named(label + '/demo')
      for (const [name, ui] of [['connected', {}], ['pay', { confirm: 'pay' }], ['plan', { confirm: 'plan' }], ['refused', { notice: { kind: 'refused', code: 'CONSENT_REQUIRED' } }]]) {
        document.documentElement.dir = dir
        document.querySelector('#app').innerHTML = `<main>${toHtml(renderMoney(connected(language, dir, textSize, ui)))}</main>`; await frame()
        check(document.querySelector('[data-money-source=server]'), `${label}/${name}: not drawn`)
        if (name === 'connected') check(new RegExp(pay).test(document.querySelector('[data-money-actions]').textContent) && document.querySelectorAll('[data-money-part]').length === 3, `${label}/${name}: the actions or the plan parts are missing`)
        if (name !== 'connected' && name !== 'refused') check(document.querySelector(`[data-money-confirm=${name}]`) && document.querySelector('[data-action=money-send]'), `${label}/${name}: the confirmation is missing`)
        fits(`${label}/${name}`); named(`${label}/${name}`)
      }
      await until(() => true)
      store.navigate('home')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Money screen fits at 200% text in English and Spanish, left to right and right to left, with its pay and plan confirmations, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/money-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/money-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-money-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/money-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
