import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.9.14: a registrar asks for the status of one person application, with a stated reason, in the shared intent and result area, in a
// real browser. The server is a fixture that answers as the platform does: a subject and a reason are needed, other roles are refused, nothing is written.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const until = async fn => { for (let n = 0; n < 300; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error('The page did not settle: ' + document.body.innerText.replace(/\s+/g, ' ').slice(0, 600)) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { registrarModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [registrarModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' }, platform: { url: location.origin, development: true, online: navigator.onLine } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(innerWidth === W && document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const requests = async () => (await (await fetch('/fixture/requests')).json())
    const reads = async () => (await requests()).filter(item => item.path.startsWith('/v1/admissions'))
    const ask = async text => {
      await until(() => document.querySelector('#intent-input') && !document.querySelector('#intent-input').disabled)
      document.querySelector('#intent-input').value = text
      document.querySelector('form[data-form=ask] button[type=submit]').click()
      await until(() => document.querySelector('[data-form=read-inputs]'))
    }
    const fill = values => { for (const [name, value] of Object.entries(values)) document.querySelector(`#read-input-${name}`).value = value }
    const send = async () => { document.querySelector('[data-form=read-inputs] button[type=submit]').click(); await until(() => document.querySelector('[data-form=read-inputs] button[disabled]') && !/loading|cargando/i.test(document.querySelector('#main').innerText)); await frame() }
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label') || control.getAttribute('title'), `${label}: a control has no name`) }
    const english = { title: 'Application status', stage: 'In review', term: 'Term' }, spanish = { title: 'Estado de la solicitud', stage: 'En revisión', term: 'Período' }

    // Nothing is read by asking; the registrar names the person and the reason before anything is requested.
    await ask('What is the status of the application for student-a?')
    check(!(await reads()).length, 'Asking read the record before the person confirmed')
    check(document.querySelector('label[for=read-input-subject]') && document.querySelector('label[for=read-input-accessReason]'), 'The inputs are not labelled')
    fits('inputs'); named('inputs')
    fill({ subject: 'student-a' }); document.querySelector('[data-form=read-inputs] button[type=submit]').click(); await frame()
    check(!(await reads()).length && document.querySelector('#read-error-accessReason[role=alert]'), 'A missing reason was not refused on the page without a request')
    fill({ subject: '<script>', accessReason: 'Checking the file' }); document.querySelector('[data-form=read-inputs] button[type=submit]').click(); await frame()
    check(!(await reads()).length && document.querySelector('#read-error-subject[role=alert]') && !/<script>/.test(document.querySelector('#read-error-subject').textContent), 'An invalid subject was not refused on the page')
    fill({ subject: 'student-a', accessReason: 'Checking the file' }); await send()
    const card = () => document.querySelector('[data-read-status=application]')
    check(card() && /In review/.test(card().textContent) && card().querySelector('.ds-pill'), 'The status is not shown as a status')
    check(!/private-|application-a|Chemistry/.test(document.body.textContent), 'A reference or another record reached the page')
    check(!card().querySelector('button, textarea, form, input'), 'The status offers a control')
    check(!document.querySelector('[data-operation], [data-form=lifecycle-proposal]') && !/Recommend an admissions decision|Approve|Admit/.test(document.body.textContent), 'An admissions office decision control appeared')
    check(JSON.stringify(await reads()) === JSON.stringify([{ method: 'GET', path: '/v1/admissions/application-status?accessReason=Checking%20the%20file&subject=student-a' }]), `The read was not one plain GET: ${JSON.stringify(await reads())}`)
    fits('status'); named('status')

    // A person with nothing on file is told so; a refused role sees no record.
    await ask('status'); fill({ subject: 'nobody', accessReason: 'Checking the file' }); await send()
    check(!card() && /nothing on file|not on file|expected something/i.test(document.body.textContent), 'An empty result was not reported')
    await fetch('/fixture/role/aid', { method: 'POST' })
    await ask('status'); fill({ subject: 'student-b', accessReason: 'Checking the file' }); await send()
    check(!card() && !/Chemistry|application-b|2028SP/.test(document.body.textContent), 'A record reached a caller without admissions scope')
    await fetch('/fixture/role/registrar', { method: 'POST' })

    // A failure shows no status and no stale record.
    await fetch('/fixture/fail', { method: 'POST' })
    await ask('status'); fill({ subject: 'student-a', accessReason: 'Checking the file' }); await send()
    check(!card() && /could not be read|not available|try again/i.test(document.body.textContent), 'A failed read was not reported')
    await fetch('/fixture/ok', { method: 'POST' })

    // Large text, both languages, both directions.
    for (const [language, dir, textSize, words] of [['es-US', 'ltr', 1, spanish], ['en-US', 'rtl', 2, english], ['es-US', 'rtl', 2, spanish]]) {
      store.setPreferences({ language, dir, textSize }); await frame()
      await ask(language === 'es-US' ? '¿Cuál es el estado de la solicitud?' : 'status'); fill({ subject: 'student-a', accessReason: 'Checking the file' }); await send()
      check(card() && card().textContent.includes(words.title) && card().textContent.includes(words.stage), `${language}: the status is not in the person's language`)
      fits(`${language}/${dir}/${textSize}`); named(`${language}/${dir}`)
      check([...card().querySelectorAll('*')].every(el => { const r = el.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 }), `${language}/${dir}/${textSize}: the status leaves the viewport`)
      check(getComputedStyle(document.documentElement).direction === dir || document.documentElement.dir === dir, `${language}: direction not applied`)
    }
    store.setPreferences({ language: 'en-US', dir: 'ltr', textSize: 1 }); await frame()

    // A different staff member on the same screen: the earlier result is gone.
    await ask('status'); fill({ subject: 'student-a', accessReason: 'Checking the file' }); await send()
    check(card(), 'No status before the identity change')
    await fetch('/fixture/actor/registrar-2', { method: 'POST' })
    await store.refresh(); await frame()
    check(!card() && !/Theatre Arts|2027FA/.test(document.body.textContent), 'The earlier status stayed after the identity changed')
    result({ ok: true, width: W })
  } catch (error) { result({ error: error.stack }) }
}

test('a registrar reads the application status of one person with a stated reason in the shared result area, in a real browser at 320px and 1024px', { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const APPLICATIONS = {
    'student-a': { found: true, applicationId: 'application-a', term: '2027FA', intendedMajor: 'Theatre Arts, BA', stage: 'in-review', submittedAt: '2026-11-02T15:00:00Z', documents: ['private-doc-1'], decision: null },
    'student-b': { found: true, applicationId: 'application-b', term: '2028SP', intendedMajor: 'Chemistry, BS', stage: 'admitted', submittedAt: '2026-11-04T15:00:00Z', documents: [], decision: 'admit' },
  }
  const fixture = { actor: 'registrar-1', role: 'registrar', failing: false, requests: [] }
  const SERVICE = { workUnitId: 'highered.admissions.application-status', label: 'Check application status', effect: 'read', method: 'GET', path: '/v1/admissions/application-status', parameters: [{ name: 'subject', type: 'subject', required: false, label: 'read.param.subject' }, { name: 'accessReason', type: 'accessReason', required: false, label: 'read.param.accessReason' }], parameterContract: '2026-12-08.contextual-read.v1' }
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'status-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    const url = new URL(req.url, 'http://localhost'), path = url.pathname
    const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
    if (path === '/fixture/requests') return send(fixture.requests)
    if (path === '/fixture/fail') { fixture.failing = true; return send({ ok: true }) }
    if (path === '/fixture/ok') { fixture.failing = false; return send({ ok: true }) }
    if (path.startsWith('/fixture/actor/')) { fixture.actor = path.split('/').pop(); return send({ ok: true }) }
    if (path.startsWith('/fixture/role/')) { fixture.role = path.split('/').pop(); return send({ ok: true }) }
    if (path.startsWith('/v1/')) {
      let raw = ''; for await (const chunk of req) raw += chunk
      fixture.requests.push({ method: req.method, path: path + url.search })
      if (path.endsWith('/auth/session')) return send({ actor: { id: fixture.actor, roles: fixture.role === 'registrar' ? ['registrar'] : ['financial_aid_reviewer', 'registrar'] } })
      if (path === '/v1/platform/ai/route') return send({ service: SERVICE, source: 'rules', confidence: 1 })
      if (path === '/v1/admissions/application-status') {
        if (req.method !== 'GET') return send({ error: { code: 'METHOD_NOT_ALLOWED' } }, 405)
        if (fixture.failing) return send({ error: { code: 'UNAVAILABLE', message: 'Try again.' } }, 503)
        const subject = url.searchParams.get('subject'), reason = url.searchParams.get('accessReason')
        if (fixture.role !== 'registrar') return send({ error: { code: 'ROLE_REQUIRED', message: 'Your role does not permit this.' } }, 403)
        if (!subject || !reason) return send({ error: { code: 'READ_PARAMETER_INVALID', message: 'One or more inputs for this read are missing or not allowed.' } }, 400)
        return send({ data: APPLICATIONS[subject] ?? { found: false } })
      }
      if (path === '/v1/platform/proposals') return send({ proposals: [] })
      return send({ error: { code: 'NOT_FOUND' } }, 404)
    }
    if (path !== '/status-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/status-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'registrar-status-browser-'))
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
  for (const width of [320, 1024]) {
    fixture.actor = 'registrar-1'; fixture.role = 'registrar'; fixture.failing = false; fixture.requests.length = 0
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/status-probe` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.width, width)
    assert.ok(fixture.requests.every(item => item.method === 'GET' || item.path === '/v1/platform/ai/route'), 'something other than a read was sent')
  }
})
