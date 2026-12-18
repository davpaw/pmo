import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((path) => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.8: the real mountHost with the real tokens, shared patterns and kernel stylesheet, in real Chrome. Synthetic content only.
const probe = async () => {
  const query = new URL(location.href).searchParams
  const language = query.get('language'), dir = query.get('dir'), textSize = Number(query.get('size')), optIn = query.get('optin') !== '0'
  document.documentElement.dir = dir
  const { bootstrap } = await import('/src/bootstrap.js')
  const { defineModule, html, routeAssistant, routeLabel } = await import('/src/index.js')
  const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
  const cards = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((id) => ({ id, route: 'money', title: label(`t.${id}`, `Next class ${id}`, `Próxima clase ${id}`), summary: label(`s.${id}`, `Supercalifragilistic summary ${id} that is long enough to wrap`, `Resumen larguísimo ${id} que debe ajustarse a la línea`), questions: [label(`q.${id}`, `When is ${id}?`, `¿Cuándo es ${id}?`)] }))
  const module = defineModule({ id: 'probe', role: { id: 'probe', label: 'Fixture student', person: 'Synthetic person', title: 'Fixture', landing: 'home' },
    routes: [{ id: 'home', label: label('r.home', 'Home', 'Inicio'), icon: 'H' }, { id: 'money', label: 'Money', icon: 'M' }],
    ...(optIn ? { mobile: { cards } } : {}),
    assistant: routeAssistant({ placeholder: 'Ask', hint: 'Try Money.', intents: [{ id: 'money', match: /when|cuándo|money/, route: 'money' }] }),
    views: { home: () => html`<h1>Plain home</h1><p>The module's own home.</p>`, money: () => html`<h1>Money screen</h1>` } })
  const store = bootstrap({ modules: [module], root: document.querySelector('#app') })
  localStorage.clear()
  store.setPreferences({ language, locale: language, dir, textSize })
  window.probeReady = true
}

test('the mobile shell at 320, 390 and 767px, en/es, ltr/rtl and 200% text, in a real browser', { skip: !chrome, timeout: 240000 }, async (t) => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'kernel-mobile-shell-'))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'mobile-shell-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/mobile-probe') return next()
    const source = `<!doctype html><html lang="en-US"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module">(${probe.toString()})()</script></body></html>`
    res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/mobile-probe', source))
  }) } }] })
  let child, socket
  t.after(async () => {
    socket?.close()
    if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise((resolve) => child.once('exit', resolve)); child.kill(); await stopped }
    await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  })
  await server.listen(); const port = server.httpServer.address().port
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async (fn) => { for (let n = 0; n < 400; n++) { const value = await fn(); if (value) return value; await new Promise((resolve) => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const debugPort = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  socket = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', (event) => { const data = JSON.parse(event.data); const handlers = pending.get(data.id); if (handlers) { pending.delete(data.id); data.error ? handlers.reject(Error(data.error.message)) : handlers.resolve(data.result) } })
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async (expression) => { const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text); return result.value }
  const frame = () => evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  const key = async (name, code) => { for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: name, code: code || name, windowsVirtualKeyCode: name === 'Enter' ? 13 : name === 'Escape' ? 27 : 32, ...(type === 'keyDown' && name === 'Enter' ? { text: '\r' } : {}) }) }
  const open = async (width, language, dir, size, optin = true) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/mobile-probe?language=${language}&dir=${dir}&size=${size}&optin=${optin ? 1 : 0}` })
    await until(async () => (await evaluate('window.probeReady === true')).valueOf())
    await frame()
  }
  const inspect = `(() => {
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
    const root = document.querySelector('#app')
    const controls = [...root.querySelectorAll('button, input:not([type=hidden]), select')].filter(visible)
    const small = controls.filter((el) => !el.matches('[role=switch], [type=checkbox]') && el.getBoundingClientRect().height < 43.5).map((el) => el.outerHTML.slice(0, 80))
    const named = controls.filter((el) => !(el.labels?.length || el.textContent.trim() || el.getAttribute('aria-label'))).map((el) => el.outerHTML.slice(0, 80))
    const cards = [...root.querySelectorAll('.ds-summary')]
    const toggle = root.querySelector('.ds-mobile__menu-toggle'), ai = root.querySelector('.ds-mobile__ai'), list = root.querySelector('.ds-mobile__cards')
    const wide = document.documentElement.scrollWidth - innerWidth
    const bad = [...root.querySelectorAll('*')].filter((el) => visible(el) && (el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1)).slice(0, 3).map((el) => el.tagName + '.' + el.className)
    return { shell: Boolean(root.querySelector('.ds-mobile')), compact: Boolean(root.querySelector('.compact-topbar')), h1: [...root.querySelectorAll('h1')].filter(visible).length, overflow: wide, bad, small, named,
      cards: cards.length, askFirst: Boolean(ai && list && (ai.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING)), askButtons: cards.filter((card) => card.querySelector('[data-action=ask-preset]')).length,
      toggle: toggle ? [toggle.getAttribute('aria-expanded'), toggle.getAttribute('aria-controls'), toggle.getAttribute('aria-label'), Math.round(toggle.getBoundingClientRect().width), Math.round(toggle.getBoundingClientRect().height)] : null,
      menuShown: Boolean(root.querySelector('#mobile-menu')) && visible(root.querySelector('#mobile-menu')), ids: [...root.querySelectorAll('[id]')].map((el) => el.id).filter((id, i, all) => all.indexOf(id) !== i),
      dir: document.documentElement.dir, fontSize: getComputedStyle(document.documentElement).fontSize, text: root.innerText.slice(0, 400) }
  })()`
  for (const width of [320, 390, 767]) for (const language of ['en-US', 'es-US']) for (const dir of ['ltr', 'rtl']) for (const size of [1, 2]) {
    const where = `${width}px ${language} ${dir} x${size}`
    await open(width, language, dir, size)
    const got = await evaluate(inspect)
    assert.equal(got.shell, true, `${where}: mobile shell shown`)
    assert.equal(got.compact, false, `${where}: the compact header is not beside it`)
    assert.equal(got.h1, 1, `${where}: one h1`)
    assert.ok(got.overflow <= 1, `${where}: horizontal overflow ${got.overflow} ${got.bad}`)
    assert.deepEqual(got.bad, [], `${where}: nothing past the edge`)
    assert.deepEqual(got.named, [], `${where}: every control is named`)
    assert.deepEqual(got.small, [], `${where}: touch targets of at least 44px`)
    assert.deepEqual([got.cards, got.askButtons, got.askFirst], [5, 5, true], `${where}: five cards, each asked about, AI first`)
    assert.deepEqual(got.ids, [], `${where}: no id repeats`)
    assert.equal(got.toggle[0], 'false'); assert.equal(got.toggle[1], 'mobile-menu'); assert.ok(got.toggle[3] >= 44 && got.toggle[4] >= 44, `${where}: hamburger ${got.toggle}`)
    assert.equal(got.menuShown, false)
    assert.equal(got.dir, dir)
    assert.match(got.text, language === 'es-US' ? /Pregunta al asistente|Pregunta/ : /Ask the assistant|Ask/)
  }
  // Keyboard: the hamburger opens with Enter, moves focus into the menu, shows the navigation and closes with Escape back on the button.
  for (const [language, dir, size] of [['en-US', 'ltr', 1], ['es-US', 'rtl', 2]]) {
    await open(390, language, dir, size)
    await evaluate("document.querySelector('.ds-mobile__menu-toggle').focus()")
    await key('Enter'); await frame()
    let got = await evaluate(`({ expanded: document.querySelector('.ds-mobile__menu-toggle').getAttribute('aria-expanded'), shown: getComputedStyle(document.querySelector('#mobile-menu')).display !== 'none', focusIn: document.querySelector('#mobile-menu').contains(document.activeElement), overflow: document.documentElement.scrollWidth - innerWidth, items: document.querySelectorAll('#mobile-menu .rail-item').length })`)
    assert.deepEqual([got.expanded, got.shown, got.focusIn, got.items], ['true', true, true, 3], `${language}: menu opens by keyboard (two routes and the Preferences page)`)
    assert.ok(got.overflow <= 1, `${language}: open menu does not overflow`)
    await key('Escape'); await frame()
    got = await evaluate(`({ expanded: document.querySelector('.ds-mobile__menu-toggle').getAttribute('aria-expanded'), shown: getComputedStyle(document.querySelector('#mobile-menu')).display !== 'none', focusOn: document.activeElement === document.querySelector('.ds-mobile__menu-toggle') })`)
    assert.deepEqual([got.expanded, got.shown, got.focusOn], ['false', false, true], `${language}: Escape closes the menu and returns to the button`)
    // The menu survives a display change and navigates.
    await key('Enter'); await frame()
    await evaluate("document.querySelector('#mobile-menu [data-action=navigate][data-route=money]').click()"); await frame()
    got = await evaluate("({ h1: [...document.querySelectorAll('h1')].map((el) => el.textContent), shell: Boolean(document.querySelector('.ds-mobile')), compact: Boolean(document.querySelector('.compact-topbar')) })")
    assert.deepEqual(got, { h1: ['Money screen'], shell: false, compact: true }, `${language}: another screen is the module's own view under the compact header`)
  }
  // A card's ask opens the AI with the card context: the answer says which card it is about; the card's open action goes to its screen.
  await open(390, 'en-US', 'ltr', 1)
  await evaluate("document.querySelector('[data-card-id=beta] [data-action=ask-preset]').click()"); await frame()
  let got = await evaluate("({ about: document.querySelector('.mobile-about')?.textContent, answer: Boolean(document.querySelector('.ds-mobile__answer .answer')), scroll: scrollY, input: document.querySelectorAll('#mobile-ask-input').length })")
  assert.deepEqual([got.about, got.answer, got.scroll, got.input], ['About: Next class beta', true, 0, 1])
  await evaluate("document.querySelector('[data-card-id=beta] [data-action=navigate]').click()"); await frame()
  assert.equal(await evaluate("document.querySelector('h1').textContent"), 'Money screen')
  // The typed question survives a re-render, and the suggested questions ask without a card.
  await open(390, 'en-US', 'ltr', 1)
  await evaluate("(() => { const input = document.querySelector('#mobile-ask-input'); input.value = 'half typed'; document.querySelector('.ds-mobile__menu-toggle').click() })()"); await frame()
  assert.equal(await evaluate("document.querySelector('#mobile-ask-input').value"), 'half typed')
  // Wide screens and modules that do not opt in keep their layout.
  for (const width of [768, 1024]) { await open(width, 'en-US', 'ltr', 1); assert.equal(await evaluate("Boolean(document.querySelector('.ds-mobile'))"), false, `${width}px: no mobile shell`); assert.equal(await evaluate("document.querySelector('h1').textContent"), 'Plain home') }
  for (const width of [320, 390]) { await open(width, 'en-US', 'ltr', 1, false); assert.deepEqual(await evaluate("[Boolean(document.querySelector('.ds-mobile')), Boolean(document.querySelector('.compact-topbar')), document.querySelector('h1').textContent]"), [false, true, 'Plain home'], `${width}px: a module without mobile cards keeps the compact header`) }
  // A resize across 768px swaps the layout without a reload.
  await open(390, 'en-US', 'ltr', 1)
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false }); await frame(); await frame()
  assert.equal(await evaluate("Boolean(document.querySelector('.ds-mobile'))"), false)
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: false }); await frame(); await frame()
  assert.equal(await evaluate("Boolean(document.querySelector('.ds-mobile'))"), true)
})
