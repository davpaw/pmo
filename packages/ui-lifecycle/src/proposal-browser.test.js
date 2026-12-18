import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.32: the lifecycle proposal wizard (an aid package release or hold) in real Chrome, in English and Spanish, left to right and right to left, at normal and
// 200% text, at 320px and 1024px. The platform is a local stand-in; the page is driven by pressing the buttons a person would press.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const tick = async () => { await new Promise(resolve => setTimeout(resolve, 20)); await frame() }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  const params = new URLSearchParams(location.search), language = params.get('language'), dir = params.get('dir'), textSize = Number(params.get('size')), stage = params.get('stage')
  try {
    const { createLifecycleApi, lifecycleResources } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const writes = []
    const json = (body, status = 200) => ({ status, json: async () => body })
    const domain = createLifecycleApi({ actions: ['releaseAid'] })
    const module = { id: 'lifecycle-browser', role: { id: 'aid', label: 'Aid', landing: 'aid' }, routes: [{ id: 'aid', label: 'Aid' }], platform: { roles: ['student'], domain, routes: { aid: [lifecycleResources['student-aid.aid-summary']] } } }
    const store = createHost({ modules: [module], preferences: { language, locale: language, textSize, dir }, platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
      const path = new URL(url).pathname, method = options.method || 'GET'
      if (method !== 'GET') { writes.push({ path, body: JSON.parse(options.body) }); return json({ proposal: { id: 'proposal-1', status: 'awaiting_approval' } }, 202) }
      if (path === '/v1/platform/auth/session') return json({ actor: { id: 'aid-1', roles: ['student'] } })
      return json({ data: { found: true, revision: 'aid-r1', awards: [] } })
    } } })
    await store.ready; store.navigate('aid'); await tick(); await tick()
    mountHost({ root: document.querySelector('#app'), store }); await tick()
    const root = document.querySelector('#app'), W = innerWidth
    const text = () => root.innerText.replace(/\s+/g, ' ')
    const stepId = () => root.querySelector('[data-wizard-step]')?.dataset.wizardStep
    const act = async (action, value) => { root.querySelector(`[data-action="${action}"]${value ? `[data-value="${value}"]` : ''}`).click(); await tick() }
    const type = async value => { const input = root.querySelector('[data-wizard-input]'); input.value = value }
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const inside = (selector, label) => check([...root.querySelectorAll(selector)].every(el => { const r = el.getBoundingClientRect(); return r.width === 0 || (r.left >= -1 && r.right <= innerWidth + 1) }), `${label}: ${selector} leaves the screen`)
    const targets = label => check([...root.querySelectorAll('[data-wizard] button, [data-wizard] input')].every(el => el.getBoundingClientRect().height >= 43.5), `${label}: a wizard control is shorter than 44px`)
    const label = `${language}/${dir}/${textSize}/${W}`
    check(document.documentElement.dir === dir || getComputedStyle(document.documentElement).direction === dir, `${label}: direction not applied`)
    check(root.querySelector('[data-action="lifecycle-wizard-start"]') && !root.querySelector('form[data-form="lifecycle-proposal"], textarea, select[name]'), `${label}: the screen is not the wizard start`)
    fits(label); inside('.card', label)
    await act('lifecycle-wizard-start')
    check(stepId() === 'aidYear' && root.querySelector('[data-wizard-input]').autocomplete === 'off' && root.querySelector('[role=progressbar]'), `${label}: the first step is not the aid year question`)
    fits(label); targets(label); inside('[data-wizard]', label)
    if (stage === 'step') { result({ ok: true, width: W }); return }
    await act('lifecycle-wz-next'); check(stepId() === 'aidYear' && root.querySelector('.ds-wizard__error').textContent.trim(), `${label}: Next passed an empty aid year`)
    await type('2026-27'); await act('lifecycle-wz-next')
    check(stepId() === 'decision', `${label}: the decision is not the second question`)
    await act('lifecycle-wz-next'); check(stepId() === 'decision' && root.querySelectorAll('[data-action=lifecycle-wz-pick][aria-pressed=true]').length === 0, `${label}: the decision has a default or Next passed it`)
    await act('lifecycle-wz-help'); check(root.querySelector('.ds-wizard__help') && root.querySelectorAll('[data-action=lifecycle-wz-pick][aria-pressed=true]').length === 0, `${label}: help is missing or chose for the person`)
    fits(label)
    await act('lifecycle-wz-help-close'); await act('lifecycle-wz-pick', 'hold'); await act('lifecycle-wz-next')
    await type('review-evidence'); await act('lifecycle-wz-next')
    await type('person-a'); await act('lifecycle-wz-next')
    await type('Review the current awards'); await act('lifecycle-wz-next')
    await type('Hold pending office review.'); await act('lifecycle-wz-next')
    check(stepId() === 'review' && text().includes('2026-27') && text().includes('review-evidence') && text().includes('Hold pending office review.') && writes.length === 0, `${label}: Review does not show the answers or something was sent early`)
    fits(label); targets(label); inside('.ds-wizard__review', label)
    if (stage === 'review') { result({ ok: true, width: W }); return }
    await act('lifecycle-wz-submit'); await tick(); await tick()
    check(writes.length === 1 && JSON.stringify(writes[0].body) === JSON.stringify({ rationale: 'Hold pending office review.', goal: 'Request aid package release or hold', payload: { expectedRevision: 'aid-r1', aidYear: '2026-27', decision: 'hold', evidenceRef: 'review-evidence' }, subject: 'person-a', accessReason: 'Review the current awards' }), `${label}: the request is not the one the old form sent: ${JSON.stringify(writes)}`)
    check(root.querySelector('[data-action="lifecycle-wizard-start"]'), `${label}: the wizard did not close after Submit`)
    fits(label)
    result({ ok: true, width: W })
  } catch (error) { result({ error: error.stack }) }
}

test('the lifecycle proposal wizard in English and Spanish, both directions, at 200% text, at 320px and 1024px', { skip: !chrome, timeout: 240000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'lifecycle-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/lifecycle-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/lifecycle-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'lifecycle-proposal-browser-'))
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
  const runs = []
  for (const width of [320, 1024]) for (const [language, dir, size] of [['en-US', 'ltr', 1], ['es-US', 'rtl', 2]]) for (const stage of ['step', 'review', 'submit']) runs.push({ width, language, dir, size, stage })
  for (const run of runs) {
    await call('Emulation.setDeviceMetricsOverride', { width: run.width, height: 900, deviceScaleFactor: 1, mobile: run.width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/lifecycle-probe?language=${run.language}&dir=${run.dir}&size=${run.size}&stage=${run.stage}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.width, run.width)
    if (process.env.SHOT_DIR && run.stage !== 'submit') writeFileSync(join(process.env.SHOT_DIR, `${run.language}-${run.dir}-${run.size}-${run.width}-${run.stage}.png`), Buffer.from((await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })).data, 'base64'))
  }
})
