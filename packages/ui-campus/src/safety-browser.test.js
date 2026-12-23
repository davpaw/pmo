import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// 8.14.25: the safety-responder Safety screen in real Chrome; fixture data only.
const probe = async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { safetyResponderModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [safetyResponderModule] })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const problems = []; let screens = 0
    const inspect = label => {
      if (document.documentElement.scrollWidth > innerWidth + 1) problems.push(`${label}: overflow ${document.documentElement.scrollWidth}/${innerWidth}`)
      for (const control of document.querySelectorAll('#app section button, #app section input:not([type=hidden]), #app section select, #app section textarea')) {
        const box = control.getBoundingClientRect()
        if (box.height < 43.5) problems.push(`${label}: ${control.tagName} under 44px (${Math.round(box.height)})`)
        if (box.right > innerWidth + 1 || box.left < -1) problems.push(`${label}: ${control.tagName} outside the viewport`)
        if (!control.labels?.length && !control.textContent.trim() && !control.getAttribute('aria-label')) problems.push(`${label}: unnamed ${control.tagName}`)
      }
    }
    const type = (selector, value) => { const el = document.querySelector(selector); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })) }
    const click = selector => { const el = document.querySelector(selector); if (!el) throw Error('missing ' + selector); el.click() }
    for (const language of ['en-US', 'es-US']) for (const dir of ['ltr', 'rtl']) for (const textSize of [1, 2]) {
      const label = `${innerWidth}/${language}/${dir}/${textSize}`
      const es = language === 'es-US'
      store.setRole('safety-responder')
      store.setPreferences({ language, locale: language, dir, textSize })
      store.navigate('safety'); await frame()
      inspect(label + '/list')
      if (getComputedStyle(document.querySelector('#app')).direction !== dir) problems.push(`${label}: direction was not applied`)
      if (document.querySelectorAll('li[data-grant]').length !== 3) problems.push(`${label}: expected 3 grants`)
      const grants = document.querySelector('[data-card="disclosures"]').textContent
      if (!grants.includes(es ? '1 campo' : '1 field') || grants.includes('1 fields') || grants.includes('1 campos')) problems.push(`${label}: plural`)
      if (!grants.includes(es ? 'Acceso abierto' : 'Access open') || !grants.includes(es ? 'Aprobada' : 'Approved')) problems.push(`${label}: open or closed apart from status`)
      if (!document.querySelector('[data-restricted-record]')) problems.push(`${label}: restricted record link missing`)
      if (!document.querySelector('[data-safety-emergency]')?.textContent.includes(es ? 'número de emergencias' : 'emergency number')) problems.push(`${label}: emergency notice`)
      if (/undefined|NaN|\[object|disc\.|brief\./.test(document.querySelector('#app').textContent)) problems.push(`${label}: raw or broken text`)
      click('[data-action="safety-ask"][data-topic="overdue"]'); await frame()
      if (!document.querySelector('[data-assist-answer]')) problems.push(`${label}: assistant answer missing`)
      if (!document.querySelector('[data-assist-answer]')?.textContent.includes(es ? 'Ningún plazo' : 'No shorter window')) problems.push(`${label}: assistant should suggest nothing on this data`)
      if (document.querySelector('[data-action="safety-propose"]')) problems.push(`${label}: a proposal was offered with no suggestion`)
      type('#safety-hours', '3')
      document.querySelector('#safety-hours').dispatchEvent(new Event('change', { bubbles: true })); await frame()
      if (!document.querySelector('[data-escalation-effect]')) problems.push(`${label}: escalation effect missing`)
      inspect(label + '/escalation-effect')
      document.querySelector('[data-form="safety-escalation"] button[type=submit]').click(); await frame()
      if (!document.querySelector('[data-safety-pending]') || store.getState().safetyRule.escalateAfterHours !== 24) problems.push(`${label}: escalation saved without confirmation`)
      inspect(label + '/proposal')
      const ledger = store.getState().ledger.length
      click('[data-action="safety-confirm"]'); await frame()
      if (!document.querySelector('[data-safety-saved]') || store.getState().safetyRule.escalateAfterHours !== 3 || store.getState().ledger.length !== ledger + 1) problems.push(`${label}: confirmation was not saved and recorded`)
      type('#disclosure-hours', '12')
      document.querySelector('#disclosure-hours').dispatchEvent(new Event('change', { bubbles: true })); await frame()
      if (!document.querySelector('[data-disclosure-effect]')) problems.push(`${label}: disclosure effect missing`)
      inspect(label + '/disclosure-effect')
      document.querySelector('[data-form="disclosure-window"] button[type=submit]').click(); await frame()
      if (!document.querySelector('[data-safety-pending]') || store.getState().disclosureRule.validHours !== 72) problems.push(`${label}: form saved without confirmation`)
      inspect(label + '/pending')
      click('[data-action="safety-confirm"]'); await frame()
      if (store.getState().disclosureRule.validHours !== 12) problems.push(`${label}: disclosure not saved after confirm`)
      if (document.querySelectorAll('[data-safety-history] li').length !== 2) problems.push(`${label}: history rows`)
      inspect(label + '/history')
      screens += 7
      store.reset?.()
      store.setRole('safety-responder'); store.navigate('safety')
    }
    result({ problems: problems.slice(0, 20), screens, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('safety-responder Safety: grants, assistant proposal, setting effects, confirmation and history in real Chrome', { skip: !chrome, timeout: 300000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'safety-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/safety-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/safety-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'safety-browser-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 1200; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value
  await call('Page.enable')
  await call('Page.bringToFront')
  await call('Emulation.setFocusEmulationEnabled', { enabled: true })
  const enter = async () => {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  }
  let screens = 0
  for (const width of [320, 390, 1024]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 768 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/safety-probe` })
    const found = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(found.error, undefined, found.error)
    assert.deepEqual(found.problems, [], String(width))
    assert.equal(found.width, width)
    screens += found.screens
  }
  assert.equal(screens, 7 * 8 * 3)
})
