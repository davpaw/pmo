import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// 8.14.27: the student-affairs Decisions screen in real Chrome; fixture data only.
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
    const type = (selector, value) => { const el = document.querySelector(selector); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })) }
    const tap = selector => { document.querySelector(selector).click() }
    for (const language of ['en-US', 'es-US']) for (const dir of ['ltr', 'rtl']) for (const textSize of [1, 2]) {
      const label = `${innerWidth}/${language}/${dir}/${textSize}`
      const es = language === 'es-US'
      store.setRole('student-affairs')
      store.setPreferences({ language, locale: language, dir, textSize })
      store.navigate('inbox'); await frame()
      inspect(label + '/empty')
      if (getComputedStyle(document.querySelector('#app')).direction !== dir) problems.push(`${label}: direction was not applied`)
      if (!document.querySelector('[data-decisions-panel] [data-empty]')) problems.push(`${label}: empty state missing`)
      if (!document.querySelector('[data-decisions-panel] [data-empty]')?.textContent.includes(es ? 'aprobaciones de anuncios' : 'announcement approvals')) problems.push(`${label}: empty state kinds`)
      store.setRole('events-moderator')
      store.draftAnnouncement({ title: 'Hall notice', body: 'This hallway is unsafe <b>x</b>', audience: 'residents' })
      store.draftAnnouncement({ title: 'Cookout', body: 'Join us at six.', audience: 'all-students' })
      store.setRole('student-affairs'); store.navigate('inbox'); await frame()
      if (document.querySelectorAll('[data-waiting]').length !== 2) problems.push(`${label}: two waiting requests expected`)
      if (!document.querySelector('[data-kind-counts]').textContent.includes('2')) problems.push(`${label}: counts`)
      for (const field of ['[data-due]', '[data-reach]', '[data-screening-result]']) if (!document.querySelector(`[data-waiting] ${field}`)?.textContent.trim()) problems.push(`${label}: ${field} missing`)
      if (!document.querySelector('[data-due]').textContent.includes(es ? 'Vence en 2 días' : 'Due in 2 days')) problems.push(`${label}: due language`)
      if (document.querySelector('[data-decisions-panel] b')) problems.push(`${label}: user text was not escaped`)
      tap('[data-action="decisions-ask"]'); await frame()
      const answer = document.querySelector('[data-assist-answer]')?.textContent ?? ''
      if (!answer.includes(es ? 'en espera' : 'waiting')) problems.push(`${label}: assistant answer ${answer}`)
      if (!document.querySelector('[data-risks]')) problems.push(`${label}: risk missing`)
      if (store.getState().proposals.some(p => p.status !== 'pending')) problems.push(`${label}: the assistant decided something`)
      inspect(label + '/list')
      tap('[data-waiting] [data-action="decisions-draft-reason"]'); await frame()
      const box = document.getElementById('reason')
      if (!box) problems.push(`${label}: reason box not opened`)
      else if (!box.value.trim()) problems.push(`${label}: drafted reason not in the box`)
      if (store.getState().proposals.some(p => p.status !== 'pending')) problems.push(`${label}: drafting decided something`)
      inspect(label + '/drafted')
      store.decide(store.getState().announcements[0].proposalId, 'reject', 'Name the date first'); await frame()
      if (document.querySelectorAll('[data-waiting]').length !== 1) problems.push(`${label}: decided request still waiting`)
      inspect(label + '/decided')
      screens += 4
      store.reset?.()
    }
    result({ problems: problems.slice(0, 20), screens, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('student-affairs Decisions: kinds, due time, reach, screening, assistant and drafted reason in real Chrome', { skip: !chrome, timeout: 300000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'decisions-review-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/decisions-review-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/decisions-review-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'decisions-review-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/decisions-review-probe` })
    const found = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(found.error, undefined, found.error)
    assert.deepEqual(found.problems, [], String(width))
    assert.equal(found.width, width)
    screens += found.screens
  }
  assert.equal(screens, 96)
})
