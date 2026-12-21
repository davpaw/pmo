import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.57: the three links on a connected Schedule meeting, driven in real Chrome.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async fn => { for (let n = 0; n < 300; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error('The page did not settle') }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify({ ...value, width: innerWidth }) }
  try {
    localStorage.clear()
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr', timeZone: 'America/Chicago' }, platform: { url: location.origin, development: true, online: navigator.onLine } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    store.navigate('schedule')
    await until(() => document.querySelector('[data-action="schedule-class-view"][data-view="calendar"]'))
    document.querySelector('[data-action="schedule-class-view"][data-view="calendar"]').click()
    await until(() => document.querySelector('#main [data-meeting="a"]'))
    const row = () => document.querySelector('#main [data-meeting="a"]')
    // The class number opens the detail from the keyboard (a summary is a button: focus, Enter/Space toggles it).
    const summary = row().querySelector('summary')
    summary.focus(); check(document.activeElement === summary, 'The class cannot take focus')
    check(!row().querySelector('details').open, 'The detail starts open')
    summary.click(); check(row().querySelector('details').open, 'The class does not open its detail')
    check(/Posvar Hall, room 204/.test(row().querySelector('details').textContent) && /Dr\. Ana Ng/.test(row().querySelector('details').textContent), 'The detail lacks the instructor or room')
    // The instructor drafts a message: the Ask box holds it and has focus; nothing is sent.
    const who = row().querySelector('[data-action="ask-fill"]'); who.focus(); who.click()
    const field = () => [...document.querySelectorAll('#intent-input, #mobile-ask-input, #ask-first-input')].find(node => node.offsetParent !== null && node.value === 'Message Dr. Ana Ng about ENGCMP0203')
    await until(() => field())
    check(document.activeElement === field(), 'The visible Ask box does not take focus')
    check(!document.querySelector('[data-ask-answer]'), 'The draft was sent')
    // The location opens the map on that building.
    const where = row().querySelector('[data-action="schedule-map"]'); where.focus(); where.click()
    await until(() => document.querySelector('[data-map-state]'))
    check(document.querySelector('[data-map-state]').dataset.mapState === 'building', 'The map is not on a building')
    check(document.querySelector('[data-map-highlighted]').textContent.includes('Wesley W. Posvar Hall'), 'The map is on the wrong building')
    result({ ok: true })
  } catch (error) { result({ error: error.stack || error.message }) }
}

for (const mode of ['published']) {
  test(`connected Schedule: the class opens its detail, the instructor drafts a message and the location opens the map, by keyboard`, { skip: !chrome, timeout: 120000 }, async t => {
    const root = fileURLToPath(new URL('..', import.meta.url))
        const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'connected-schedule-detail-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
      if (path.startsWith('/v1/')) {
        let raw = ''; for await (const chunk of req) raw += chunk
        if (path.endsWith('/auth/session')) return send({ actor: { id: 'student-full', roles: ['student'] } })
        if (path === '/v1/registration/schedule') {
          const published = mode === 'published'
          const meeting = (id, courseId, start, end, extra) => ({ enrollmentId: 'EN-' + id, credits: 3, id, courseId, number: '01', term: '2026-fall', days: ['M', 'W'], start, end, modality: 'In person', status: 'open', seatsOpen: 5, waitlisted: 0, instructor: null, room: null, final: null, ...extra })
          return send({ data: { found: true, studentId: 'S1', credits: 6, canRegister: true, waitlist: [], holds: [], campusTimeZone: published ? { zone: 'America/Chicago', source: 'Registrar, published academic calendar' } : null,
            meetings: [meeting('a', 'ENGCMP0203', '08:00', '08:50', published ? { instructor: { name: 'Dr. Ana Ng' }, room: { building: 'Wesley W. Posvar Hall', number: '204' }, final: { date: '2026-12-15', start: '13:30', end: '15:30' } } : {}), meeting('b', 'SOC0436', '15:00', '15:50', {})] } })
        }
        return send({ error: { code: 'NOT_FOUND' } }, 404)
      }
      if (path !== '/connected-probe') return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(await vite.transformIndexHtml('/connected-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
    }) } }] })
    const profile = mkdtempSync(join(tmpdir(), 'student-connected-schedule-detail-'))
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
    for (const width of [390, 1280]) {
      await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
      await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/connected-probe?mode=${mode}` })
      const outcome = JSON.parse(await until(async () => { const value = await evaluate('document.querySelector("#result")?.textContent'); return value && value !== 'PENDING' && JSON.parse(value).width === width ? value : null }))
      assert.equal(outcome.error, undefined, `${width}px: ${outcome.error}`)
      assert.equal(outcome.ok, true)
    }
  })
}
