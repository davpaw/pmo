import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.37: the access administrator's queue of student access reports, connected to a platform that returns an inbox, in a real browser.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async (fn, label) => { for (let n = 0; n < 400; n++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error(label) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { requestResources, apiRequests } = await import('/src/index.js')
    const { createHost, defineModule, roleOf } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const adminLike = defineModule({
      headerLayout: 'rail', id: 'access', role: roleOf('access-admin', 'inbox'), routes: [{ id: 'inbox', label: 'Decisions', icon: 'D' }], views: { inbox: () => '' }, reads: {}, grants: [], tour: [],
      platform: { roles: ['access-admin'], domain: apiRequests, routes: { inbox: [requestResources.inbox] } },
    })
    const words = { 'en-US': { title: 'Students\' access reports', uphold: 'Uphold the report', draft: 'Draft a reason to uphold', needConfirm: 'Confirm the decision first.', needReason: 'Give a reason of at least 10 characters.' }, 'es-US': { title: 'Reportes de acceso de los estudiantes', uphold: 'Dar la razón al reporte', draft: 'Redactar un motivo para dar la razón', needConfirm: 'Primero confirme la decisión.', needReason: 'Dé un motivo de al menos 10 caracteres.' } }
    const posts = async () => (await (await fetch('/__log')).json()).filter(item => item.method === 'POST' && item.path.includes('/access-reports/'))
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'ltr'], ['es-US', 'rtl'], ['en-US', 'rtl']]) {
      const label = `${language}/${dir}`, w = words[language]
      localStorage.clear(); const old = document.querySelector('#app'); old.replaceWith(old.cloneNode(false)); document.documentElement.dir = dir
      await fetch('/__reset')
      const store = createHost({ modules: [adminLike], preferences: { language, locale: language, timeZone: 'UTC', textSize: 2, dir }, platform: { url: location.origin, development: true, online: navigator.onLine } })
      await store.ready
      mountHost({ root: document.querySelector('#app'), store })
      store.navigate('inbox')
      await until(() => document.querySelector('[data-access-reports]'), `${label}: the queue did not draw`)
      const fits = step => check(document.documentElement.scrollWidth <= innerWidth + 1, `${label}/${step}: horizontal overflow (${document.documentElement.scrollWidth} > ${innerWidth})`)
      const named = step => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}/${step}: an unnamed control`) }
      const levels = [...document.querySelectorAll('#main h1, #main h2, #main h3, #main h4, #main h5, #main h6')].map(h => Number(h.tagName[1]))
      check(document.querySelectorAll('#app h1').length <= 1 && levels.every((level, index) => index === 0 || level <= levels[index - 1] + 1), `${label}: heading levels ${levels.join(',')}`)
      const queue = document.querySelector('[data-access-reports]')
      check(queue.querySelector('h3').textContent === w.title, `${label}: the title is not in the administrator's language`)
      check(queue.querySelectorAll('[data-decision-id]').length === 1, `${label}: expected one report`)
      check(queue.querySelector('[data-access-fact=who]').textContent === 'advisor-1' && queue.querySelector('[data-access-fact=why]').textContent === 'Annual advising review' && /2026/.test(queue.querySelector('[data-access-fact=when]').textContent), `${label}: the reported entry is missing`)
      check(queue.querySelector('[data-access-note]').textContent === 'I did not expect this', `${label}: the student's note is missing`)
      check(!queue.textContent.includes('student-1'), `${label}: the student id is shown`)
      fits('list'); named('list')
      const form = queue.querySelector('form'), reason = form.elements.rationale, before = (await (await fetch('/__log')).json()).length
      check(reason.value === '', `${label}: the reason box is not empty`)
      const drafter = [...queue.querySelectorAll('[data-action=requests-draft-reason]')].find(b => b.textContent.includes(w.draft))
      check(drafter, `${label}: no draft button in the administrator's language`)
      drafter.click()
      check(reason.value.length > 30, `${label}: the draft did not fill the reason box`)
      check((await (await fetch('/__log')).json()).length === before && (await posts()).length === 0, `${label}: the draft sent something`)
      const uphold = [...form.querySelectorAll('button[name=decision]')].find(b => b.textContent.includes(w.uphold))
      check(uphold && form.querySelector('button[name=decision][value=dismiss]'), `${label}: the decision buttons are missing`)
      // No confirmation: nothing is sent.
      reason.value = ''
      uphold.click()
      await new Promise(resolve => setTimeout(resolve, 200))
      check((await posts()).length === 0, `${label}: a decision was sent without a confirmation or a reason`)
      form.elements.confirm.checked = true
      reason.value = 'too short'
      uphold.click()
      await new Promise(resolve => setTimeout(resolve, 200))
      check((await posts()).length === 0, `${label}: a decision was sent with a short reason`)
      reason.value = 'The access was not for the stated advising review. It is upheld.'
      fits('draft'); named('draft')
      uphold.click()
      await until(async () => (await posts()).length === 1, `${label}: the confirmed decision was not sent`)
      const sent = (await posts())[0]
      check(sent.path === '/v1/platform/access-reports/ar-000001/decide' && JSON.parse(sent.body).decision === 'uphold' && JSON.parse(sent.body).rationale.startsWith('The access was not'), `${label}: the decision did not carry the reason once`)
      await new Promise(resolve => setTimeout(resolve, 300))
      check((await posts()).length === 1, `${label}: the decision was sent more than once`)
      fits('end'); named('end')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack || error.message }) }
}

test('the access administrator\'s queue fits at 200% text in English and Spanish, left to right and right to left, and decides only with a reason and a confirmation, in a real browser', { skip: !chrome, timeout: 120000 }, async t => {
    const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
    let log = []
    const accessReportQueue = [{ id: 'ar-000001', studentId: 'student-1', reportedAt: '2026-12-14T15:30:00Z', note: 'I did not expect this', entry: { id: 'acc-12', at: '2026-12-10T10:00:00Z', byActorId: 'advisor-1', workUnitId: 'highered.academics.academic-plan', reason: 'Annual advising review' } }]
    const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'access-reports-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
      if (path === '/__log') return send(log)
      if (path === '/__reset') { log = []; return send({}) }
      if (path.startsWith('/v1/')) {
        let raw = ''; for await (const chunk of req) raw += chunk
        log.push({ method: req.method, path, body: raw })
        if (path.endsWith('/auth/session')) return send({ actor: { id: 'access-1', roles: ['access-admin'] } })
        if (path === '/v1/platform/inbox') return send({ actorId: 'access-1', queue: [], recent: [], accessReportQueue })
        if (path === '/v1/platform/access-reports/ar-000001/decide') return send({ report: { id: 'ar-000001', status: 'upheld' } })
        return send({ error: { code: 'NOT_FOUND' } }, 404)
      }
      if (path !== '/access-reports-probe') return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(await vite.transformIndexHtml('/access-reports-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
    }) } }] })
    const profile = mkdtempSync(join(tmpdir(), 'access-reports-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/access-reports-probe` })
    const outcome = JSON.parse(await until(async () => { const value = await evaluate('document.querySelector("#result")?.textContent'); return value && value !== 'PENDING' ? value : null }))
    assert.equal(outcome.error, undefined, outcome.error)
    assert.equal(outcome.ok, true)
  })
