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
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth}) by ${[...document.querySelectorAll('#app *')].filter(el => el.getBoundingClientRect().right > W + 1 || el.getBoundingClientRect().left < -1).slice(0, 4).map(el => el.tagName + '.' + el.className + ' ' + Math.round(el.getBoundingClientRect().width)).join(', ')}`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    let run = 0
    for (const [language, dir, title, lateWord, recorded] of [['en-US', 'ltr', 'Disbursement', /Late means/, /Recorded/], ['es-US', 'ltr', 'Desembolso', /Atrasada es/, /Registrado/], ['es-US', 'rtl', 'Desembolso', /Atrasada es/, /Registrado/], ['en-US', 'rtl', 'Disbursement', /Late means/, /Recorded/]]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setRole('aid-reviewer')
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('eligibility'); store.navigate('aid-disbursement')
      await until(() => document.querySelector('[data-disbursement]') && document.querySelector('#disb-h')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(document.querySelectorAll('[data-stage]').length >= 3 && document.querySelectorAll('[data-date-basis]').length >= 3, `${label}: the stage or date lists are missing`)
      check(lateWord.test(document.querySelector('[data-late-definition]').textContent), `${label}: Late is not defined in the user's language`)
      const sum = (selector) => [...document.querySelectorAll(selector + ' strong')].reduce((total, el) => total + Number(el.textContent.replace(/[^0-9]/g, '')), 0)
      check(sum('[data-disbursement-stages]') === sum('[data-disbursement-dates]') && sum('[data-disbursement-stages]') > 0, `${label}: the stages and dates do not add up to the same total`)
      fits(label); named(label)
      // Draft, then refuse without confirmation, then record with it.
      const form = () => document.querySelector('form[data-form=disbursement-reminder]')
      form().requestSubmit(form().querySelector('button[value=draft]'))
      await until(() => document.querySelector('#disb-text'), `${label}: no draft`)
      check(document.querySelector('#disb-text').value.length > 20, `${label}: the draft is empty`)
      fits(label + '/draft'); named(label + '/draft')
      form().requestSubmit(form().querySelector('button[value=send]'))
      await until(() => document.querySelector('[data-reminder-error=unconfirmed]'), `${label}: no refusal without confirmation`)
      check(store.getState().reminders.length === run, `${label}: a reminder was recorded without confirmation`)
      fits(label + '/refused')
      form().querySelector('input[name=confirm]').checked = true
      form().requestSubmit(form().querySelector('button[value=send]'))
      await until(() => store.getState().reminders.length === run + 1 && document.querySelector('[data-reminders]'), `${label}: the confirmed reminder was not recorded`)
      check(recorded.test(document.querySelector('[data-reminders]').textContent), `${label}: the recorded line is not in the user's language`)
      fits(label + '/recorded'); named(label + '/recorded')
      run++
    }
    document.documentElement.dir = 'ltr'
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Disbursement screen fits at 200% text in English and Spanish, left to right and right to left, through a drafted and confirmed reminder, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/disbursement-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/disbursement-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'money-disbursement-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/disbursement-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
