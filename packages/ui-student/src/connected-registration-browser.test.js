import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.21: Registration opens through the connected host (a platform URL is set) and draws server data only.
// Step 8.27.34: it also draws the college's registration dates and schedule options (mode 'dated'), and says so when it has none.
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
      localStorage.clear(); document.querySelector('#app').innerHTML = ''; document.documentElement.dir = dir
      const store = createHost({ modules: [studentModule], preferences: { language, locale: language, textSize: 2, dir }, platform: { url: location.origin, development: true, online: navigator.onLine } })
      await store.ready
      mountHost({ root: document.querySelector('#app'), store })
      check(store.getState().remote === true, 'The host is not connected')
      store.navigate('registration'); store.setViewState({ registrationUi: { pending: null, sent: null, notice: null, compare: true, dates: true } })
      await until(() => document.querySelector('[data-registration=server]') && document.querySelector('[data-registration-status]').dataset.registrationStatus !== 'loading')
      const text = document.querySelector('#main').textContent
      check(!/not yet connected to a service|no se ha conectado|todavía no está conectad/i.test(text), `${language}: the not-connected line is shown on Registration`)
      check(!(mode === 'dated' || mode === 'generated' ? /BIO 310|CHEM 202|MATH 220|Fall schedule options|Opciones de horario de otoño/ : /BIO 310|CHEM 202|Option A|Opción A|Fall schedule options|Registration closes/).test(text), `${language}: a demonstration fixture is shown`)
      check(document.documentElement.scrollWidth <= innerWidth + 1, `${language}/${dir}: horizontal overflow`)
      check(document.querySelectorAll('#main h1').length === 1, `${language}: not exactly one h1`)
      const status = document.querySelector('[data-registration-status]').dataset.registrationStatus
      if (mode === 'ready' || mode === 'dated' || mode === 'generated') {
        check(status === 'ready' && /ENGCMP0203/.test(text) && /SOC0436/.test(text), `${language}: the server's classes are not shown`)
        check(document.querySelector('[data-registration-state=open]'), `${language}: the open state is not shown`)
        check(/15/.test(text), `${language}: the server credits are not shown`)
        if (mode === 'ready') check(document.querySelector('[data-registration-dates=none]') && document.querySelector('[data-registration-options=none]'), `${language}: the not-provided states are not shown when the college gave no dates or options`)
        if (mode === 'ready') check(!document.querySelector('[data-registration-compare]') && !document.querySelector('[data-event]'), `${language}: a date or option is shown that the college did not provide`)
      }
      if (mode === 'dated') {
        const events = [...document.querySelectorAll('[data-event]')].map(el => el.dataset.event)
        check(events.join() === 'payment-due,registration-closes,registration-opens,advising-check-in', `${language}: dates are not upcoming then past: ${events}`)
        check(document.querySelector('[data-registration-past]') && document.querySelectorAll('[data-event][data-past=true]').length === 2, `${language}: past dates are not kept apart`)
        check(document.querySelector('[data-event=payment-due] [data-action=navigate][data-route=money]'), `${language}: a coming date has no next step`)
        check(document.querySelector('table[data-registration-compare]') && document.querySelectorAll('[data-option-head]').length === 2, `${language}: the options are not compared on one table`)
        check(document.querySelector('[data-rules=must]') && document.querySelector('[data-rules=nice]'), `${language}: must-meet and nice-to-have rules are missing`)
        check(/Mornings/.test(text) && /12 to 18 credits/.test(text) && /7/.test(document.querySelector('[data-credits=A]').textContent), `${language}: the college's option is not shown`)
        const plansBefore = await (await fetch('/plan-calls')).json()
        document.querySelector('[data-action=registration-pick][data-option=A]').click()
        await until(() => document.querySelector('[data-registration-confirm=A]'))
        check(/saves a plan|Guarda un plan/.test(document.querySelector('[data-registration-confirm=A]').textContent), `${language}: the effect is not stated`)
        check((await (await fetch('/plan-calls')).json()).length === plansBefore.length, `${language}: picking sent a request before confirmation`)
        check(document.documentElement.scrollWidth <= innerWidth + 1, `${language}/${dir}: horizontal overflow in the confirmation`)
        document.querySelector('[data-action=registration-plan-send]').click()
        await until(() => document.querySelector('[data-registration-notice=sent]'))
        const plans = await (await fetch('/plan-calls')).json()
        check(plans.length === plansBefore.length + 1 && plans.at(-1).payload.optionId === 'A' && plans.at(-1).payload.sections.length === 2, `${language}: the schedule-plan request was not sent once`)
        check(!document.querySelector('[data-registration-confirm]'), `${language}: the confirmation stays open after sending`)
      }
      if (mode === 'generated') {
        const block = document.querySelector('[data-registration-generated=generated]')
        check(block && /Options built for you|Opciones creadas para usted/.test(block.textContent) && /Proposal|Propuesta/.test(block.textContent), `${language}: the generated options are not shown as proposals`)
        check(block.querySelectorAll('[data-option-head]').length === 2 && block.querySelector('[data-rule-result=unchecked]'), `${language}: the generated options or a cannot-be-checked rule are missing`)
        check(document.querySelectorAll('table[data-registration-compare]').length === 2, `${language}: the college's and the built options are not both compared`)
        const plansBefore = await (await fetch('/plan-calls')).json()
        block.querySelector('[data-action=registration-pick][data-option=G1]').click()
        await until(() => document.querySelector('[data-registration-confirm=G1]'))
        check((await (await fetch('/plan-calls')).json()).length === plansBefore.length, `${language}: picking a built option sent a request before confirmation`)
        check(document.documentElement.scrollWidth <= innerWidth + 1, `${language}/${dir}: horizontal overflow in the built options`)
        document.querySelector('[data-action=registration-plan-send]').click()
        await until(() => document.querySelector('[data-registration-notice=sent]'))
        const plans = await (await fetch('/plan-calls')).json()
        check(plans.length === plansBefore.length + 1 && plans.at(-1).payload.optionId === 'gen-mornings', `${language}: the schedule-plan request was not sent once with the platform's id`)
      }
      if (mode === 'hold') {
        check(document.querySelector('[data-registration-state=hold]') && /Balance due|bursar/.test(text), `${language}: the hold is not shown`)
      } else if (mode === 'none') check(status === 'none', `${language}: no-record state is ${status}`)
      for (const control of document.querySelectorAll('#app button')) check(control.textContent.trim() || control.getAttribute('aria-label'), `${language}: an unnamed button`)
    }
    result({ ok: true, mode })
  } catch (error) { result({ error: error.stack || error.message }) }
}

for (const mode of ['ready', 'hold', 'none', 'dated', 'generated']) {
  test(`connected Registration draws the server's registration (${mode}) and never a demonstration fixture or the not-connected line, in English and Spanish at 200% text`, { skip: !chrome, timeout: 90000 }, async t => {
    const root = fileURLToPath(new URL('..', import.meta.url))
        const planCalls = []
    const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'connected-registration-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
      if (path.startsWith('/v1/')) {
        let raw = ''; for await (const chunk of req) raw += chunk
        if (path.endsWith('/auth/session')) return send({ actor: { id: 'student-full', roles: ['student'] } })
        if (path === '/v1/registration/schedule-plan' && req.method === 'POST') { planCalls.push(JSON.parse(raw || '{}')); return send({ proposal: { id: 'p-' + planCalls.length } }, 202) }
        if (path === '/v1/registration/schedule') {
          const meeting = (id, courseId, start, end) => ({ enrollmentId: 'EN-' + id, credits: 3, id, courseId, number: '01', term: '2026-fall', days: ['M', 'W'], start, end, modality: 'In person', status: 'open', seatsOpen: 5, waitlisted: 0 })
          if (mode === 'none') return send({ data: { found: false, message: 'No registered classes are on file for this person.', registration: null } })
          const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)
          const registration = mode !== 'dated' && mode !== 'generated' ? null : { term: 'F26', timeZone: 'America/New_York', today: day(0), ...(mode === 'generated' ? { generated: { status: 'generated', term: 'F26', proposal: true, solver: { limit: 'reference' }, withheldOptions: [], options: [
            { id: 'gen-mornings', strategy: 'mornings', credits: 6, courses: [{ sectionId: 'S-7', courseId: 'EN101', number: '01', days: ['Tu', 'Th'], start: '08:30', end: '09:45', modality: 'In person' }, { sectionId: 'S-8', courseId: 'PH101', number: '01', days: ['M', 'W'], start: '09:00', end: '09:50', modality: 'In person' }], rules: [{ id: 'load', level: 'must', label: '3 to 9 credits', met: true }, { id: 'nofri', level: 'nice', label: 'No Fridays', met: false }, { id: 'odd', level: 'nice', label: 'A rule nobody can check', met: null }] },
            { id: 'gen-fewest-days', strategy: 'fewest-days', credits: 4, courses: [{ sectionId: 'S-9', courseId: 'HI101', number: '01', days: ['Tu', 'Th'], start: '13:00', end: '14:15', modality: 'In person' }], rules: [{ id: 'load', level: 'must', label: '3 to 9 credits', met: true }] }] } } : {}), withheldOptions: [], dates: [
            { id: 'advising-check-in', kind: 'appointment', day: day(-20), time: null }, { id: 'registration-opens', kind: 'registration', day: day(-10), time: '08:00' },
            { id: 'payment-due', kind: 'deadline', day: day(12), time: null }, { id: 'registration-closes', kind: 'registration', day: day(30), time: '17:00' }],
          options: [
            { id: 'A', name: 'Mornings', credits: 7, courses: [{ sectionId: 'S-1', courseId: 'CS101', number: '01', days: ['Tu', 'Th'], start: '09:30', end: '10:45', modality: 'In person' }, { sectionId: 'S-2', courseId: 'MA110', number: '01', days: ['M', 'W'], start: '13:00', end: '13:50', modality: 'In person' }], rules: [{ id: 'credits', level: 'must', met: true, label: '12 to 18 credits' }, { id: 'friday', level: 'nice', met: false, label: 'Friday off' }] },
            { id: 'B', name: 'Afternoons', credits: 6, courses: [{ sectionId: 'S-3', courseId: 'CS101', number: '02', days: ['M', 'W', 'F'], start: '13:00', end: '13:50', modality: 'In person' }], rules: [{ id: 'credits', level: 'must', met: false, label: '12 to 18 credits' }, { id: 'friday', level: 'nice', met: false, label: 'Friday off' }] }] }
          return send({ data: { found: true, studentId: 'S1', credits: 15, registration, canRegister: mode === 'ready' || mode === 'dated' || mode === 'generated', waitlist: [], holds: mode === 'hold' ? [{ code: 'bursar', reason: 'Balance due', blocksRegistration: true }] : [], meetings: [meeting('a', 'ENGCMP0203', '08:00', '08:50'), meeting('b', 'SOC0436', '15:00', '15:50')] } })
        }
        return send({ error: { code: 'NOT_FOUND' } }, 404)
      }
      if (path === '/plan-calls') return send(planCalls)
      if (path !== '/connected-probe') return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(await vite.transformIndexHtml('/connected-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
    }) } }] })
    const profile = mkdtempSync(join(tmpdir(), 'student-connected-registration-'))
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
