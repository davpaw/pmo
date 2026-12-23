import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// 8.14.24: the parking-manager Parking screen in real Chrome; fixture data only.
const probe = async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { parkingManagerModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [parkingManagerModule] })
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
      store.setRole('parking-manager')
      store.setPreferences({ language, locale: language, dir, textSize })
      store.navigate('parking'); await frame()
      inspect(label + '/list')
      if (getComputedStyle(document.querySelector('#app')).direction !== dir) problems.push(`${label}: direction was not applied`)
      if (document.querySelectorAll('li[data-lot]').length !== 6) problems.push(`${label}: expected 6 lots`)
      if (!document.querySelector('[data-crowded-summary]')?.textContent.includes('90%')) problems.push(`${label}: summary does not use the saved percent`)
      if (!document.querySelector('[data-lot-alternative="north-garage"]')?.textContent.includes('South Lot')) problems.push(`${label}: nearby lot missing`)
      if (!document.querySelector('[data-card="fines"]').textContent.includes('$100')) problems.push(`${label}: currency`)
      if (!document.querySelector('[data-card="gate"]').textContent.includes(es ? 'No entra' : 'Turned away')) problems.push(`${label}: gate wording`)
      if (/wrong-lot|undefined|NaN|\[object/.test(document.querySelector('#app').textContent)) problems.push(`${label}: raw or broken text`)
      click('[data-action="parking-ask"][data-topic="lot"]'); await frame()
      if (!document.querySelector('[data-assist-answer]')) problems.push(`${label}: assistant answer missing`)
      click('[data-action="parking-propose"]'); await frame()
      if (!document.querySelector('[data-parking-proposal]')) problems.push(`${label}: proposal missing`)
      const ledger = store.getState().ledger.length
      if (store.getState().parkingRule.crowdedPct !== 90) problems.push(`${label}: proposal changed the setting`)
      inspect(label + '/proposal')
      click('[data-action="parking-confirm"]'); await frame()
      if (!document.querySelector('[data-parking-recorded]')) problems.push(`${label}: recorded note missing`)
      if (store.getState().ledger.length !== ledger + 1) problems.push(`${label}: confirmation was not recorded`)
      click('[data-action="parking-ask"][data-topic="threshold"]'); await frame()
      click('[data-action="parking-propose"]'); await frame()
      inspect(label + '/threshold')
      click('[data-action="parking-confirm"]'); await frame()
      if (!document.querySelector('[data-parking-saved]') || store.getState().parkingRule.crowdedPct !== 83) problems.push(`${label}: threshold not saved after confirm`)
      type('#parking-crowded', '75')
      document.querySelector('#parking-crowded').dispatchEvent(new Event('change', { bubbles: true })); await frame()
      if (!document.querySelector('[data-crowded-effect]')) problems.push(`${label}: crowded effect missing`)
      inspect(label + '/crowded-effect')
      type('#fine-late', '90')
      document.querySelector('#fine-late').dispatchEvent(new Event('change', { bubbles: true })); await frame()
      if (!document.querySelector('[data-fine-effect]')) problems.push(`${label}: fine effect missing`)
      inspect(label + '/fine-effect')
      document.querySelector('[data-form="fine-rule"] button[type=submit]').click(); await frame()
      if (document.querySelectorAll('[data-parking-history] li').length !== 2 || !document.querySelector('[data-parking-history] li')?.textContent.includes(es ? 'de 30 a 90' : 'from 30 to 90')) problems.push(`${label}: history rows`)
      inspect(label + '/history')
      screens += 8
      store.reset?.()
      store.setRole('parking-manager'); store.navigate('parking')
    }
    result({ problems: problems.slice(0, 20), screens, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('parking-manager Parking: lots, assistant proposal, setting effects and history in real Chrome', { skip: !chrome, timeout: 300000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'parking-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/parking-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/parking-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'parking-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/parking-probe` })
    const found = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(found.error, undefined, found.error)
    assert.deepEqual(found.problems, [], String(width))
    assert.equal(found.width, width)
    screens += found.screens
  }
  assert.equal(screens, 192)
})
