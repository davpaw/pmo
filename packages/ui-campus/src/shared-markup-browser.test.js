import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.57: campus buttons and status pills are the shared button() and statusPill() on every route of the module, in real Chrome.
// 10px button radius, 44px targets, no horizontal overflow at 320px, in en-US and es-US, ltr and rtl, at 200% text. Synthetic prototype data only.
const probe = async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { housingCoordinatorModule, diningManagerModule, parkingManagerModule, safetyResponderModule, eventsModeratorModule, studentAffairsModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const modules = [housingCoordinatorModule, diningManagerModule, parkingManagerModule, safetyResponderModule, eventsModeratorModule, studentAffairsModule]
    const store = createHost({ modules, preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const problems = []; let buttons = 0, pills = 0, screens = 0
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'rtl', 2]]) {
      store.setPreferences({ language, locale: language, dir, textSize }); await frame()
      for (const module of modules) {
        store.setRole(module.role.id); await frame()
        for (const route of module.routes) {
          store.navigate(route.id); await frame(); await frame(); screens++
          const label = `${language}/${dir}/${module.role.id}/${route.id}`
          if (document.documentElement.scrollWidth > innerWidth + 1) problems.push(`${label}: horizontal overflow (${document.documentElement.scrollWidth} > ${innerWidth})`)
          for (const el of document.querySelectorAll('#app button, #app [class*="btn"], #app [class*="chip"]')) {
            const where = `${label}: ${el.tagName.toLowerCase()}.${el.className}`
            if (/(^|\s)btn(\s|$|-)/.test(el.className)) problems.push(`${where} is a hand-written btn`)
            if (el.classList.contains('chip') && !el.classList.contains('ds-pill')) problems.push(`${where} is a hand-written chip`)
            if (el.classList.contains('ds-button')) {
              buttons++
              if (el.offsetParent === null) continue
              const rect = el.getBoundingClientRect(), radius = getComputedStyle(el).borderTopLeftRadius
              const suggestion = el.closest('.ask-pills, .ask-first__lead, .ds-ask__suggestions, .ds-box__pills, .ds-wizard__ask'); if (radius !== (suggestion ? '999px' : '10px')) problems.push(`${where}: radius ${radius}`)
              if (rect.height < 43.5) problems.push(`${where}: height ${rect.height}`)
            }
            if (el.classList.contains('ds-pill')) { pills++; if (!el.textContent.trim()) problems.push(`${where}: a pill without words`) }
          }
        }
      }
    }
    result({ problems: problems.slice(0, 20), buttons, pills, screens, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('campus buttons and pills are the shared shapes in real Chrome at 320px', { skip: !chrome, timeout: 180000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'shared-markup-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/shared-markup-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/shared-markup-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'campus-shared-markup-'))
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
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  await call('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/shared-markup-probe` })
  const found = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(found.error, undefined, found.error)
  assert.deepEqual(found.problems, [])
  assert.equal(found.width, 320)
  assert.ok(found.screens > 0 && found.buttons > 0, `the probe saw ${found.screens} screens and ${found.buttons} shared buttons`)
})
