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
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    store.setRole('aid-reviewer')
    check(store.proposeEligibility({ minGpa: 2.25, minPace: 67 }).ok, 'the proposal was not sent')
    for (const [language, dir, title, since, caution] of [['en-US', 'ltr', 'Eligibility', 'Proposal waiting for the director', 'Illustrative thresholds'], ['es-US', 'ltr', 'Elegibilidad', 'Propuesta que espera al director', 'Umbrales ilustrativos'], ['es-US', 'rtl', 'Elegibilidad', 'Propuesta que espera al director', 'Umbrales ilustrativos'], ['en-US', 'rtl', 'Eligibility', 'Proposal waiting for the director', 'Illustrative thresholds']]) {
      for (const role of ['aid-reviewer', 'aid-director']) {
        const label = `${role}/${language}/${dir}/2`
        document.documentElement.dir = dir
        store.setRole(role)
        store.setPreferences({ language, locale: language, dir, textSize: 2 })
        if (role === 'aid-reviewer') store.previewEligibility({ minGpa: 2.5, minPace: 70 })
        store.navigate('eligibility')
        await until(() => document.querySelector('[data-eligibility]') && document.querySelector('#elig-h')?.textContent === title, `${label}: the screen did not draw`)
        check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
        check(document.querySelector('[data-eligibility-caution]')?.textContent.includes(caution), `${label}: the caution is not visible`)
        check(document.querySelectorAll('[data-review-status]').length === 4, `${label}: the four statuses are not all shown`)
        check(document.querySelector('[data-eligibility-pending]')?.textContent.includes(since), `${label}: the pending proposal is not beside the rule in force`)
        check(document.querySelector('[data-reviews-private]'), `${label}: the reason-to-open statement is missing`)
        if (role === 'aid-reviewer') check(document.querySelector('[data-eligibility-preview]') && document.querySelector('form[data-form=eligibility-rule]'), `${label}: the form or the modeled effect is missing`)
        else check(document.querySelector('[data-action=navigate][data-route=inbox]'), `${label}: no link to the inbox item`)
        fits(label); named(label)
      }
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Eligibility screen fits at 200% text in English and Spanish, left to right and right to left, with a pending proposal, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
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
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/eligibility-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
