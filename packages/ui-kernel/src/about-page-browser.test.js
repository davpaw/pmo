import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.35: About this page returns the route explanation, in real Chrome with the real tokens and kernel stylesheet. Only synthetic fixture data is rendered.
const page = () => {
  const params = new URL(location.href).searchParams
  const seed = JSON.parse(params.get('seed') || 'null')
  if (seed && sessionStorage.getItem('seeded') !== params.get('n')) { localStorage.clear(); localStorage.setItem('highered-preferences-v1', JSON.stringify({ version: 1, ...seed })); sessionStorage.setItem('seeded', params.get('n')) }
  const run = async () => {
    const { bootstrap } = await import('/src/bootstrap.js')
    const { defineModule, html, roleOf, routeLabel } = await import('/src/index.js')
    const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
    const mod = defineModule({
      id: 'about-student', headerLayout: 'rail', role: roleOf('student', 'home'), grants: ['plan.read'],
      routes: [
        { id: 'home', label: 'Home', icon: 'H' },
        { id: 'plan', label: label('r.plan', 'Plan', 'Plan'), icon: 'P', explain: label('x.plan', 'Your plan lists every course you still need for your degree, in the order that fits best. Ask me why a course is there, or what would change if you moved it. I only explain and suggest; you decide.', 'Tu plan enumera cada curso que aún necesitas para tu título, en el orden que mejor encaja. Pregúntame por qué hay un curso o qué cambiaría si lo movieras. Solo explico y sugiero; tú decides.') },
      ],
      views: { home: () => html`<h1>Home</h1><p>Fixture home</p>`, plan: () => html`<h1>Plan</h1><p>Fixture plan</p>` },
      asks: [{ id: 'plan', title: label('a.plan', 'Show my plan', 'Mostrar mi plan'), example: label('a.plan.x', 'Open my degree plan', 'Abrir mi plan de estudios'), grant: 'plan.read', route: 'plan' }],
    })
    window.__store = bootstrap({ modules: [mod], root: document.querySelector('#app') })
    document.title = 'ready'
  }
  run().catch(error => { document.title = 'error: ' + error.message })
}

test('About this page returns the route explanation, in en-US and es-US, ltr and rtl, at 200% text and down to 320px, in real Chrome', { skip: !chrome, timeout: 300000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'kernel-about-'))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'about-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/about-probe') return next()
    const source = '<!doctype html><html lang="en-US"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module">(' + page.toString() + ')()</script></body></html>'
    res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/about-probe', source))
  }) } }] })
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); try { rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }) } catch {} })
  await server.listen(); const port = server.httpServer.address().port
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 300; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const debugPort = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  socket = new WebSocket(pages.find(item => item.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0
  const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data); const handlers = pending.get(data.id); if (handlers) { pending.delete(data.id); data.error ? handlers.reject(Error(data.error.message)) : handlers.resolve(data.result) } })
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => { const out = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (out.exceptionDetails) throw Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text); return out.result.value }
  const frame = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  const key = async (name, code) => { for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: name, code: code || name, windowsVirtualKeyCode: name === 'Enter' ? 13 : name === 'Tab' ? 9 : 32, ...(type === 'keyDown' && name === 'Enter' ? { text: '\r' } : {}) }) }
  let opened = 0
  const open = async (width, { language = 'en-US', dir = 'ltr', size = 1, mobile = false } = {}) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    const prefs = { language, locale: language, dir, textSize: size }
    await call('Page.navigate', { url: 'about:blank' })
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/about-probe?n=${++opened}&mobile=${mobile ? 1 : 0}&seed=${encodeURIComponent(JSON.stringify(prefs))}` })
    await until(async () => (await evaluate('document.title')) === 'ready')
    await evaluate('new Promise(resolve => setTimeout(resolve, 100))')
    await frame()
  }
  const overflow = () => evaluate('document.documentElement.scrollWidth - innerWidth')

  const shot = async (name) => { if (!process.env.ABOUT_SHOTS) return; const out = await call('Page.captureScreenshot', { format: 'png' }); (await import('node:fs')).writeFileSync(join(process.env.ABOUT_SHOTS, name + '.png'), Buffer.from(out.data, 'base64')) }
  const answerText = () => evaluate(`document.querySelector('#ask-answer').textContent.replace(/\\s+/g, ' ')`)

  for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl']]) for (const size of [1, 2]) for (const width of [1024, 390, 320]) {
    const where = `${language} ${dir} ${size * 100}% ${width}px`
    await open(width, { language, dir, size })
    // A route with an explanation: About this page returns it (and not the generic line), keeps the pills and the decide line.
    await evaluate(`window.__store.navigate('plan')`); await frame()
    await evaluate(`window.__store.ask(${JSON.stringify(language === 'en-US' ? 'About this page' : 'Acerca de esta página')})`); await frame()
    const text = await answerText()
    assert.match(text, language === 'en-US' ? /Your plan lists every course you still need/ : /Tu plan enumera cada curso/, `${where}: the explanation is returned`)
    assert.match(text, language === 'en-US' ? /I only explain and suggest\. You decide/ : /Solo explico y sugiero\. Tú decides/, `${where}: the answer says the person decides`)
    assert.doesNotMatch(text, /You are on Plan|Estás en Plan/, `${where}: not the generic line`)
    assert.equal(await evaluate(`document.querySelectorAll('#ask-answer .ask-pills [data-ask-id]').length`), 1, `${where}: the permitted pill is offered`)
    assert.ok(await overflow() <= 0, `${where}: no horizontal overflow (${await overflow()})`)
    assert.ok(await evaluate(`[...document.querySelectorAll('#ask-answer button')].every(el => el.getBoundingClientRect().height >= 43.5 && el.getBoundingClientRect().right <= document.documentElement.clientWidth + 1 && el.getBoundingClientRect().left >= -1)`), `${where}: buttons are 44px and inside the page`)
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#ask-answer')).direction`), dir, `${where}: direction`)
    await shot(`explained-${language}-${size * 100}-${width}`)
    // A route with none keeps the generic line.
    await evaluate(`window.__store.navigate('home')`); await frame()
    await evaluate(`window.__store.ask(${JSON.stringify(language === 'en-US' ? 'About this page' : 'Acerca de esta página')})`); await frame()
    assert.match(await answerText(), language === 'en-US' ? /You are on Home\./ : /Estás en Home\./, `${where}: the generic line`)
    assert.ok(await overflow() <= 0, `${where}: no horizontal overflow on the generic line (${await overflow()})`)
  }
})
