import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.23.21: the registrar Ten questions screen on a connected platform, in English and Spanish, left to right and right to left, at 200% text.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async fn => { for (let n = 0; n < 300; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error('The page did not settle: ' + document.body.innerText.slice(0, 300)) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { registrarModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const W = innerWidth
    {
      const query = new URL(location.href).searchParams, language = query.get('language'), dir = query.get('dir')
      localStorage.clear(); sessionStorage.clear(); document.documentElement.dir = dir
      const label = `${language}/${dir}/${W}px`
      const store = createHost({ modules: [registrarModule], preferences: { language, locale: language, textSize: 2, dir }, platform: { url: location.origin, development: true, online: navigator.onLine } })
      await store.ready
      mountHost({ root: document.querySelector('#app'), store }); await until(() => document.querySelector('[data-command-center]')); store.navigate('questions')
      await until(() => document.querySelector('[data-registrar-questions]') && store.getState().resources?.['course-capacity']?.status === 'loaded')
      const app = document.querySelector('#app'), es = language === 'es-US'
      check(app.querySelectorAll('h1').length === 1, `${label}: not exactly one h1`)
      check(app.querySelectorAll('[data-action=question-ask]').length === 10, `${label}: not ten questions`)
      const fits = what => check(document.documentElement.scrollWidth <= W + 1, `${what}: horizontal overflow ${document.documentElement.scrollWidth} > ${W}`)
      const inside = what => check([...app.querySelectorAll('*')].every(item => { const r = item.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 }), `${what}: content leaves the viewport`)
      check([...app.querySelectorAll('[data-registrar-questions] button')].every(b => { const r = b.getBoundingClientRect(); return r.height >= 43 }), `${label}: a button is under 44px tall`)
      fits(label)
      for (const [id, outcome, words] of [['add', 'answered', es ? ['BIO301', 'Capacidad de cursos', 'Solo proyección'] : ['BIO301', 'Course capacity', 'Projection only']], ['credential', 'unavailable', es ? ['8.23.28', 'Aún no disponible'] : ['8.23.28', 'Not available yet']], ['blocks', 'not-loaded', es ? ['No cargado'] : ['Not loaded']], ['week', 'answered', es ? ['Bandeja de decisiones'] : ['Decision inbox']]]) {
        app.querySelector(`[data-action=question-ask][data-id=${id}]`).click()
        await until(() => document.querySelector(`[data-question-answer=${id}]`))
        const card = document.querySelector(`[data-question-answer=${id}]`)
        check(card.dataset.outcome === outcome, `${label}: ${id} outcome is ${card.dataset.outcome}`)
        for (const word of words) check(card.textContent.includes(word), `${label}: ${id} lacks ${word}`)
        check(!/undefined|\[object Object\]|NaN/.test(app.textContent), `${label}: a raw value is shown`)
        fits(`${label}/${id}`); inside(`${label}/${id}`)
      }
      for (const control of document.querySelectorAll('#app button')) check(control.textContent.trim() || control.getAttribute('aria-label'), `${label}: an unnamed button`)
    }
    result({ ok: true, width: W })
  } catch (error) { result({ error: error.stack || error.message }) }
}

test('the registrar Ten questions screen fits in English and Spanish, left to right and right to left, at 200% text, on a connected platform in a real browser', { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const queue = [
    { id: 'c1', title: 'Fix a grade', status: 'awaiting_approval', workUnitIds: ['highered.records.record-correction'], expiresAt: '2000-01-01T00:00:00Z', steps: [] },
    { id: 'pc1', title: 'Policy change', status: 'awaiting_approval', workUnitIds: ['highered.academics.policy-change'], expiresAt: '2999-01-01T00:00:00Z', steps: [{ workUnitId: 'highered.academics.policy-change', payload: { change: { kind: 'add_prerequisite', courseId: 'BIO301', prerequisiteId: 'BIO201' }, projection: { sectionsInvolved: 2, enrolledNow: 3, affected: { value: 2 }, graduationDelay: { value: null, reason: 'no_degree_requirement_source' }, capacity: { value: null, reason: 'no_forecast_source' }, cost: { value: null, reason: 'no_cost_source' } }, affectedStudents: { count: 2, listPath: '/v1/platform/registrar/policy-impact/students?kind=add_prerequisite&course=BIO301&prerequisite=BIO201&term=F26', listRole: 'registrar' } } }] },
    { id: 'p1', title: 'Release the catalog', status: 'awaiting_approval', workUnitIds: ['highered.catalog.release-publication'], expiresAt: '2999-01-01T00:00:00Z', steps: [] },
  ]
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'questions-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    const path = new URL(req.url, 'http://localhost').pathname
    const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
    if (path.startsWith('/v1/')) {
      for await (const chunk of req) void chunk
      if (path.endsWith('/auth/session')) return send({ actor: { id: 'registrar-1', roles: ['registrar'] } })
      if (path === '/v1/platform/inbox') return send({ queue, recent: [{ id: 'r1', title: 'Done', status: 'approved', workUnitIds: [], steps: [] }] })
      if (path === '/v1/platform/registrar/course-capacity') return send({ term: 'F26', inputs: { seats: 'available', forecast: 'available', graduating: 'available' }, forecast: { model: { id: 'demand', version: '3' }, dataAsOf: '2026-10-01' }, forecastErrors: [], total: 2, truncated: false, rows: [{ courseId: 'BIO301', sections: 2, seats: 80, enrolled: 2, available: 78, forecastDemand: 99, forecastLow: 90, forecastHigh: 110, gap: -19, graduatingNeed: 19 }, { courseId: 'CS310', sections: 1, seats: 90, enrolled: 0, available: 90, forecastDemand: 84, forecastLow: 80, forecastHigh: 90, gap: 6, graduatingNeed: 0 }] })
      if (path === '/v1/platform/registrar/policy-impact/students') return send({ label: 'projection', change: { kind: 'add_prerequisite', courseId: 'BIO301', prerequisiteId: 'BIO201' }, students: ['S-0001', 'S-0002'], count: 2, reason: null })
      if (path === '/v1/platform/proposals') return send({ proposals: [] })
      return send({ error: { code: 'NOT_FOUND' } }, 404)
    }
    if (path !== '/questions-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/questions-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'registrar-questions-browser-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true }) })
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
  for (const [width, language, dir] of [[320, 'en-US', 'ltr'], [320, 'es-US', 'rtl'], [1024, 'es-US', 'ltr'], [1024, 'en-US', 'rtl']]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/questions-probe?language=${language}&dir=${dir}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.width, width)
  }
})
