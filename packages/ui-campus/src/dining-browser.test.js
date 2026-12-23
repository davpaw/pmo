import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// 8.14.30: the dining-manager Dining screen with the pace by plan type and the trend, in real Chrome; fixture data only.
const probe = async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { diningManagerModule, renderDining } = await import('/src/index.js')
    const { renderDiningTrend } = await import('/src/dining-trend.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { createDiningService } = await import('@highered/food-plans')
    const { toHtml } = await import('@highered/shared-ui')
    const rows = (date, termProgress, remaining, count) => Array.from({ length: count }, (_, i) => ({ date, termProgress, studentId: 'S' + i, planId: 'block-120', swipesRemaining: remaining }))
    const history = createDiningService(undefined, { snapshots: [...rows('2026-09-10', 0.25, 90, 20), ...rows('2026-09-10', 0.25, 0, 3), ...rows('2026-10-10', 0.5, 30, 8), ...rows('2026-10-10', 0.5, 60, 12)] })
    const store = createHost({ modules: [diningManagerModule] })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const problems = []; let screens = 0
    const inspect = label => {
      if (document.documentElement.scrollWidth > innerWidth + 1) problems.push(`${label}: overflow ${document.documentElement.scrollWidth}/${innerWidth}`)
      for (const control of document.querySelectorAll('#app section button, #app section input:not([type=hidden]), #app section select, #app section textarea')) {
        // A checkbox is tapped through its label, which is what the kernel sizes to the tap minimum.
        const box = (control.type === 'checkbox' ? control.closest('label') : control).getBoundingClientRect()
        if (box.height < 43.5) problems.push(`${label}: ${control.tagName} under 44px (${Math.round(box.height)})`)
        if (box.right > innerWidth + 1 || box.left < -1) problems.push(`${label}: ${control.tagName} outside the viewport`)
      }
      for (const item of document.querySelectorAll('[data-dining-plans] li, [data-dining-trend] li, [data-dining-trend] p')) {
        const box = item.getBoundingClientRect()
        if (box.right > innerWidth + 1 || box.left < -1) problems.push(`${label}: text outside the viewport`)
      }
    }
    for (const language of ['en-US', 'es-US']) for (const dir of ['ltr', 'rtl']) for (const textSize of [1, 2]) {
      const label = `${innerWidth}/${language}/${dir}/${textSize}`
      const es = language === 'es-US'
      store.setRole('dining-manager')
      store.setPreferences({ language, locale: language, dir, textSize })
      store.navigate('dining'); await frame()
      inspect(label + '/unavailable')
      if (getComputedStyle(document.querySelector('#app')).direction !== dir) problems.push(`${label}: direction was not applied`)
      if (document.querySelectorAll('[data-dining-plans] li[data-plan]').length !== 4) problems.push(`${label}: expected 4 plans`)
      if (!document.querySelector('[data-trend-unavailable]')?.textContent.includes(es ? 'Aún no hay historial' : 'No history is recorded')) problems.push(`${label}: unavailable history not stated`)
      if (document.querySelector('[data-trend-date]')) problems.push(`${label}: a trend was drawn without history`)
      if (!document.querySelector('[data-dining-plans]').textContent.includes(es ? 'menos de 5' : 'fewer than 5')) problems.push(`${label}: small groups not masked`)
      if (/undefined|NaN|\[object|S\d{7}/.test(document.querySelector('#app').textContent)) problems.push(`${label}: raw or broken text`)
      const host = document.createElement('div'); host.setAttribute('data-fixture-trend', '')
      host.innerHTML = toHtml(renderDiningTrend(store.getState(), store.getState().diningRule, history))
      document.querySelector('#app section').append(host); await frame()
      if (document.querySelectorAll('[data-fixture-trend] li[data-trend-date]').length !== 2) problems.push(`${label}: expected 2 dated rows`)
      if (!document.querySelector('[data-fixture-trend] [data-trend-date="2026-10-10"]')?.textContent.includes('50')) problems.push(`${label}: term share`)
      inspect(label + '/history')
      host.remove()
      screens += 2
    }
    result({ problems: problems.slice(0, 20), screens, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('dining-manager Dining: pace by plan type and trend in real Chrome', { skip: !chrome, timeout: 300000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'dining-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/dining-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/dining-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'dining-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/dining-probe` })
    const found = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(found.error, undefined, found.error)
    assert.deepEqual(found.problems, [], String(width))
    assert.equal(found.width, width)
    screens += found.screens
  }
  assert.equal(screens, 48)
})
