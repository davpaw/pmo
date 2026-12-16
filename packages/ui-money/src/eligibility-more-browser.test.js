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
  const result = value => { document.querySelector('#result').textContent = JSON.stringify({ ...value, width: innerWidth }) }
  try {
    localStorage.clear()
    const { aidDirectorModule, aidReviewerModule, accountsModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const big = label => { for (const control of document.querySelectorAll('#app [data-eligibility] button, #app [data-eligibility] input, #app [data-eligibility] textarea')) { const box = control.getBoundingClientRect(); check(box.height >= 44 - 1 && box.width >= 44 - 1, `${label}: a control is under 44px (${control.tagName} ${box.width}x${box.height})`) } }
    const stages = [
      ['en-US', 'ltr', 'Eligibility', 'Words used on this screen', 'Students with status Warning', 'Modeled effect', 'Send these thresholds to the aid director?'],
      ['es-US', 'ltr', 'Elegibilidad', 'Palabras que se usan en esta pantalla', 'Estudiantes con estado Advertencia', 'Efecto modelado', '¿Enviar estos umbrales al director de ayuda financiera?'],
      ['es-US', 'rtl', 'Elegibilidad', 'Palabras que se usan en esta pantalla', 'Estudiantes con estado Advertencia', 'Efecto modelado', '¿Enviar estos umbrales al director de ayuda financiera?'],
      ['en-US', 'rtl', 'Eligibility', 'Words used on this screen', 'Students with status Warning', 'Modeled effect', 'Send these thresholds to the aid director?'],
    ]
    for (const textSize of [1, 2]) for (const [language, dir, title, termsTitle, rosterTitle, previewTitle, confirmText] of stages) {
      const label = `${language}/${dir}/${textSize}/${W}`
      document.documentElement.dir = dir
      store.setRole('aid-director'); store.setRole('aid-reviewer')
      store.setPreferences({ language, locale: language, dir, textSize })
      store.navigate('eligibility')
      await until(() => document.querySelector('[data-eligibility]') && document.querySelector('#elig-h')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(document.querySelector('[data-eligibility-terms] h2')?.textContent === termsTitle && document.querySelectorAll('[data-eligibility-terms] li').length === 3, `${label}: the definitions are missing`)
      check(document.querySelectorAll('[data-eligibility-reviews] h2').length === 1, `${label}: the status counts have no heading`)
      const send = () => document.querySelector('[data-action=eligibility-send-ask]')
      check(send().disabled, `${label}: Send is enabled before any preview`)
      fits(label); named(label); big(label)
      // The students behind a count: a list for a count of 5 or more, none for a floor.
      document.querySelector('[data-action=eligibility-roster][data-item=warning]').click()
      await until(() => document.querySelector('[data-eligibility-roster=warning] h3')?.textContent === rosterTitle, `${label}: the roster did not draw`)
      check(document.querySelectorAll('[data-roster-item]').length === 6, `${label}: the roster does not list the six students`)
      check(!/S1\d{6}/.test(document.querySelector('#app').textContent), `${label}: a full student reference is drawn`)
      fits(label + '/roster'); big(label + '/roster')
      document.querySelector('[data-action=eligibility-roster][data-item=suspended]').click()
      await until(() => document.querySelector('[data-roster-floor]'), `${label}: the floored count did not say why there is no list`)
      check(document.querySelectorAll('[data-roster-item]').length === 0, `${label}: a floored count listed students`)
      // A sentence fills the fields as a draft; nothing is previewed or sent.
      const sentence = document.querySelector('#elig-sentence')
      sentence.value = language === 'en-US' ? 'what if we raise the minimum GPA to 2.25' : 'qué pasa si subimos el promedio mínimo a 2,25'
      document.querySelector('[data-form=eligibility-sentence]').requestSubmit()
      await until(() => document.querySelector('[data-sentence-note=filled]'), `${label}: the sentence did not fill the fields`)
      check(document.querySelector('#elig-gpa').value === '2.25', `${label}: the GPA field was not filled`)
      check(!document.querySelector('[data-eligibility-preview]') && send().disabled && store.getState().eligibilityChanges.length === 0, `${label}: the draft previewed or sent something`)
      // Preview shows the effect against the limit and lets Send be used; Send then asks to confirm.
      document.querySelector('[data-form=eligibility-rule] [name=intent][value=preview]').click()
      await until(() => document.querySelector('[data-eligibility-preview] h3')?.textContent === previewTitle, `${label}: the preview did not draw`)
      check(document.querySelector('[data-preview-limit]')?.textContent.includes('5'), `${label}: the limit line is missing`)
      check(!send().disabled, `${label}: Send stayed disabled after a preview within the limit`)
      fits(label + '/preview'); big(label + '/preview'); named(label + '/preview')
      send().click()
      await until(() => document.querySelector('[data-eligibility-confirm]')?.textContent.includes(confirmText), `${label}: no confirmation step`)
      check(store.getState().eligibilityChanges.length === 0, `${label}: sent before the confirmation was answered`)
      fits(label + '/confirm'); big(label + '/confirm')
      document.querySelector('[data-action=eligibility-send-cancel]').click()
      await until(() => !document.querySelector('[data-eligibility-confirm]'), `${label}: cancel did not close the confirmation`)
      // Editing a value locks Send again until it is previewed.
      const gpa = document.querySelector('#elig-gpa'); gpa.value = '2.1'; gpa.dispatchEvent(new Event('change', { bubbles: true }))
      await until(() => !document.querySelector('[data-eligibility-preview]') && send().disabled, `${label}: an edit did not clear the preview`)
      check(store.getState().eligibilityChanges.length === 0, `${label}: something was sent`)
    }
    store.setRole('aid-director')
    store.navigate('eligibility')
    await until(() => document.querySelector('[data-eligibility]'), 'the director screen did not draw')
    check(!document.querySelector('[data-form=eligibility-rule]') && document.querySelector('[data-eligibility-terms]'), 'the director sees the proposal form or lacks the definitions')
    fits('director'); named('director')
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Eligibility screen drafts from a sentence, previews against the limit and confirms before sending, at 100% and 200% text, 1024px and 320px wide, in English and Spanish, left to right and right to left, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/eligibility-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/eligibility-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'money-eligibility-browser-'))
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
  for (const width of [1024, 320]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/eligibility-probe?width=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' && JSON.parse(text).width === width ? text : null }))
    assert.equal(result.error, undefined, `${width}px: ${result.error}`)
    assert.equal(result.ok, true)
  }
})
