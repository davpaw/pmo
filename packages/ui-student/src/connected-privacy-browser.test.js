import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.33: Privacy opens through the connected host (a platform URL is set), draws the server's consent, access log and
// reports, saves a switch through the consent endpoint and files a report, in both languages and directions at 200% text.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async (fn, why) => { for (let n = 0; n < 400; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error('The page did not settle: ' + why + ' :: ' + JSON.stringify([window.privacyStore?.getState().viewState, window.privacyStore?.getState().flash, window.privacyStore?.getState().busy]) + (document.querySelector('#main')?.textContent || '').slice(0, 300)) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const LANGUAGES = {
      'en-US': { title: 'Privacy and permissions', off: 'Off', on: 'On', saved: /Registration is off and saved/, report: /Report this access/, sent: /The privacy office has not decided yet/, history: /Permission history \(1\)/ },
      'es-US': { title: 'Privacidad y permisos', off: 'Desactivado', on: 'Activado', saved: /Inscripción está desactivado y guardado/, report: /Reportar este acceso/, sent: /La oficina de privacidad aún no lo ha decidido/, history: /Historial de permisos \(1\)/ },
    }
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl'], ['es-US', 'ltr'], ['en-US', 'rtl']]) {
      const words = LANGUAGES[language], label = `${language}/${dir}`
      await fetch('/fixture/reset', { method: 'POST' })
      localStorage.clear(); const app = document.querySelector('#app'); app.replaceWith(app.cloneNode(false)) /* a new root, so the earlier host's listeners are gone */; document.documentElement.dir = dir
      const store = createHost({ modules: [studentModule], preferences: { language, locale: language, textSize: 2, dir }, platform: { url: location.origin, development: true, online: navigator.onLine } })
      await store.ready
      mountHost({ root: document.querySelector('#app'), store })
      check(store.getState().remote === true, 'The host is not connected')
      const fits = step => check(document.documentElement.scrollWidth <= innerWidth + 1, `${label} ${step}: horizontal overflow (${document.documentElement.scrollWidth} > ${innerWidth})`)
      const named = step => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label} ${step}: a control has no name`) }
      window.privacyStore = store
      store.navigate('trust'); store.setViewState({ privacyUi: { reporting: null, details: true } })
      await until(() => document.querySelector('[data-privacy=server]') && document.querySelectorAll('[data-log-entry]').length === 2, 'screen')
      const main = () => document.querySelector('#main')
      check(document.querySelectorAll('#app h1').length === 1 && document.querySelector('h1').textContent === words.title, `${label}: not one h1 with the title`)
      check(!/Your permissions|Who accessed your record|Save permissions|What you allow|not yet connected|no se ha conectado|todavía no está conectad/i.test(main().textContent), `${label}: a generic resource card or the not-connected line is shown`)
      check(!main().querySelector('form[data-form=api-consent]'), `${label}: the generic consent form is drawn`)
      const switches = [...document.querySelectorAll('[data-scope-row] [role=switch]')]
      check(switches.length === 6, `${label}: expected six switches`)
      for (const control of switches) {
        const names = control.getAttribute('aria-labelledby').split(' ').map(id => document.getElementById(id)?.textContent.trim())
        check(names.length === 2 && names.every(Boolean) && names[0] !== names[1], `${label}: a switch is not named by its permission and state`)
      }
      check(document.getElementById('privacy-state-registration').textContent === words.on && document.getElementById('privacy-state-financial').textContent === words.off, `${label}: the held states are not shown`)
      check(/advisor-1/.test(main().textContent) && /Annual advising review/.test(main().textContent) && document.querySelector('[data-log-entry=acc-7] time'), `${label}: the entry does not show who, why and when as held`)
      fits('screen'); named('screen')
      // A switch saves through the consent endpoint and the change is shown in the history.
      document.querySelector('[data-scope=\"ai-context:registration\"][data-action=privacy-toggle]').click()
      await until(() => document.querySelector('[data-privacy-notice=saved]') && document.getElementById('privacy-state-registration')?.textContent === words.off, 'saved')
      check(words.saved.test(document.querySelector('[data-privacy-notice]').textContent), `${label}: the saved notice is missing`)
      check(document.querySelector('[data-stops=registration]'), `${label}: the features that stop are not listed`)
      check(words.history.test(main().textContent), `${label}: the change is not in the history`)
      fits('saved')
      // 8.27.46: the support appointment sharing switch: named, off by default with what stops, saved through the consent endpoint.
      const support = document.querySelector('[data-scope=\"support-appointment\"][data-action=privacy-toggle]')
      check(support && /Sharing support appointments with staff|Compartir citas de apoyo con el personal/.test(document.getElementById('privacy-label-support').textContent), `${label}: the support sharing switch is missing or not named`)
      check(document.getElementById('privacy-state-support').textContent === words.off && /booking, moving and cancelling|reservar, mover y cancelar/.test(document.querySelector('[data-stops=support]')?.textContent ?? ''), `${label}: the support switch is not off with what stops`)
      fits('support off'); named('support off')
      support.click()
      await until(() => document.getElementById('privacy-state-support')?.textContent === words.on && !document.querySelector('[data-stops=support]') && /apoyo|support/.test(document.querySelector('[data-privacy-notice=saved]')?.textContent ?? ''), 'support on')
      check((await (await fetch('/fixture/state')).json()).scopes.includes('support-appointment'), `${label}: the server did not receive the support scope`)
      fits('support on'); named('support on')
      // A report is filed through the governed path and shown as waiting.
      const open = [...document.querySelectorAll('[data-action=privacy-report-open][data-entry=acc-7]')]
      check(open.length === 1 && words.report.test(open[0].textContent), `${label}: the report control is missing or not named`)
      open[0].click()
      await until(() => document.querySelector('[data-form=privacy-report-server]'), 'form')
      fits('report form'); named('report form')
      const form = document.querySelector('[data-form=privacy-report-server]')
      form.querySelector('textarea').value = 'I did not expect this'
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await until(() => document.querySelector('[data-reported=acc-7]'), 'reported')
      check(words.sent.test(document.querySelector('[data-reported=acc-7]').textContent) && !document.querySelector('[data-action=privacy-report-open][data-entry=acc-7]'), `${label}: the report is not shown once`)
      check((await (await fetch('/fixture/state')).json()).reports.length === 1, `${label}: the server did not receive one report`)
      fits('reported'); named('reported')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack || error.message }) }
}

test('connected Privacy draws the server\'s permissions and access log, saves a switch, files one report and shows no resource cards, in English and Spanish, both directions, at 200% text', { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const fresh = () => ({ scopes: ['ai-context:registration'], history: [], reports: [] })
  let held = fresh()
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'connected-privacy-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    const path = new URL(req.url, 'http://localhost').pathname
    const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
    if (path === '/fixture/reset') { held = fresh(); return send({ ok: true }) }
    if (path === '/fixture/state') return send(held)
    if (path.startsWith('/v1/')) {
      let raw = ''; for await (const chunk of req) raw += chunk
      const body = raw ? JSON.parse(raw) : null
      if (path.endsWith('/auth/session')) return send({ actor: { id: 'student-full', roles: ['student'] } })
      if (path === '/v1/platform/consent' && req.method === 'GET') return send({ scopes: held.scopes, updatedAt: null, history: held.history })
      if (path === '/v1/platform/consent' && req.method === 'PUT') {
        for (const scope of body.scopes) if (!held.scopes.includes(scope)) held.history.unshift({ at: '2026-12-10T15:00:00.000Z', scope, enabled: true })
        for (const scope of held.scopes) if (!body.scopes.includes(scope)) held.history.unshift({ at: '2026-12-10T15:00:00.000Z', scope, enabled: false })
        held.scopes = body.scopes
        return send({ scopes: held.scopes })
      }
      if (path === '/v1/platform/access-log') return send({ accesses: [
        { id: 'acc-7', at: '2026-12-08T14:00:00.000Z', byActorId: 'advisor-1', workUnitId: 'highered.academics.academic-plan', mode: 'propose', reason: 'Annual advising review for this student' },
        { id: 'acc-9', at: '2026-12-09T14:00:00.000Z', byActorId: 'proxy-1', workUnitId: 'highered.finances.account-balance', mode: 'read', reason: 'Help me check my balance', via: 'proxy', authorizationId: 'auth-1' },
      ] })
      if (path === '/v1/platform/access-reports' && req.method === 'GET') return send({ reports: held.reports })
      if (path === '/v1/platform/access-reports' && req.method === 'POST') { held.reports.push({ id: 'ar-1', entryId: body.entryId, status: 'waiting', reportedAt: '2026-12-10T16:00:00.000Z', note: body.note }); return send({ report: held.reports[0] }, 201) }
      return send({ error: { code: 'NOT_FOUND' } }, 404)
    }
    if (path !== '/connected-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/connected-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-connected-privacy-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/connected-probe` })
  const outcome = JSON.parse(await until(async () => { const value = await evaluate('document.querySelector("#result")?.textContent'); return value && value !== 'PENDING' ? value : null }))
  assert.equal(outcome.error, undefined, outcome.error)
  assert.equal(outcome.ok, true)
})
