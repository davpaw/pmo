import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.41: the support appointment requests in the Decisions screen, connected to a platform that returns an inbox, in a real browser.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async (fn, label) => { for (let n = 0; n < 400; n++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error(label) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const mode = new URL(location.href).searchParams.get('mode')
    const { requestResources, apiRequests } = await import('/src/index.js')
    const { createHost, defineModule, roleOf } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const advisorLike = defineModule({
      headerLayout: 'rail', id: 'advisor', role: roleOf('advisor', 'inbox'), routes: [{ id: 'inbox', label: 'Decisions', icon: 'D' }], views: { inbox: () => '' }, reads: {}, grants: [], tour: [],
      platform: { roles: ['advisor'], domain: apiRequests, routes: { inbox: [requestResources.inbox] } },
    })
    const words = { 'en-US': { heading: 'Support appointment requests', draft: 'Draft a reason to decline', accept: 'Accept', decline: 'Decline', reason: /Write a reason before you decline/, confirm: /Confirm the decision before/ }, 'es-US': { heading: 'Solicitudes de citas de apoyo', draft: 'Redactar un motivo para rechazar', accept: 'Aceptar', decline: 'Rechazar', reason: /Escriba un motivo antes de rechazar/, confirm: /Confirme la decisión antes/ } }
    const log = async () => (await (await fetch('/__log')).json()).filter(item => item.method === 'POST')
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'ltr'], ['es-US', 'rtl'], ['en-US', 'rtl']]) {
      const label = `${language}/${dir}`, w = words[language]
      localStorage.clear(); const old = document.querySelector('#app'); old.replaceWith(old.cloneNode(false)); document.documentElement.dir = dir
      await fetch('/__reset')
      const store = createHost({ modules: [advisorLike], preferences: { language, locale: language, timeZone: 'UTC', textSize: 2, dir }, platform: { url: location.origin, development: true, online: navigator.onLine } })
      await store.ready
      mountHost({ root: document.querySelector('#app'), store })
      store.navigate('inbox')
      await until(() => document.querySelector('[data-support-queue]'), `${label}: the support section did not draw`)
      const fits = step => check(document.documentElement.scrollWidth <= innerWidth + 1, `${label}/${step}: horizontal overflow (${document.documentElement.scrollWidth} > ${innerWidth})`)
      const named = step => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}/${step}: an unnamed control`) }
      const levels = [...document.querySelectorAll('#main h1, #main h2, #main h3, #main h4, #main h5, #main h6')].map(h => Number(h.tagName[1]))
      check(document.querySelectorAll('#app h1').length <= 1 && levels.every((level, index) => index === 0 || level <= levels[index - 1] + 1), `${label}: heading levels ${levels.join(',')}`)
      const section = document.querySelector('[data-support-queue]')
      check(section.querySelector('h3').textContent === w.heading, `${label}: the heading is not in the reader's language`)
      const cards = [...section.querySelectorAll('[data-support-request]')]
      check(cards.length === 2 && cards[0].dataset.supportType === 'advising' && /2026/.test(cards[0].textContent) && cards[0].textContent.includes('student-1'), `${label}: the requests are missing`)
      check(!/student-9|transcript|grade/i.test(section.textContent), `${label}: another record of the student is shown`)
      fits('list'); named('list')
      const form = cards[0].querySelector('form'), reason = form.elements.rationale
      const press = value => { const b = [...form.querySelectorAll('button[name=decision]')].find(x => x.value === value); check(b && b.textContent.trim() === (value === 'accept' ? w.accept : w.decline), `${label}: the ${value} button is not named in the reader's language`); b.click() }
      const drafter = [...form.querySelectorAll('[data-action=requests-draft-reason]')].find(b => b.textContent.includes(w.draft))
      check(drafter, `${label}: no draft button`)
      drafter.click()
      check(reason.value.length > 10 && (await log()).length === 0, `${label}: the draft did not only fill the box`)
      // Without the confirmation nothing is sent, and the reader is told why.
      press('accept')
      await until(() => w.confirm.test(document.querySelector('[data-support-error]')?.textContent ?? ''), `${label}: no message about the missing confirmation`)
      check((await log()).length === 0, `${label}: a decision was sent without a confirmation`)
      fits('error'); named('error')
      // Confirmed, but a decline with an empty reason is refused.
      const again = () => document.querySelector('[data-support-request="sa-000001"] form')
      again().elements.rationale.value = ''; again().elements.confirmed.checked = true
      ;[...again().querySelectorAll('button[name=decision]')].find(x => x.value === 'decline').click()
      await until(() => w.reason.test(document.querySelector('[data-support-error]')?.textContent ?? ''), `${label}: no message about the missing reason`)
      check((await log()).length === 0, `${label}: a decline without a reason was sent`)
      again().elements.rationale.value = 'The advisor is away that day.'; again().elements.confirmed.checked = true
      ;[...again().querySelectorAll('button[name=decision]')].find(x => x.value === 'decline').click()
      await until(async () => (await log()).length === 1, `${label}: the confirmed decline was not sent`)
      const posts = await log()
      check(posts[0].path === '/v1/platform/support-appointments/sa-000001/decide', `${label}: wrong path ${posts[0].path}`)
      const sent = JSON.parse(posts[0].body)
      check(sent.decision === 'decline' && sent.confirmed === true && sent.reason === 'The advisor is away that day.', `${label}: the decline did not carry the confirmation and reason`)
      await until(() => document.querySelectorAll('[data-support-request]').length === 1, `${label}: the decided request is still listed`)
      fits('end'); named('end')
    }
    result({ ok: true, mode })
  } catch (error) { result({ error: error.stack || error.message }) }
}

{
  test('the support appointment requests fit at 200% text in English and Spanish, left to right and right to left, and a decision needs a confirmation and (to decline) a reason, in a real browser', { skip: !chrome, timeout: 120000 }, async t => {
    const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
    let log = [], supportQueue = [
      { id: 'sa-000001', studentId: 'student-1', type: 'advising', change: 'book', slot: { startAt: '2026-12-16T14:00:00Z', endAt: '2026-12-16T14:30:00Z' }, requestedAt: '2026-12-15T09:00:00Z' },
      { id: 'sa-000002', studentId: 'student-3', type: 'advising', change: 'reschedule', slot: { startAt: '2026-12-17T16:00:00Z', endAt: '2026-12-17T16:30:00Z' }, from: { startAt: '2026-12-16T16:00:00Z', endAt: '2026-12-16T16:30:00Z' }, requestedAt: '2026-12-15T09:10:00Z' },
    ]
    const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'decisions-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
      if (path === '/__log') return send(log)
      if (path === '/__reset') { log = []; supportQueue = [supportQueue.find(x => x.id === 'sa-000001') ?? { id: 'sa-000001', studentId: 'student-1', type: 'advising', change: 'book', slot: { startAt: '2026-12-16T14:00:00Z', endAt: '2026-12-16T14:30:00Z' }, requestedAt: '2026-12-15T09:00:00Z' }, { id: 'sa-000002', studentId: 'student-3', type: 'advising', change: 'reschedule', slot: { startAt: '2026-12-17T16:00:00Z', endAt: '2026-12-17T16:30:00Z' }, from: { startAt: '2026-12-16T16:00:00Z', endAt: '2026-12-16T16:30:00Z' }, requestedAt: '2026-12-15T09:10:00Z' }]; return send({}) }
      if (path.startsWith('/v1/')) {
        let raw = ''; for await (const chunk of req) raw += chunk
        log.push({ method: req.method, path, body: raw })
        if (path.endsWith('/auth/session')) return send({ actor: { id: 'advisor-1', roles: ['advisor'] } })
        if (path === '/v1/platform/inbox') return send({ actorId: 'advisor-1', queue: [], recent: [], supportAppointmentQueue: supportQueue })
        if (path === '/v1/platform/support-appointments/sa-000001/decide') { supportQueue = supportQueue.filter(x => x.id !== 'sa-000001'); return send({ appointment: { id: 'sa-000001', status: 'declined' } }) }
        return send({ error: { code: 'NOT_FOUND' } }, 404)
      }
      if (path !== '/decisions-probe') return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(await vite.transformIndexHtml('/decisions-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
    }) } }] })
    const profile = mkdtempSync(join(tmpdir(), 'decisions-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/decisions-probe` })
    const outcome = JSON.parse(await until(async () => { const value = await evaluate('document.querySelector("#result")?.textContent'); return value && value !== 'PENDING' ? value : null }))
    assert.equal(outcome.error, undefined, outcome.error)
    assert.equal(outcome.ok, true)
  })
}
