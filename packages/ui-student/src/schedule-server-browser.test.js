import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.35: the connected Schedule route draws instructor, room, final exam and the recorded campus time zone from the read.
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
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl']]) {
      for (const route of ['schedule', 'registration']) {
        localStorage.clear(); document.querySelector('#app').innerHTML = ''; document.documentElement.dir = dir
        const store = createHost({ modules: [studentModule], preferences: { language, locale: language, textSize: 2, dir, timeZone: 'Asia/Tokyo' }, platform: { url: location.origin, development: true, online: navigator.onLine } })
        await store.ready
        mountHost({ root: document.querySelector('#app'), store })
        check(store.getState().remote === true, 'The host is not connected')
        store.navigate(route)
        if (route === 'schedule') { await until(() => document.querySelector('#main [data-schedule-screen]')); (await import('/src/schedule-test-helpers.js')).showCalendar(store) }
        const label = `${language}/${dir}/${route}/${mode}`
        await until(() => document.querySelector('#main [data-meeting]'))
        const main = document.querySelector('#main'), text = main.textContent
        check(!/BIO 310|CHEM 202|Option A|Opción A/.test(text), `${label}: a demonstration fixture is shown`)
        check(document.documentElement.scrollWidth <= innerWidth + 1, `${label}: horizontal overflow (${document.documentElement.scrollWidth} > ${innerWidth})`)
        // The connected Schedule route is the kernel's resource card, which is headed by an h2 (no h1 is drawn by the module there); Registration is the module's own route with one h1.
        const heads = document.querySelectorAll('#app h1').length
        check(route === 'registration' ? heads === 1 : heads <= 1 && document.querySelector('#main h2'), `${label}: heading structure (h1 count ${heads})`)
        for (const control of document.querySelectorAll('#app button')) check(control.textContent.trim() || control.getAttribute('aria-label'), `${label}: an unnamed button`)
        const zone = main.querySelector('[data-campus-zone]')
        if (mode === 'published') {
          check(zone.dataset.campusZone === 'recorded' && /America\/Chicago/.test(zone.textContent) && /Registrar/.test(zone.textContent), `${label}: the recorded campus zone and its source are not shown`)
          if (route === 'schedule') {
            check(main.querySelector('[data-instructor=published]')?.textContent.includes('Dr. Ana Ng'), `${label}: the instructor is not shown`)
            check(/Hall/.test(main.querySelector('[data-room=published]')?.textContent) && /204/.test(main.querySelector('[data-room=published]').textContent), `${label}: the room is not shown`)
            check(main.querySelector('[data-final-day="2026-12-16"] [data-final="a"]'), `${label}: the final is not on its own day in the student's time zone`)
            check(!main.querySelector('[data-final-day="2026-12-15"]'), `${label}: the final is also on the campus day`)
            check(/4:30|04:30|4:30/.test(main.querySelector('[data-final-day="2026-12-16"]').textContent), `${label}: the final time is not converted`)
          }
        } else {
          check(zone.dataset.campusZone === 'unknown', `${label}: the missing campus zone is not said`)
          if (route === 'schedule') {
            check(main.querySelector('[data-instructor=none]') && main.querySelector('[data-room=none]') && main.querySelector('[data-final-line=none]'), `${label}: not-published states are missing`)
            check(main.querySelector('[data-finals=none]'), `${label}: the empty finals state is missing`)
          }
        }
      }
    }
    result({ ok: true, mode })
  } catch (error) { result({ error: error.stack || error.message }) }
}

for (const mode of ['published', 'unpublished']) {
  test(`connected Schedule shows instructor, room, final exam and the campus time zone (${mode}) in English and Spanish, left to right and right to left, at 200% text`, { skip: !chrome, timeout: 120000 }, async t => {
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
            meetings: [meeting('a', 'ENGCMP0203', '08:00', '08:50', published ? { instructor: { name: 'Dr. Ana Ng' }, room: { building: 'Hall', number: '204' }, final: { date: '2026-12-15', start: '13:30', end: '15:30' } } : {}), meeting('b', 'SOC0436', '15:00', '15:50', {})] } })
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/connected-probe?mode=${mode}` })
    const outcome = JSON.parse(await until(async () => { const value = await evaluate('document.querySelector("#result")?.textContent'); return value && value !== 'PENDING' ? value : null }))
    assert.equal(outcome.error, undefined, outcome.error)
    assert.equal(outcome.ok, true)
  })
}
