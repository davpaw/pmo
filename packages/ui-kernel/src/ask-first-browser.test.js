import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.20: the ask-first home in real Chrome with the real tokens, shared patterns and kernel stylesheet, driven through the real
// bootstrap. The student module declares asks behind grants it holds and one it does not. Only synthetic fixture data is rendered.
const page = () => {
  const params = new URL(location.href).searchParams
  const seed = JSON.parse(params.get('seed') || 'null')
  if (seed && sessionStorage.getItem('seeded') !== params.get('n')) { localStorage.clear(); localStorage.setItem('highered-preferences-v1', JSON.stringify({ version: 1, ...seed })); sessionStorage.setItem('seeded', params.get('n')) }
  const run = async () => {
    const { bootstrap } = await import('/src/bootstrap.js')
    const { defineModule, html, roleOf, routeLabel, routeAssistant } = await import('/src/index.js')
    const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
    const mod = defineModule({
      id: 'ask-student', headerLayout: 'rail', role: roleOf('student', 'home'), grants: ['plan.read', 'plan.propose'],
      assistant: routeAssistant({ placeholder: 'Ask', hint: 'Try a screen', intents: [{ id: 'plan', match: /degree plan|plan de estudios/, route: 'plan' }] }),
      routes: [{ id: 'home', label: 'Home', icon: 'H' }, { id: 'plan', label: 'Plan', icon: 'P' }],
      views: { home: () => html`<h1>Home</h1><p>Fixture home</p><button type="button" class="ds-button">Fixture action</button>`, plan: () => html`<h1>Plan</h1>` },
      ...(params.get('mobile') === '1' ? { mobile: { cards: [{ id: 'plan', route: 'plan', title: 'Plan', summary: 'Fixture summary', questions: ['What is my plan?'] }] } } : {}),
      asks: [
        { id: 'plan', title: label('a.plan', 'Show my degree plan', 'Mostrar mi plan de estudios'), example: label('a.plan.x', 'Open my degree plan', 'Abrir mi plan de estudios'), grant: 'plan.read', route: 'plan' },
        { id: 'swap', kind: 'change', title: label('a.swap', 'Swap a lab section', 'Cambiar una sección de laboratorio'), example: 'Swap a lab', grant: 'plan.propose' },
        { id: 'override', kind: 'change', title: 'Request an override', example: 'Request an override', grant: 'plan.override' },
      ],
    })
    window.__store = bootstrap({ modules: [mod], root: document.querySelector('#app') })
    document.title = 'ready'
  }
  run().catch(error => { document.title = 'error: ' + error.message })
}

test('the ask box is first and largest, What can I do? answers with the role pills, and a pill runs the governed ask, in real Chrome', { skip: !chrome, timeout: 300000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'kernel-ask-'))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'ask-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/ask-probe') return next()
    const source = '<!doctype html><html lang="en-US"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module">(' + page.toString() + ')()</script></body></html>'
    res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/ask-probe', source))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/ask-probe?n=${++opened}&mobile=${mobile ? 1 : 0}&seed=${encodeURIComponent(JSON.stringify(prefs))}` })
    await until(async () => (await evaluate('document.title')) === 'ready')
    await evaluate('new Promise(resolve => setTimeout(resolve, 100))')
    await frame()
  }
  const overflow = () => evaluate('document.documentElement.scrollWidth - innerWidth')
  const visible = `(el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'`
  // The controls of the main column in document order, with their areas; the ask box is the first and the largest.
  const mainControls = () => evaluate(`(() => { const visible = ${visible}; return [...document.querySelector('#main').querySelectorAll('a[href], button, input, select, textarea, summary')].filter(el => visible(el) && !el.classList.contains('cid-badge')).map(el => { const r = el.getBoundingClientRect(); return { id: el.id, action: el.dataset.action || '', tag: el.tagName, area: Math.round(r.width * r.height), width: Math.round(r.width), height: Math.round(r.height), font: parseFloat(getComputedStyle(el).fontSize), ask: Boolean(el.closest('.ds-ask')) } }) })()`)
  const pills = () => evaluate(`[...document.querySelectorAll('.ask-pills [data-ask-id]')].map(el => el.dataset.askId)`)

  for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl']]) for (const size of [1, 2]) {
    const where = (width) => `${language} ${dir} ${size * 100}% ${width}px`

    // Wide: the ask box opens the main column, is the largest control, and the rail holds none.
    for (const width of [1440, 1024, 768]) {
      await open(width, { language, dir, size })
      const controls = await mainControls()
      assert.equal(controls[0].id, 'ask-first-input', `${where(width)}: the ask field is the first control in the main column`)
      const ask = controls.filter(control => control.ask)
      assert.ok(ask.length === 2, `${where(width)}: the field and its button`)
      const others = controls.filter(control => !control.ask)
      // Largest: bigger type than every other control in the column, and the column's full width (a button a view stretches across the column, or a pill that wraps at 200% text, is not larger).
      assert.ok(controls[0].font > Math.max(...others.map(control => control.font)) && ask[1].font > Math.max(...others.map(control => control.font)), `${where(width)}: the ask field and button have the largest type (${JSON.stringify(controls)})`)
      assert.ok(controls[0].width >= 0.5 * (await evaluate(`document.querySelector('#main').getBoundingClientRect().width`)) - 80, `${where(width)}: the ask field spans the column`)
      assert.ok(controls[0].height >= 56 && ask[1].height >= 56, `${where(width)}: the ask field and button are tall (${controls[0].height}, ${ask[1].height})`)
      assert.equal(await evaluate(`!document.querySelector('.ds-rail .ds-ask') && document.querySelectorAll('[data-form="ask"]').length === 2`), true, `${where(width)}: no ask box in the rail`)
      assert.equal(await evaluate(`document.querySelector('label[for="ask-first-input"]').textContent.length > 0 && getComputedStyle(document.querySelector('#ask-first-input')).display !== 'none'`), true, `${where(width)}: the field has a label`)
      assert.ok(await overflow() <= 0, `${where(width)}: no horizontal overflow (${await overflow()})`)

      // The lead pills: 44px targets, What can I do? first.
      const lead = await evaluate(`[...document.querySelectorAll('.ask-first__lead .ds-button')].map(el => { const r = el.getBoundingClientRect(); return [el.textContent.trim(), Math.round(r.height), el.getBoundingClientRect().right <= document.documentElement.clientWidth + 1 && r.left >= -1] })`)
      assert.deepEqual(lead.map(item => item[0]), language === 'en-US' ? ['What can I do?', 'About this page'] : ['¿Qué puedo hacer?', 'Acerca de esta página'], `${where(width)}: lead pills`)
      assert.ok(lead.every(item => item[1] >= 44 && item[2]), `${where(width)}: lead pills are 44px and inside the page ${JSON.stringify(lead)}`)

      // Keyboard: Tab from the field reaches Ask, then What can I do?; Enter on it answers with the pills and moves focus to the answer.
      await evaluate(`document.querySelector('#ask-first-input').focus()`)
      await key('Tab'); await key('Tab')
      assert.equal(await evaluate(`document.activeElement.textContent.trim()`), lead[0][0], `${where(width)}: Tab reaches What can I do? after the field and Ask`)
      await key('Enter'); await frame()
      assert.equal(await evaluate('document.activeElement.id'), 'ask-answer', `${where(width)}: the answer takes focus`)
      assert.deepEqual(await pills(), ['plan', 'swap'], `${where(width)}: the pills are the asks the role may use; the override it lacks the grant for is not drawn`)
      assert.equal(await evaluate(`document.querySelector('#main').textContent.includes('Request an override')`), false, `${where(width)}: no pill for an ask without the grant`)
      assert.ok(await evaluate(`[...document.querySelectorAll('.ask-pills .ds-button')].every(el => el.getBoundingClientRect().height >= 43.5 && el.getBoundingClientRect().right <= document.documentElement.clientWidth + 1)`), `${where(width)}: option pills are 44px and inside the page`)
      assert.ok(await overflow() <= 0, `${where(width)}: no overflow with the pills (${await overflow()})`)
      assert.equal(await evaluate(`document.querySelector('.ask-pills [data-kind="change"] .sr-only').textContent`), language === 'en-US' ? '(May propose a change that you confirm)' : '(Puede proponer un cambio que tú confirmas)', `${where(width)}: a change pill says so to assistive technology`)

      // A pill runs the governed ask and shows the assistant's answer; nothing is opened or changed by itself.
      await evaluate(`document.querySelector('.ask-pills [data-ask-id="plan"]').click()`); await frame()
      assert.equal(await evaluate(`window.__store.getState().answer.askId`), 'plan', `${where(width)}: the pill ran its ask`)
      assert.equal(await evaluate(`window.__store.getState().route`), 'home', `${where(width)}: choosing a pill does not navigate`)
      assert.match(await evaluate(`document.querySelector('#ask-answer').textContent`), language === 'en-US' ? /Open Plan/ : /Plan/, `${where(width)}: the answer is shown`)
      assert.equal(await evaluate(`document.activeElement.id`), 'ask-answer', `${where(width)}: the answer takes focus`)
      assert.ok(await overflow() <= 0, `${where(width)}: no overflow with the answer (${await overflow()})`)

      // Typing the same words gives the same pills.
      await evaluate(`window.__store.dismissAnswer()`); await frame()
      await evaluate(`(() => { const f = document.querySelector('#ask-first-input'); f.focus(); f.value = ${JSON.stringify(language === 'en-US' ? 'what can I do' : '¿qué puedo hacer?')} })()`)
      await key('Enter'); await frame()
      assert.deepEqual(await pills(), ['plan', 'swap'], `${where(width)}: typing What can I do? gives the same pills`)
      assert.equal(await evaluate(`document.activeElement.id`), 'ask-first-input', `${where(width)}: typing keeps focus in the field`)
      assert.equal(await evaluate(`document.querySelector('#ask-first-input').value`), '', `${where(width)}: the field is cleared after asking`)
    }

    // Phone, no mobile cards: the compact header carries the ask field (unchanged); the main column keeps the lead pills and the answer.
    for (const width of [767, 390, 320]) {
      await open(width, { language, dir, size })
      assert.equal(await evaluate(`(${visible})(document.querySelector('#intent-input')) && !(${visible})(document.querySelector('#ask-first-input'))`), true, `${where(width)}: the header field is the one ask field`)
      assert.equal(await evaluate(`[...document.querySelectorAll('.ask-first__lead .ds-button')].every(${visible})`), true, `${where(width)}: lead pills visible`)
      await evaluate(`document.querySelector('.ask-first__lead .ds-button').click()`); await frame()
      assert.deepEqual(await pills(), ['plan', 'swap'], `${where(width)}: the pills answer on a phone`)
      assert.ok(await overflow() <= 0, `${where(width)}: no horizontal overflow (${await overflow()})`)
      assert.ok(await evaluate(`[...document.querySelectorAll('.ask-pills .ds-button')].every(el => el.getBoundingClientRect().height >= 43.5)`), `${where(width)}: option pills are 44px`)
    }

    // Phone with the mobile shell: the AI section is first, What can I do? is its first suggestion, and it answers there.
    for (const width of [390, 320]) {
      await open(width, { language, dir, size, mobile: true })
      const first = await evaluate(`(() => { const el = document.querySelector('.ds-mobile #mobile-ask-input'); const all = [...document.querySelector('.ds-mobile').querySelectorAll('a[href], button, input, select, summary')].filter(${visible}); return { found: Boolean(el), firstIsAsk: all.find(node => node.id !== 'mobile-menu-toggle' && !node.closest('header'))?.id === 'mobile-ask-input', suggestion: document.querySelector('.ds-ask__suggestions .ds-button')?.textContent.trim() } })()`)
      assert.deepEqual([first.found, first.firstIsAsk, first.suggestion], [true, true, language === 'en-US' ? 'What can I do?' : '¿Qué puedo hacer?'], `${where(width)}: the mobile AI section opens with the ask box and What can I do?`)
      await evaluate(`document.querySelector('.ds-ask__suggestions .ds-button').click()`); await frame()
      assert.deepEqual(await pills(), ['plan', 'swap'], `${where(width)}: the mobile shell answers with the pills`)
      assert.ok(await overflow() <= 0, `${where(width)}: no horizontal overflow (${await overflow()})`)
    }
  }
})
