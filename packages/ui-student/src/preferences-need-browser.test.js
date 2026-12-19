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
    const errors = []; window.addEventListener('unhandledrejection', e => errors.push(String(e.reason?.stack ?? e.reason))); window.addEventListener('error', e => errors.push(String(e.message)))
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const fire = (el, type = 'change') => el.dispatchEvent(new Event(type, { bubbles: true }))
    document.querySelector('[data-action="open-preferences"]').click()
    store.toggleHomeCard('prefs') // the form opens on request (8.2.38)
    await until(() => document.querySelector('#preferences-form') && document.querySelector('[data-prefs-need]'), 'The screen did not draw')
    const panel = () => document.querySelector('#preferences-form'), field = name => panel().elements.namedItem(name), root = document.documentElement
    const say = text => { document.querySelector('#prefs-need-input').value = text; document.querySelector('[data-form=preferences-need] button[type=submit]').click() }

    // A need previews settings and saves nothing.
    say('I need larger text and less color and no animations')
    await until(() => document.querySelectorAll('#prefs-need-result li').length === 3, 'The need did not produce three changes: ' + document.querySelector('#prefs-need-status').textContent)
    check(field('textSize').value === '1.25' && field('theme').value === 'access' && field('reducedMotion').checked, 'The fields were not set')
    check(/Previewing 3 changes/.test(document.querySelector('#prefs-need-status').textContent), 'The review line is missing: ' + document.querySelector('#prefs-need-status').textContent)
    check(localStorage.getItem('highered-preferences-v1') === null, 'The need box saved')
    check(/Previewing/.test(document.querySelector('#preferences-status').textContent), 'The panel did not say it is previewing')
    // Saving is the student's own action and keeps what was previewed.
    panel().requestSubmit()
    await until(() => store.getState().prefsStatus === 'saved', 'Save did not finish')
    const kept = JSON.parse(localStorage.getItem('highered-preferences-v1'))
    check(kept.textSize === 1.25 && kept.theme === 'access' && kept.reducedMotion === true, 'The saved settings differ: ' + JSON.stringify(kept))
    // A need with no setting says so and changes nothing.
    await until(() => document.querySelector('#prefs-need-input'), 'The screen did not redraw')
    say('hello there')
    await until(() => /did not find/.test(document.querySelector('#prefs-need-status').textContent), 'No-match message missing')
    check(document.querySelectorAll('#prefs-need-result li').length === 0, 'A no-match listed changes')

    // The region example follows the form and updates in place.
    const date = () => document.querySelector('[data-region=date]').textContent
    check(/\d{4}/.test(date()), 'The example date is missing')
    field('locale').add(new Option('de-DE', 'de-DE')); field('locale').value = 'de-DE'; fire(field('locale'))
    await until(() => /\d+\. \p{L}+ \d{4}/u.test(date()), 'The example did not follow the format: ' + date() + ' ' + errors.join(' | '))
    check(/1\.234\.567,89/.test(document.querySelector('[data-region=number]').textContent), 'The example number is not in the chosen format')
    field('timeZone').value = 'Europe/Berlin'; fire(field('timeZone'))
    await until(() => /Berlin/.test(document.querySelector('[data-region=zone]').textContent), 'The city did not follow the zone')
    check(field('locale').value === 'de-DE', 'The form was reset by the update')

    // The device's settings are a suggestion the student applies; nothing is saved.
    const device = document.querySelector('[data-action=preferences-use-device]')
    if (device) { device.click(); await until(() => /Previewing this device/.test(document.querySelector('#prefs-region-status').textContent), 'The device suggestion was not previewed') }

    // Fit and names at 200% text in English and Spanish, left to right and right to left.
    for (const [language, dir, textSize] of [['en-US', 'ltr', 2], ['es-US', 'ltr', 2], ['es-US', 'rtl', 2]]) {
      const label = `${language}/${dir}/${textSize}`
      store.setPreferences({ language, locale: language, dir, textSize }); store.navigate('home'); document.querySelector('[data-action="open-preferences"]').click()
      await until(() => document.querySelector('[data-prefs-need]') && document.documentElement.lang === language, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(document.querySelectorAll('[data-region]').length === 5, `${label}: the example is missing`)
      say(language === 'en-US' ? 'larger text' : 'letra más grande')
      await until(() => document.querySelector('#prefs-need-status').textContent.length > 0, `${label}: no answer`)
      check(language === 'en-US' ? /Previewing|Nothing is saved/.test(document.querySelector('#prefs-need-status').textContent) || /did not find/.test(document.querySelector('#prefs-need-status').textContent) : /Vista previa|No encontramos/.test(document.querySelector('#prefs-need-status').textContent), `${label}: the answer is not in the student's language: ` + document.querySelector('#prefs-need-status').textContent)
      fits(label); named(label)
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Preferences need box previews without saving and the region example follows the form, at 200% text in English and Spanish, left to right and right to left, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/prefs-need-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/prefs-need-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-prefs-need-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/prefs-need-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
