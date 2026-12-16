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
    const { aidDirectorModule, aidReviewerModule, accountsModule, renderAidTerms, AID_TERMS } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { toHtml } = await import('@highered/shared-ui')
    const store = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    store.setRole('aid-reviewer')
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const big = label => { for (const control of document.querySelectorAll('#app [data-terms-request] button, #app [data-terms-request] select, #app [data-terms-request] textarea')) { const box = control.getBoundingClientRect(); check(box.height >= 44, `${label}: a control is under 44px (${control.tagName} ${box.height})`) } }
    const terms = { rule: AID_TERMS.rule, timeframe: { maxAttemptedCredits: 180 }, requirements: [{ id: 'major-credits', label: 'Major credits', source: { kind: 'counter', metric: 'earned', counterId: 'major' }, operator: 'gte', value: 30 }], renewalTerms: { 'A very long award name for the state merit grant program': { minGpa: 3, minPace: 80 } } }
    const stages = [['en-US', 'ltr', 'Ask the aid director for a change', 'Draft request to the aid director', 'Request sent to the aid director', 'Students close to the limit'], ['es-US', 'ltr', 'Pedir un cambio al director de ayuda financiera', 'Borrador de solicitud al director de ayuda financiera', 'Solicitud enviada al director de ayuda financiera', 'Estudiantes cerca del límite'], ['es-US', 'rtl', 'Pedir un cambio al director de ayuda financiera', 'Borrador de solicitud al director de ayuda financiera', 'Solicitud enviada al director de ayuda financiera', 'Estudiantes cerca del límite'], ['en-US', 'rtl', 'Ask the aid director for a change', 'Draft request to the aid director', 'Request sent to the aid director', 'Students close to the limit']]
    for (const [language, dir, askTitle, draftTitle, sentText, nearTitle] of stages) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('eligibility'); store.navigate('aid-terms')
      await until(() => document.querySelector('[data-aid-terms]') && document.querySelector('[data-terms-request] h2')?.textContent === askTitle, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(document.querySelector('[data-terms-plain]') && document.querySelector('[data-terms-who]') && document.querySelector('[data-terms-near] h2').textContent === nearTitle, `${label}: a plain-words, near-limit or who card is missing`)
      fits(label); named(label); big(label)
      const form = document.querySelector('[data-form=terms-request]')
      form.querySelector('#terms-topic').value = 'renewal'
      form.querySelector('#terms-reason').value = 'A long reason that must wrap rather than overflow the page at large text sizes, with <b>markup</b> left as text.'
      form.requestSubmit()
      await until(() => document.querySelector('[data-request-draft] h3')?.textContent === draftTitle, `${label}: the draft did not draw`)
      check(!document.querySelector('[data-request-text] b'), `${label}: markup in the reason was not escaped`)
      const before = store.getState().termsRequests.length
      document.querySelector('[data-action=terms-request-ask]').click()
      await until(() => document.querySelector('[data-request-confirm]'), `${label}: no confirmation step`)
      check(store.getState().termsRequests.length === before, `${label}: sent before the confirmation was answered`)
      fits(label + '/confirm'); big(label + '/confirm')
      document.querySelector('[data-action=terms-request-send]').click()
      await until(() => document.querySelector('[data-request-sent]')?.textContent.includes(sentText), `${label}: the sent notice did not draw`)
      check(store.getState().termsRequests.length === before + 1, `${label}: the request was not recorded once`)
      fits(label + '/sent')
      const holder = document.createElement('div'); holder.id = 'populated'
      holder.innerHTML = toHtml(renderAidTerms(store.getState(), { terms }))
      document.querySelector('#app').append(holder)
      check(holder.querySelector('[data-plain=timeframe]').textContent.includes('180') && holder.querySelector('[data-plain=timeframe]').textContent.includes('181'), `${label}: the plain-words example is missing`)
      fits(label + '/populated')
      for (const wrap of holder.querySelectorAll('.table-wrap')) { const box = wrap.getBoundingClientRect(); check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: a table leaves the viewport`) }
      holder.remove()
      store.setRole('aid-director'); store.navigate('aid-terms')
      await until(() => document.querySelector('[data-terms-requests] [data-request]'), `${label}: the director does not see the request`)
      check(!document.querySelector('[data-form=terms-request]'), `${label}: the director has a draft form`)
      fits(label + '/director')
      store.setRole('aid-reviewer'); store.navigate('aid-terms')
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Timeframe and renewal screen fits at 200% text in English and Spanish, left to right and right to left, through a drafted and confirmed request to the aid director, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/aid-terms-more-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/aid-terms-more-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'money-aid-terms-more-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/aid-terms-more-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
