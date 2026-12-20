import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.16.2: the executive Forecast screen in real Chrome, in English and Spanish, left to right and right to left, at normal and 200%
// text, at 320px and 1024px. The prototype data is local; nothing is sent.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { executiveModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [executiveModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const text = () => document.querySelector('#app').innerText.replace(/\s+/g, ' ')
    const has = (words) => text().toLowerCase().includes(words.toLowerCase())
    const fits = label => check(innerWidth === W && document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const inside = (selector, label) => check([...document.querySelectorAll(selector)].every(el => { const r = el.getBoundingClientRect(); return r.width === 0 || (r.left >= -1 && r.right <= innerWidth + 1) }), `${label}: ${selector} leaves the screen`)
    const COPY = {
      'en-US': { title: 'Enrollment forecast', basis: 'Basis: modeled estimate', reset: 'Reset to current', scenario: 'Scenario: 42%. Current: 38%.', compare: 'Compare scenarios', saved: 'Saved 1', assumption: 'Assumption:', suggest: 'The assistant suggests these settings', english: ['Pronóstico', 'Supuesto'] },
      'es-US': { title: 'Pronóstico de matrícula', basis: 'Base: estimación modelada', reset: 'Volver al valor actual', scenario: 'Escenario: 42%. Actual: 38%.', compare: 'Comparar escenarios', saved: 'Guardado 1', assumption: 'Supuesto:', suggest: 'El asistente sugiere estos ajustes', english: ['Expected enrolled', 'Recommended actions', 'Data as of'] },
    }
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 1], ['en-US', 'rtl', 2], ['es-US', 'rtl', 2]]) {
      store.setPreferences({ language, dir, textSize }); await frame()
      const words = COPY[language], label = `${language}/${dir}/${textSize}`
      store.resetScenario(); store.setScenario('aidPct', 42); await frame()
      check(has(words.title) && has(words.basis), `${label}: the title or the basis line is missing: ${text().slice(0, 200)}`)
      check(text().includes(words.scenario), `${label}: the slider does not show the scenario and the current value`)
      check(has(words.reset) && has(words.assumption), `${label}: reset or the recommendation assumption is missing`)
      check(has(language === 'es-US' ? 'Espacio de trabajo del Provost' : 'Provost workspace'), `${label}: the Provost home is missing`)
      check(document.querySelectorAll('[data-provost-area]').length === 9 && document.querySelectorAll('[data-provost-area][data-connected="no"]').length === 7, `${label}: the nine areas are not shown`)
      inside('[data-provost-area]', label)
      store.runPolicyChange({ course: 'BIO 301', prerequisite: 'BIO 201' }); await frame()
      check(has(language === 'es-US' ? 'Una proyección, no una decisión' : 'A projection, not a decision'), `${label}: the policy-change projection is not labelled`)
      check(has(language === 'es-US' ? 'no cargado' : 'not loaded'), `${label}: an unsourced figure does not say not loaded`)
      store.sendPolicyChange(); await frame()
      check(has(language === 'es-US' ? 'No cambia nada hasta que el registrador decida' : 'Nothing changes until the registrar decides'), `${label}: the sent notice is missing`)
      inside('[data-policy-change]', label); inside('[data-policy-change] input', label)
      check(document.documentElement.dir === dir || getComputedStyle(document.documentElement).direction === dir, `${label}: direction not applied`)
      store.saveScenario(); store.setScenario('sections', 2); await frame()
      check(has(words.compare) && has(words.saved), `${label}: the comparison is missing`)
      store.ask(language === 'es-US' ? 'qué pasa si el descuento de ayuda es 35 %' : 'what if the aid discount is 35%'); await frame()
      check(has(words.suggest), `${label}: the suggestion is not shown for confirmation`)
      check(store.getState().scenario.aidPct === 42, `${label}: the assistant changed the slider before confirmation`)
      fits(label); inside('.card', label); inside('.table-wrap', label)
      const wide = [...document.querySelectorAll('.table-wrap')].every(el => el.scrollWidth <= el.clientWidth + 1 || el.getAttribute('tabindex') === '0')
      check(wide, `${label}: a table that scrolls is not reachable by keyboard`)
      for (const leak of words.english) check(!has(leak), `${label}: English or Spanish leaked: ${leak}`)
      store.dismissScenarioSuggestion(); store.removeScenario(0); store.resetScenario()
    }
    result({ ok: true, width: W })
  } catch (error) { result({ error: error.stack }) }
}

test('the executive Forecast screen in English and Spanish, both directions, at 200% text, at 320px and 1024px', { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'forecast-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/forecast-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/forecast-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'executive-forecast-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/forecast-probe` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.width, width)
  }
})

