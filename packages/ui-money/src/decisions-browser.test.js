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
    const { aidDirectorModule, aidReviewerModule, accountsModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth}) by ${[...document.querySelectorAll('#app *')].filter(el => el.getBoundingClientRect().right > W + 1 || el.getBoundingClientRect().left < -1).slice(0, 4).map(el => el.tagName + '.' + el.className + ' ' + Math.round(el.getBoundingClientRect().width)).join(', ')}`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const states = [['en-US', 'ltr', 'Decisions', /Eligibility threshold changes/, /Proposed by/, /Recently decided/], ['es-US', 'ltr', 'Decisiones', /Cambios de umbrales de elegibilidad/, /Propuesta por/, /Decididas recientemente/], ['es-US', 'rtl', 'Decisiones', /Cambios de umbrales de elegibilidad/, /Propuesta por/, /Decididas recientemente/], ['en-US', 'rtl', 'Decisions', /Eligibility threshold changes/, /Proposed by/, /Recently decided/]]
    // Empty queue: the kinds of request and the links to the screens that govern them.
    for (const [language, dir, title, kinds] of states) {
      const label = `empty ${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setRole('aid-director')
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('impact-gate'); store.navigate('inbox')
      await until(() => document.querySelector('[data-decisions-empty]') && document.querySelector('#queue-title')?.textContent === title, `${label}: the empty screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(kinds.test(document.querySelector('[data-decisions-empty]').textContent), `${label}: the kinds of request are not named`)
      for (const route of ['impact-gate', 'eligibility', 'aid-terms']) check(document.querySelector(`[data-decisions-empty] [data-route="${route}"]`), `${label}: no link to ${route}`)
      fits(label); named(label)
    }
    // A waiting request: its facts, the reason form, and a decision recorded with the person's reason.
    let run = 0
    for (const [language, dir, title, , proposer, decided] of states) {
      const label = `request ${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setRole('aid-reviewer')
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      const sent = store.proposeEligibility({ minGpa: 2.25 + run * 0.05, minPace: 67 })
      check(sent.ok, `${label}: the proposal was not sent`)
      store.setRole('aid-director'); store.navigate('impact-gate'); store.navigate('inbox')
      await until(() => document.querySelector(`[data-decision-row="${sent.proposalId}"]`) && document.querySelector('#queue-title')?.textContent === title, `${label}: the request did not draw`)
      const row = document.querySelector(`[data-decision-row="${sent.proposalId}"]`)
      for (const fact of ['proposer', 'change', 'effect', 'due']) check(row.querySelector(`[data-fact=${fact}]`)?.textContent.trim(), `${label}: the ${fact} fact is missing`)
      check(proposer.test(row.textContent), `${label}: the facts are not in the user's language`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      fits(label); named(label)
      row.querySelector('[data-action=select-proposal]').click()
      await until(() => document.querySelector('form[data-form=decide]'), `${label}: no decision form`)
      check(document.querySelector('form[data-form=decide] label[for=reason]'), `${label}: the reason has no label`)
      fits(label + '/detail'); named(label + '/detail')
      // No reason: nothing is decided.
      document.querySelector('#reason').value = ''
      document.querySelector('form[data-form=decide]').requestSubmit(document.querySelector('form[data-form=decide] button[value=reject]'))
      await new Promise(resolve => setTimeout(resolve, 100))
      check(store.getState().proposals.find(item => item.id === sent.proposalId).status === 'pending', `${label}: a decision was recorded without a reason`)
      document.querySelector('#reason').value = 'Reviewed the modeled effect'
      document.querySelector('form[data-form=decide]').requestSubmit(document.querySelector('form[data-form=decide] button[value=reject]'))
      await until(() => document.querySelector('[data-decided-list]')?.textContent.includes('Reviewed the modeled effect'), `${label}: the reason was not listed under recently decided`)
      check(decided.test(document.querySelector('#app').textContent), `${label}: no recently decided heading`)
      fits(label + '/decided'); named(label + '/decided')
      run++
    }
    document.documentElement.dir = 'ltr'
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Decisions screen for the aid director fits at 200% text in English and Spanish, left to right and right to left, from the empty state through a request and a recorded decision, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/decisions-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/decisions-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'money-decisions-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/decisions-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
