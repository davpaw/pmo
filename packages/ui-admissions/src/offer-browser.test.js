import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.9.15: an admissions director reads a permitted offer with a stated reason in the shared intent and result area, in a real browser; an
// admissions reader in the same shell is refused. The server is a fixture that follows the platform's rules and writes nothing.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const until = async fn => { for (let n = 0; n < 300; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error('The page did not settle: ' + document.body.innerText.replace(/\s+/g, ' ').slice(0, 600)) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { admissionsModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [admissionsModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' }, platform: { url: location.origin, development: true, online: navigator.onLine } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(innerWidth === W && document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const requests = async () => (await (await fetch('/fixture/requests')).json())
    // The admissions route also loads the offer without a subject when it opens; only reads about a named person are the journey's.
    const reads = async () => (await requests()).filter(item => item.path.startsWith('/v1/enrollment') && item.path.includes('subject='))
    const ask = async text => {
      await until(() => document.querySelector('#intent-input') && !document.querySelector('#intent-input').disabled)
      document.querySelector('#intent-input').value = text
      document.querySelector('form[data-form=ask] button[type=submit]').click()
      await until(() => document.querySelector('[data-form=read-inputs]'))
    }
    const fill = values => { for (const [name, value] of Object.entries(values)) document.querySelector(`#read-input-${name}`).value = value }
    const submit = () => document.querySelector('[data-form=read-inputs] button[type=submit]').click()
    const send = async () => { submit(); await until(() => document.querySelector('[data-form=read-inputs] button[disabled]') && !/loading|cargando/i.test(document.querySelector('#main').innerText)); await frame() }
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label') || control.getAttribute('title'), `${label}: a control has no name`) }
    const card = () => document.querySelector('[data-read-status=offer]')
    const READ = '/v1/enrollment/offer?accessReason=Advising%20meeting&subject=student-1'
    const reason = 'Advising meeting'
    const english = { title: 'Enrollment offer', stage: 'Accepted', task: 'Housing' }, spanish = { title: 'Oferta de inscripción', stage: 'Aceptada', task: 'Vivienda' }
    const leaked = () => /offer-private|rev-private|private-deposit|private-task|student-2/.test(document.body.textContent)

    // Nothing is read by asking; the person is named, with a purpose, before anything is requested.
    await ask('Review an enrollment offer')
    check(!(await reads()).length, 'Asking read the offer before the person confirmed')
    check(document.querySelector('label[for=read-input-subject]') && document.querySelector('label[for=read-input-accessReason]'), 'The inputs are not labelled')
    fits('inputs'); named('inputs')
    fill({ subject: 'student-1' }); submit(); await frame()
    check(!(await reads()).length && document.querySelector('#read-error-accessReason[role=alert]'), 'A missing reason was not refused on the page without a request')
    fill({ subject: '<script>', accessReason: reason }); submit(); await frame()
    check(!(await reads()).length && document.querySelector('#read-error-subject[role=alert]'), 'An invalid subject was not refused on the page')
    fill({ subject: 'student-1', accessReason: reason }); await send()
    check(card() && /Accepted/.test(card().textContent) && card().querySelector('.ds-pill'), 'The offer is not shown as a status')
    check(/\$500/.test(card().textContent) && /Housing/.test(card().textContent), 'The deposit or tasks are missing')
    check(!leaked(), 'An identifier, reference or another record reached the page')
    check(!card().querySelector('button, textarea, form, input') && !document.querySelector('[data-operation], [data-form=lifecycle-proposal]') && !/Accept the offer|Decline the offer|Withdraw/.test(document.body.textContent), 'The offer read offers a decision control')
    check(JSON.stringify(await reads()) === JSON.stringify([{ method: 'GET', path: READ }]), `The read was not one plain GET: ${JSON.stringify(await reads())}`)
    fits('offer'); named('offer')

    // The same shell as an admissions reader: authority does not come from the screen.
    await fetch('/fixture/role/reader', { method: 'POST' })
    await store.refresh(); await frame()
    check(!card() && !/\$500|Housing/.test(document.body.textContent), 'The director\'s offer stayed after the role changed')
    await ask('offer'); fill({ subject: 'student-1', accessReason: reason }); await send()
    check(!card() && !leaked() && !/\$500/.test(document.body.textContent), 'A reader saw an offer')
    check(document.querySelector('[role=alert], [role=status]'), 'The reader\'s refusal was not shown')
    fits('reader')
    await fetch('/fixture/role/director', { method: 'POST' })
    await store.refresh(); await frame()
    // A person with nothing on file is told so.
    await ask('offer'); fill({ subject: 'student-3', accessReason: reason }); await send()
    check(!card() && /nothing on file|not on file|expected something/i.test(document.body.textContent), 'An empty result was not reported')

    // A failure shows no offer and no stale record.
    await fetch('/fixture/fail', { method: 'POST' })
    await ask('offer'); fill({ subject: 'student-1', accessReason: reason }); await send()
    check(!card() && /could not be read|not available|try again/i.test(document.body.textContent), 'A failed read was not reported')
    await fetch('/fixture/ok', { method: 'POST' })

    // Large text, both languages, both directions.
    for (const [language, dir, textSize, words] of [['es-US', 'ltr', 1, spanish], ['en-US', 'rtl', 2, english], ['es-US', 'rtl', 2, spanish]]) {
      store.setPreferences({ language, dir, textSize }); await frame()
      await ask(language === 'es-US' ? 'Revisar una oferta de inscripción' : 'offer'); fill({ subject: 'student-1', accessReason: reason }); await send()
      check(card() && card().textContent.includes(words.title) && card().textContent.includes(words.stage) && card().textContent.includes(words.task), `${language}: the offer is not in the person's language`)
      fits(`${language}/${dir}/${textSize}`); named(`${language}/${dir}`)
      check([...card().querySelectorAll('*')].every(el => { const r = el.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 }), `${language}/${dir}/${textSize}: the offer leaves the viewport`)
      check(getComputedStyle(document.documentElement).direction === dir || document.documentElement.dir === dir, `${language}: direction not applied`)
    }
    store.setPreferences({ language: 'en-US', dir: 'ltr', textSize: 1 }); await frame()
    // Switching to the reader again clears the result and never keeps the director's reach.
    await ask('offer'); fill({ subject: 'student-1', accessReason: reason }); await send()
    check(card(), 'No offer before the role change')
    await fetch('/fixture/role/reader', { method: 'POST' })
    await store.refresh(); await frame()
    check(!card() && !/\$500|Housing/.test(document.body.textContent), 'The offer stayed after the role changed')

    result({ ok: true, width: W })
  } catch (error) { result({ error: error.stack }) }
}

test('an admissions director reads a permitted offer and a reader in the same shell is refused, in a real browser at 320px and 1024px', { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const OFFER = { found: true, revision: 'rev-private', offerId: 'offer-private-1', status: 'accepted', depositCents: 50000, deadline: '2027-05-01T00:00:00Z', deposit: { status: 'prepared', evidenceRef: 'private-deposit-ref' },
    tasks: { deposit: { status: 'completed', evidenceRef: 'private-task-ref' }, housing: { status: 'open', dueAt: '2027-05-01T00:00:00Z' }, 'meal-plan': { status: 'overdue' } }, smsConsent: { active: true } }
  const OTHER = { ...OFFER, offerId: 'offer-private-2', depositCents: 99900 }
  const fixture = { role: 'director', failing: false, requests: [] }
  const SERVICE = { workUnitId: 'highered.enrollment.offer', label: 'Review an enrollment offer', effect: 'read', method: 'GET', path: '/v1/enrollment/offer', parameters: [{ name: 'subject', type: 'subject', required: false, label: 'read.param.subject' }, { name: 'accessReason', type: 'accessReason', required: false, label: 'read.param.accessReason' }], parameterContract: '2026-12-08.contextual-read.v1' }
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'offer-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    const url = new URL(req.url, 'http://localhost'), path = url.pathname
    const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
    if (path === '/fixture/requests') return send(fixture.requests)
    if (path === '/fixture/fail') { fixture.failing = true; return send({ ok: true }) }
    if (path === '/fixture/ok') { fixture.failing = false; return send({ ok: true }) }
    if (path.startsWith('/fixture/role/')) { fixture.role = path.split('/').pop(); return send({ ok: true }) }
    if (path.startsWith('/v1/')) {
      let raw = ''; for await (const chunk of req) raw += chunk
      fixture.requests.push({ method: req.method, path: path + url.search })
      if (path.endsWith('/auth/session')) return send({ actor: { id: 'admissions-1', roles: fixture.role === 'director' ? ['admissions-director'] : ['admissions-reader'] } })
      if (path === '/v1/platform/ai/route') return send({ service: SERVICE, source: 'rules', confidence: 1 })
      if (path === '/v1/enrollment/offer') {
        if (req.method !== 'GET') return send({ error: { code: 'METHOD_NOT_ALLOWED' } }, 405)
        if (fixture.failing) return send({ error: { code: 'UNAVAILABLE', message: 'Try again.' } }, 503)
        const subject = url.searchParams.get('subject'), reason = url.searchParams.get('accessReason')
        if (fixture.role !== 'director') return send({ error: { code: 'ACCESS_POLICY_DENIED', message: 'Published institution access policy does not permit this work unit.' } }, 403)
        if (!subject || !reason) return send({ error: { code: 'READ_PARAMETER_INVALID', message: 'One or more inputs for this read are missing or not allowed.' } }, 400)
        return send({ data: subject === 'student-1' ? OFFER : { found: false, message: 'No enrollment offer is on file.' } })
      }
      if (path === '/v1/platform/proposals') return send({ proposals: [] })
      return send({ error: { code: 'NOT_FOUND' } }, 404)
    }
    if (path !== '/offer-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/offer-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'admissions-offer-browser-'))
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
    fixture.role = 'director'; fixture.failing = false; fixture.requests.length = 0
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/offer-probe` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.width, width)
    assert.ok(fixture.requests.every(item => item.method === 'GET' || item.path === '/v1/platform/ai/route'), 'something other than a read was sent')
  }
})
