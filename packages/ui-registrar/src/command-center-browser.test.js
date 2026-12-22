import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.23.17: the registrar command center on a connected platform, in English and Spanish, left to right and right to left, at 200% text.
const probe = async () => {
  const es0 = language => language === 'es-US' ? ['Integraciones', '2 en 30 días', 'Comedor', 'Estacionamiento', 'Revise el sistema'] : ['Integrations', '2 in 30 days', 'Dining', 'Parking', 'Check the system']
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
      mountHost({ root: document.querySelector('#app'), store }); store.navigate('inbox')
      await until(() => document.querySelector('[data-command-center]') && document.querySelector('[data-attention]'))
      const text = document.querySelector('#main').textContent
      check(document.querySelectorAll('#main h1').length === 1, `${label}: not exactly one h1`)
      check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow ${document.documentElement.scrollWidth} > ${W}`)
      check(document.querySelector('[data-stat=risk] dd').textContent.trim() === (language === 'es-US' ? 'No cargado' : 'Not loaded'), `${label}: graduation at risk is not Not loaded`)
      check(document.querySelector('[data-attention=record-corrections][data-rank=critical]') && document.querySelector('[data-attention=publication-gate][data-rank=upcoming]'), `${label}: the attention rows are not ranked`)
      await until(() => document.querySelector('[data-attention=ev-holds]'))
      check(document.querySelector('[data-attention=ev-holds]').dataset.rank === 'high' && document.querySelector('[data-attention=ev-grades]').dataset.rank === 'upcoming', `${label}: the event rows are not ranked`)
      check(document.querySelector('[data-attention=ev-dropped]').textContent.includes(language === 'es-US' ? '5 en 30 días' : '5 in 30 days'), `${label}: the dropped-course impact is not in the person's language`)
      check(document.querySelector('[data-attention-unevaluated]').textContent.includes(language === 'es-US' ? '4 tipos de evento' : '4 event types'), `${label}: the not-checked line is missing`)
      const canc = document.querySelector('[data-attention=ev-cancelled]')
      check(canc && canc.dataset.rank === 'upcoming' && canc.querySelector('button') && canc.querySelector('button').dataset.route === 'enrollment' && canc.textContent.includes(language === 'es-US' ? '48 estudiantes' : '48 students'), `${label}: the cancelled-sections row is missing or wrong`)
      const trans = document.querySelector('[data-attention=ev-transcripts]'), reqs = document.querySelector('[data-attention=ev-requirements]')
      check(trans && reqs && trans.dataset.rank === 'upcoming' && reqs.dataset.rank === 'upcoming' && !trans.querySelector('button') && !reqs.querySelector('button'), `${label}: the transcripts or requirements row is missing or has a button`)
      check(trans.textContent.includes(language === 'es-US' ? 'Evalúe los créditos' : 'Evaluate the credits') && reqs.textContent.includes(language === 'es-US' ? 'Revise el requisito' : 'Review the requirement'), `${label}: the transcripts and requirements actions are not in the person's language`)
      const integ = document.querySelector('[data-attention=ev-integrations]')
      check(integ && integ.dataset.rank === 'upcoming' && !integ.querySelector('button'), `${label}: the integrations row is missing or has a button`)
      check(es0(language).every(word => integ.textContent.includes(word)), `${label}: the integrations row is not in the person's language`)
      check([...document.querySelectorAll('[data-attention] button')].every(b => b.getBoundingClientRect().height >= 43), `${label}: an attention button is under 44px tall`)
      await until(() => document.querySelector('[data-capacity-table]'))
      check(document.querySelectorAll('[data-capacity-table] tbody tr').length === 2 && document.querySelector('[data-course=BIO301] [data-gap]').textContent.trim().length > 0, `${label}: the capacity table is not drawn`)
      check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow with the capacity table`)
      check(!/undefined|\[object Object\]|NaN/.test(document.querySelector('#main').textContent), `${label}: a raw value is shown`)
      await until(() => document.querySelector('[data-policy-request=pc1]'))
      check(text.includes(language === 'es-US' ? 'Cambios de política' : 'Policy changes') || document.querySelector('#main').textContent.includes(language === 'es-US' ? 'Cambios de política' : 'Policy changes'), `${label}: the policy-change section is missing`)
      check(document.querySelector('[data-policy-request=pc1]').textContent.includes(language === 'es-US' ? 'Solo proyección' : 'Projection only'), `${label}: the projection is not labelled`)
      check(!document.querySelector('[data-policy-list]'), `${label}: the list is open before the registrar asks`)
      document.querySelector('[data-policy-request=pc1] [data-action=policy-list-open-live]').click()
      await until(() => document.querySelector('[data-policy-list]'))
      check(document.querySelector('[data-policy-list]').textContent.includes('S-0002'), `${label}: the opened list is not shown`)
      check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow with the policy request`)
      document.querySelector('[data-attention=record-corrections] [data-action=navigate]').click()
      await until(() => store.getState().route === 'record-corrections')
      for (const control of document.querySelectorAll('#app button')) check(control.textContent.trim() || control.getAttribute('aria-label'), `${label}: an unnamed button`)
    }
    result({ ok: true, width: W })
  } catch (error) { result({ error: error.stack || error.message }) }
}

test('the registrar command center fits in English and Spanish, left to right and right to left, at 200% text, on a connected platform in a real browser', { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const queue = [
    { id: 'c1', title: 'Fix a grade', status: 'awaiting_approval', workUnitIds: ['highered.records.record-correction'], expiresAt: '2000-01-01T00:00:00Z', steps: [] },
    { id: 'pc1', title: 'Policy change', status: 'awaiting_approval', workUnitIds: ['highered.academics.policy-change'], expiresAt: '2999-01-01T00:00:00Z', steps: [{ workUnitId: 'highered.academics.policy-change', payload: { change: { kind: 'add_prerequisite', courseId: 'BIO301', prerequisiteId: 'BIO201' }, projection: { sectionsInvolved: 2, enrolledNow: 3, affected: { value: 2 }, graduationDelay: { value: null, reason: 'no_degree_requirement_source' }, capacity: { value: null, reason: 'no_forecast_source' }, cost: { value: null, reason: 'no_cost_source' } }, affectedStudents: { count: 2, listPath: '/v1/platform/registrar/policy-impact/students?kind=add_prerequisite&course=BIO301&prerequisite=BIO201&term=F26', listRole: 'registrar' } } }] },
    { id: 'p1', title: 'Release the catalog', status: 'awaiting_approval', workUnitIds: ['highered.catalog.release-publication'], expiresAt: '2999-01-01T00:00:00Z', steps: [] },
  ]
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'command-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    const path = new URL(req.url, 'http://localhost').pathname
    const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
    if (path.startsWith('/v1/')) {
      for await (const chunk of req) void chunk
      if (path.endsWith('/auth/session')) return send({ actor: { id: 'registrar-1', roles: ['registrar'] } })
      if (path === '/v1/platform/inbox') return send({ queue, recent: [{ id: 'r1', title: 'Done', status: 'approved', workUnitIds: [], steps: [] }] })
      if (path === '/v1/platform/registrar/course-capacity') return send({ term: 'F26', inputs: { seats: 'available', forecast: 'available', graduating: 'available' }, forecast: { model: { id: 'demand', version: '3' }, dataAsOf: '2026-10-01' }, forecastErrors: [], total: 2, truncated: false, rows: [{ courseId: 'BIO301', sections: 2, seats: 80, enrolled: 2, available: 78, forecastDemand: 99, forecastLow: 90, forecastHigh: 110, gap: -19, graduatingNeed: 19 }, { courseId: 'CS310', sections: 1, seats: 90, enrolled: 0, available: 90, forecastDemand: 84, forecastLow: 80, forecastHigh: 90, gap: 6, graduatingNeed: 0 }] })
      if (path === '/v1/platform/registrar/attention') return send({ windowDays: 30, items: [{ id: 'holds', event: 'registration.hold_placed', rank: 'high', count: 3, policy: { id: 'dataset.holds', version: 1 }, evaluation: 'record-and-monitor' }, { id: 'dropped', event: 'registration.course_dropped', rank: 'upcoming', count: 5, windowDays: 30 }, { id: 'grades', event: 'records.grade_amended', rank: 'upcoming', count: 2, windowDays: 30 }, { id: 'integrations', event: 'integration.failed', rank: 'upcoming', count: 2, systems: ['dining', 'parking'], windowDays: 30, policy: null }, { id: 'cancelled', event: 'registration.section_cancelled', rank: 'upcoming', count: 3, affectedStudents: 48, windowDays: 30, policy: null }, { id: 'transcripts', event: 'records.transfer_transcript_arrived', rank: 'upcoming', count: 4, windowDays: 30, policy: null }, { id: 'requirements', event: 'academics.requirement_changed', rank: 'upcoming', count: 2, windowDays: 30, policy: null }], notEvaluated: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] })
      if (path === '/v1/platform/registrar/policy-impact/students') return send({ label: 'projection', change: { kind: 'add_prerequisite', courseId: 'BIO301', prerequisiteId: 'BIO201' }, students: ['S-0001', 'S-0002'], count: 2, reason: null })
      if (path === '/v1/platform/proposals') return send({ proposals: [] })
      return send({ error: { code: 'NOT_FOUND' } }, 404)
    }
    if (path !== '/command-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/command-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'registrar-command-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/command-probe?language=${language}&dir=${dir}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.width, width)
  }
})
