import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.30.4: a student asks "Where is my request?" in the shared ask area and the answer lists their own requests, in a real browser,
// in both languages, both directions and at 200% text, at 320px and 1024px. The demonstration's other students' requests never appear.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const until = async fn => { for (let n = 0; n < 300; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error('The page did not settle: ' + JSON.stringify(window.probeStore?.getState().answer) + ' input=' + document.querySelector('#intent-input')?.value + ' dis=' + document.querySelector('#intent-input')?.disabled + ' n=' + document.querySelectorAll('#intent-input').length + ' flash ' + JSON.stringify(window.probeStore?.getState().flash)) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr', timeZone: 'UTC' } })
    await store.ready; window.probeStore = store
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const answer = () => document.querySelector('[data-container=answer]')
    const ask = async text => {
      const field = () => [...document.querySelectorAll('#intent-input, #mobile-ask-input, #ask-first-input')].find(node => node.offsetParent !== null && !node.disabled)
      await until(() => field())
      const input = field()
      input.value = text
      input.form.querySelector('button[type=submit]').click()
      await until(() => answer() && answer().textContent.includes(text))
      await frame()
    }
    const sound = label => {
      check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
      check([...answer().querySelectorAll('*')].every(el => { const r = el.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 }), `${label}: the answer leaves the viewport`)
      for (const control of answer().querySelectorAll('button')) { const r = control.getBoundingClientRect(); check(r.height >= 43.5, `${label}: a target is ${r.height}px tall`); check(control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
      check(answer().querySelector('h2') && answer().getAttribute('role') === 'region', `${label}: the answer has no heading or region`)
    }
    check(store.ask('Switch me to computer science and graduate by May 2029').ok, 'The program change was not drafted')
    await until(() => answer())
    const cases = [
      ['en-US', 'ltr', 1, 'Where is my program request?', /Program change: Biology to Computer Science: with your advisor\. A decision is due by/, 'Open Requests'],
      ['es-US', 'ltr', 1, '¿Dónde está mi solicitud de programa?', /está con su asesor académico\. La decisión debe llegar antes del/, 'Abrir Solicitudes'],
      ['en-US', 'rtl', 2, 'Where is my program request?', /with your advisor/, 'Open Requests'],
      ['es-US', 'rtl', 2, '¿Dónde está mi solicitud de programa?', /con su asesor académico/, 'Abrir Solicitudes'],
    ]
    for (const [language, dir, textSize, question, pattern, action] of cases) {
      store.setPreferences({ language, locale: language, dir, textSize }); await frame()
      await ask(question)
      check(pattern.test(answer().textContent), `${language}/${dir}: the answer is not in the person's language: ${answer().textContent.slice(0, 300)}`)
      check([...answer().querySelectorAll('button')].some(button => button.textContent.trim() === action), `${language}: the action is missing`)
      check(!/Jordan Lee|Sam Patel|Credit overload/.test(document.body.textContent), `${language}: another student's request reached the page`)
      sound(`${language}/${dir}/${textSize}`)
    }
    store.setPreferences({ language: 'en-US', locale: 'en-US', dir: 'ltr', textSize: 1 }); await frame()
    await ask('Where is my credit overload request?')
    check(/No matching request/.test(answer().textContent) && /I can help you start one/.test(answer().textContent), 'The no-match answer is missing')
    check([...answer().querySelectorAll('button')].some(button => button.textContent.trim() === 'Start a request'), 'The offer to start one is missing')
    check(!/Jordan Lee|Credit overload: 19/.test(document.body.textContent), 'A peer request reached the page')
    sound('no match')
    result({ ok: true, width: W })
  } catch (error) { result({ error: error.stack }) }
}

test('Where is my request? lists the student\'s own requests in a real browser at 320px and 1024px', { skip: !chrome, timeout: 180000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'where-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/where-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/where-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-where-browser-'))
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
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/where-probe` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.width, width)
  }
})
