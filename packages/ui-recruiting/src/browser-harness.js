import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

/**
 * Shared harness for the real-Chrome screen tests: a Vite dev server for this package, a headless Chrome over the DevTools
 * protocol, and one probe page that runs the function given. The probe runs in the page, so it must not use variables from
 * this file; it writes its answer with `result(...)` into #result. `fixture(vite)` may add a middleware (a fake platform).
 */
export const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((path) => { try { accessSync(path); return true } catch { return false } })

/** The page-side checks every screen test uses: overflow, one h1, named controls. Put into the probe source as text. */
export const PAGE_CHECKS = `
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  const want = Number(new URL(location.href).searchParams.get('w'))
  const over = el => el.getBoundingClientRect().right > want + 1
  const fits = label => { const out = [...document.querySelectorAll('#app *')].filter(el => over(el) && ![...el.children].some(over) && !el.closest('.table-wrap')).slice(0, 5).map(el => el.tagName + '.' + el.className + ' ' + Math.round(el.getBoundingClientRect().right) + ' "' + (el.textContent || '').trim().slice(0, 40) + '"'); check(out.length === 0 && document.documentElement.scrollWidth <= want + 1, label + ': horizontal overflow at ' + want + 'px (' + document.documentElement.scrollWidth + '): ' + out.join(' | ')) }
  const oneHeading = label => check(document.querySelectorAll('#app h1').length === 1, label + ': expected one h1, found ' + document.querySelectorAll('#app h1').length)
  const named = (label, scope = '#app') => { for (const control of document.querySelectorAll(scope + ' button, ' + scope + ' select, ' + scope + ' input:not([type=hidden]), ' + scope + ' textarea')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), label + ': a control has no name: ' + control.outerHTML.slice(0, 80)) }
`

export const runInChrome = async (t, { path, probe, widths = [320, 1024], fixture, query = '' }) => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'acceptance-fixture', configureServer(vite) {
    if (fixture) fixture(vite)
    vite.middlewares.use(async (req, res, next) => {
      if (new URL(req.url, 'http://localhost').pathname !== path) return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(await vite.transformIndexHtml(path, `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(${probe.toString()})()</script></html>`))
    })
  } }] })
  const profile = mkdtempSync(join(tmpdir(), 'recruiting-browser-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise((resolve) => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async (fn) => { for (let n = 0; n < 600; n++) { const value = await fn(); if (value) return value; await new Promise((resolve) => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', (event) => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise((resolve) => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async (expression) => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  const results = []
  for (const width of widths) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}${path}?w=${width}${query ? `&${query}` : ''}` })
    results.push({ width, ...JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null })) })
  }
  return results
}
