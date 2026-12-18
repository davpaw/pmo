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
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { toHtml } = await import('@highered/shared-ui')
    const store = createHost({ modules: [studentModule], clock: () => new Date('2026-12-10T15:00:00Z'), preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    for (const [language, dir, textSize, title, report] of [['en-US', 'ltr', 2, 'Privacy and permissions', /Report this access/], ['es-US', 'ltr', 2, 'Privacidad y permisos', /Reportar este acceso/], ['es-US', 'rtl', 2, 'Privacidad y permisos', /Reportar este acceso/], ['en-US', 'rtl', 2, 'Privacy and permissions', /Report this access/]]) {
      const label = `${language}/${dir}/${textSize}`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize })
      store.navigate('home'); store.navigate('trust'); store.setPrivacyUi({ reporting: null, details: true })
      await until(() => document.querySelector('[data-privacy]') && document.querySelector('h1')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      const switches = [...document.querySelectorAll('[data-scope-row] [role=switch]')]
      check(switches.length === 5, `${label}: expected five switches`)
      for (const control of switches) {
        const names = control.getAttribute('aria-labelledby').split(' ').map(id => document.getElementById(id)?.textContent.trim())
        check(names.length === 2 && names.every(Boolean) && names[0] !== names[1], `${label}: a switch name does not include its permission and state`)
      }
      check(document.querySelector('[data-stops]'), `${label}: an off permission does not say what stops`)
      fits(label); named(label)
      // Turning one off shows what stops; the log entry can be reported.
      const on = switches.find(control => control.getAttribute('aria-checked') === 'true' && control.dataset.scope === 'ai-context:schedule')
      on.click()
      await until(() => document.querySelector('[data-stops=schedule]'), `${label}: turning Schedule off did not show what stops`)
      fits(label + '/off')
      document.querySelector('[data-action=privacy-report-open]').click()
      await until(() => document.querySelector('[data-form=privacy-report]'), `${label}: no report form`)
      check(report.test(document.querySelector('[data-privacy]').textContent), `${label}: the report form is not in the student's language`)
      fits(label + '/report'); named(label + '/report')
      document.querySelector('[data-form=privacy-report] textarea').value = 'x'
      document.querySelector('[data-form=privacy-report]').requestSubmit()
      await until(() => document.querySelector('[data-reported]'), `${label}: the report was not recorded`)
      // A suggestion points here and waits for the switch.
      store.navigate('home')
      store.ask('What do I owe?') // a refused question offers the permission (the Home question list became the asks, 8.2.38)
      await until(() => document.querySelector('[data-action=grant-and-ask]'), `${label}: the refused question does not offer the permission`)
      document.querySelector('[data-action=grant-and-ask]').click()
      await until(() => document.querySelector('[data-privacy-suggestion]'), `${label}: the suggestion did not open Privacy`)
      check(document.querySelector('[data-privacy-suggestion]').dataset.privacySuggestionOn === 'false' && store.getState().consent['ai-context:financial'] === false, `${label}: the suggestion changed the permission`)
      fits(label + '/suggest'); named(label + '/suggest')
      store.reset?.()
      store.navigate('home')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Privacy screen fits at 200% text in English and Spanish, left to right and right to left, with named switches, a report and a suggestion, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/privacy-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/privacy-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-privacy-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/privacy-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
