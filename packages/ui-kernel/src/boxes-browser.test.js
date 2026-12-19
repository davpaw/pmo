import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.21: the answer and change boxes under the ask; the ask-first home in real Chrome with the real tokens, shared patterns and kernel stylesheet, driven through the real
// bootstrap. The student module declares asks behind grants it holds and one it does not. Only synthetic fixture data is rendered.
const page = () => {
  const params = new URL(location.href).searchParams
  const seed = JSON.parse(params.get('seed') || 'null')
  if (seed && sessionStorage.getItem('seeded') !== params.get('n')) { localStorage.clear(); localStorage.setItem('highered-preferences-v1', JSON.stringify({ version: 1, ...seed })); sessionStorage.setItem('seeded', params.get('n')) }
  const run = async () => {
    const { bootstrap } = await import('/src/bootstrap.js')
    const { defineModule, html, roleOf, routeLabel, routeAssistant } = await import('/src/index.js')
    const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
    const hold = params.get('hold') === '1'
    const language = JSON.parse(params.get('seed') || '{}').language || 'en-US'
    const mod = defineModule({
      id: 'box-student', headerLayout: 'rail', role: roleOf('student', 'home'), grants: ['plan.read', 'plan.propose'],
      assistant: routeAssistant({ placeholder: 'Ask', hint: 'Try a screen', intents: [{ id: 'hold', match: /hold/, route: 'plan' }, { id: 'swap', match: /swap/, route: 'plan' }] }),
      routes: [{ id: 'home', label: 'Home', icon: 'H' }, { id: 'plan', label: 'Plan', icon: 'P' }],
      views: { home: () => html`<h1>Home</h1><p>Fixture home</p>`, plan: () => html`<h1>Plan</h1>` },
      asks: [
        { id: 'hold', title: label('b.hold', 'A hold blocks registration, so you cannot add classes until the balance is paid', 'Una retención bloquea la inscripción y no puede agregar clases hasta pagar el saldo'), example: label('b.hold.x', 'Why do I have a hold?', '¿Por qué tengo una retención?'), grant: 'plan.read', box: { relevant: () => hold, values: () => [{ label: language === 'es-US' ? 'retención de tesorería' : 'bursar hold', value: '$120.00' }] } },
        { id: 'swap', kind: 'change', title: label('b.swap', 'Swap my chemistry lab', 'Cambiar mi laboratorio de química'), example: label('b.swap.x', 'Swap my chemistry lab', 'Cambiar mi laboratorio de química'), grant: 'plan.propose', box: { values: () => [{ label: 'other labs open', value: '2' }] } },
        { id: 'override', kind: 'change', title: 'Request an override', example: 'Request an override', grant: 'plan.override', box: true },
      ],
    })
    window.__store = bootstrap({ modules: [mod], root: document.querySelector('#app') })
    document.title = 'ready'
  }
  run().catch(error => { document.title = 'error: ' + error.message })
}

test('answer and change boxes appear only when relevant, a change box needs the confirm, and everything fits, in real Chrome', { skip: !chrome, timeout: 300000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'kernel-box-'))
  const shots = process.env.BOX_SHOTS
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'box-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/box-probe') return next()
    const source = '<!doctype html><html lang="en-US"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module">(' + page.toString() + ')()</script></body></html>'
    res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/box-probe', source))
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
  let opened = 0
  const open = async (width, { language = 'en-US', dir = 'ltr', size = 1, hold = true } = {}) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    const prefs = { language, locale: language, dir, textSize: size }
    await call('Page.navigate', { url: 'about:blank' })
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/box-probe?n=${++opened}&hold=${hold ? 1 : 0}&seed=${encodeURIComponent(JSON.stringify(prefs))}` })
    await until(async () => (await evaluate('document.title')) === 'ready')
    await evaluate('new Promise(resolve => setTimeout(resolve, 100))')
    await frame()
  }
  const overflow = () => evaluate('document.documentElement.scrollWidth - innerWidth')
  const boxIds = () => evaluate(`[...document.querySelectorAll('.ds-box')].map(el => el.dataset.box)`)
  const shot = async name => { if (!shots) return; const { data } = await call('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(shots, name + '.png'), Buffer.from(data, 'base64')) }

  for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl']]) for (const size of [1, 2]) for (const width of [1440, 1024, 768, 390, 320]) {
    const where = `${language} ${dir} ${size * 100}% ${width}px`
    // Nothing relevant to say: the hold box is not drawn; the change box with no rule is; the one without the grant never is.
    await open(width, { language, dir, size, hold: false })
    assert.deepEqual(await boxIds(), ['swap'], `${where}: only the relevant box is drawn`)
    await open(width, { language, dir, size, hold: true })
    assert.deepEqual(await boxIds(), ['hold', 'swap'], `${where}: both relevant boxes are drawn, never the one without the grant`)
    assert.ok(await overflow() <= 0, `${where}: no horizontal overflow (${await overflow()})`)
    const geometry = await evaluate(`[...document.querySelectorAll('.ds-box')].map(box => { const b = box.getBoundingClientRect(); const limit = document.documentElement.clientWidth; return { inside: b.left >= -1 && b.right <= limit + 1, controls: [...box.querySelectorAll('button')].filter(el => el.getClientRects().length).map(el => { const r = el.getBoundingClientRect(); return [Math.round(r.height), r.left >= b.left - 1 && r.right <= b.right + 1] }) } })`)
    for (const item of geometry) { assert.ok(item.inside, `${where}: the box is inside the page`); assert.ok(item.controls.every(control => control[0] >= 43.5 && control[1]), `${where}: every control is 44px and inside its box ${JSON.stringify(item.controls)}`) }
    assert.equal(await evaluate(`document.querySelector('.ds-box--change .ds-box__approval').textContent`), language === 'en-US' ? 'Needs approval' : 'Requiere aprobación', `${where}: a change box says it needs approval`)
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.ds-box__title')).direction`), dir, `${where}: direction`)

    // An answer box only reads information: no Run it, Explain or This should be different (8.2.63).
    assert.equal(await evaluate(`document.querySelectorAll('[data-box="hold"] [data-action="box-run"], [data-box="hold"] [data-action="box-explain"], [data-box="hold"] [data-action="box-different"]').length`), 0, `${where}: an answer box has no action buttons`)
    // Explain on a change box opens in place and changes nothing.
    await evaluate(`document.querySelector('[data-box="swap"] [data-action="box-explain"]').click()`); await frame()
    assert.equal(await evaluate(`!document.querySelector('#box-swap-explain').hidden && document.querySelector('[data-box="swap"] [data-action="box-explain"]').getAttribute('aria-expanded') === 'true'`), true, `${where}: Explain shows its text`)
    assert.ok(await overflow() <= 0, `${where}: no overflow with Explain open`)
    if (size === 1 && width === 1024) await shot(`${language}-${dir}-1024-explain`)

    // Run it on a change box does not ask; the confirm button does. Nothing is recorded before that.
    const ledger = await evaluate(`JSON.stringify(window.__store.getState().ledger)`)
    await evaluate(`document.querySelector('[data-box="swap"] [data-action="box-run"]').click()`); await frame()
    assert.equal(await evaluate(`window.__store.getState().answer ?? null`), null, `${where}: Run it on a change box asked nothing`)
    assert.equal(await evaluate(`!document.querySelector('#box-swap-confirm').hidden && document.activeElement.closest('#box-swap-confirm') !== null`), true, `${where}: the confirm panel opens and takes focus`)
    assert.ok(await overflow() <= 0, `${where}: no overflow with the confirm panel`)
    if (size === 1 && (width === 1440 || width === 320)) await shot(`${language}-${dir}-${width}-confirm`)
    await evaluate(`document.querySelector('[data-box="swap"] [data-action="box-cancel"]').click()`); await frame()
    assert.equal(await evaluate(`document.querySelector('#box-swap-confirm').hidden && document.activeElement.dataset.action === 'box-run'`), true, `${where}: Cancel closes the panel and returns focus`)
    await evaluate(`document.querySelector('[data-box="swap"] [data-action="box-run"]').click()`); await frame()
    await evaluate(`document.querySelector('#box-swap-confirm [data-action="ask-preset"]').click()`); await frame()
    assert.equal(await evaluate(`window.__store.getState().answer.askId`), 'swap', `${where}: the confirm button asks the governed ask`)
    assert.equal(await evaluate(`JSON.stringify(window.__store.getState().ledger)`), ledger, `${where}: asking for a proposal changed no record`)
    assert.equal(await evaluate(`document.activeElement.id`), 'ask-answer', `${where}: the answer takes focus`)

    // An answer box pill asks directly; This should be different (on a change box) says what to do when no feedback launcher is installed.
    await evaluate(`window.__store.dismissAnswer()`); await frame()
    await evaluate(`document.querySelector('[data-box="hold"] .ds-box__pills [data-ask-id="hold"]').click()`); await frame()
    assert.equal(await evaluate(`window.__store.getState().answer.askId`), 'hold', `${where}: the example pill runs its ask`)
    await evaluate(`document.querySelector('[data-box="swap"] [data-action="box-different"]').click()`); await frame()
    assert.match(await evaluate(`document.querySelector('[data-box-status="swap"]').textContent`), language === 'en-US' ? /Feedback is not set up/ : /no están configurados/, `${where}: This should be different without a launcher`)
    if (size === 1 && (width === 1440 || width === 390)) await shot(`${language}-${dir}-${width}-boxes`)
    if (size === 2 && width === 320) await shot(`${language}-${dir}-320-200`)
  }

  // The feedback launcher, when the host installed it, is opened by This should be different.
  await open(1024, { hold: true })
  await evaluate(`(() => { const host = document.createElement('div'); host.id = 'highered-feedback-launcher'; const shadow = host.attachShadow({ mode: 'open' }); const b = document.createElement('button'); b.addEventListener('click', () => { window.__feedbackOpened = true }); shadow.append(b); document.body.append(host) })()`)
  await evaluate(`document.querySelector('[data-box="swap"] [data-action="box-different"]').click()`)
  assert.equal(await evaluate('window.__feedbackOpened === true'), true, 'This should be different opens the feedback launcher')
})
