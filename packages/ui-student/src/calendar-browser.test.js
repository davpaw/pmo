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
    const store = createHost({ modules: [studentModule], clock: () => new Date('2026-12-10T15:00:00Z'), preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const made = [], revoked = [], requests = []
    const realCreate = URL.createObjectURL.bind(URL), realRevoke = URL.revokeObjectURL.bind(URL)
    URL.createObjectURL = (blob) => { const url = realCreate(blob); made.push({ url, blob }); return url }
    URL.revokeObjectURL = (url) => { revoked.push(url); realRevoke(url) }
    HTMLAnchorElement.prototype.click = function () { made.at(-1).name = this.download; made.at(-1).linked = this.href === made.at(-1).url }
    const realFetch = window.fetch; window.fetch = (...args) => { requests.push(String(args[0])); return realFetch(...args) }
    const realOpen = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (...args) { requests.push(String(args[1])); return realOpen.apply(this, args) }
    for (const [language, dir, title, button, done, once] of [['en-US', 'ltr', 'Your schedule', 'Add to my calendar', /Your calendar file schedule-fall-2026\.ics is ready: \d+ items/, 'What is my schedule today?'], ['es-US', 'ltr', 'Su horario', 'Agregar a mi calendario', /Su archivo de calendario schedule-fall-2026\.ics está listo: \d+ elementos/, '¿Cuál es mi horario hoy?'], ['es-US', 'rtl', 'Su horario', 'Agregar a mi calendario', /Su archivo de calendario schedule-fall-2026\.ics está listo: \d+ elementos/, '¿Cuál es mi horario hoy?'], ['en-US', 'rtl', 'Your schedule', 'Add to my calendar', /Your calendar file schedule-fall-2026\.ics is ready: \d+ items/, 'What is my schedule today?']]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize: 2, timeZone: 'Asia/Tokyo' })
      store.navigate('home'); store.navigate('schedule'); (await import('/src/schedule-test-helpers.js')).showCalendar(store)
      await until(() => document.querySelector('[data-calendar-export]') && document.querySelector('h1')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      const control = document.querySelector('[data-action=schedule-calendar]')
      check(control && control.textContent.trim() === button, `${label}: the button is "${control?.textContent}"`)
      check(made.length > 0 || !document.querySelector("[data-calendar-status]").textContent.trim(), `${label}: a status shows before the click`)
      fits(label + '/before'); named(label)
      const before = made.length
      control.click()
      await until(() => /\S/.test(document.querySelector('[data-calendar-status]')?.textContent ?? ''), `${label}: no confirmation`)
      check(done.test(document.querySelector('[data-calendar-status]').textContent), `${label}: the confirmation is "${document.querySelector('[data-calendar-status]').textContent}"`)
      check(made.length === before + 1 && made.at(-1).name === 'schedule-fall-2026.ics' && made.at(-1).linked, `${label}: no download was handed to the browser`)
      const text = await made.at(-1).blob.text()
      check(text.startsWith('BEGIN:VCALENDAR') && text.includes('TZID=America/New_York') && text.includes('BEGIN:VTIMEZONE'), `${label}: the file is not a calendar in the campus zone`)
      check(made.at(-1).blob.type.startsWith('text/calendar'), `${label}: wrong file type`)
      await until(() => revoked.includes(made.at(-1).url), `${label}: the object URL was not revoked`)
      fits(label + '/after'); named(label + '/after')
      store.ask(once)
      await until(() => document.querySelector('#app [data-action=schedule-calendar]:not([data-calendar-export] *)'), `${label}: the assistant did not offer the calendar`)
      const asked = document.querySelector('#app [data-action=schedule-calendar]:not([data-calendar-export] *)').closest('section, article, div')
      check(language === 'es-US' ? /Su horario de hoy/.test(document.querySelector('#app').textContent) : /Your schedule today/.test(document.querySelector('#app').textContent), `${label}: the answer is not in the student's language`)
      check(asked, `${label}: no answer`)
      fits(label + '/answer')
      store.navigate('home')
    }
    check(requests.length === 0, `requests were made: ${requests.join(', ')}`)
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('Add to my calendar downloads a campus-zone file, confirms it and makes no request, in English and Spanish, left to right and right to left, at 200% text, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/calendar-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/calendar-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-calendar-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/calendar-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
