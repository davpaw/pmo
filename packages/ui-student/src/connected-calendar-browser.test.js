import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.45: Add to my calendar on the connected Schedule, in real Chrome: the file holds the read's classes, final and appointments in the
// recorded campus time zone (or as published when none is recorded), and creating it makes no request.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async fn => { for (let n = 0; n < 300; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error('The page did not settle') }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const mode = new URL(location.href).searchParams.get('mode')
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const sent = []; const realFetch = window.fetch
    window.fetch = (...args) => { sent.push(String(args[0])); return realFetch(...args) }
    let blob = null; const realCreate = URL.createObjectURL
    URL.createObjectURL = (value) => { blob = value; return realCreate(value) }
    const COUNT = mode === 'published' ? 4 : 3
    const LANGUAGES = { 'en-US': { button: 'Add to my calendar', done: new RegExp(`Your calendar file schedule-fall-2026\\.ics is ready: ${COUNT} items`) }, 'es-US': { button: 'Agregar a mi calendario', done: new RegExp(`Su archivo de calendario schedule-fall-2026\\.ics está listo: ${COUNT} elementos`) } }
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl'], ['es-US', 'ltr'], ['en-US', 'rtl']]) {
      localStorage.clear(); const app = document.querySelector('#app'); app.replaceWith(app.cloneNode(false)); document.documentElement.dir = dir
      const store = createHost({ modules: [studentModule], preferences: { language, locale: language, textSize: 2, dir, timeZone: 'Asia/Tokyo' }, platform: { url: location.origin, development: true, online: navigator.onLine, now: () => '2026-12-10T15:00:00Z' } })
      await store.ready
      mountHost({ root: document.querySelector('#app'), store })
      check(store.getState().remote === true, 'The host is not connected')
      const label = `${language}/${dir}/${mode}`, words = LANGUAGES[language]
      store.navigate('schedule'); (await import('/src/schedule-test-helpers.js')).showCalendar(store)
      await until(() => document.querySelector('#main [data-meeting]') && document.querySelector('[data-calendar-export=connected]') && document.querySelector('[data-schedule-appointment]'))
      const fits = step => check(document.documentElement.scrollWidth <= innerWidth + 1, `${label} ${step}: horizontal overflow (${document.documentElement.scrollWidth} > ${innerWidth})`)
      const card = document.querySelector('[data-calendar-export=connected]'), button = card.querySelector('[data-action=schedule-calendar-server]')
      check(button && button.textContent.trim() === words.button, `${label}: the button is missing or not in the student's language`)
      check(card.dataset.calendarZone === (mode === 'published' ? 'recorded' : 'unknown'), `${label}: the zone note does not match the college's setting`)
      check(mode === 'published' ? /America\/Chicago/.test(card.textContent) : !/America\/Chicago/.test(card.textContent), `${label}: the zone is not named as recorded`)
      for (const control of document.querySelectorAll('#app button')) check(control.textContent.trim() || control.getAttribute('aria-label'), `${label}: an unnamed button`)
      fits('before')
      const before = sent.length; blob = null
      button.click()
      await until(() => document.querySelector('[data-calendar-status][data-state=done]'))
      check(sent.length === before, `${label}: creating the file made a request: ${sent.slice(before)}`)
      check(words.done.test(document.querySelector('[data-calendar-status]').textContent), `${label}: the confirmation is wrong: ${document.querySelector('[data-calendar-status]').textContent}`)
      const text = (await blob.text()).replace(/\r\n /g, '')
      check(text.includes('SUMMARY:ENGCMP0203') && text.includes('BYDAY=MO,WE'), `${label}: the class is missing`)
      check(text.includes('DTSTART:20261218T150000Z') && text.includes('STATUS:CONFIRMED'), `${label}: the appointment is missing`)
      if (mode === 'published') {
        check(text.includes('DESCRIPTION:') && text.includes('Dr. Ana Ng') && text.includes('LOCATION:Hall') && text.includes('204'), `${label}: the instructor or room is missing`)
        check(text.includes('DTSTART;TZID=America/Chicago:20261215T133000') && text.includes('TZID:America/Chicago'), `${label}: the final is not in the campus zone`)
      } else check(text.includes('DTSTART:20260803T080000') && !text.includes('TZID') && !text.includes('DESCRIPTION') && !text.includes('LOCATION'), `${label}: times were converted or details invented without a recorded zone`)
      fits('after')
      check(document.querySelectorAll('#app h1').length <= 1, `${label}: heading structure`)
    }
    window.fetch = realFetch
    result({ ok: true, mode })
  } catch (error) { result({ error: error.stack || error.message }) }
}

for (const mode of ['published', 'unpublished']) {
  test(`connected Schedule Add to my calendar (${mode}) in English and Spanish, left to right and right to left, at 200% text`, { skip: !chrome, timeout: 120000 }, async t => {
    const root = fileURLToPath(new URL('..', import.meta.url))
        const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'connected-schedule-calendar-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
      if (path.startsWith('/v1/')) {
        let raw = ''; for await (const chunk of req) raw += chunk
        if (path.endsWith('/auth/session')) return send({ actor: { id: 'student-full', roles: ['student'] } })
        if (path === '/v1/registration/schedule') {
          const published = mode === 'published'
          const meeting = (id, courseId, start, end, extra) => ({ enrollmentId: 'EN-' + id, credits: 3, id, courseId, number: '01', term: '2026-fall', days: ['M', 'W'], start, end, modality: 'In person', status: 'open', seatsOpen: 5, waitlisted: 0, instructor: null, room: null, final: null, ...extra })
          return send({ data: { found: true, studentId: 'S1', credits: 6, canRegister: true, waitlist: [], holds: [], campusTimeZone: published ? { zone: 'America/Chicago', source: 'Registrar, published academic calendar' } : null,
            meetings: [meeting('a', 'ENGCMP0203', '08:00', '08:50', published ? { instructor: { name: 'Dr. Ana Ng' }, room: { building: 'Hall', number: '204' }, final: { date: '2026-12-15', start: '13:30', end: '15:30' } } : {}), meeting('b', 'SOC0436', '15:00', '15:50', {})] } })
        }
        if (path === '/v1/platform/support-appointments') return send({ appointments: [{ id: 'sa-000001', type: 'advising', status: 'confirmed', slot: { startAt: '2026-12-18T15:00:00Z', endAt: '2026-12-18T15:30:00Z' } }] })
        return send({ error: { code: 'NOT_FOUND' } }, 404)
      }
      if (path !== '/connected-probe') return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(await vite.transformIndexHtml('/connected-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
    }) } }] })
    const profile = mkdtempSync(join(tmpdir(), 'student-connected-schedule-calendar-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/connected-probe?mode=${mode}` })
    const outcome = JSON.parse(await until(async () => { const value = await evaluate('document.querySelector("#result")?.textContent'); return value && value !== 'PENDING' ? value : null }))
    assert.equal(outcome.error, undefined, outcome.error)
    assert.equal(outcome.ok, true)
  })
}
