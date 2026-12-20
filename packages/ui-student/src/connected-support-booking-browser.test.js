import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.30: the connected Support screen offers the platform's open times, books, reschedules and cancels through confirmed
// requests, and shows the booking on the Schedule, in both languages and directions at 200% text, in real Chrome.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async (fn, why) => { for (let n = 0; n < 400; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error('The page did not settle: ' + why + ' :: ' + (document.querySelector('#main')?.textContent || '').slice(0, 400)) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const LANGUAGES = {
      'en-US': { title: 'Get support', book: 'Book a time', open: /Open times for Academic advising/, review: /Confirm your booking request/, booked: /Your request for Academic advising on .* was sent/, waiting: /Waiting for the office/, pending: /You asked to move this to/, cancelPending: /You asked to cancel this/, schedule: /Your support appointments/ },
      'es-US': { title: 'Pedir apoyo', book: 'Reservar una hora', open: /Horas disponibles para Asesoría académica/, review: /Confirme su solicitud de reserva/, booked: /Se envió su solicitud de Asesoría académica/, waiting: /Esperando a la oficina/, pending: /Usted pidió moverla al/, cancelPending: /Usted pidió cancelarla/, schedule: /Sus citas de apoyo/ },
    }
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl'], ['es-US', 'ltr'], ['en-US', 'rtl']]) {
      const words = LANGUAGES[language], label = `${language}/${dir}`
      await fetch('/fixture/reset', { method: 'POST' })
      localStorage.clear(); const app = document.querySelector('#app'); app.replaceWith(app.cloneNode(false)); document.documentElement.dir = dir
      const store = createHost({ modules: [studentModule], preferences: { language, locale: language, textSize: 2, dir, timeZone: 'America/New_York' }, platform: { url: location.origin, development: true, online: navigator.onLine, now: () => '2026-12-10T15:00:00Z' } })
      await store.ready
      mountHost({ root: document.querySelector('#app'), store })
      check(store.getState().remote === true, 'The host is not connected')
      const fits = step => check(document.documentElement.scrollWidth <= innerWidth + 1, `${label} ${step}: horizontal overflow (${document.documentElement.scrollWidth} > ${innerWidth})`)
      const named = step => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label} ${step}: a control has no name`) }
      const main = () => document.querySelector('#main')
      store.navigate('academic-support')
      await until(() => document.querySelector('[data-support-slots=advising]') && document.querySelectorAll('[data-appointment]').length >= 2, 'screen')
      check(document.querySelectorAll('#app h1').length === 1 && document.querySelector('h1').textContent === words.title, `${label}: not one h1 with the title`)
      check(words.open.test(main().textContent), `${label}: the open times are not titled for the kind`)
      const offered = [...document.querySelectorAll('[data-action=booking-pick]')].map(el => el.dataset.slot)
      check(offered.length === 2 && offered.every(id => /^slot-advising-/.test(id)), `${label}: expected the server's two advising times, got ${offered}`)
      check(!document.querySelector('[data-slot=slot-advising-20261219-1400]'), `${label}: a time the server did not offer is shown`)
      fits('screen'); named('screen')
      // 8.27.46: with the sharing permission off the platform refuses; the student is told why and nothing reaches the office.
      await fetch('/fixture/share?on=0', { method: 'POST' })
      document.querySelector('[data-action=booking-pick]').click()
      await until(() => document.querySelector('[data-booking-review=book]'), 'consent review')
      document.querySelector('[data-action=booking-confirm]').click()
      await until(() => document.querySelector('[data-booking-notice-code=CONSENT_REQUIRED]'), 'consent refusal')
      check(/Nothing was sent to the office|No se envió nada a la oficina/.test(main().textContent), `${label}: the refusal does not say nothing was sent`)
      check(/Sharing support appointments with staff|Compartir las citas de apoyo con el personal/.test(main().textContent), `${label}: the refusal does not say why`)
      const toPrivacy = document.querySelector('[data-booking-notice-code=CONSENT_REQUIRED] + p [data-action=navigate][data-route=trust]')
      check(toPrivacy && /Open Privacy|Abrir Privacidad/.test(toPrivacy.textContent), `${label}: the way to turn it on is missing`)
      const afterRefusal = await (await fetch('/fixture/state')).json()
      check(afterRefusal.requests.length === 0 && afterRefusal.appointments.length === 2, `${label}: something reached the office with the permission off`)
      fits('consent refused'); named('consent refused')
      await fetch('/fixture/share?on=1', { method: 'POST' })
      // A booking: pick opens a review, nothing is sent until the student confirms.
      document.querySelector('[data-action=booking-pick]').click()
      await until(() => document.querySelector('[data-booking-review=book]'), 'review')
      check(words.review.test(main().textContent), `${label}: the review is not in the student's language`)
      check((await (await fetch('/fixture/state')).json()).requests.length === 0, `${label}: something was sent before confirming`)
      fits('review'); named('review')
      document.querySelector('[data-action=booking-confirm]').click()
      await until(() => document.querySelector('[data-booking-notice=booked]') && document.querySelector('[data-appointment=sa-000100]'), 'booked')
      check(words.booked.test(document.querySelector('[data-booking-notice=booked]').textContent), `${label}: the confirmation is missing`)
      check(words.waiting.test(document.querySelector('[data-appointment=sa-000100]').textContent), `${label}: the new booking is not shown as waiting`)
      check(!document.querySelector(`[data-action=booking-pick][data-slot="${offered[0]}"]`), `${label}: the booked time is still offered`)
      fits('booked'); named('booked')
      // A reschedule of the confirmed appointment: a request the student confirms.
      document.querySelector('[data-appointment=sa-000001] [data-action=booking-reschedule]').click()
      await until(() => document.querySelector('[data-action=booking-pick]'), 'reschedule slots')
      fits('reschedule slots'); named('reschedule slots')
      document.querySelector('[data-action=booking-pick]').click()
      await until(() => document.querySelector('[data-booking-review=reschedule]'), 'reschedule review')
      document.querySelector('[data-action=booking-confirm]').click()
      await until(() => document.querySelector('[data-appointment=sa-000001] [data-appointment-pending=reschedule]'), 'reschedule pending')
      check(words.pending.test(document.querySelector('[data-appointment=sa-000001]').textContent), `${label}: the pending move is not in the student's language`)
      // A cancel of the other confirmed appointment.
      document.querySelector('[data-appointment=sa-000002] [data-action=booking-cancel]').click()
      await until(() => document.querySelector('[data-booking-review=cancel]'), 'cancel review')
      fits('cancel review'); named('cancel review')
      document.querySelector('[data-action=booking-confirm]').click()
      await until(() => document.querySelector('[data-appointment=sa-000002] [data-appointment-pending=cancel]'), 'cancel pending')
      check(words.cancelPending.test(document.querySelector('[data-appointment=sa-000002]').textContent), `${label}: the pending cancel is not in the student's language`)
      const sent = (await (await fetch('/fixture/state')).json()).requests
      check(JSON.stringify(sent.map(item => item.path)) === JSON.stringify(['/v1/platform/support-appointments', '/v1/platform/support-appointments/sa-000001/reschedule', '/v1/platform/support-appointments/sa-000002/cancel']) && sent.every(item => item.body.confirmed === true), `${label}: the requests sent were ${JSON.stringify(sent)}`)
      fits('changes'); named('changes')
      // The booking appears on the schedule.
      store.navigate('schedule'); (await import('/src/schedule-test-helpers.js')).showCalendar(store)
      await until(() => document.querySelector('[data-schedule-appointments]') && document.querySelector('[data-schedule-appointment=sa-000100]'), 'schedule')
      check(words.schedule.test(document.querySelector('[data-schedule-appointments]').textContent), `${label}: the schedule section is not in the student's language`)
      fits('schedule'); named('schedule')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack || error.message }) }
}

test('connected Support offers the server\'s times, books, reschedules and cancels through confirmed requests and shows the booking on the Schedule, in English and Spanish, both directions, at 200% text', { skip: !chrome, timeout: 150000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const slot = (type, day, hour) => ({ id: `slot-${type}-${day.replaceAll('-', '')}-${hour}00`, type, startAt: `${day}T${hour}:00:00.000Z`, endAt: `${day}T${hour}:30:00.000Z` })
  const fresh = () => ({
    open: { advising: [slot('advising', '2026-12-16', '15'), slot('advising', '2026-12-17', '16')], tutoring: [slot('tutoring', '2026-12-18', '17')], 'learning-center': [] },
    appointments: [
      { id: 'sa-000001', type: 'advising', status: 'confirmed', slot: slot('advising', '2026-12-18', '14'), requestedAt: '2026-12-09T15:00:00.000Z' },
      { id: 'sa-000002', type: 'tutoring', status: 'confirmed', slot: slot('tutoring', '2026-12-21', '17'), requestedAt: '2026-12-09T15:00:00.000Z' },
    ],
    requests: [], shares: true,
  })
  let held = fresh()
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'connected-support-booking-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    const path = new URL(req.url, 'http://localhost').pathname, query = new URL(req.url, 'http://localhost').searchParams
    const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
    if (path === '/fixture/reset') { held = fresh(); return send({ ok: true }) }
    if (path === '/fixture/state') return send(held)
    if (path === '/fixture/share') { held.shares = new URL(req.url, 'http://localhost').searchParams.get('on') === '1'; return send({ ok: true }) }
    if (path.startsWith('/v1/')) {
      let raw = ''; for await (const chunk of req) raw += chunk
      const body = raw ? JSON.parse(raw) : null
      if (path.endsWith('/auth/session')) return send({ actor: { id: 'student-full', roles: ['student'] } })
      if (path === '/v1/registration/schedule') return send({ data: { found: true, credits: 12, canRegister: true, meetings: [], waitlist: [], holds: [] } })
      if (path === '/v1/platform/support-slots') {
        const taken = new Set(held.appointments.flatMap(item => [item.slot.id, item.pending?.slot?.id]))
        return send({ type: query.get('type'), slots: (held.open[query.get('type')] ?? []).filter(item => !taken.has(item.id)) })
      }
      if (path === '/v1/platform/support-appointments' && req.method === 'GET') return send({ appointments: held.appointments })
      if (req.method === 'POST' && path.startsWith('/v1/platform/support-appointments')) {
        if (!held.shares) return send({ error: { code: 'CONSENT_REQUIRED' } }, 409)
        held.requests.push({ path, body })
        if (path === '/v1/platform/support-appointments') { const found = Object.values(held.open).flat().find(item => item.id === body.slotId); const made = { id: 'sa-000100', type: body.type, status: 'requested', slot: found, requestedAt: '2026-12-10T15:00:00.000Z' }; held.appointments.push(made); return send({ appointment: made }, 201) }
        const [, id, action] = /\/(sa-\d{6})\/(reschedule|cancel)$/.exec(path), item = held.appointments.find(candidate => candidate.id === id)
        item.pending = action === 'cancel' ? { kind: 'cancel' } : { kind: 'reschedule', slot: Object.values(held.open).flat().find(candidate => candidate.id === body.slotId) }
        return send({ appointment: item }, 202)
      }
      return send({ error: { code: 'NOT_FOUND' } }, 404)
    }
    if (path !== '/connected-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/connected-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-connected-support-booking-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/connected-probe` })
  const outcome = JSON.parse(await until(async () => { const value = await evaluate('document.querySelector("#result")?.textContent'); return value && value !== 'PENDING' ? value : null }))
  assert.equal(outcome.error, undefined, outcome.error)
  assert.equal(outcome.ok, true)
})
