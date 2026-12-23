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
      ['en-US', 'ltr', 'Findings', 'Synthetic standalone demonstration', 'Not assessed.', 'Two policies set different credit limits', 'Rule involved', 'Suggested, not assessed', 'No draft concerns this finding yet.'],
      ['es-US', 'ltr', 'Hallazgos', 'Demostración independiente con datos sintéticos', 'No evaluado.', 'Dos políticas fijan límites de créditos distintos', 'Regla afectada', 'Sugerido, sin evaluar', 'Todavía ningún borrador se ocupa de este hallazgo.'],
      ['es-US', 'rtl', 'Hallazgos', 'Demostración independiente con datos sintéticos', 'No evaluado.', 'Dos políticas fijan límites de créditos distintos', 'Regla afectada', 'Sugerido, sin evaluar', 'Todavía ningún borrador se ocupa de este hallazgo.'],
      ['en-US', 'rtl', 'Findings', 'Synthetic standalone demonstration', 'Not assessed.', 'Two policies set different credit limits', 'Rule involved', 'Suggested, not assessed', 'No draft concerns this finding yet.'],
    ]
    for (const [language, dir, title, banner, notAssessed, conflict, rule, suggested, noDraft] of cases) {
      const label = `${language}/${dir}/2/${W}`
      document.documentElement.dir = dir
      store.reset()
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('policy-findings')
      document.querySelector('[data-action="policy-details"][aria-expanded="false"]')?.click()
      await until(() => document.querySelector('#app h1')?.textContent.includes(title), `${label}: the screen did not draw`)
      check(document.documentElement.dir === dir, `${label}: direction not applied`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      check(document.querySelector('[data-source=synthetic]')?.textContent.includes(banner), `${label}: the synthetic banner is missing`)
      const text = document.querySelector('#app main').textContent
      for (const word of [notAssessed, conflict, rule, suggested, noDraft]) check(text.includes(word), `${label}: '${word}' is missing`)
      check(document.querySelectorAll('[data-finding]').length === 4, `${label}: the findings are not listed`)
      check(!/\[object|undefined|NaN/.test(text), `${label}: a value leaked into the text`)
      check(!document.querySelector('[data-action=publish-draft], [data-action=submit-draft]'), `${label}: a control that sends or publishes is on the list`)
      fits(label); named(label); inside(label)
      store.createDraft('pol-overload', 20)
      store.navigate('policy-findings')
      document.querySelector('[data-action="policy-details"][aria-expanded="false"]')?.click()
      await until(() => document.querySelector('[data-finding^=conflict] [data-route=policy-drafts]'), `${label}: the draft link is missing`)
      document.querySelector('[data-finding^=conflict] [data-route=policy-drafts]').click()
      await until(() => store.getState().route === 'policy-drafts', `${label}: the draft link did not open the drafts tab`)
      check(store.getState().drafts.every((draft) => draft.status === 'draft'), `${label}: following a link changed a draft`)
    }
    // 8.20.16: the owner decides with real clicks, in both languages and directions, at 200% text.
    const CONFLICT = 'conflict-pol-overload-pol-transfer'
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl']]) {
      const label = `decide/${language}/${dir}/${W}`
      document.documentElement.dir = dir
      store.reset()
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('policy-findings')
      document.querySelector('[data-action="policy-details"][aria-expanded="false"]')?.click()
      const card = () => document.querySelector(`[data-finding=${CONFLICT}]`)
      await until(() => card(), `${label}: the finding did not draw`)
      check(card().querySelector('[data-origin=assistant]')?.textContent.includes(card().querySelectorAll('dd')[1].textContent), `${label}: the assistant note does not cite the policies compared`)
      check(!/complies|cumple con/.test(card().textContent.replace(/does not say that any policy complies or does not comply|No afirma que ninguna política cumpla o incumpla/, '')), `${label}: a compliance statement`)
      fits(label); named(label); inside(label)
      card().querySelector('textarea[name=reason]').value = 'short'
      card().querySelector('button[value=dismiss]').click()
      await new Promise((resolve) => setTimeout(resolve, 80))
      check(store.getState().findingDecisions.length === 0, `${label}: a reason under ten characters was accepted`)
      card().querySelector('textarea[name=reason]').value = 'They are meant to differ.'
      card().querySelector('button[value=dismiss]').click()
      await until(() => card()?.dataset.decided === 'dismissed', `${label}: the dismissal did not draw`)
      check(document.querySelector(`[data-findings=decided] [data-finding=${CONFLICT}]`), `${label}: the dismissed finding is not in the decided list`)
      check(card().textContent.includes('They are meant to differ.'), `${label}: the reason is not shown`)
      check(store.getState().findingDecisions[0].by && store.getState().findingDecisions[0].at, `${label}: who and when are missing`)
      fits(label); named(label); inside(label)
      card().querySelector('[data-action=finding-reopen]').click()
      await until(() => card()?.dataset.decided === 'open', `${label}: the finding was not reopened`)
      card().querySelector('textarea[name=reason]').value = 'The limits should match.'
      card().querySelector('button[value=confirm]').click()
      await until(() => card()?.dataset.decided === 'confirmed', `${label}: the confirmation did not draw`)
      const form = card().querySelector('form[data-form=finding-draft][data-policy=pol-overload]')
      check(form, `${label}: a confirmed finding offers no draft`)
      fits(label); named(label); inside(label)
      form.querySelector('input[name=value]').value = '20'
      form.querySelector('button[type=submit]').click()
      await until(() => store.getState().route === 'policy-drafts', `${label}: starting the draft did not open My drafts`)
      await until(() => document.querySelector(`[data-from-finding=${CONFLICT}]`), `${label}: the draft does not link back to the finding`)
      check(store.getState().drafts[0].findingId === CONFLICT && store.getState().drafts[0].status === 'draft', `${label}: the draft is not a plain linked draft`)
      fits(label); named(label); inside(label)
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the policy Findings tab fits at 200% text in English and Spanish, left to right and right to left, at desktop and 320px, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'findings-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/findings-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/findings-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'policy-findings-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/findings-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('innerWidth === ' + width + ' ? document.querySelector("#result")?.textContent : null'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, `${width}px: ${result.error}`)
    assert.equal(result.ok, true)
  }
})
