import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
import { rolloutFixture } from './rollout-fixture.test-support.mjs'

// Step 8.1.28: the eight connected journeys in real Chrome, against the real launcher with real signed identities. The browser talks to a
// same-origin proxy that forwards /v1/* to the launcher unchanged and records what it forwarded; nothing answers from a fixture.
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const until = async (check, timeout = 15000) => { const end = Date.now() + timeout; while (Date.now() < end) { const value = await check(); if (value) return value; await delay(50) } throw Error('Timed out') }

const browser = async t => {
  const profile = mkdtempSync(join(tmpdir(), 'highered-live-chrome-'))
  const child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  let socket
  t.after(async () => { socket?.close(); child.kill(); await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(2000)]); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  const port = await until(() => { try { const value = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; return /^\d+$/.test(value) ? value : false } catch { return false } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  const pending = new Map(); let next = 0
  socket.addEventListener('message', event => { const message = JSON.parse(event.data); const request = pending.get(message.id); if (!request) return; pending.delete(message.id); message.error ? request.reject(Error(message.error.message)) : request.resolve(message.result) })
  const command = (method, params = {}) => new Promise((resolve, reject) => { const id = ++next; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => { const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value }
  await command('Page.enable')
  return { command, evaluate }
}

// Runs in the page: ask in words, confirm the typed inputs, and report what the person is shown.
const PAGE_HELPERS = `
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const wait = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await new Promise(resolve => setTimeout(resolve, 25)) } return false }
  window.journey = async (text, values) => {
    await wait(() => document.querySelector('#intent-input') && !document.querySelector('#intent-input').disabled)
    document.querySelector('#intent-input').value = text
    document.querySelector('form[data-form=ask] button[type=submit]').click()
    const suggested = await wait(() => document.querySelector('[data-form=read-inputs]'), 4000)
    if (!suggested) return { suggested: false, body: document.body.innerText }
    for (const [name, value] of Object.entries(values || {})) document.querySelector('#read-input-' + name).value = value
    document.querySelector('[data-form=read-inputs] button[type=submit]').click()
    await wait(() => document.querySelector('[data-form=read-inputs] button[disabled]') && !/loading|cargando/i.test(document.querySelector('#main').innerText), 8000)
    await frame()
    const card = document.querySelector('[data-read-status]')
    return {
      suggested: true, kind: card?.dataset.readStatus ?? null, heading: card?.querySelector('h2')?.textContent ?? null, card: card?.textContent.replace(/\\s+/g, ' ') ?? null,
      pill: card?.querySelector('.ds-pill')?.textContent ?? null, alerts: [...document.querySelectorAll('[role=alert], [role=status]')].map(el => el.textContent.trim()).filter(Boolean),
      body: document.body.innerText, overflow: document.documentElement.scrollWidth > innerWidth + 1
    }
  }`

const TITLES = { 'en-US': { application: 'Application status', offer: 'Enrollment offer', required: 'Required courses' }, 'es-US': { application: 'Estado de la solicitud', offer: 'Oferta de inscripción', required: 'Cursos obligatorios' } }
// The platform's empty answers are English; the Spanish reader is shown the kernel's translation (8.1.29).
const EMPTY = { 'en-US': { application: 'No application has been submitted.', offer: 'No enrollment offer is on file.' }, 'es-US': { application: 'No se ha enviado ninguna solicitud.', offer: 'No hay ninguna oferta de inscripción en el expediente.' } }
const REASON = 'Checking the file'

test('the eight connected journeys in real Chrome against the real launcher, in English and Spanish', { skip: !chrome, timeout: 300000 }, async t => {
  const fixture = await rolloutFixture(t, { demonstration: true })
  await fixture.seed()
  const forwarded = []
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'live-launcher-proxy', configureServer(vite) {
    vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      if (path.startsWith('/v1/')) {
        let raw = ''; for await (const chunk of req) raw += chunk
        const upstream = await fetch(fixture.url + req.url, { method: req.method, headers: { ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}), ...(raw ? { 'content-type': 'application/json' } : {}) }, ...(raw ? { body: raw } : {}) })
        const text = await upstream.text()
        forwarded.push({ at: Date.now(), sub: JSON.parse(Buffer.from(String(req.headers.authorization).split('.')[1] || 'e30', 'base64url').toString()).sub, method: req.method, path, url: req.url, status: upstream.status, ...(upstream.status >= 400 ? { error: text.slice(0, 300) } : {}) })
        res.statusCode = upstream.status; res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json'); res.setHeader('Cache-Control', 'no-store')
        return res.end(text)
      }
      if (!/^\/probe-\d+$/.test(path)) return next()
      const params = new URL(req.url, 'http://localhost').searchParams
      const html = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module">
        import { createHost } from '@highered/ui-kernel'
        import { mountHost } from '@highered/ui-kernel/bootstrap'
        import { suiteModules } from '/src/suite.js'
        const store = createHost({ modules: suiteModules, preferences: { language: ${JSON.stringify(params.get('language'))}, locale: ${JSON.stringify(params.get('language'))}, textSize: 1, dir: 'ltr' }, platform: { url: location.origin, development: true, devToken: ${JSON.stringify(params.get('token'))}, online: true } })
        await store.ready
        if (store.getState().role !== ${JSON.stringify(params.get('role'))}) store.setRole(${JSON.stringify(params.get('role'))})
        mountHost({ root: document.querySelector('#app'), store })
        window.store = store
        ${PAGE_HELPERS}
        window.ready = true
      </script></html>`
      res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml(path, html))
    })
  } }] })
  t.after(() => server.close())
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const client = await browser(t)
  await client.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  const studentId = fixture.identities.student.id, otherId = fixture.identities['student-other'].id

  // Each journey is a different signed-in person: nothing from the previous page's storage may carry over.
  await client.command('Page.addScriptToEvaluateOnNewDocument', { source: 'try { localStorage.clear(); sessionStorage.clear() } catch {}' })
  let probes = 0 // Vite caches an inline module by page path, so each journey gets its own path
  // The launcher allows 120 requests a minute per address and every page here arrives from the proxy's one address, so stay well under it.
  const pace = async () => { while (forwarded.filter(call => Date.now() - call.at < 60000).length > 80) await delay(1000) }
  const as = async (role, identity, language, text, values) => {
    await pace()
    await client.command('Page.navigate', { url: `${origin}/probe-${++probes}?${new URLSearchParams({ role, token: fixture.tokens[identity], language })}` })
    await until(() => client.evaluate('window.ready === true && Boolean(document.querySelector("#intent-input"))'))
    const seen = await client.evaluate(`window.journey(${JSON.stringify(text)}, ${JSON.stringify(values || {})})`)
    if (seen.suggested) assert.equal(seen.overflow, false, `${role}/${language}: the page is wider than the screen`)
    return seen
  }
  // Difference from the fixtures, recorded in the step notes: for a person with nothing on file the live platform answers 'no-result', so the
  // shared kernel shows its generic empty notice (in the person's language, 8.1.29) rather than the presenter's not-found card.
  const empty = (seen, label, message, language) => {
    assert.equal(seen.kind, null, `${label}: nothing on file is not shown as a record`)
    assert.ok(seen.alerts.some(text => text.includes(message)), `${label}: the empty answer is reported (${JSON.stringify(seen.alerts)})`)
    if (language === 'es-US') for (const english of Object.values(EMPTY['en-US'])) assert.ok(!seen.body.includes(english), `${label}: English empty text on a Spanish page`)
  }
  const refused = (seen, label, ...absent) => {
    assert.equal(seen.kind, null, `${label}: a refused read shows no card`)
    assert.ok(seen.alerts.length, `${label}: a refusal is shown to the person`)
    for (const text of absent) assert.ok(!seen.body.includes(text), `${label}: ${text} reached the page`)
  }

  for (const language of ['en-US', 'es-US']) {
    const words = TITLES[language], label = name => `${name} (${language})`
    // Admissions: a student's own status (none on file) and never a peer's.
    let seen = await as('student', 'student', language, 'What is the status of my application?')
    empty(seen, label('student own'), EMPTY[language].application, language)
    seen = await as('student', 'student', language, 'What is the status of my application?', { subject: otherId, accessReason: REASON })
    refused(seen, label('student peer'), otherId)
    // Admissions: a registrar reads one named applicant with a stated reason.
    seen = await as('registrar', 'registrar', language, 'What is the status of the application for this student?', { subject: 'S1000003', accessReason: REASON })
    assert.equal(seen.kind, 'application', label('registrar')); assert.equal(seen.heading, words.application); assert.ok(seen.pill, label('registrar pill'))
    assert.ok(!/transcript|evidenceRef|demonstration:/.test(seen.card), label('registrar sees no evidence reference'))
    // Enrollment: an assigned advisor is told truthfully there is no offer; an unassigned applicant is refused.
    seen = await as('advisor', 'advisor', language, 'Review an enrollment offer', { subject: studentId, accessReason: REASON })
    empty(seen, label('advisor assigned'), EMPTY[language].offer, language)
    seen = await as('advisor', 'advisor', language, 'Review an enrollment offer', { subject: 'S1000002', accessReason: REASON })
    refused(seen, label('advisor unassigned'), 'offer-demo')
    // Enrollment: the admissions director reads a permitted offer; the reader, in the same shell, does not.
    seen = await as('admissions', 'admissions-director', language, 'Review an enrollment offer', { subject: 'S1000002', accessReason: REASON })
    assert.equal(seen.kind, 'offer', label('director')); assert.equal(seen.heading, words.offer); assert.ok(seen.pill)
    seen = await as('admissions', 'admissions-reader', language, 'Review an enrollment offer', { subject: 'S1000002', accessReason: REASON })
    if (seen.suggested) refused(seen, label('reader'), 'offer-demo'); else assert.ok(!/data-read-status/.test(seen.body))
    // Programs: four roles read the same named program.
    for (const [role, identity] of [['student', 'student'], ['advisor', 'advisor'], ['registrar', 'registrar'], ['catalog-manager', 'catalog-manager']]) {
      seen = await as(role, identity, language, 'What does the Theatre major require?', { major: 'Theatre Arts, BA' })
      assert.equal(seen.kind, 'program', label(role)); assert.equal(seen.heading, 'Theatre Arts, BA'); assert.ok(seen.card.includes(words.required), label(role + ' in the person\'s language')); assert.match(seen.card, /Theatre Arts, BA/); assert.match(seen.card, /THEA0505/)
    }
  }
  // Every call the browser made was a read or the Ask's routing; nothing was written, and nothing was refused except by policy.
  assert.ok(forwarded.length > 40)
  assert.deepEqual(forwarded.filter(call => call.method !== 'GET' && call.path !== '/v1/platform/ai/route'), [], 'a journey wrote something')
  assert.deepEqual(forwarded.filter(call => call.status >= 500), [], 'the launcher failed a request')
})
