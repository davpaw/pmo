import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async (fn, label) => { for (let n = 0; n < 400; n++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 10)) } throw Error(label) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { committeeModule, curriculumLeadModule, deanModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [curriculumLeadModule, committeeModule, deanModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const combos = [['en-US', 'ltr', 2, 'Decisions', 'Example of a request (not a real one)', 'Effect on students', 'Assistant draft'], ['es-US', 'ltr', 2, 'Decisiones', 'Ejemplo de una solicitud (no es real)', 'Efecto en los estudiantes', 'Borrador del asistente'], ['es-US', 'rtl', 2, 'Decisiones', 'Ejemplo de una solicitud (no es real)', 'Efecto en los estudiantes', 'Borrador del asistente'], ['en-US', 'rtl', 2, 'Decisions', 'Example of a request (not a real one)', 'Effect on students', 'Assistant draft']]
    // Empty inbox first: what arrives, and a labelled example.
    store.setRole('curriculum-committee'); store.navigate('inbox')
    for (const [language, dir, textSize, title, example] of combos) {
      const label = `empty ${language}/${dir}/${textSize}`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize })
      await until(() => document.querySelector('[data-programs-decisions=demo]') && document.querySelector('h1')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(document.querySelector('[data-decision-example]')?.textContent.includes(example), `${label}: the example is missing`)
      check(!document.querySelector('[data-action=select-proposal]'), `${label}: the example can be selected`)
      fits(label); named(label)
    }
    // One request, opened.
    store.setRole('curriculum-lead'); store.navigate('revisions')
    const sent = store.requestReview('CR-100'); check(sent.ok, 'the request was not sent')
    store.setRole('curriculum-committee'); store.navigate('inbox')
    for (const [language, dir, textSize, title, , effect, draft] of combos) {
      const label = `request ${language}/${dir}/${textSize}`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize })
      await until(() => document.querySelector('h1')?.textContent === title && document.querySelector('[data-action=select-proposal]'), `${label}: the row did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      fits(label + '/list'); named(label + '/list')
      document.querySelector('[data-action=select-proposal]').click()
      await until(() => document.querySelector('[data-logging-notice]'), `${label}: the request did not open`)
      const body = document.querySelector('#app').textContent
      check(body.includes(effect) && body.includes(draft), `${label}: effect or assistant draft is missing`)
      check(body.indexOf(effect) < body.indexOf(document.querySelector('[data-logging-notice]').textContent.trim().slice(0, 20)), `${label}: the logging notice does not follow the effect`)
      check(document.querySelector('.ds-decision__details') && !document.querySelector('.ds-decision__details').open, `${label}: the plan is open before it is asked for`)
      const reason = document.querySelector('textarea[name=reason]')
      check(reason && reason.required, `${label}: no required reason`)
      check(document.querySelector('[data-decision-id] button[value=ask]')?.disabled, `${label}: ask for more is not shown disabled`)
      document.querySelector('[data-action=programs-use-draft]').click()
      check(reason.value.length > 10, `${label}: the drafted reason did not fill the reason box`)
      check(store.getState().proposals.every((p) => p.status === 'pending'), `${label}: using the draft decided something`)
      const box = document.querySelector('.ds-decision__form').getBoundingClientRect()
      check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: the decision form leaves the viewport`)
      fits(label + '/open'); named(label + '/open')
      // An empty reason is refused by the browser; the proposal stays pending.
      reason.value = ''
      document.querySelector('.ds-decision__form').requestSubmit(document.querySelector('button[value=approve]'))
      await new Promise(resolve => setTimeout(resolve, 50))
      check(store.getState().proposals.every((p) => p.status === 'pending'), `${label}: decided without a reason`)
      store.selectProposal && store.setRole('curriculum-committee')
    }
    // The connected screen: the same request read from a (fake) server inbox, as cards.
    document.querySelector('#app').innerHTML = ''
    const proposal = { id: 'srv-1', revision: 'r1', status: 'awaiting_approval', workUnitIds: ['highered.programs.requirement-change'], createdAt: new Date(Date.now() - 86_400_000).toISOString(), steps: [{ workUnitId: 'highered.programs.requirement-change', payload: { revisionId: 'SRV-REV' } }], rationale: 'Add a seminar to the program', facts: { requestedBy: { id: 'lead-7' }, server: { programs: { newlyRequired: 3 } } }, approvalTasks: [{ status: 'open', role: 'curriculum-committee', dueAt: new Date(Date.now() + 86_400_000).toISOString() }], decision: { requiredApprovals: [{ role: 'curriculum-committee' }] }, effects: [{ kind: 'record', note: 'The review outcome is recorded here.' }] }
    const reply = (body, status = 200) => ({ status, json: async () => body })
    const connected = createHost({ modules: [curriculumLeadModule, committeeModule, deanModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 2, dir: 'ltr' }, platform: { url: 'https://college.example', fetchImpl: async (url) => {
      const path = new URL(url).pathname
      if (path.endsWith('/auth/session')) return reply({ actor: { id: 'reviewer', roles: ['curriculum-committee'] } })
      if (path === '/v1/platform/inbox') return reply({ queue: [proposal], recent: [] })
      return reply({ data: { found: false } })
    } } })
    await connected.ready
    mountHost({ root: document.querySelector('#app'), store: connected })
    for (const [language, dir, , title, , effect, draft] of combos) {
      const label = `connected ${language}/${dir}`
      document.documentElement.dir = dir
      connected.setPreferences({ language, locale: language, dir, textSize: 2 })
      connected.navigate('inbox')
      await until(() => document.querySelector('[data-programs-decisions=server] [data-request=srv-1]'), `${label}: the request did not draw`)
      const body = document.querySelector('#app').textContent
      check(body.includes(effect) && body.includes(draft) && body.includes('SRV-REV'), `${label}: server fields are missing`)
      check(document.querySelector('form[data-form=programs-decision] textarea[name=rationale][required]'), `${label}: no required reason`)
      check(!/Emergency Medicine|CR-100/.test(body), `${label}: demonstration data on a connected screen`)
      // The shell draws a connected resource under its own h2 (kernel, outside this step), so this screen adds no second h1.
      check(document.querySelectorAll('#app h1').length <= 1, `${label}: more than one h1`)
      fits(label); named(label)
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the committee Decisions screen fits at 200% text in English and Spanish, left to right and right to left, with its example, effect, notice and draft, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'decisions-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/decisions-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/decisions-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'programs-decisions-browser-'))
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
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
