import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.21.9: the catalog manager shell reads a named program in the shared intent and result area, in a real browser.
// The server is a fixture that follows the platform's rules for this read: program counts only, no person, nothing written.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const until = async fn => { for (let n = 0; n < 300; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error('The page did not settle: ' + document.body.innerText.replace(/\s+/g, ' ').slice(0, 600)) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { catalogManagerModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [catalogManagerModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' }, platform: { url: location.origin, development: true, online: navigator.onLine } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(innerWidth === W && document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const reads = async () => (await (await fetch('/fixture/requests')).json()).filter(item => item.path.startsWith('/v1/programs'))
    const ask = async text => {
      await until(() => document.querySelector('#intent-input') && !document.querySelector('#intent-input').disabled)
      document.querySelector('#intent-input').value = text
      document.querySelector('form[data-form=ask] button[type=submit]').click()
      await until(() => document.querySelector('[data-form=read-inputs]'))
    }
    const fill = values => { for (const name of ['major', 'subject', 'accessReason']) document.querySelector(`#read-input-${name}`).value = values[name] ?? '' }
    const submit = () => document.querySelector('[data-form=read-inputs] button[type=submit]').click()
    const send = async () => { submit(); await until(() => document.querySelector('[data-form=read-inputs] button[disabled]') && !/loading|cargando/i.test(document.querySelector('#main').innerText)); await frame() }
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label') || control.getAttribute('title'), `${label}: a control has no name`) }
    const card = () => document.querySelector('[data-read-status=program]')
    const NAME = 'Theatre Arts, BA'
    const english = { required: 'Required courses', electives: 'Elective options' }, spanish = { required: 'Cursos obligatorios', electives: 'Opciones de cursos optativos' }

    // Nothing is read by asking; the program is named and confirmed first.
    await ask('What does the theatre major require?')
    check(!(await reads()).length, 'Asking read the program before the person confirmed')
    check(['major', 'subject', 'accessReason'].every(name => document.querySelector(`label[for=read-input-${name}]`)), 'The inputs are not labelled')
    fits('inputs'); named('inputs')
    fill({ major: '<img src=x onerror=1>' }); submit(); await frame()
    check(!(await reads()).length && document.querySelector('#read-error-major[role=alert]'), 'An invalid program name was not refused on the page')
    fill({ major: NAME, subject: 'someone-else' }); submit(); await frame()
    check(!(await reads()).length && document.querySelector('#read-error-accessReason[role=alert]'), 'Naming a person without a reason was not refused on the page')
    fill({ major: NAME }); await send()
    check(card() && card().querySelector('h2').textContent === NAME && /Required courses/.test(card().textContent) && /THEA0505/.test(card().textContent), 'The program is not shown')
    check(/Elective options/.test(card().textContent) && /Open curriculum revisions/.test(card().textContent), 'The counts are missing')
    check(!card().querySelector('button, textarea, form, input') && !document.querySelector('[data-operation], [data-form=lifecycle-proposal]'), 'The program read offers a control')
    check(JSON.stringify(await reads()) === JSON.stringify([{ method: 'GET', path: '/v1/programs/program-details?major=Theatre%20Arts%2C%20BA' }]), `The read was not one plain GET: ${JSON.stringify(await reads())}`)
    fits('program'); named('program')

    // An unknown program is reported as not found and no result is made up.
    await ask('program'); fill({ major: 'Underwater Basket Weaving' }); await send()
    check(!card() && /No program with that name|nothing on file|expected something/i.test(document.body.textContent), 'An unknown program was not reported')
    check(!/Required courses/.test(document.querySelector('#main').innerText), 'A result was made up for an unknown program')

    // A failure shows no program and no stale record.
    await fetch('/fixture/fail', { method: 'POST' })
    await ask('program'); fill({ major: NAME }); await send()
    check(!card() && /could not be read|not available|try again/i.test(document.body.textContent), 'A failed read was not reported')
    await fetch('/fixture/ok', { method: 'POST' })

    // Large text, both languages, both directions.
    for (const [language, dir, textSize, words] of [['es-US', 'ltr', 1, spanish], ['en-US', 'rtl', 2, english], ['es-US', 'rtl', 2, spanish]]) {
      store.setPreferences({ language, dir, textSize }); await frame()
      await ask(language === 'es-US' ? '¿Qué requiere la especialidad de teatro?' : 'program'); fill({ major: NAME }); await send()
      check(card() && card().textContent.includes(words.required) && card().textContent.includes(words.electives), `${language}: the program is not in the person's language`)
      fits(`${language}/${dir}/${textSize}`); named(`${language}/${dir}`)
      check([...card().querySelectorAll('*')].every(el => { const r = el.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 }), `${language}/${dir}/${textSize}: the program leaves the viewport`)
      check(getComputedStyle(document.documentElement).direction === dir || document.documentElement.dir === dir, `${language}: direction not applied`)
    }
    store.setPreferences({ language: 'en-US', dir: 'ltr', textSize: 1 }); await frame()

    // A refused person: the platform refuses and no program is shown.
    await fetch('/fixture/role/none', { method: 'POST' })
    await store.refresh(); await frame()
    await ask('program'); fill({ major: NAME }); await send()
    check(!card() && !/Required courses|THEA0505/.test(document.body.textContent), 'A refused role saw a program')
    await fetch('/fixture/role/ok', { method: 'POST' })
    await store.refresh(); await frame()

    // A new identity on the same screen: the earlier result is gone.
    await ask('program'); fill({ major: NAME }); await send()
    check(card(), 'No program before the identity change')
    await fetch('/fixture/actor/other', { method: 'POST' })
    await store.refresh(); await frame()
    check(!card() && !/THEA0505/.test(document.body.textContent), 'The earlier result stayed after the identity changed')
    result({ ok: true, width: W })
  } catch (error) { result({ error: error.stack }) }
}

test('a catalog manager reads a named program in the shared result area, in a real browser at 320px and 1024px', { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const PROGRAM = { found: true, majorName: 'Theatre Arts, BA', core: ['THEA0505', 'THEA0804', 'THEA0810', 'THEA0825'], electives: 16, openRevisions: 1 }
  const fixture = { actor: 'person-1', role: 'ok', failing: false, requests: [] }
  const SERVICE = { workUnitId: 'highered.programs.program-details', label: 'Inspect a program definition', effect: 'read', method: 'GET', path: '/v1/programs/program-details', parameters: [{ name: 'major', type: 'major', required: false, label: 'read.param.major' }, { name: 'subject', type: 'subject', required: false, label: 'read.param.subject' }, { name: 'accessReason', type: 'accessReason', required: false, label: 'read.param.accessReason' }], parameterContract: '2026-12-08.contextual-read.v1' }
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'program-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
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
      if (path.endsWith('/auth/session')) return send({ actor: { id: fixture.actor, roles: ['catalog-manager'] } })
      if (path === '/v1/platform/ai/route') return send({ service: SERVICE, source: 'rules', confidence: 1 })
      if (path === '/v1/programs/program-details') {
        if (req.method !== 'GET') return send({ error: { code: 'METHOD_NOT_ALLOWED' } }, 405)
        if (fixture.failing) return send({ error: { code: 'UNAVAILABLE', message: 'Try again.' } }, 503)
        if (fixture.role === 'none') return send({ error: { code: 'ACCESS_POLICY_DENIED', message: 'Published institution access policy does not permit this work unit.' } }, 403)
        return send({ data: url.searchParams.get('major') === PROGRAM.majorName ? PROGRAM : { found: false, message: 'No program with that name.' } })
      }
      if (path === '/v1/platform/proposals') return send({ proposals: [] })
      return send({ error: { code: 'NOT_FOUND' } }, 404)
    }
    if (path !== '/program-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/program-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'catalog-manager-program-browser-'))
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
    fixture.actor = 'person-1'; fixture.role = 'ok'; fixture.failing = false; fixture.requests.length = 0
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/program-probe` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.width, width)
    assert.ok(fixture.requests.every(item => item.method === 'GET' || item.path === '/v1/platform/ai/route'), 'something other than a read was sent')
  }
})
