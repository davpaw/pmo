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
    const { catalogManagerModule, registrarCatalogModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [catalogManagerModule, registrarCatalogModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    let run = 0
    for (const [language, dir, title, gate, count, link] of [
      ['en-US', 'ltr', 'Releases', 'Gate not met: 3 open source conflicts, 0 allowed.', '3 open source conflicts in all', 'Compare in Source review'],
      ['es-US', 'ltr', 'Versiones', 'Puerta no cumplida: 3 conflictos de fuentes abiertos, 0 permitidos.', '3 conflictos de fuentes abiertos en total', 'Comparar en Revisión de fuentes'],
      ['es-US', 'rtl', 'Versiones', 'Puerta no cumplida: 3 conflictos de fuentes abiertos, 0 permitidos.', '3 conflictos de fuentes abiertos en total', 'Comparar en Revisión de fuentes'],
      ['en-US', 'rtl', 'Releases', 'Gate not met: 3 open source conflicts, 0 allowed.', '3 open source conflicts in all', 'Compare in Source review'],
    ]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setRole('catalog-manager')
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('publication-gate'); store.navigate('releases')
      await until(() => document.querySelector('[data-releases]') && document.querySelector('#releases-h')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      const text = document.querySelector('#main').innerText.replace(/\s+/g, ' ')
      check(text.includes(gate), `${label}: the gate line is missing`)
      check(text.includes(count), `${label}: the conflict count is missing`)
      check(document.querySelectorAll('[data-conflict]').length === 3, `${label}: not every conflict is listed`)
      check(text.includes('State and Local Framework for Emergency Preparedness'), `${label}: the course title is missing`)
      check([...document.querySelectorAll('[data-action=review-conflict]')].every(button => button.textContent.trim() === link), `${label}: a conflict has no link`)
      const send = document.querySelector('[data-gate] button[disabled]')
      check(send && document.getElementById(send.getAttribute('aria-describedby'))?.textContent.trim(), `${label}: the send action is not disabled with its reason`)
      check(document.querySelector('[data-assistant-draft]') && document.querySelector('[data-diff]') && document.querySelector('[data-history]'), `${label}: the assistant draft, comparison or history is missing`)
      fits(label); named(label)
      for (const card of document.querySelectorAll('#app .card')) { const box = card.getBoundingClientRect(); check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: a card leaves the viewport`) }
      // The link opens Source review on that conflict.
      document.querySelectorAll('[data-action=review-conflict]')[run % 3].click()
      await until(() => store.getState().route === 'source-review' && store.getState().reviewConflictId === `CONF-${(run % 3) + 1}`, `${label}: the link did not open Source review on its conflict`)
      fits(label + '/source-review')
      run++
    }
    // Once the registrar allows it, sending asks for a confirmation first.
    store.setRole('registrar'); store.setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 1 }); store.setRole('catalog-manager')
    store.setPreferences({ language: 'en-US', locale: 'en-US', dir: 'ltr', textSize: 2 }); document.documentElement.dir = 'ltr'
    store.navigate('releases')
    await until(() => document.querySelector('[data-form=request-publication]'), 'the send form did not draw')
    const form = document.querySelector('[data-form=request-publication]')
    check(form.querySelector('input[type=checkbox][required]') && !form.querySelector('button').disabled, 'the send form has no confirmation')
    check(store.getState().requests.length === 0, 'something was sent before the confirmation')
    fits('confirm'); named('confirm')
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Releases screen fits at 200% text in English and Spanish, left to right and right to left, with its conflicts, gate line and confirmation, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/releases-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/releases-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'catalog-releases-browser-'))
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
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/releases-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
