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
    const wiz = () => root.querySelector('[data-profile-wizard]')
    const tick = () => new Promise(resolve => setTimeout(resolve, 0))
    const stepId = () => root.querySelector('[data-wizard-step]')?.dataset.wizardStep
    const act = (action, value) => root.querySelector(`[data-action="${action}"]${value ? `[data-value="${value}"]` : ''}`).click()
    const input = () => root.querySelector('[data-wizard-input]')
    const pressed = () => [...root.querySelectorAll('[data-action=profile-wz-pick][aria-pressed=true]')].map(el => el.dataset.value)
    const version = () => store.getState().resources['my-profile']?.data?.version
    const puts = () => calls.filter(call => call.path === '/v1/platform/profile' && call.method === 'PUT').length
    const record = () => store.getState().resources['my-profile'].data
    // Answers the questions as a student would: type, press option buttons, then Next. It stops on Review, or on a step it has no answer for.
    const walk = async spec => {
      for (let guard = 0; guard < 20; guard++) {
        const id = stepId()
        if (id === 'review') return
        if (input()) { if (id in spec) input().value = spec[id] } else for (const value of [].concat(spec[id] ?? [])) { if (root.querySelector(`[data-action=profile-wz-pick][data-value="${value}"]`).getAttribute('aria-pressed') !== 'true') { act('profile-wz-pick', value); await tick() } }
        act('profile-wz-next'); await tick()
        if (stepId() === id) return
      }
    }
    const start = async () => { act('profile-wizard-start'); await tick() }
    const spec = { chosen: '秘密 Profile Choice', pronunciation: 'Zoh ee', pronounChoice: 'free-text', pronounText: 'ze/zir', chosenVis: 'instructors-of-my-courses', pronounVis: 'instructors-of-my-courses', pronunciationVis: 'instructors-of-my-courses', proxy: 'yes' }
    check(version() === 0, 'Published profile did not start at version zero')
    check(!root.querySelector('form[data-form=student-profile], dialog') && !input() && root.querySelector('[data-profile-summary]'), 'The profile opens as a summary, not a form')
    await start()
    check(stepId() === 'chosen' && input().autocomplete === 'off' && input().getAttribute('aria-labelledby') === 'profile-wizard-title' && !root.querySelector('textarea'), 'The first step is a labelled text question with autocomplete off')
    act('profile-wz-next'); await tick(); act('profile-wz-next'); await tick()
    check(stepId() === 'pronounChoice' && pressed().join() === 'not-asked', 'Pronoun choice does not start from the saved record')
    act('profile-wz-pick', 'name-only'); await tick(); act('profile-wz-next'); await tick()
    for (const id of ['chosenVis', 'pronounVis', 'pronunciationVis']) { check(stepId() === id && pressed().join() === 'only-me', 'Visibility did not start private'); act('profile-wz-next'); await tick() }
    check(stepId() === 'proxy' && pressed().length === 0, 'Proxy sharing has a default answer')
    act('profile-wz-next'); await tick(); check(stepId() === 'proxy' && root.querySelector('.ds-wizard__error').textContent, 'Next passed the proxy-sharing question')
    check(!root.querySelector('[data-action=profile-wz-skip]'), 'The proxy-sharing question can be skipped')
    act('profile-wz-later'); await tick(); check(!input() && root.querySelector('[data-profile-draft-kept]') && puts() === 0, 'Save and finish later did not leave the wizard without saving')
    await start(); check(stepId() === 'proxy', 'Continue did not return to the same step')
    for (let guard = 0; guard < 8 && stepId() !== 'chosen'; guard++) { act('profile-wz-back'); await tick() }
    check(stepId() === 'chosen', 'Back did not return to the first step')
    await walk(spec)
    check(stepId() === 'review' && puts() === 0, 'Review was not reached, or something was saved before Submit')
    check(root.querySelector('#profile-sharing-warning').textContent.includes('beyond you'), 'Wider sharing warning is missing')
    const cell = (kind, context) => root.querySelector(`[data-preview-${kind}="${context}"]`).textContent
    check(cell('name', 'classroom-roster') === '秘密 Profile Choice', 'Instructor preview is wrong')
    check(cell('name', 'transcript') === 'Synthetic student-full', 'Legal record preview changed')
    check(cell('name', 'proxy-portal') === '秘密 Profile Choice', 'Proxy preview is wrong')
    check(cell('pronunciation', 'proxy-portal') === 'Zoh ee', 'Proxy pronunciation warning is incomplete')
    check(root.querySelector('[data-action=profile-wz-submit]').textContent === 'Confirm sharing and save', 'Widening does not ask for confirmation wording')
    window.profileStage = 'keyboard-review'
    await new Promise(resolve => { window.continueProfileProbe = resolve })
    check(puts() === 0, 'Keyboard review saved a change')
    act('profile-wz-submit'); await until(() => !store.getState().busy && version() === 1)
    check(root.querySelector('[data-profile-notice=saved]') && root.querySelector('[data-profile-summary]') && !input(), 'The saved summary did not replace the wizard')
    await store.refresh()
    check(root.querySelector('[data-profile-summary]').textContent.includes('秘密 Profile Choice') && root.querySelector('[data-profile-summary]').textContent.includes('ze/zir'), 'Next profile load lost saved choices')
    await start()
    check(input().value === '秘密 Profile Choice', 'The wizard did not start from the saved name')
    for (const [kind, next] of [['name-only', 2], ['declined', 3], ['listed', 4]]) {
      while (stepId() !== 'chosen' && root.querySelector('[data-action=profile-wz-back]') && !root.querySelector('[data-action=profile-wz-back]').disabled) { act('profile-wz-back'); await tick() }
      await walk({ pronounChoice: kind, pronounSets: ['she-her', 'they-them'], proxy: 'yes' })
      check(stepId() === 'review', `Review was not reached for ${kind}`)
      act('profile-wz-submit'); await until(() => !store.getState().busy && version() === next)
      const pronouns = record().profile.pronouns
      check(kind === 'declined' ? pronouns.state === 'declined' : pronouns.value.kind === kind, 'Pronoun choice was conflated')
      check(kind !== 'listed' || pronouns.value.sets.join() === 'she-her,they-them', 'Pronoun sets were not saved')
      await start()
    }
    while (!root.querySelector('[data-action=profile-wz-back]').disabled) { act('profile-wz-back'); await tick() }
    await walk({ pronounChoice: 'free-text', pronounText: '<script>', proxy: 'yes' })
    check(stepId() === 'review' && root.querySelector('#profile-error').textContent && !root.querySelector('[data-preview-name]'), 'Invalid pronouns did not show a message instead of a preview')
    act('profile-wz-submit'); await tick(); check(puts() === 4 && version() === 4, 'Invalid pronouns made a request')
    root.querySelector('[data-action=profile-wz-edit][data-id=pronounChoice]').click(); await tick()
    act('profile-wz-pick', 'declined'); await tick()
    await walk({ chosenVis: 'only-me', pronounVis: 'only-me', pronunciationVis: 'only-me', proxy: 'no' })
    check(stepId() === 'review' && !root.querySelector('#profile-sharing-warning').textContent.includes('beyond you'), 'Narrowing was called wider sharing')
    check(root.querySelector('[data-action=profile-wz-submit]').textContent === 'Save changes', 'Narrowing asks for the confirmation wording')
    act('profile-wz-submit'); await until(() => !store.getState().busy && version() === 5)
    await start(); check(input(), 'The wizard did not reopen')
    store.setConnection(false); await tick()
    check(!input() && !root.querySelector('[data-action=profile-wizard-start], [data-action=profile-wz-next]'), 'Offline profile has an editable wizard')
    check((await store.change('/v1/platform/profile', {}, 'PUT')).code === 'OFFLINE' && puts() === 5, 'Offline save reached the server')
    store.setConnection(true); await store.refresh()
    await start(); input().value = 'Draft Private Name'; act('profile-wz-next'); await tick()
    hold = true; const oldLoad = store.load(); await until(() => held)
    identity = 'student-limited'; await store.refresh(); release(); await oldLoad
    check(!root.textContent.includes('Draft Private Name') && !root.querySelector('[data-wizard-input]') , 'Identity change or delayed response restored a private draft')
    await start()
    check(input().value === '' && !root.textContent.includes('秘密 Profile Choice'), 'Identity change restored a private draft or saved value')
    check(!root.textContent.includes('秘密 Profile Choice') && !root.textContent.includes('Zoh ee'), 'Previous identity remains in the page')
    identity = 'expired'; await store.refresh(); check(!wiz() && !root.textContent.includes('秘密 Profile Choice'), 'Expired session exposes the wizard')
    identity = 'student-limited'; await store.refresh()
    store.setPreferences({ language: 'es-US', locale: 'es-US', dir: 'rtl', textSize: 2, reducedMotion: true })
    await start()
    check(document.documentElement.dir === 'rtl' && root.textContent.includes('¿Qué nombre debemos usar para ti?'), 'Profile ignores language or direction')
    check(document.documentElement.scrollWidth <= innerWidth + 1, 'Profile overflows a 320px enlarged RTL viewport')
    const saved = JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)])
    for (const value of ['秘密 Profile Choice', 'Zoh ee', 'ze/zir', 'Synthetic student-full', 'Draft Private Name']) check(!saved.includes(value), 'A profile value was persisted in browser storage')
    check(!calls.some(call => call.path.includes('/ai/')), 'Profile values were sent to AI')
    window.profileStage = 'complete'; result({ ok: true, writes: puts() })
  } catch (error) { window.profileStage = 'failed'; result({ error: error.stack }) }
}

test('real browser profile wizard: keyboard confirmation, authenticated persistence, pronouns, identity isolation and no browser storage', { timeout: 100000 }, async t => {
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
  assert.equal(await evaluate(`document.activeElement.id`), 'profile-wizard-title', 'Focus moves to the Review heading so a screen reader hears it')
  const reviewTree = (await call('Accessibility.getFullAXTree')).nodes
  assert.ok(reviewTree.some(node => node.role?.value === 'heading' && node.name?.value === 'Review your answers'), 'Screen readers receive the Review heading')
  assert.ok(reviewTree.some(node => node.role?.value === 'progressbar'), 'Screen readers receive the progress indicator')
  assert.ok(reviewTree.some(node => node.role?.value === 'button' && node.name?.value === 'Confirm sharing and save'), 'Screen readers receive the named confirm button')
  await evaluate(`document.querySelector('[data-wizard]')?.scrollIntoView({ block: 'start' }); true`)
  writeFileSync(join(tmpdir(), 'profile-827-review.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const key = async name => { const code = { Tab: 9, Enter: 13 }[name]; await call('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: code }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: code }) }
  let reached = false
  for (let index = 0; index < 40 && !reached; index++) { await key('Tab'); reached = await evaluate(`document.activeElement.dataset.action === 'profile-wz-submit'`) }
  assert.equal(reached, true, 'The confirm button is reachable by keyboard from the heading')
  assert.equal((await college.call('student-full', '/v1/platform/profile')).body.version, 0, 'Reaching the button by keyboard caused no write')
  await evaluate('window.continueProfileProbe(); true')
  await until(() => evaluate(`['complete','failed'].includes(window.profileStage)`))
  const result = JSON.parse(await evaluate(`document.querySelector('#result').textContent`))
  assert.deepEqual(result, { ok: true, writes: 5 })
  const profileTree = (await call('Accessibility.getFullAXTree')).nodes
  assert.ok(profileTree.some(node => node.role?.value === 'textbox' && node.name?.value === '¿Qué nombre debemos usar para ti?'), 'Screen readers receive the localized question as the text field label')
  await evaluate(`document.querySelector('[data-wizard]')?.scrollIntoView({ block: 'start' }); true`)
  writeFileSync(join(tmpdir(), 'profile-827-wizard-rtl.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  assert.equal((await college.call('student-full', '/v1/platform/profile')).body.profile.visibility.shareWithProxy, false)
})
