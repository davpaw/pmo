import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { applicantModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const sent = []
    const store = createHost({ modules: [applicantModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    store.requestRecommendation = values => (sent.push(values), { ok: true })
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const wizard = () => document.querySelector('[data-recommender-wizard]')
    const step = () => wizard()?.dataset.recStep
    const wide = () => [...document.querySelectorAll('#app *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map(el => `${el.tagName}.${String(el.className).slice(0, 40)}#${el.id}`).join(' ')
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth}; ${wide()})`)
    const inside = label => { for (const el of wizard().querySelectorAll('*')) { const box = el.getBoundingClientRect(); check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: ${el.tagName}.${el.className} leaves the viewport`) } }
    const targets = label => { for (const control of wizard().querySelectorAll('button, input, textarea')) { const box = control.getBoundingClientRect(); check(box.height >= 43, `${label}: ${control.tagName} ${control.textContent.trim() || control.name} is under 44px (${box.height})`); check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) } }
    const type = (name, value) => { const el = wizard().querySelector(`[name=${name}]`); check(el, `no field ${name}`); el.value = value }
    const act = async selector => { const el = wizard().querySelector(selector); check(el, `missing ${selector} on ${step()}`); el.click(); await frame() }
    const shot = async name => { window.__shots = window.__shots || []; window.__shots.push(name); await frame() }
    const all = label => { fits(label); inside(label); targets(label) }
    const cases = [['en-US', 'ltr', 'Step 1 of 4'], ['es-US', 'ltr', 'Paso 1 de 4'], ['es-US', 'rtl', 'Paso 1 de 4'], ['en-US', 'rtl', 'Step 1 of 4']]
    for (const [language, dir, first] of cases) {
      const label = `${language}/${dir}/2/${W}`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.recommenderReset()
      const before = sent.length
      store.navigate('journey'); await frame()
      check(document.documentElement.dir === dir, `${label}: direction not applied`)
      check(step() === 'who' && wizard().textContent.includes(first), `${label}: the wizard does not start on step 1 of 4`)
      check(!wizard().querySelector('select, input[type=checkbox], [data-action=rec-submit]'), `${label}: the first step shows a select or Send request`)
      all(`${label}/who`); await shot(`${language}-${dir}-1-who`)
      await act('[data-action=rec-next]')
      check(step() === 'who' && wizard().querySelector('[role=alert]').textContent.trim(), `${label}: Next passed an empty name`)
      all(`${label}/who-error`); await shot(`${language}-${dir}-1b-error`)
      type('name', 'Ana Ruiz'); type('email', 'ana@example.org')
      await act('[data-action=rec-help]')
      check(wizard().querySelector('.ds-wizard__help') && step() === 'who' && wizard().querySelector('[name=name]').value === 'Ana Ruiz', `${label}: Help changed the answers`)
      all(`${label}/who-help`); await shot(`${language}-${dir}-1c-help`)
      await act('[data-action=rec-next]')
      check(step() === 'language', `${label}: did not reach language`)
      all(`${label}/language`)
      await act(`[data-action=rec-pick][data-value=${language.startsWith('es') ? 'en' : 'es'}]`)
      await act(`[data-action=rec-pick][data-value=${language.startsWith('es') ? 'es' : 'en'}]`)
      await act('[data-action=rec-next]')
      check(step() === 'message' && wizard().querySelector('[name=message]').value.includes('Ana Ruiz'), `${label}: the message is not drafted with the name`)
      all(`${label}/message`); await shot(`${language}-${dir}-3-message`)
      await act('[data-action=rec-next]')
      check(step() === 'review' && wizard().querySelectorAll('[data-action=rec-edit]').length === 4, `${label}: no Review with an Edit link per answer`)
      check(sent.length === before, `${label}: something was sent before Send request`)
      all(`${label}/review`); await shot(`${language}-${dir}-4-review`)
      if (language === 'en-US' && dir === 'ltr') {
        const expected = wizard().querySelector('[data-rec-message]').textContent
        await act('[data-action=rec-submit]')
        const last = sent.at(-1)
        check(sent.length === before + 1 && last.message === expected.trim() && last.name === 'Ana Ruiz' && last.email === 'ana@example.org' && last.language === 'en', `${label}: the request sent differs from Review (${JSON.stringify(sent)})`)
        check(step() === 'who', `${label}: the wizard did not start over after sending`)
      }
    }
    store.setPreferences({ language: 'en-US', locale: 'en-US', dir: 'ltr', textSize: 1 })
    result({ ok: true, shots: window.__shots })
  } catch (error) { result({ error: error.stack }) }
}

test('the recommender request wizard fits at 200% text in English and Spanish, left to right and right to left, at desktop and 320px, and sends nothing before Send request, in a real browser', { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'recommender-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/recommender-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/recommender-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'applicant-recommender-browser-'))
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
  for (const width of [1024, 320]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/recommender-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('innerWidth === ' + width + ' ? document.querySelector("#result")?.textContent : null'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, `${width}px: ${result.error}`)
    assert.equal(result.ok, true)
  }
})
