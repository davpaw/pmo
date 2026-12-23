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
    const { policyModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [policyModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label') || control.getAttribute('aria-labelledby'), `${label}: a control has no name`) }
    const inside = label => { for (const control of document.querySelectorAll('#app main .stack button, #app main .stack input')) { if (!control.offsetParent) continue; const box = control.getBoundingClientRect(); check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: a control leaves the viewport (${control.outerHTML.slice(0, 80)})`); check(box.height >= 43, `${label}: a control is under 44px (${box.height}): ${control.outerHTML.slice(0, 80)}`) } }
    const cases = [
      ['en-US', 'ltr', 'Policy library', 'Synthetic standalone demonstration', 'Provost office', '3 policies match these filters.', '1 policy matches these filters.', 'Search title, identifier, objective or source: waitlist', 'No source recorded'],
      ['es-US', 'ltr', 'Biblioteca de políticas', 'Demostración independiente con datos sintéticos', 'Oficina del decanato académico', '3 políticas coinciden con estos filtros.', '1 política coincide con estos filtros.', 'Buscar título, identificador, objetivo o fuente: waitlist', 'Sin fuente registrada'],
      ['es-US', 'rtl', 'Biblioteca de políticas', 'Demostración independiente con datos sintéticos', 'Oficina del decanato académico', '3 políticas coinciden con estos filtros.', '1 política coincide con estos filtros.', 'Buscar título, identificador, objetivo o fuente: waitlist', 'Sin fuente registrada'],
      ['en-US', 'rtl', 'Policy library', 'Synthetic standalone demonstration', 'Provost office', '3 policies match these filters.', '1 policy matches these filters.', 'Search title, identifier, objective or source: waitlist', 'No source recorded'],
    ]
    for (const [language, dir, title, banner, owner, all, one, filterLine, missing] of cases) {
      const label = `${language}/${dir}/2/${W}`
      document.documentElement.dir = dir
      store.reset()
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('policy-library')
      document.querySelector('[data-action="policy-details"][aria-expanded="false"]')?.click()
      await until(() => document.querySelector('#app h1')?.textContent.includes(title), `${label}: the screen did not draw`)
      check(document.documentElement.dir === dir, `${label}: direction not applied`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      check(document.querySelector('[data-source=synthetic]')?.textContent.includes(banner), `${label}: the synthetic banner is missing`)
      let text = document.querySelector('#app main').textContent
      for (const word of [owner, all, missing]) check(text.includes(word), `${label}: '${word}' is missing`)
      check(document.querySelectorAll('[data-library]').length === 3, `${label}: the policies are not listed`)
      check(!/\[object|undefined|NaN/.test(text), `${label}: a value leaked into the text`)
      check(!document.querySelector('[data-action=publish-draft], [data-action=submit-draft]'), `${label}: a control that sends or publishes is on the list`)
      fits(label); named(label); inside(label)
      const form = document.querySelector('[data-form=library-filters]')
      form.elements.search.value = 'waitlist'
      form.elements.groupBy.value = 'category'
      form.requestSubmit()
      await until(() => document.querySelectorAll('[data-library]').length === 1, `${label}: the filter was not applied`)
      text = document.querySelector('#app main').textContent
      check(text.includes(one) && text.includes(filterLine), `${label}: the open filters are not listed: ${text.slice(0, 300)}`)
      check(document.querySelector('[data-group]'), `${label}: the group is missing`)
      check(store.getState().drafts.length === 0, `${label}: browsing created a draft`)
      fits(label); named(label); inside(label)
      document.querySelector('[data-action=library-filters-clear]').click()
      await until(() => document.querySelectorAll('[data-library]').length === 3, `${label}: the filters did not clear`)
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the policy Policy library tab fits at 200% text in English and Spanish, left to right and right to left, at desktop and 320px, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'library-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/library-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/library-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'policy-library-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/library-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('innerWidth === ' + width + ' ? document.querySelector("#result")?.textContent : null'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, `${width}px: ${result.error}`)
    assert.equal(result.ok, true)
  }
})
