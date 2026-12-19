import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.20: Preferences opens through the connected host (a platform URL is set), not by calling the view.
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
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' }, platform: { url: location.origin, development: true, online: navigator.onLine } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    check(store.getState().remote === true, 'The host is not connected')
    document.querySelector('[data-action="open-preferences"]').click()
    store.setViewState({ open: { prefs: true } }) // the form opens on request (8.2.38)
    await until(() => document.querySelector('#preferences-form') && document.querySelector('#reminders-title'))
    const text = () => document.querySelector('#main').textContent
    check(!/not yet connected to a service/.test(text()), 'The not-connected line is shown on Preferences')
    check(document.querySelector('#preferences-form'), 'The display preferences are missing')
    const result_ = { mode }
    if (mode === 'on') {
      check(/Text reminders are on\. Reply STOP to a message to end them\./.test(text()), 'The reminder status or STOP wording changed')
      document.querySelector('[data-action="sms-off"]').click()
      await until(() => document.querySelector('[data-connected-notice]') || true)
      await new Promise(resolve => setTimeout(resolve, 300))
      result_.posted = await (await fetch('/fixture/posts')).json()
    } else {
      check(/Text reminders are off\./.test(text()) && !document.querySelector('[data-form="sms-settings"]'), 'The off state changed')
    }
    // The display preferences still save through the connected store and the screen says so.
    const form = document.querySelector('#preferences-form')
    form.elements.namedItem('density').value = 'compact'
    form.requestSubmit()
    await until(() => store.getState().preferences.density === 'compact' && document.querySelector('#preferences-status')?.textContent)
    result_.saved = store.getState().viewState.prefsStatus
    result(result_)
  } catch (error) { result({ error: error.stack || error.message }) }
}

for (const [mode, smsActive] of [['on', true], ['off', false]]) {
  test(`connected Preferences shows the reminder controls and display preferences with reminders ${mode}`, { skip: !chrome, timeout: 90000 }, async t => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const posts = []
    const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'connected-preferences-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
      if (path === '/fixture/posts') return send(posts)
      if (path.startsWith('/v1/')) {
        let raw = ''; for await (const chunk of req) raw += chunk
        if (path.endsWith('/auth/session')) return send({ actor: { id: 'student-full', roles: ['student'] } })
        if (req.method === 'POST') { posts.push({ path, payload: JSON.parse(raw || '{}').payload }); return send({ proposal: { id: 'p-1', status: 'awaiting_approval' } }, 202) }
        if (path === '/v1/enrollment/offer') return send({ data: { found: true, offerId: 'offer-1', revision: 'rev-1', status: 'accepted', depositCents: 50000, deadline: '2099-12-20T17:00:00.000Z', deposit: null, smsConsent: { active: smsActive }, tasks: { deposit: { status: 'open', dueAt: '2099-12-20T17:00:00.000Z' } } } })
        return send({ error: { code: 'NOT_FOUND' } }, 404)
      }
      if (path !== '/connected-probe') return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(await vite.transformIndexHtml('/connected-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
    }) } }] })
    const profile = mkdtempSync(join(tmpdir(), 'student-connected-prefs-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/connected-probe?mode=${mode}` })
    const outcome = JSON.parse(await until(async () => { const value = await evaluate('document.querySelector("#result")?.textContent'); return value && value !== 'PENDING' ? value : null }))
    assert.equal(outcome.error, undefined, outcome.error)
    assert.equal(outcome.saved, 'saved')
    if (mode === 'on') {
      assert.equal(outcome.posted.length, 1)
      assert.equal(outcome.posted[0].payload.taskId, 'sms-stop')
    }
  })
}
