import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// 8.14.23: the housing-coordinator Housing screen in real Chrome; fixture data only.
const probe = async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { housingCoordinatorModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [housingCoordinatorModule] })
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
      store.setRole('housing-coordinator')
      store.setPreferences({ language, locale: language, dir, textSize })
      store.navigate('housing'); await frame()
      inspect(label + '/list')
      if (getComputedStyle(document.querySelector('#app')).direction !== dir) problems.push(`${label}: direction was not applied`)
      if (document.querySelectorAll('li[data-hall]').length !== 8) problems.push(`${label}: expected 8 halls`)
      if (!document.querySelector('[data-reserve-short]')?.textContent.includes('Panther Hall')) problems.push(`${label}: halls that could cover the shortfall`)
      if (!document.querySelector('[data-card="repairs"] h3').textContent.includes(es ? 'oct' : 'Oct')) problems.push(`${label}: crew date not from the locale`)
      if (!document.querySelector('[data-housing-arrivals]').textContent.includes(es ? 'Menos de 5' : 'Fewer than 5')) problems.push(`${label}: privacy floor wording`)
      if (/fewer than 5|undefined|NaN|\[object/.test(document.querySelector('#app').textContent)) problems.push(`${label}: raw or broken text`)
      click('[data-action="hall-open"][data-hall="Panther Hall"]'); await frame()
      if (!document.querySelector('[data-hall-detail]')) problems.push(`${label}: hall detail missing`)
      inspect(label + '/hall')
      const ledger = store.getState().ledger.length
      click('[data-action="housing-ask"][data-topic="reserve"]'); await frame()
      if (!document.querySelector('[data-assist-answer]')) problems.push(`${label}: assistant answer missing`)
      click('[data-action="housing-propose"]'); await frame()
      if (!document.querySelector('[data-housing-proposal]')) problems.push(`${label}: proposal missing`)
      if (store.getState().ledger.length !== ledger || store.getState().housingRule.accessibleReserveBeds !== 2) problems.push(`${label}: proposal changed data before confirmation`)
      inspect(label + '/proposal')
      click('[data-action="housing-confirm"]'); await frame()
      if (!document.querySelector('[data-housing-saved]')) problems.push(`${label}: saved note missing`)
      if (store.getState().ledger.length !== ledger + 1 || store.getState().housingRule.accessibleReserveBeds !== 0) problems.push(`${label}: confirmation did not save`)
      type('#roommate-min', '90')
      document.querySelector('#roommate-min').dispatchEvent(new Event('change', { bubbles: true })); await frame()
      if (!document.querySelector('[data-minimum-effect]')) problems.push(`${label}: minimum effect missing`)
      inspect(label + '/minimum')
      type('#housing-reserve', '1')
      document.querySelector('#housing-reserve').dispatchEvent(new Event('change', { bubbles: true })); await frame()
      if (!document.querySelector('[data-reserve-effect]')) problems.push(`${label}: reserve effect missing`)
      inspect(label + '/effect')
      document.querySelector('[data-form="housing-rule"] button[type=submit]').click(); await frame()
      if (document.querySelectorAll('[data-housing-history] li').length !== 2 || !document.querySelector('[data-housing-history] li')?.textContent.includes(es ? 'de 0 a 1' : 'from 0 to 1')) problems.push(`${label}: history rows`)
      inspect(label + '/history')
      screens += 6
      store.reset?.()
      store.setRole('housing-coordinator'); store.navigate('housing')
    }
    result({ problems: problems.slice(0, 20), screens, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('housing-coordinator Housing: halls, assistant proposal, setting effects and history in real Chrome', { skip: !chrome, timeout: 300000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'housing-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/housing-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/housing-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'housing-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/housing-probe` })
    const found = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(found.error, undefined, found.error)
    assert.deepEqual(found.problems, [], String(width))
    assert.equal(found.width, width)
    screens += found.screens
  }
  assert.equal(screens, 144)
})
