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
  const until = async (fn, label = 'The profile did not settle') => { for (let i = 0; i < 600; i++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 25)) } throw Error(label) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { studentModule } = await import('/src/index.js'), { createHost } = await import('@highered/ui-kernel'), { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { audiencePreview } = await import('/src/profile.js')
    const authorized = (url, options = {}) => fetch(url, { ...options, headers: { ...options.headers, authorization: `Bearer ${config.tokens['student-full']}` } })
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', dir: 'ltr' }, platform: { url: config.url, development: true, fetchImpl: authorized } })
    await store.ready; store.navigate('profile'); await store.load()
    const root = document.querySelector('#app'); mountHost({ root, store })
    const tick = () => new Promise(resolve => setTimeout(resolve, 0))
    const stepId = () => root.querySelector('[data-wizard-step]')?.dataset.wizardStep
    const act = (action, value) => root.querySelector(`[data-action="${action}"]${value ? `[data-value="${value}"]` : ''}`).click()
    const input = () => root.querySelector('[data-wizard-input]')
    const visible = el => el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true, contentVisibilityAuto: true })
    const version = () => store.getState().resources['my-profile']?.data?.version
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth}) `)
    const walk = async (spec, label) => {
      for (let guard = 0; guard < 20; guard++) {
        const id = stepId()
        if (id === 'review') return
        fits(`${label} ${id}`)
        if (input()) { if (id in spec) input().value = spec[id] } else for (const value of [].concat(spec[id] ?? [])) { if (root.querySelector(`[data-action=profile-wz-pick][data-value="${value}"]`).getAttribute('aria-pressed') !== 'true') { act('profile-wz-pick', value); await tick() } }
        act('profile-wz-next'); await tick()
        if (stepId() === id) return
      }
    }
    const start = async () => { act('profile-wizard-start'); await tick() }

    // One preview at a time: the saved preview is folded away, nothing else is a table until Review, and Review is the only table while it is open.
    check(root.querySelector('[data-profile-saved-preview]') && !root.querySelector('[data-profile-saved-preview]').open, 'The saved preview is not folded away')
    check([...root.querySelectorAll('table')].filter(visible).length === 0, 'A preview table is visible before a review: ' + [...root.querySelectorAll('table')].filter(visible).map(t => t.getAttribute('aria-label') + ' in ' + (t.closest('details,dialog,section')?.tagName)).join(','))
    await start()
    await walk({ chosen: 'Ada Lovelace', pronounChoice: 'name-only', chosenVis: 'instructors-of-my-courses', proxy: 'no' }, 'first')
    check(stepId() === 'review' && [...root.querySelectorAll('table')].filter(visible).length === 1, 'The review is not the only visible preview')
    // Not-shown cells use a dash for the eye and the words once for assistive technology, not a repeated label.
    const review = root.querySelector('[data-wizard]')
    const cells = [...review.querySelectorAll('[data-preview-name],[data-preview-pronouns],[data-preview-pronunciation]')]
    const dashes = cells.filter(cell => cell.querySelector('.sr-only'))
    check(dashes.length > 0 && dashes.every(cell => cell.querySelector('[aria-hidden=true]')?.textContent === '—' && !visibleText(cell).includes('Not shown')), 'Hidden cells repeat the words')
    function visibleText(cell) { return [...cell.childNodes].filter(node => !node.classList?.contains('sr-only')).map(node => node.textContent).join('') }
    check(review.textContent.split('A dash means').length === 2, 'The dash legend is not given exactly once')
    // What the review shows is what the server will answer: capture it, save, then compare with the server's own record.
    const saved = store.getState().resources['my-profile'].data.profile
    const shown = Object.fromEntries(audiencePreview({ ...saved, names: { ...saved.names, chosen: { state: 'provided', value: 'Ada Lovelace' } }, visibility: { ...saved.visibility, chosenName: 'instructors-of-my-courses' } }).map(row => [row.context, row.displayName]))
    const reviewed = Object.fromEntries([...review.querySelectorAll('[data-preview-name]')].map(cell => [cell.dataset.previewName, cell.textContent]))
    check(JSON.stringify(shown) === JSON.stringify(reviewed), 'The review differs from the rules: ' + JSON.stringify([shown, reviewed]))
    act('profile-wz-submit')
    await until(() => !store.getState().busy && version() === 1, 'The save did not finish')
    check(root.querySelector('[data-profile-notice=saved]'), 'The saved notice is missing')
    const serverRecord = (await (await authorized(config.url + '/v1/platform/profile')).json())
    const serverRows = Object.fromEntries(audiencePreview(serverRecord.profile).map(row => [row.context, row.displayName]))
    check(JSON.stringify(serverRows) === JSON.stringify(reviewed), 'The server\'s own record differs from the review: ' + JSON.stringify([serverRows, reviewed]))

    // A stale save is refused and shows the newer values; the other writer's change is never overwritten.
    const staleVersion = String(version())
    await start()
    const other = await authorized(config.url + '/v1/platform/profile', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expectedVersion: Number(staleVersion), changes: { names: { chosen: { state: 'provided', value: 'Newer Name' } }, pronouns: { state: 'declined' }, visibility: serverRecord.profile.visibility } }) })
    check(other.status === 200, 'The other writer failed: ' + other.status)
    await walk({ chosen: 'Older Draft', proxy: 'no' }, 'stale')
    check(stepId() === 'review', 'The stale draft did not reach Review')
    act('profile-wz-submit')
    await until(() => root.querySelector('[data-profile-notice=stale]'), 'The stale notice is missing')
    await until(() => !store.getState().busy && root.querySelector('[data-profile-summary]')?.textContent.includes('Newer Name'), 'The newer values are not shown')
    check(!root.textContent.includes('Older Draft'), 'The stale draft is still shown')
    const after = await (await authorized(config.url + '/v1/platform/profile')).json()
    check(after.profile.names.chosen.value === 'Newer Name' && after.version === Number(staleVersion) + 1, 'The stale save overwrote the newer record')

    // Names in any script, and very long names, fit at 200% text, in both languages, left to right and right to left, on every step and on Review.
    const names = ['秘密 Profile Choice with 非常に長い名前の例えば田中太郎さんの名前', 'محمد عبد الرحمن بن عبد العزيز آل سعود الطويل جدا جدا جدا', 'Wolfeschlegelsteinhausenbergerdorff-Wolfeschlegelsteinhausenbergerdorff'.repeat(2), 'Σωκράτης Ἀριστοτέλης Παπαδοπουλοςπαπαδοπουλοςπαπαδοπουλος']
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'ltr'], ['es-US', 'rtl']]) {
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      await tick()
      for (const name of names) {
        fits(`${language}/${dir} summary`)
        if (!input()) await start()
        while (!root.querySelector('[data-action=profile-wz-back]').disabled) { act('profile-wz-back'); await tick() }
        await walk({ chosen: name, pronunciation: name.slice(0, 40), pronounChoice: 'listed', pronounSets: ['she-her', 'they-them'], chosenVis: 'everyone', pronounVis: 'everyone', pronunciationVis: 'everyone', proxy: 'yes' }, `${language}/${dir}/${name.slice(0, 6)}`)
        check(stepId() === 'review', `${language}/${dir}: Review was not reached`)
        fits(`${language}/${dir}/${name.slice(0, 6)} review`)
        act('profile-wz-later'); await tick()
        fits(`${language}/${dir}/${name.slice(0, 6)} summary`)
      }
      check(!root.querySelector('[data-profile-saved-preview]').open, 'The saved preview opened by itself')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('real browser profile wizard review: one preview, a preview that matches the server, a stale save that never overwrites, and long names in any script at 200% text', { timeout: 100000 }, async t => {
  assert.ok(chrome, 'Profile accessibility coverage requires real Chrome')
  const port = await freeProfilePort(), origin = `http://127.0.0.1:${port}`, college = await profileServer(t, origin)
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const vite = await createServer({ configFile: false, envDir: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port, strictPort: true, fs: { allow: [workspace] } }, plugins: [{ name: 'profile-probe', configureServer(server) { server.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, origin).pathname !== '/profile-review-probe') return next()
    res.setHeader('content-type', 'text/html')
    res.end(await server.transformIndexHtml('/profile-review-probe', `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(${probe.toString()})(${JSON.stringify({ url: college.url, tokens: college.tokens })})</script></body></html>`))
  }) } }] })
  await vite.listen()
  const dir = mkdtempSync(join(tmpdir(), 'student-profile-review-chrome-'))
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
  await call('Page.navigate', { url: `${origin}/profile-review-probe` })
  await until(() => evaluate(`(() => { const text = document.querySelector('#result')?.textContent; return Boolean(text) && text !== 'PENDING' })()`))
  const result = JSON.parse(await evaluate(`document.querySelector('#result').textContent`))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
