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
    const { defineModule, roleOf } = await import('@highered/ui-kernel')
    const reviewer = defineModule({ ...policyModule, id: 'policy-review-fixture', role: roleOf('registrar', 'studio'), grants: ['policy.review'] })
    const store = createHost({ modules: [policyModule, reviewer], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label') || control.getAttribute('aria-labelledby'), `${label}: a control has no name`) }
    const inside = label => { for (const control of document.querySelectorAll('#app main .stack button, #app main .stack input')) { if (!control.offsetParent) continue; const box = control.getBoundingClientRect(); check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: a control leaves the viewport (${control.outerHTML.slice(0, 80)})`); check(box.height >= 43, `${label}: a control is under 44px (${box.height}): ${control.outerHTML.slice(0, 80)}`) } }
    const cases = [
      ['en-US', 'ltr', 'Review queue', 'Synthetic standalone demonstration', '1 draft is waiting for review.', 'Decision due', '2 more reviewers are needed.', 'Reason (required, recorded in the audit trail)', 'Ask for changes', 'You wrote this draft, so you cannot review it.', 'Changes requested', 'Guard policy'],
      ['es-US', 'ltr', 'Cola de revisión', 'Demostración independiente con datos sintéticos', '1 borrador espera revisión.', 'Decisión antes de', 'Faltan 2 revisores.', 'Motivo (obligatorio, se registra en el libro de auditoría)', 'Pedir cambios', 'Escribiste este borrador, así que no puedes revisarlo.', 'Cambios solicitados', 'Política de salvaguarda'],
      ['es-US', 'rtl', 'Cola de revisión', 'Demostración independiente con datos sintéticos', '1 borrador espera revisión.', 'Decisión antes de', 'Faltan 2 revisores.', 'Motivo (obligatorio, se registra en el libro de auditoría)', 'Pedir cambios', 'Escribiste este borrador, así que no puedes revisarlo.', 'Cambios solicitados', 'Política de salvaguarda'],
      ['en-US', 'rtl', 'Review queue', 'Synthetic standalone demonstration', '1 draft is waiting for review.', 'Decision due', '2 more reviewers are needed.', 'Reason (required, recorded in the audit trail)', 'Ask for changes', 'You wrote this draft, so you cannot review it.', 'Changes requested', 'Guard policy'],
    ]
    for (const [language, dir, title, banner, waiting, due, needed, reason, ask, own, requested, guard] of cases) {
      const label = `${language}/${dir}/2/${W}`
      document.documentElement.dir = dir
      store.reset()
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.setRole('policy')
      store.navigate('policy-review')
      document.querySelector('[data-action="policy-details"][aria-expanded="false"]')?.click()
      await until(() => document.querySelector('#app h1')?.textContent.includes(title), `${label}: the screen did not draw`)
      check(document.documentElement.dir === dir, `${label}: direction not applied`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      check(document.querySelector('[data-source=synthetic]')?.textContent.includes(banner), `${label}: the synthetic banner is missing`)
      check(!document.querySelector('[data-review]'), `${label}: a packet is listed with no draft`)
      fits(label + '/empty'); named(label + '/empty'); inside(label + '/empty')
      const made = store.createDraft('pol-transfer', 14)
      store.simulateDraft(made.id)
      store.submitDraft(made.id)
      await until(() => document.querySelector('[data-review]'), `${label}: the waiting draft is not listed`)
      let text = document.querySelector('#app main').textContent
      for (const word of [waiting, due, needed, own, guard]) check(text.includes(word), `${label}: '${word}' is missing`)
      check(!document.querySelector('[data-form=review]'), `${label}: the author is offered a decision on their own draft`)
      check(!/\[object|undefined|NaN/.test(text), `${label}: a value leaked into the text`)
      fits(label + '/author'); named(label + '/author'); inside(label + '/author')
      store.setRole('registrar')
      store.navigate('policy-review')
      document.querySelector('[data-action="policy-details"][aria-expanded="false"]')?.click()
      await until(() => document.querySelector('[data-review] [data-form=review]'), `${label}: the reviewer has no decision form`)
      text = document.querySelector('#app main').textContent
      for (const word of [reason, ask]) check(text.includes(word), `${label}: '${word}' is missing`)
      check(document.querySelectorAll('[data-form=review] [name=decision]').length === 3, `${label}: the three decisions are not offered`)
      check(document.querySelector('[data-form=review] [name=note]').required, `${label}: the reason is not required`)
      fits(label + '/reviewer'); named(label + '/reviewer'); inside(label + '/reviewer')
      const form = document.querySelector('[data-form=review]')
      form.elements.note.value = 'Name the offices that are covered'
      form.querySelector('[value=changes]').click()
      await until(() => store.getState().drafts[0].status === 'draft', `${label}: asking for changes did not return the draft`)
      check(store.getState().drafts[0].changeRequest.note === 'Name the offices that are covered', `${label}: the reason was not kept`)
      await until(() => document.querySelector('[data-decided]'), `${label}: the decided list is empty`)
      check(document.querySelector('#app main').textContent.includes(requested), `${label}: the outcome is not listed`)
      fits(label + '/decided'); named(label + '/decided'); inside(label + '/decided')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the policy Review queue tab fits at 200% text in English and Spanish, left to right and right to left, at desktop and 320px, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'review-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/review-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/review-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'policy-review-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/review-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('innerWidth === ' + width + ' ? document.querySelector("#result")?.textContent : null'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, `${width}px: ${result.error}`)
    assert.equal(result.ok, true)
  }
})
