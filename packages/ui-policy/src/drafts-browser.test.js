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
      ['en-US', 'ltr', 'My drafts', 'Synthetic standalone demonstration', 'You have no drafts yet', 'Current value', 'Sample draft', 'Proposed value', 'Last change'],
      ['es-US', 'ltr', 'Mis borradores', 'Demostración independiente con datos sintéticos', 'Aún no tienes borradores', 'Valor actual', 'Borrador de muestra', 'Valor propuesto', 'Último cambio'],
      ['es-US', 'rtl', 'Mis borradores', 'Demostración independiente con datos sintéticos', 'Aún no tienes borradores', 'Valor actual', 'Borrador de muestra', 'Valor propuesto', 'Último cambio'],
      ['en-US', 'rtl', 'My drafts', 'Synthetic standalone demonstration', 'You have no drafts yet', 'Current value', 'Sample draft', 'Proposed value', 'Last change'],
    ]
    for (const [language, dir, title, banner, empty, now, sample, proposed, last] of cases) {
      const label = `${language}/${dir}/2/${W}`
      document.documentElement.dir = dir
      store.reset()
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('policy-drafts')
      document.querySelector('[data-action="policy-details"][aria-expanded="false"]')?.click()
      await until(() => document.querySelector('#app h1')?.textContent.includes(title), `${label}: the screen did not draw`)
      check(document.documentElement.dir === dir, `${label}: direction not applied`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      check(document.querySelector('[data-source=synthetic]')?.textContent.includes(banner), `${label}: the synthetic banner is missing`)
      check(document.body.textContent.includes(empty), `${label}: the empty state is missing`)
      check(!/\[object|undefined|NaN/.test(document.querySelector('#app main').textContent), `${label}: a value leaked into the text`)
      fits(label + '/empty'); named(label + '/empty'); inside(label + '/empty')
      store.createDraft('pol-overload', 20)
      store.createDraft('pol-waitlist', 36)
      store.simulateDraft(store.getState().drafts[0].id)
      await until(() => document.querySelectorAll('[data-draft]').length === 2, `${label}: the drafts are not listed`)
      const text = document.querySelector('#app main').textContent
      for (const word of [now, sample, proposed, last]) check(text.includes(word), `${label}: '${word}' is missing`)
      check(!document.querySelector('[data-action=publish-draft], [data-action=submit-draft]'), `${label}: a draft control that sends or publishes is on the list`)
      check(!/\[object|undefined|NaN/.test(text), `${label}: a value leaked into the list`)
      fits(label + '/list'); named(label + '/list'); inside(label + '/list')
      // 8.20.19: discard keeps the record out of the active list behind a Show discarded control; duplicate starts a clean draft.
      const firstId = store.getState().drafts[0].id
      check(document.querySelector(`[data-draft="${firstId}"] [data-form=discard-draft]`), `${label}: the author is not offered discard`)
      check(!document.querySelector('[data-discarded-toggle], [data-action=discarded-toggle]'), `${label}: a show control with nothing discarded`)
      check(!document.querySelector(`[data-draft="${firstId}"] [data-action=duplicate-draft]`), `${label}: an open draft is offered duplicate`)
      fits(label + '/tidy'); named(label + '/tidy'); inside(label + '/tidy')
      { const form = document.querySelector(`[data-draft="${firstId}"] [data-form=discard-draft]`); form.elements.reason.value = 'Not needed'; form.requestSubmit() }
      await until(() => !document.querySelector(`[data-draft="${firstId}"]`) && document.querySelector('[data-action=discarded-toggle]'), `${label}: the discarded draft is still listed`)
      check(store.getState().drafts.find((draft) => draft.id === firstId)?.status === 'discarded', `${label}: the draft is not marked discarded`)
      check(document.querySelectorAll('[data-draft]').length === 1, `${label}: the active list is not one draft`)
      check(document.querySelector('[data-action=discarded-toggle]').getAttribute('aria-expanded') === 'false', `${label}: toggle state`)
      document.querySelector('[data-action=discarded-toggle]').click()
      await until(() => document.querySelector(`[data-discarded-list] [data-draft="${firstId}"]`), `${label}: Show discarded did not list it`)
      check(document.querySelector(`[data-discarded-list] [data-draft="${firstId}"] [data-action=duplicate-draft]`), `${label}: a discarded draft has no duplicate`)
      check(!document.querySelector('[data-discarded-list] [data-form=discard-draft]'), `${label}: a discarded draft can be discarded`)
      check(!/\[object|undefined|NaN/.test(document.querySelector('#app main').textContent), `${label}: a value leaked into the discarded list`)
      fits(label + '/discarded'); named(label + '/discarded'); inside(label + '/discarded')
      document.querySelector(`[data-discarded-list] [data-draft="${firstId}"] [data-action=duplicate-draft]`).click()
      await until(() => document.querySelector('[data-duplicated-from]'), `${label}: the duplicate is not listed`)
      const copy = store.getState().drafts.at(-1)
      check(copy.status === 'draft' && copy.simulation === null && copy.approvals.length === 0 && copy.duplicatedFrom === firstId, `${label}: the duplicate is not clean`)
      document.querySelector('[data-action=discarded-toggle]').click()
      await until(() => !document.querySelector('[data-discarded-list]'), `${label}: Hide discarded did not hide`)
      document.querySelector('[data-draft] [data-action=navigate]').click()
      await until(() => store.getState().route === 'studio', `${label}: the open control did not go to the studio`)
      check(store.getState().drafts.every((draft) => draft.status !== 'published' && draft.status !== 'in-review'), `${label}: opening a draft changed its state`)
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the policy My drafts tab fits at 200% text in English and Spanish, left to right and right to left, at desktop and 320px, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'drafts-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/drafts-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/drafts-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'policy-drafts-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/drafts-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('innerWidth === ' + width + ' ? document.querySelector("#result")?.textContent : null'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, `${width}px: ${result.error}`)
    assert.equal(result.ok, true)
  }
})
