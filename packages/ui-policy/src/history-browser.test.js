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
      ['en-US', 'ltr', 'History', 'Synthetic standalone demonstration', 'Version 3', 'Version 2 beside version 3', '2 reviewers approved', 'In force on Mar 1, 2026: version 2, 20 credits.', 'Propose a rollback to version 2 as a draft'],
      ['es-US', 'ltr', 'Historial', 'Demostración independiente con datos sintéticos', 'Versión 3', 'Versión 2 junto a la versión 3', '2 revisores aprobaron', 'Vigente el', 'Proponer como borrador volver a la versión 2'],
      ['es-US', 'rtl', 'Historial', 'Demostración independiente con datos sintéticos', 'Versión 3', 'Versión 2 junto a la versión 3', '2 revisores aprobaron', 'Vigente el', 'Proponer como borrador volver a la versión 2'],
      ['en-US', 'rtl', 'History', 'Synthetic standalone demonstration', 'Version 3', 'Version 2 beside version 3', '2 reviewers approved', 'In force on Mar 1, 2026: version 2, 20 credits.', 'Propose a rollback to version 2 as a draft'],
    ]
    for (const [language, dir, title, banner, version, compare, reviewers, atLine, rollback] of cases) {
      const label = `${language}/${dir}/2/${W}`
      document.documentElement.dir = dir
      store.reset()
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('policy-history')
      document.querySelector('[data-action="policy-details"][aria-expanded="false"]')?.click()
      await until(() => document.querySelector('#app h1')?.textContent.includes(title), `${label}: the screen did not draw`)
      check(document.documentElement.dir === dir, `${label}: direction not applied`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      check(document.querySelector('[data-source=synthetic]')?.textContent.includes(banner), `${label}: the synthetic banner is missing`)
      const text = document.querySelector('#app main').textContent
      for (const word of [version, compare, reviewers, rollback]) check(text.includes(word), `${label}: '${word}' is missing`)
      check(document.querySelectorAll('[data-history]').length === 3, `${label}: the policies are not listed`)
      check(document.querySelectorAll('table caption').length >= 2, `${label}: a comparison table is missing`)
      check(!/\[object|undefined|NaN/.test(text), `${label}: a value leaked into the text`)
      check(!document.querySelector('[data-action=publish-draft], [data-action=submit-draft]'), `${label}: a control that sends or publishes is on the list`)
      fits(label); named(label); inside(label)
      const picker = document.querySelector('[data-form=history-compare][data-id=pol-transfer]')
      check(picker && picker.querySelectorAll('.field').length === 2 && picker.querySelectorAll('select').length === 2, `${label}: the two-version picker is missing`)
      picker.elements.a.value = '2'; picker.elements.b.value = '1'; picker.requestSubmit()
      await until(() => store.getState().historyCompare?.['pol-transfer']?.a === 2, `${label}: the choice was not kept`)
      await until(() => document.querySelector('#hist-a-pol-transfer')?.value === '1' && document.querySelector('#hist-b-pol-transfer')?.value === '2', `${label}: the older version is not shown first (${document.querySelector('#hist-a-pol-transfer')?.value})`)
      check(document.querySelector('[data-history=pol-transfer] table caption').textContent.length > 0, `${label}: the chosen comparison has no table`)
      fits(label); named(label); inside(label)
      const form = document.querySelector('[data-form=history-at]')
      form.elements.at.value = '2026-03-01'
      form.requestSubmit()
      await until(() => document.querySelector('[data-as-of="2026-03-01"]'), `${label}: the earlier date was not shown`)
      check(document.querySelector('[data-in-force=pol-overload]').textContent.includes(atLine), `${label}: the version in force on that date is wrong: ${document.querySelector('[data-in-force=pol-overload]').textContent}`)
      check(!document.querySelector('[data-action=rollback-draft]'), `${label}: a rollback is offered on an earlier date`)
      fits(label); named(label); inside(label)
      document.querySelector('[data-action=history-at-clear]').click()
      await until(() => document.querySelector('[data-as-of=current]'), `${label}: the current view did not return`)
      document.querySelector('[data-action=rollback-draft]').click()
      await until(() => store.getState().route === 'policy-drafts', `${label}: the rollback did not open the drafts tab`)
      const drafts = store.getState().drafts
      check(drafts.length === 1 && drafts[0].status === 'draft' && drafts[0].newValue === 20, `${label}: a rollback must be one new draft with the earlier value`)
      check(store.getState().policies.find((entry) => entry.id === 'pol-overload').version === 3, `${label}: a rollback changed a published version`)
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the policy History tab fits at 200% text in English and Spanish, left to right and right to left, at desktop and 320px, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'history-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/history-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/history-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'policy-history-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/history-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('innerWidth === ' + width + ' ? document.querySelector("#result")?.textContent : null'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, `${width}px: ${result.error}`)
    assert.equal(result.ok, true)
  }
})
