import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.24.7: the data steward's Decisions screen in real Chrome, empty and with a metric proposal selected, at 320px, in en-US and
// es-US, ltr and rtl, at 200% text: no horizontal overflow, 44px targets, the role's own words and nothing about a student's plan.
// Synthetic prototype data only.
const probe = async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { institutionalResearchModule, dataStewardModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [institutionalResearchModule, dataStewardModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const problems = []; let screens = 0
    const check = (ok, message) => { if (!ok) problems.push(message) }
    const words = { 'en-US': { empty: 'Metric proposals and reports from analysts appear here', definition: 'Definition', readBack: 'Read-back', privacy: 'Privacy check', similar: 'Similar metrics', approve: 'Approve', decline: 'Decline' }, 'es-US': { empty: 'Las propuestas de métricas y los informes de analistas aparecen aquí', definition: 'Definición', readBack: 'Lectura de confirmación', privacy: 'Revisión de privacidad', similar: 'Métricas similares', approve: 'Aprobar', decline: 'Rechazar' } }
    const audit = (label, expected) => {
      screens++
      const main = document.querySelector('#app').textContent
      check(document.documentElement.scrollWidth <= innerWidth + 1, `${label}: horizontal overflow (${document.documentElement.scrollWidth} > ${innerWidth})`)
      check(!/student.s plan|plan de un estudiante|undefined|\[object Object\]|NaN/i.test(main), `${label}: wrong or raw text`)
      for (const word of expected) check(main.includes(word), `${label}: missing "${word}"`)
      for (const el of document.querySelectorAll('#app .ds-button, #app .queue-item, #app textarea')) if (el.offsetParent !== null && el.getBoundingClientRect().height < 43.5) problems.push(`${label}: ${el.tagName.toLowerCase()} is ${el.getBoundingClientRect().height}px tall`)
    }
    store.setRole('data-steward'); store.navigate('inbox')
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'rtl', 2]]) {
      store.setPreferences({ language, locale: language, dir, textSize }); await frame(); await frame()
      audit(`${language}/${dir}/empty`, [words[language].empty])
    }
    store.setPreferences({ language: 'en-US', locale: 'en-US', dir: 'ltr', textSize: 1 }); store.setRole('institutional-research')
    const sent = store.proposeMetric({ id: 'housing.accessible_rooms', label: 'Accessible rooms', measure: 'count', source: { table: 'housingRooms', where: [{ field: 'accessible', op: 'eq', values: ['true'] }] }, dimensions: ['room_type'], synonyms: ['accessible rooms'], rationale: 'Housing needs the number of accessible rooms by type.' })
    check(sent.ok, 'the proposal was not accepted')
    store.setRole('data-steward'); store.navigate('inbox'); store.selectProposal(sent.proposalId)
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'rtl', 2]]) {
      store.setPreferences({ language, locale: language, dir, textSize }); await frame(); await frame()
      const w = words[language]
      audit(`${language}/${dir}/proposal`, [w.definition, w.readBack, w.privacy, w.similar, w.approve, w.decline])
      check(!!document.querySelector('#app form[data-form="decide"] textarea[name="reason"]'), `${language}: the reason box is missing`)
      check(document.querySelectorAll('#app form[data-form="decide"] button').length === 2, `${language}: the decision buttons are not both there`)
    }
    result({ problems: problems.slice(0, 20), screens, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('the data steward Decisions screen holds at 320px, in two languages and directions, at 200% text, in real Chrome', { skip: !chrome, timeout: 180000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'steward-inbox-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/steward-inbox-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/steward-inbox-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'reports-steward-inbox-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 1200; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  await call('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/steward-inbox-probe` })
  const found = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(found.error, undefined, found.error)
  assert.deepEqual(found.problems, [])
  assert.equal(found.width, 320)
  assert.equal(found.screens, 4, `the probe audited ${found.screens} screens`)
})
