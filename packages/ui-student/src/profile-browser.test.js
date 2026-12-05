import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
import { freeProfilePort, profileServer } from './profile.test-support.mjs'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })
const probe = async config => {
  const check = (value, label) => { if (!value) throw Error(label) }
  const until = async fn => { for (let i = 0; i < 600; i++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 25)) } throw Error('Profile browser did not settle') }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { studentModule } = await import('/src/index.js'), { createHost } = await import('@highered/ui-kernel'), { mountHost } = await import('@highered/ui-kernel/bootstrap')
    let identity = 'student-full', hold = false, release, held = false
    const calls = []
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', dir: 'ltr' }, platform: { url: config.url, development: true, fetchImpl: async (url, options) => {
      calls.push({ path: new URL(url).pathname, method: options.method })
      const response = await fetch(url, { ...options, headers: { ...options.headers, authorization: `Bearer ${config.tokens[identity] || 'invalid'}` } })
      if (hold && new URL(url).pathname === '/v1/platform/profile') { hold = false; held = true; await new Promise(resolve => { release = resolve }) }
      return response
    } } })
    await store.ready; store.navigate('profile'); await store.load()
    const root = document.querySelector('#app'); mountHost({ root, store })
    const form = () => root.querySelector('[data-form=student-profile]'), field = name => form().elements.namedItem(name), dialog = () => form().querySelector('dialog')
    const submit = () => form().requestSubmit(), save = () => form().querySelector('[data-action=profile-save]').click()
    const version = () => store.getState().resources['my-profile']?.data?.version
    const puts = () => calls.filter(call => call.path === '/v1/platform/profile' && call.method === 'PUT').length
    check(version() === 0, 'Published profile did not start at version zero')
    check(['chosenName', 'pronouns', 'pronunciationVisibility'].every(name => field(name).value === 'only-me') && !field('proxy').checked, 'Defaults are not private')
    for (const input of form().querySelectorAll('input,select')) check(input.closest('label') || (input.id && form().querySelector(`label[for="${input.id}"]`)), 'A profile control has no label')
    check(!form().querySelector('textarea') && form().autocomplete === 'off', 'Profile entered the shell draft cache or browser autocomplete')
    field('chosen').value = '秘密 Profile Choice'; field('pronunciation').value = 'Zoh ee'; field('pronounChoice').value = 'free-text'; field('pronounText').value = 'ze/zir'
    for (const name of ['chosenName', 'pronouns', 'pronunciationVisibility']) field(name).value = 'instructors-of-my-courses'
    field('proxy').checked = true; submit()
    check(dialog().open && puts() === 0, 'Preview persisted before confirmation')
    check(form().querySelector('#profile-sharing-warning').textContent.includes('beyond you'), 'Wider sharing warning is missing')
    check(form().querySelector('[data-preview-name="classroom-roster"]').textContent === '秘密 Profile Choice', 'Instructor preview is wrong')
    check(form().querySelector('[data-preview-name="transcript"]').textContent === 'Synthetic student-full', 'Legal record preview changed')
    check(form().querySelector('[data-preview-name="proxy-portal"]').textContent === '秘密 Profile Choice', 'Proxy preview is wrong')
    check(form().querySelector('[data-preview-pronunciation="proxy-portal"]').textContent === 'Zoh ee', 'Proxy pronunciation warning is incomplete')
    window.profileStage = 'keyboard-review'
    await new Promise(resolve => { window.continueProfileProbe = resolve })
    check(!dialog().open && puts() === 0, 'Keyboard cancellation saved a change')
    submit(); save(); await until(() => !store.getState().busy && version() === 1)
    await store.refresh()
    check(field('chosen').value === '秘密 Profile Choice' && field('pronounText').value === 'ze/zir' && field('proxy').checked, 'Next profile load lost saved choices')
    for (const [kind, next] of [['name-only', 2], ['declined', 3], ['listed', 4]]) {
      field('pronounChoice').value = kind
      if (kind === 'listed') for (const input of form().querySelectorAll('[name=pronounSet]')) input.checked = ['she-her', 'they-them'].includes(input.value)
      submit(); save(); await until(() => !store.getState().busy && version() === next)
      const pronouns = store.getState().resources['my-profile'].data.profile.pronouns
      check(kind === 'declined' ? pronouns.state === 'declined' : pronouns.value.kind === kind, 'Pronoun choice was conflated')
    }
    field('pronounChoice').value = 'free-text'; field('pronounText').value = '<script>'
    submit(); check(!dialog().open && puts() === 4 && root.querySelector('#profile-error').textContent, 'Invalid pronouns opened a save or made a request')
    field('pronounChoice').value = 'declined'; field('pronounText').value = ''
    for (const name of ['chosenName', 'pronouns', 'pronunciationVisibility']) field(name).value = 'only-me'
    field('proxy').checked = false; submit()
    check(!form().querySelector('#profile-sharing-warning').textContent.includes('beyond you'), 'Narrowing was called wider sharing')
    save(); await until(() => !store.getState().busy && version() === 5)
    store.setConnection(false); check(form().querySelector('fieldset').disabled, 'Offline profile fields are editable')
    check((await store.change('/v1/platform/profile', {}, 'PUT')).code === 'OFFLINE' && puts() === 5, 'Offline save reached the server')
    store.setConnection(true); await store.refresh()
    hold = true; const oldLoad = store.load(); await until(() => held)
    identity = 'student-limited'; await store.refresh(); release(); await oldLoad
    check(field('chosen').value === '' && field('pronunciation').value === '' && !field('proxy').checked, 'Identity change or delayed response restored a private draft')
    check(!root.textContent.includes('秘密 Profile Choice') && !root.textContent.includes('Zoh ee'), 'Previous identity remains in the page')
    identity = 'expired'; await store.refresh(); check(!form() && !root.textContent.includes('秘密 Profile Choice'), 'Expired session exposes the form')
    identity = 'student-limited'; await store.refresh()
    store.setPreferences({ language: 'es-US', locale: 'es-US', dir: 'rtl', textSize: 2, reducedMotion: true })
    check(root.textContent.includes('Nombre elegido') && document.documentElement.dir === 'rtl', 'Profile ignores language or direction')
    check(document.documentElement.scrollWidth <= innerWidth + 1, 'Profile overflows a 320px enlarged RTL viewport')
    const saved = JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)])
    for (const value of ['秘密 Profile Choice', 'Zoh ee', 'ze/zir', 'Synthetic student-full']) check(!saved.includes(value), 'A profile value was persisted in browser storage')
    check(!calls.some(call => call.path.includes('/ai/')), 'Profile values were sent to AI')
    window.profileStage = 'complete'; result({ ok: true, writes: puts() })
  } catch (error) { window.profileStage = 'failed'; result({ error: error.stack }) }
}

test('real browser profile: keyboard confirmation, authenticated persistence, pronouns, identity isolation and no browser storage', { timeout: 100000 }, async t => {
  assert.ok(chrome, 'Profile accessibility coverage requires real Chrome')
  const port = await freeProfilePort(), origin = `http://127.0.0.1:${port}`, college = await profileServer(t, origin)
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const vite = await createServer({ configFile: false, envDir: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port, strictPort: true, fs: { allow: [workspace] } }, plugins: [{ name: 'profile-probe', configureServer(server) { server.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, origin).pathname !== '/profile-probe') return next()
    res.setHeader('content-type', 'text/html')
    res.end(await server.transformIndexHtml('/profile-probe', `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(${probe.toString()})(${JSON.stringify({ url: college.url, tokens: college.tokens })})</script></body></html>`))
  }) } }] })
  await vite.listen()
  const dir = mkdtempSync(join(tmpdir(), 'student-profile-chrome-'))
  const child = spawn(chrome, [`--user-data-dir=${dir}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  let socket
  t.after(async () => { socket?.close(); if (child.exitCode === null && child.signalCode === null) { const exited = new Promise(resolve => child.once('exit', resolve)); child.kill(); await exited } await vite.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 }) })
  const until = async fn => { const end = Date.now() + 40000; while (Date.now() < end) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Profile Chrome fixture timed out') }
  const debugPort = await until(() => { try { return readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let id = 0; const pending = new Map()
  socket.addEventListener('message', event => { const message = JSON.parse(event.data), request = pending.get(message.id); if (request) { pending.delete(message.id); clearTimeout(request.timer); message.error ? request.reject(Error(message.error.message)) : request.resolve(message.result) } })
  const call = (method, params = {}) => new Promise((resolve, reject) => { const key = ++id, timer = setTimeout(() => { pending.delete(key); reject(Error(`Chrome command timed out: ${method}`)) }, 15000); pending.set(key, { resolve, reject, timer }); socket.send(JSON.stringify({ id: key, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  await call('Emulation.setDeviceMetricsOverride', { width: 320, height: 740, deviceScaleFactor: 1, mobile: true })
  await call('Page.navigate', { url: `${origin}/profile-probe` })
  await until(() => evaluate(`['keyboard-review','failed'].includes(window.profileStage)`))
  assert.equal(await evaluate('window.profileStage'), 'keyboard-review', await evaluate(`document.querySelector('#result').textContent`))
  assert.equal(await evaluate(`document.activeElement.dataset.action`), 'profile-cancel', 'Cancel gets initial modal focus')
  const reviewTree = (await call('Accessibility.getFullAXTree')).nodes
  assert.ok(reviewTree.some(node => node.role?.value === 'dialog' && node.name?.value === 'Review your profile changes'), 'Screen readers receive the modal name and dialog role')
  assert.ok(reviewTree.some(node => node.role?.value === 'button' && node.name?.value === 'Cancel'), 'Screen readers receive a named cancellation button')
  writeFileSync(join(tmpdir(), 'profile-798-preview.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  for (let index = 0; index < 5; index++) {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    // Chrome may cycle through its own address bar (document.activeElement is body),
    // but a modal must never focus another control in the background document.
    assert.equal(await evaluate(`Boolean(document.activeElement.closest('#profile-preview')) || document.activeElement === document.body`), true, 'Native modal keeps background controls inert')
  }
  assert.equal(await evaluate(`document.querySelector('#intent-input').focus(); document.activeElement.id === 'intent-input'`), false)
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  assert.equal((await college.call('student-full', '/v1/platform/profile')).body.version, 0, 'Escape caused no write')
  await evaluate('window.continueProfileProbe(); true')
  await until(() => evaluate(`['complete','failed'].includes(window.profileStage)`))
  const result = JSON.parse(await evaluate(`document.querySelector('#result').textContent`))
  assert.deepEqual(result, { ok: true, writes: 5 })
  const profileTree = (await call('Accessibility.getFullAXTree')).nodes
  assert.ok(profileTree.some(node => node.role?.value === 'textbox' && node.name?.value === 'Nombre elegido'), 'Screen readers receive the localized profile field label')
  writeFileSync(join(tmpdir(), 'profile-798-rtl.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  assert.equal((await college.call('student-full', '/v1/platform/profile')).body.profile.visibility.shareWithProxy, false)
})
