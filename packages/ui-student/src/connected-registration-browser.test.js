import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.21: Registration opens through the connected host (a platform URL is set) and draws server data only.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async fn => { for (let n = 0; n < 300; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error('The page did not settle') }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const mode = new URL(location.href).searchParams.get('mode')
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl']]) {
      localStorage.clear(); document.querySelector('#app').innerHTML = ''; document.documentElement.dir = dir
      const store = createHost({ modules: [studentModule], preferences: { language, locale: language, textSize: 2, dir }, platform: { url: location.origin, development: true, online: navigator.onLine } })
      await store.ready
      mountHost({ root: document.querySelector('#app'), store })
      check(store.getState().remote === true, 'The host is not connected')
      store.navigate('registration')
      await until(() => document.querySelector('[data-registration=server]') && document.querySelector('[data-registration-status]').dataset.registrationStatus !== 'loading')
      const text = document.querySelector('#main').textContent
      check(!/not yet connected to a service|no se ha conectado|todavía no está conectad/i.test(text), `${language}: the not-connected line is shown on Registration`)
      check(!/BIO 310|CHEM 202|Option A|Opción A|Fall schedule options|Registration closes/.test(text), `${language}: a demonstration fixture is shown`)
      check(document.documentElement.scrollWidth <= innerWidth + 1, `${language}/${dir}: horizontal overflow`)
      const status = document.querySelector('[data-registration-status]').dataset.registrationStatus
      if (mode === 'ready') {
        check(status === 'ready' && /ENGCMP0203/.test(text) && /SOC0436/.test(text), `${language}: the server's classes are not shown`)
        check(document.querySelector('[data-registration-state=open]'), `${language}: the open state is not shown`)
        check(/15/.test(text), `${language}: the server credits are not shown`)
      } else if (mode === 'hold') {
        check(document.querySelector('[data-registration-state=hold]') && /Balance due|bursar/.test(text), `${language}: the hold is not shown`)
      } else check(status === 'none', `${language}: no-record state is ${status}`)
      for (const control of document.querySelectorAll('#app button')) check(control.textContent.trim() || control.getAttribute('aria-label'), `${language}: an unnamed button`)
    }
    result({ ok: true, mode })
  } catch (error) { result({ error: error.stack || error.message }) }
}

for (const mode of ['ready', 'hold', 'none']) {
  test(`connected Registration draws the server's registration (${mode}) and never a demonstration fixture or the not-connected line, in English and Spanish at 200% text`, { skip: !chrome, timeout: 90000 }, async t => {
    const root = fileURLToPath(new URL('..', import.meta.url))
        const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'connected-registration-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
      if (path.startsWith('/v1/')) {
        let raw = ''; for await (const chunk of req) raw += chunk
        if (path.endsWith('/auth/session')) return send({ actor: { id: 'student-full', roles: ['student'] } })
        if (path === '/v1/registration/schedule') {
          const meeting = (id, courseId, start, end) => ({ enrollmentId: 'EN-' + id, credits: 3, id, courseId, number: '01', term: '2026-fall', days: ['M', 'W'], start, end, modality: 'In person', status: 'open', seatsOpen: 5, waitlisted: 0 })
          if (mode === 'none') return send({ data: { found: false, message: 'No registered classes are on file for this person.' } })
          return send({ data: { found: true, studentId: 'S1', credits: 15, canRegister: mode === 'ready', waitlist: [], holds: mode === 'hold' ? [{ code: 'bursar', reason: 'Balance due', blocksRegistration: true }] : [], meetings: [meeting('a', 'ENGCMP0203', '08:00', '08:50'), meeting('b', 'SOC0436', '15:00', '15:50')] } })
        }
        return send({ error: { code: 'NOT_FOUND' } }, 404)
      }
      if (path !== '/connected-probe') return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(await vite.transformIndexHtml('/connected-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
    }) } }] })
    const profile = mkdtempSync(join(tmpdir(), 'student-connected-registration-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/connected-probe?mode=${mode}` })
    const outcome = JSON.parse(await until(async () => { const value = await evaluate('document.querySelector("#result")?.textContent'); return value && value !== 'PENDING' ? value : null }))
    assert.equal(outcome.error, undefined, outcome.error)
    assert.equal(outcome.ok, true)
  })
}
