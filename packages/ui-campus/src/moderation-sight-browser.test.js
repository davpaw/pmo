import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// 8.14.28: the student-affairs Reported posts screen in real Chrome; fixture data only.
const probe = async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { eventsModeratorModule, studentAffairsModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [eventsModeratorModule, studentAffairsModule] })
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
      store.setRole('student-affairs')
      store.setPreferences({ language, locale: language, dir, textSize })
      store.navigate('moderation'); await frame()
      inspect(label + '/list')
      if (getComputedStyle(document.querySelector('#app')).direction !== dir) problems.push(`${label}: direction was not applied`)
      if (document.querySelectorAll('[data-report]').length !== 2) problems.push(`${label}: expected 2 reported posts`)
      const app = document.querySelector('#app').textContent
      if (!app.includes(es ? 'Preocupación de seguridad' : 'Safety concern')) problems.push(`${label}: reason label`)
      if (/safetyUrgent|spamReview|r-[1-5]\b/.test(app)) problems.push(`${label}: raw code or reporter shown`)
      if (document.querySelector('#app section input, #app section textarea, #app [data-form="moderation-rule"]')) problems.push(`${label}: an edit control appears`)
      if (!document.querySelector('[data-threshold-current]')?.textContent.includes('3')) problems.push(`${label}: current threshold missing`)
      if (!document.querySelector('[data-threshold-owner]')?.textContent.includes(es ? 'moderador de eventos' : 'events moderator')) problems.push(`${label}: owner not named`)
      if (document.querySelectorAll('[data-report] p[data-route]').length !== 2) problems.push(`${label}: route per post expected`)
      click('[data-action="sa-report-ask"]'); await frame()
      if (!document.querySelector('[data-assist-answer] [data-urgent-item]')) problems.push(`${label}: assistant answer missing`)
      inspect(label + '/ask')
      click('[data-action="sa-report-open"][data-target="evt-1"]'); await frame()
      if (!document.querySelector('[data-report-detail="evt-1"]')) problems.push(`${label}: detail missing`)
      inspect(label + '/open')
      const ledger = store.getState().ledger.length
      click('[data-action="sa-handoff-propose"]'); await frame()
      if (!document.querySelector('[data-report-proposal]')) problems.push(`${label}: proposal missing`)
      if (store.getState().ledger.length !== ledger) problems.push(`${label}: proposal changed the ledger before confirmation`)
      inspect(label + '/proposal')
      click('[data-action="sa-handoff-confirm"]'); await frame()
      if (!document.querySelector('[data-report-recorded]')) problems.push(`${label}: recorded note missing`)
      if (store.getState().ledger.length !== ledger + 1) problems.push(`${label}: confirmation did not record`)
      inspect(label + '/recorded')
      store.setRole('events-moderator'); store.navigate('moderation'); await frame()
      if (!document.querySelector('[data-form="moderation-rule"]')) problems.push(`${label}: moderator screen changed`)
      screens += 6
      store.reset?.()
    }
    result({ problems: problems.slice(0, 20), screens, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('student-affairs Reported posts: reasons, owner, read-only threshold, routes, assistant and hand-off proposal in real Chrome', { skip: !chrome, timeout: 300000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'moderation-sight-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/moderation-sight-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/moderation-sight-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'moderation-sight-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/moderation-sight-probe` })
    const found = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(found.error, undefined, found.error)
    assert.deepEqual(found.problems, [], String(width))
    assert.equal(found.width, width)
    screens += found.screens
  }
  assert.equal(screens, 144)
})
