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
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { toHtml } = await import('@highered/shared-ui')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    let run = 0
    for (const [language, dir, textSize, title, nice] of [['en-US', 'ltr', 2, 'Registration and important events', 'Nice to have'], ['es-US', 'ltr', 2, 'Inscripción y fechas importantes', 'Preferible'], ['es-US', 'rtl', 2, 'Inscripción y fechas importantes', 'Preferible'], ['en-US', 'rtl', 2, 'Registration and important events', 'Nice to have']]) {
      const label = `${language}/${dir}/${textSize}`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize })
      store.navigate('home'); store.navigate('registration'); store.setRegistrationUi({ pending: null, sent: null, notice: null, compare: true, dates: true })
      await until(() => document.querySelector('[data-registration=full]') && document.querySelector('h1')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      const table = document.querySelector('[data-registration-compare]')
      check(table && table.querySelectorAll('thead th[data-option-head]').length === 3, `${label}: the options are not all on one table`)
      check(!/\b(Hard|Soft)\b|Dura|Blanda/.test(document.querySelector('#app').textContent), `${label}: Hard or Soft is still on the screen`)
      check(table.textContent.includes(nice), `${label}: the nice-to-have rules are not named in the student's language`)
      check(document.querySelector('[data-registration-past] li') && !document.querySelector('[data-registration-past]').open, `${label}: past dates are not apart and collapsed`)
      check(document.querySelector('[data-registration-dates] > ul [data-past=true]') === null, `${label}: a past date is in the coming list`)
      fits(label)
      const region = document.querySelector('.table-wrap'), box = region.getBoundingClientRect()
      check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: the table region leaves the viewport`)
      // Choosing needs a confirmation that states the effect.
      const option = ['A', 'B', 'C', 'A'][run++]
      document.querySelector(`[data-action=registration-pick][data-option=${option}]`).click()
      await until(() => document.querySelector(`[data-registration-confirm=${option}]`), `${label}: no confirmation`)
      const confirm = document.querySelector('[data-registration-confirm]')
      check(/15/.test(confirm.textContent) && /\d/.test(confirm.textContent), `${label}: the confirmation does not state the credits`)
      check(store.getState().selectedOption !== option, `${label}: the option was saved before it was confirmed`)
      fits(label + '/confirm'); named(label + '/confirm')
      document.querySelector('[data-action=choose-option]').click()
      await until(() => store.getState().selectedOption === option && !document.querySelector('[data-registration-confirm]'), `${label}: the option was not saved on confirmation`)
      check(document.querySelector(`[data-action=registration-pick][data-option=${option}]`).getAttribute('aria-pressed') === 'true', `${label}: the saved option is not marked`)
      fits(label + '/saved'); named(label + '/saved')
      // Cancelling leaves the saved pick alone.
      const other = option === 'B' ? 'C' : 'B'
      document.querySelector(`[data-action=registration-pick][data-option=${other}]`).click()
      await until(() => document.querySelector(`[data-registration-confirm=${other}]`), `${label}: no second confirmation`)
      document.querySelector('[data-action=registration-cancel]').click()
      await until(() => !document.querySelector('[data-registration-confirm]'), `${label}: cancel did not close the confirmation`)
      check(store.getState().selectedOption === option, `${label}: cancel changed the saved option`)
      store.navigate('home')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Registration and events screen fits at 200% text in English and Spanish, left to right and right to left, with its comparison and confirmation, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/registration-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/registration-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-registration-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/registration-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
