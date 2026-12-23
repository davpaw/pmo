import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.9.17: the admissions Applications screen in real Chrome, in English and Spanish, left to right and right to left, at normal and
// 200% text, at 320px and 1024px. The prototype data is local; nothing is sent.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { admissionsModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [admissionsModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const text = () => document.querySelector('#app').innerText
    const fits = label => check(innerWidth === W && document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth}; wide: ${[...document.querySelectorAll("body *")].filter(el => { const r = el.getBoundingClientRect(); return r.right > W + 1 || r.left < -1 }).slice(-8).map(el => el.tagName + "." + el.className + ":" + Math.round(el.getBoundingClientRect().width)).join(" | ")})`)
    const COPY = {
      'en-US': { ready: '2 applications ready to decide', total: '5 applications in total', scale: 'Grade average 3.9 on a 4.0 scale', group: 'Ready to decide', admit: 'Admit', evidence: 'Evidence used:', notSeen: 'Not available to the assistant:', only: 'Nothing is recorded until you choose a button below.' },
      'es-US': { ready: '2 solicitudes listas para decidir', total: '5 solicitudes en total', scale: 'Promedio de calificaciones 3.9 en una escala de 4.0', group: 'Listas para decidir', admit: 'Admitir', evidence: 'Evidencia usada:', notSeen: 'No disponible para el asistente:', only: 'No se registra nada hasta que elijas un botón de abajo.' },
    }
    // Step 8.9.20: the rule checks are message keys, so Marcus Tran's missing letter reads in the person's language.
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 1], ['en-US', 'rtl', 2], ['es-US', 'rtl', 2]]) {
      store.setPreferences({ language, dir, textSize }); await frame()
      const words = COPY[language], label = `${language}/${dir}/${textSize}`
      check(text().includes(words.ready) && text().includes(words.total), `${label}: the count is not explained: ${text().slice(0, 200)}`)
      check(text().toLowerCase().includes(words.group.toLowerCase()), `${label}: the group is not named`)
      check(text().replace(/\s+/g, ' ').includes(words.scale), `${label}: the grade scale is not shown`)
      fits(`${label} queue`)
      check((document.querySelector('.ds-rail')?.textContent || '').includes(language === 'en-US' ? 'Applications' : 'Solicitudes'), `${label}: the rail does not show the route label in the person's language`)
      document.querySelector('button[data-action=select-application][data-id=app-priya]').click(); await frame()
      const detail = document.querySelector('.detail').innerText
      check(detail.includes(words.evidence) && detail.includes(words.notSeen) && detail.includes(words.only), `${label}: the suggestion does not show its evidence and what it did not see`)
      check(document.querySelector('button[name=decision][value=admit]').textContent.trim() === words.admit, `${label}: the decision button is not in the person's language`)
      check(store.getState().applications.find(app => app.id === 'app-priya').stage === 'applicant', `${label}: the suggestion recorded a decision`)
      check([...document.querySelectorAll('.detail *')].every(el => { const r = el.getBoundingClientRect(); return r.width === 0 || (r.left >= -1 && r.right <= innerWidth + 1) }), `${label}: the detail leaves the viewport`)
      check(document.documentElement.dir === dir || getComputedStyle(document.documentElement).direction === dir, `${label}: direction not applied`)
      fits(`${label} detail`)
      if (language === 'es-US') { const seen = document.querySelector('.queue').innerText + detail.split(/reglas/i)[0] + detail.split(/reglas/i)[1].split(/sugerencia/i).slice(1).join(' '), leak = seen.match(/ready to decide|grade average|evidence used|admit\b/i); check(!leak, `${label}: English leaked into the screen: ${leak && leak[0]}`) }
      document.querySelector('button[data-action=select-application][data-id=app-marcus]').click(); await frame()
      const rules = [...document.querySelectorAll('.detail [data-rule]')].map(el => el.innerText.replace(/\s+/g, ' ').trim())
      const wanted = language === 'en-US' ? ['File completeness Missing: Recommendation letter', 'Grade average 3.4 (minimum 3.0)', 'Seats '] : ['Expediente completo Falta: Carta de recomendación', 'Promedio 3.4 (mínimo 3.0)', 'Plazas ']
      for (const line of wanted) check(rules.some(rule => rule.includes(line)), `${label}: rule line "${line}" is missing from ${JSON.stringify(rules)}`)
      check(!rules.join(' ').includes('The file is complete'), `${label}: a rule still claims the file is complete`)
      fits(`${label} rules`)
    }
    result({ ok: true, width: W })
  } catch (error) { result({ error: error.stack }) }
}

test('the admissions Applications screen in English and Spanish, both directions, at 200% text, at 320px and 1024px', { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'applications-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/applications-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/applications-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'admissions-applications-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/applications-probe` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.width, width)
  }
})
