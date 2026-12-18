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
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { studentModule } = await import('/src/index.js')
    const { renderProgress } = await import('/src/degree-view.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { toHtml } = await import('@highered/shared-ui')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const audit = { found: true, major: "Gender, Sexuality, and Women's Studies, BA with a very long program name that must wrap", creditsEarned: 22, creditsToGraduate: 120, creditsLeft: 98, coreRequired: 12, coreDone: 4,
      coreRemaining: [{ id: 'ENGCMP0203', code: 'ENGCMP 0203', title: 'Seminar in Composition: Gender Studies', credits: 3 }, { id: 'SOC0436', code: 'SOC 0436', title: 'Social Aspects of Sexuality', credits: 3 }, { id: 'GSWS0500', code: 'GSWS 0500', title: 'Introduction to Feminist Theory', credits: 3 }], projection: { termsNeeded: 7 } }
    const connected = (language, dir, textSize, ui) => ({ role: 'student', remote: true, route: 'progress', preferences: { language, locale: language, dir, textSize, timeZone: 'America/New_York' }, scheduleNow: '2026-12-08T14:00:00Z', viewState: { degreeUi: ui }, resources: { 'highered.academics.degree-progress': { status: 'loaded', data: { data: audit } } } })
    for (const [language, dir, textSize, title, unofficial] of [['en-US', 'ltr', 2, 'Degree progress', /Unofficial estimate/], ['es-US', 'ltr', 2, 'Avance del título', /Estimación no oficial/], ['es-US', 'rtl', 2, 'Avance del título', /Estimación no oficial/]]) {
      const label = `${language}/${dir}/${textSize}`
      store.setPreferences({ language, locale: language, dir, textSize })
      store.navigate('home'); store.navigate('progress')
      await until(() => document.querySelector('[data-degree-source=demo]') && document.querySelector('h1')?.textContent === title, `${label}: the demonstration screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(unofficial.test(document.querySelector('[data-degree-unofficial]').textContent), `${label}: the what-if is not labelled unofficial in the student's language`)
      // The what-if form and the plan draft work in the real page.
      document.querySelector('#degree-pace').value = '6'
      document.querySelector('[data-form=degree-whatif]').requestSubmit()
      await until(() => document.querySelector('[data-degree-whatif-result]'), `${label}: no what-if result`)
      check(document.querySelector('[data-degree-whatif-result]').dataset.degreeWhatifResult === '1', `${label}: the what-if shift is wrong`)
      document.querySelector('[data-action=degree-plan-open]').click()
      await until(() => document.querySelector('[data-form=degree-plan]'), `${label}: the plan draft did not open`)
      fits(label + '/plan'); named(label + '/plan')
      document.querySelector('[data-form=degree-plan] input[name=course]').click()
      document.querySelector('[data-form=degree-plan]').requestSubmit()
      await until(() => document.querySelector('[data-degree-plan-review]'), `${label}: no review`)
      document.querySelector('[data-action=degree-plan-send]').click()
      await until(() => document.querySelector('[data-degree-notice=sent]'), `${label}: the demonstration plan was not noted`)
      fits(label + '/demo'); named(label + '/demo')
      for (const [name, ui] of [['server', {}], ['whatif', { pace: 9 }], ['draft', { plan: [] }], ['review', { plan: ['SOC0436', 'GSWS0500'], confirm: true }]]) {
        document.documentElement.dir = dir
        document.querySelector('#app').innerHTML = `<main>${toHtml(renderProgress(connected(language, dir, textSize, ui)))}</main>`; await frame()
        check(document.querySelector('[data-degree-source=server]') && document.querySelectorAll('[data-group]').length === 2, `${label}/${name}: not drawn`)
        fits(`${label}/${name}`); named(`${label}/${name}`)
      }
      store.navigate('home')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Degree progress screen fits at 200% text in English and Spanish, left to right and right to left, with its what-if and plan draft, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/degree-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/degree-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-degree-browser-'))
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
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/degree-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
