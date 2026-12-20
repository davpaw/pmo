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
    for (const [language, dir, textSize, title, term, overlap] of [['en-US', 'ltr', 2, 'Your schedule', 'Fall 2026', /Overlaps with MATH 120/], ['es-US', 'ltr', 2, 'Su horario', 'Otoño 2026', /Se superpone con MATH 120/], ['es-US', 'rtl', 2, 'Su horario', 'Otoño 2026', /Se superpone con MATH 120/], ['en-US', 'rtl', 2, 'Your schedule', 'Fall 2026', /Overlaps with MATH 120/]]) {
      const label = `${language}/${dir}/${textSize}`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize, timeZone: 'America/New_York' })
      store.navigate('home'); store.navigate('schedule'); (await import('/src/schedule-test-helpers.js')).showCalendar(store)
      await until(() => document.querySelector('[data-schedule-view]') && document.querySelector('h1')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(document.querySelector('.ds-eyebrow').textContent === term, `${label}: the term label is ${document.querySelector('.ds-eyebrow').textContent}`)
      check(overlap.test(document.querySelector('[data-schedule-view]').textContent), `${label}: the overlap is not flagged in words`)
      check(document.querySelectorAll('[data-item] [data-place]').length > 0 && [...document.querySelectorAll('[data-place]')].every(el => el.textContent.trim()), `${label}: an item has no location in words`)
      fits(label); named(label)
      store.setScheduleView('week'); await until(() => document.querySelector('[data-schedule-view=week]'), `${label}: no week`)
      fits(label + '/week'); named(label + '/week')
      store.setScheduleView('day')
      store.stepSchedule('1'); store.stepSchedule('1')
      await until(() => document.querySelector('[data-empty]'), `${label}: an empty day did not say so`)
      check(/\d/.test(document.querySelector('[data-empty]').textContent), `${label}: the empty day does not name its date`)
      fits(label + '/empty')
      store.showScheduleToday()
      // A student far from campus sees converted times and the zone note.
      store.setPreferences({ timeZone: 'Asia/Tokyo' }); store.stepSchedule('-1')
      await until(() => document.querySelector('[data-zone-note]'), `${label}: no zone note for another time zone`)
      fits(label + '/zone'); named(label + '/zone')
      store.setPreferences({ timeZone: 'America/New_York' }); store.showScheduleToday()
      store.navigate('home')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Schedule screen fits at 200% text in English and Spanish, left to right and right to left, with overlaps, an empty day and another time zone, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/schedule-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/schedule-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-schedule-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/schedule-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
