import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async (fn, label = 'Preferences did not settle') => { for (let n = 0; n < 400; n++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 10)) } throw Error(label) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    document.querySelector('[data-action="open-preferences"]').click()
    store.toggleHomeCard('prefs') // the form opens on request (8.2.38)
    await until(() => document.querySelector('#preferences-form'))
    const form = () => document.querySelector('#preferences-form'), field = name => form().elements.namedItem(name)
    const fire = (el, type = 'change') => el.dispatchEvent(new Event(type, { bubbles: true }))
    const set = (name, value) => { const el = field(name); el.value = value; fire(el) }
    const issues = () => [...document.querySelectorAll('#preferences-issues li')].map(li => li.textContent)
    const root = document.documentElement
    check(form().querySelectorAll('label').length >= 12, 'Fields are missing labels')
    check(document.querySelector('[data-route="profile"]'), 'Pronouns do not link to the profile')

    // Low contrast previews as blocked, applies nothing and cannot be saved.
    field('customOn').checked = true; fire(field('customOn'))
    set('text', '#cccccc')
    await until(() => issues().length >= 1, 'Low contrast was not reported: ' + JSON.stringify({ status: store.getState().prefsStatus, stateIssues: store.getState().prefsIssues, dom: issues(), hasAction: typeof store.notePreferences, formChange: form().dataset.change }))
    check(issues().some(text => /Text on Page background/.test(text)), 'The failing pair was not named: ' + issues())
    check(!root.hasAttribute('data-custom-theme'), 'Unreadable colours were previewed')
    form().requestSubmit()
    await until(() => document.querySelector('#preferences-status').textContent.startsWith('Fix the highlighted'), 'Save was not blocked')
    check(localStorage.getItem('highered-preferences-v1') === null, 'Blocked colours were saved')

    // Readable colours preview, then save.
    set('text', '#111827'); set('accent', '#7c3aed')
    await until(() => root.getAttribute('data-custom-theme') === 'true', 'Valid colours did not preview')
    check(root.style.getPropertyValue('--accent') === '#7c3aed', 'Accent was not applied')
    form().requestSubmit()
    await until(() => store.getState().prefsStatus === 'saved')
    check(JSON.parse(localStorage.getItem('highered-preferences-v1')).custom.accent === '#7c3aed', 'Colours were not saved')
    check(store.getState().preferences.custom.accent === '#7c3aed', 'The store did not take the colours')

    // Preset background, density, text size.
    const radio = value => form().querySelector('input[name=background][value=' + value + ']')
    radio('dawn').checked = true; fire(radio('dawn')); set('density', 'compact'); set('textSize', '1.5')
    await until(() => root.getAttribute('data-background') === 'dawn' && root.getAttribute('data-density') === 'compact', 'Preset or density did not apply')
    check(getComputedStyle(document.body).backgroundImage !== 'none', 'The background preset did not paint')

    // An image from the device is shrunk, kept local and never fetched.
    const requests = []; const realFetch = window.fetch; window.fetch = (...args) => { requests.push(String(args[0])); return realFetch(...args) }
    const canvas = document.createElement('canvas'); canvas.width = 2400; canvas.height = 1600
    const ctx = canvas.getContext('2d'); for (let i = 0; i < 40; i++) { ctx.fillStyle = 'hsl(' + i * 9 + ' 70% 60%)'; ctx.fillRect(i * 60, 0, 60, 1600) }
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    const transfer = new DataTransfer(); transfer.items.add(new File([blob], 'wall.png', { type: 'image/png' }))
    field('backgroundFile').files = transfer.files; fire(field('backgroundFile'))
    await until(() => field('backgroundImage').value.startsWith('data:image/jpeg;base64,'), 'The image was not stored in the form')
    check(field('backgroundImage').value.length <= 262144, 'The image was not shrunk to the limit')
    await until(() => root.getAttribute('data-background') === 'image', 'The image did not preview')
    form().requestSubmit(); await until(() => store.getState().prefsStatus === 'saved')
    check(store.getState().preferences.background.kind === 'image', 'The image was not saved')
    check(!requests.some(url => url.startsWith('data:') || /[.](png|jpe?g|webp)/.test(url)), 'The image was sent over the network: ' + requests)
    window.fetch = realFetch

    // A right-to-left direction mirrors the layout and nothing spills outside the viewport.
    store.setPreferences({ dir: 'rtl' })
    await until(() => document.documentElement.dir === 'rtl', 'Direction did not change')
    check(getComputedStyle(form()).direction === 'rtl', 'The form did not follow the direction')
    check(document.documentElement.scrollWidth <= innerWidth + 1, 'Right-to-left layout overflows horizontally')
    for (const el of form().querySelectorAll('input, select, button')) { const box = el.getBoundingClientRect(); check(box.left >= -1 && box.right <= innerWidth + 1, 'A control left the viewport in right-to-left: ' + (el.name || el.textContent)) }
    store.setPreferences({ dir: 'ltr' })
    await until(() => document.documentElement.dir === 'ltr')

    // Language switches the whole panel, in the person's own language.
    set('language', 'es-US')
    form().requestSubmit(); await until(() => document.querySelector('#preferences-form-title')?.textContent === 'Preferencias', 'The panel did not switch language')
    check(document.documentElement.lang === 'es-US', 'The document language did not change')

    // Reset returns every default and clears the stored overrides.
    document.querySelector('[data-action=preferences-reset]').click()
    await until(() => store.getState().prefsStatus === 'reset', 'Reset did not finish')
    check(!root.hasAttribute('data-custom-theme') && !root.hasAttribute('data-background') && root.getAttribute('data-density') === 'comfortable', 'Reset left overrides on the page')
    check(localStorage.getItem('highered-preferences-v1') === null, 'Reset left stored preferences')
    check(!root.style.getPropertyValue('--accent') && !root.style.getPropertyValue('--preference-background-image'), 'Reset left root properties')
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('preferences screen: live preview, contrast guard, local-only image, language and reset in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/preferences-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/preferences-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-preferences-browser-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 600; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  await call('Emulation.setDeviceMetricsOverride', { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/preferences-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
