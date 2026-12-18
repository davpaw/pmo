import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer as httpServer } from 'node:http'
import { build, createServer } from 'vite'
import { rolloutFixture, freePort as rolloutPort } from './rollout-fixture.test-support.mjs'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((path) => { try { accessSync(path); return true } catch { return false } })
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const until = async (check, timeout = 15000) => { const end = Date.now() + timeout; while (Date.now() < end) { const value = await check(); if (value) return value; await delay(50) } throw new Error('Timed out waiting for browser state') }
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)))

const browser = async (t) => {
  const profile = mkdtempSync(join(tmpdir(), 'highered-mobile-chrome-'))
  const child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  let socket
  t.after(async () => { socket?.close(); child.kill(); await Promise.race([new Promise((resolve) => child.once('exit', resolve)), delay(2000)]); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  const port = await until(() => { try { const value = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; return /^\d+$/.test(value) ? value : false } catch { return false } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  const pending = new Map(); let next = 0
  socket.addEventListener('message', (event) => { const message = JSON.parse(event.data); const request = pending.get(message.id); if (!request) return; pending.delete(message.id); message.error ? request.reject(Error(message.error.message)) : request.resolve(message.result) })
  const command = (method, params = {}) => new Promise((resolve, reject) => { const id = ++next; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async (expression) => { const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result?.value }
  await command('Page.enable'); await command('Network.enable')
  return { command, evaluate, async phone(width = 390) { await command('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true }); await command('Emulation.setTouchEmulationEnabled', { enabled: true }) }, async offline(value) { await command('Network.emulateNetworkConditions', { offline: value, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }) } }
}
const geometry = `(() => ({ overflow: document.documentElement.scrollWidth > innerWidth + 2, smallButtons: [...document.querySelectorAll('button')].filter(b=>b.getBoundingClientRect().height > 0 && b.getBoundingClientRect().height < 43).map(b=>b.textContent), duplicateIds: (()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id); return ids.length-new Set(ids).size})(), badText: /\\[object Object\\]|NaN|undefined/.test(document.querySelector('#app')?.textContent || '') }))()`

// Browser emulation is deliberately not represented as physical iOS/Android evidence (step 5.3.6).
test('production student, advisor and suite builds have valid install metadata and a public-only offline shell', { skip: !chrome, timeout: 120000 }, async (t) => {
  const temporary = mkdtempSync(join(tmpdir(), 'highered-mobile-build-'))
  t.after(() => rmSync(temporary, { recursive: true, force: true }))
  const client = await browser(t); await client.phone()
  for (const packageName of ['ui-student', 'ui-advisor', 'ui-suite']) {
    const root = fileURLToPath(new URL(`../../${packageName}/`, import.meta.url)), outDir = join(temporary, packageName)
    await build({ root, configFile: join(root, 'vite.config.js'), logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, build: { outDir, emptyOutDir: true } })
    const server = httpServer((req, res) => {
      const path = new URL(req.url, 'http://localhost').pathname
      if (path === '/v1/private') { res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); return res.end(JSON.stringify({ privateCanary: 'NEVER-OFFLINE-PERSON-DATA' })) }
      const relative = path === '/' ? 'index.html' : path.slice(1)
      if (relative.includes('..') || !existsSync(join(outDir, relative))) { res.statusCode = 404; return res.end('Not found') }
      const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
      res.setHeader('Content-Type', types[extname(relative)] || 'application/octet-stream'); res.end(readFileSync(join(outDir, relative)))
    })
    const origin = await listen(server)
    try {
      await client.offline(false); await client.command('Page.navigate', { url: origin })
      await until(() => client.evaluate(`document.querySelector('#main') && navigator.serviceWorker.controller && document.querySelector('.mobile-status')?.textContent.includes('ready for offline')`))
      const manifest = await client.command('Page.getAppManifest')
      assert.equal(manifest.errors?.filter((e) => e.critical).length || 0, 0)
      assert.equal(JSON.parse(manifest.data).display, 'standalone')
      const keys = await client.evaluate(`(async()=>{ await fetch('/v1/private', {cache:'no-store'}); const result=[]; for(const key of await caches.keys()) for(const request of await (await caches.open(key)).keys()) result.push(request.url); return result })()`)
      assert.ok(keys.length > 3 && keys.length <= 256)
      assert.ok(keys.every((url) => !url.includes('/v1/') && !url.includes('private')))
      for (const width of [320, 390]) {
        await client.phone(width)
        const result = await client.evaluate(geometry)
        assert.equal(result.overflow, false, `${packageName} at ${width}`); assert.deepEqual(result.smallButtons, []); assert.equal(result.duplicateIds, 0); assert.equal(result.badText, false)
      }
      await client.offline(true); await client.command('Page.reload')
      try { await until(() => client.evaluate(`document.querySelector('#main') && document.querySelector('.mobile-status')?.textContent.includes('Offline demonstration')`)) }
      catch (error) { throw Error(`${packageName}: ${JSON.stringify(await client.evaluate(`({url:location.href,online:navigator.onLine,body:document.body.textContent.slice(0,1800),controlled:Boolean(navigator.serviceWorker.controller)})`))}: ${error.message}`) }
      assert.equal(await client.evaluate(`document.querySelector('#app').textContent.includes('NEVER-OFFLINE-PERSON-DATA')`), false)
      const navigation = await client.evaluate(`document.querySelector('[data-action="navigate"]')?.dataset.route`)
      if (navigation) await client.evaluate(`document.querySelector('[data-action="navigate"]').click()`)
      assert.equal((await client.evaluate(geometry)).overflow, false)
      await client.offline(false)
    } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)) }
  }
})

test('phone browser completes student request and advisor review, blocks offline decisions and reconciles an interrupted dispatch without retry', { skip: !chrome, timeout: 90000 }, async (t) => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const state = { role: 'student', proposals: [], approvals: 0, hold: false, held: null }
  const proposal = () => ({ id: 'p-mobile', revision: String(state.approvals + 1), status: state.approvals ? 'approved' : 'awaiting_approval', intent: { goal: 'Change academic plan' } })
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'mobile-governed-journey-fixture', configureServer(vite) {
    vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
      if (path.startsWith('/v1/')) {
        let raw = ''; for await (const chunk of req) raw += chunk
        const body = raw ? JSON.parse(raw) : {}
        if (path.endsWith('/auth/session')) return send({ actor: { id: `${state.role}-person`, roles: [state.role] } })
        if (path.endsWith('/ai/route')) return send({ service: { method: 'POST', path: '/v1/academics/academic-plan', label: 'Change academic plan', effect: 'propose' } })
        if (path === '/v1/academics/academic-plan' && req.method === 'POST') { assert.equal(state.role, 'student'); state.proposals.push(proposal()); return send({ proposal: state.proposals[0] }, 202) }
        if (path === '/v1/platform/proposals') return send({ proposals: state.proposals })
        if (path === '/v1/platform/inbox') return send({ queue: state.approvals ? [] : state.proposals, recent: state.approvals ? [proposal()] : [] })
        if (path === '/v1/platform/proposals/p-mobile/approve') {
          assert.equal(state.role, 'advisor'); assert.equal(body.baseRevision, '1'); assert.ok(body.rationale.length)
          state.approvals++; if (state.hold) { state.held = res; return } return send({ proposal: proposal() })
        }
        if (path === '/v1/enrollment/offer') return send({ found: false, message: 'No enrollment offer is on file.' })
        if (path === '/v1/housing/housing-request') return send({ found: false, message: 'No housing request is on file.' })
        return send({ error: { code: 'NOT_FOUND' } }, 404)
      }
      if (path !== '/mobile-probe') return next()
      const html = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><div id="app"></div><script type="module">
        import { createHost } from '@highered/ui-kernel';
        import { mountHost } from '@highered/ui-kernel/bootstrap';
        import { studentModule } from '@highered/ui-student'; import { advisorModule } from '@highered/ui-advisor';
        window.mobileStore = createHost({modules:[studentModule,advisorModule],platform:{url:location.origin,development:true,online:navigator.onLine}});
        mountHost({root:document.querySelector('#app'),store:window.mobileStore});
      </script></html>`
      res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml(path, html))
    })
  } }] })
  t.after(async () => { state.held?.destroy(); await server.close() })
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const client = await browser(t); await client.phone(320); await client.command('Page.navigate', { url: `${origin}/mobile-probe` })
  await until(() => client.evaluate(`window.mobileStore?.getState().identity.status === 'loaded' && document.querySelector('#intent-input')`))
  await client.evaluate(`window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true}))`)
  assert.equal(await client.evaluate(`window.mobileStore.getState().connection.needsRefresh`), true)
  await client.evaluate(`document.querySelector('[data-action="api-refresh"]').click()`)
  await until(() => client.evaluate(`window.mobileStore.getState().connection.needsRefresh === false`))
  await client.evaluate(`document.querySelector('#intent-input').value = 'Change academic plan'; document.querySelector('[data-form="ask"]').requestSubmit()`)
  await until(() => client.evaluate(`window.mobileStore.getState().suggestion`))
  await client.evaluate(`document.querySelector('[data-action="api-submit"]').click()`)
  await until(() => client.evaluate(`window.mobileStore.getState().submission?.status === 'loaded'`))
  assert.equal(state.proposals.length, 1)
  state.role = 'advisor'; await client.evaluate(`window.mobileStore.refresh()`)
  await until(() => client.evaluate(`document.querySelector('[data-form="api-decision"]')`))
  await client.evaluate(`document.querySelector('textarea[name="rationale"]').value='Reviewed the current policy and record.'`)
  await client.offline(true)
  await until(() => client.evaluate(`window.mobileStore.getState().connection.online === false`))
  assert.equal(await client.evaluate(`document.querySelector('button[value="approve"]').disabled`), true)
  assert.equal(await client.evaluate(`document.querySelector('textarea').value`), 'Reviewed the current policy and record.')
  assert.equal(state.approvals, 0)
  await client.offline(false)
  assert.equal(await client.evaluate(`document.querySelector('button[value="approve"]').disabled`), true)
  await client.evaluate(`document.querySelector('[data-action="api-refresh"]').click()`)
  await until(() => client.evaluate(`window.mobileStore.getState().connection.needsRefresh === false && document.querySelector('button[value="approve"]')`))
  assert.equal(await client.evaluate(`document.querySelector('textarea').value`), 'Reviewed the current policy and record.')
  state.hold = true
  await client.evaluate(`document.querySelector('[data-form="api-decision"]').requestSubmit(document.querySelector('button[value="approve"]'))`)
  await until(() => state.approvals === 1)
  await client.offline(true)
  try { await until(() => client.evaluate(`window.mobileStore.getState().connection.uncertain && !window.mobileStore.getState().busy`), 25000) } catch (error) { throw Error(JSON.stringify(await client.evaluate(`({connection:window.mobileStore?.getState().connection,busy:window.mobileStore?.getState().busy,body:document.body.textContent.slice(0,1500)})`)) + error.message) }
  assert.equal(await client.evaluate(`document.querySelector('#app').textContent.includes('The server recorded the change.')`), false)
  state.held.destroy(); state.held = null
  await client.offline(false); await client.evaluate(`document.querySelector('[data-action="api-refresh"]').click()`)
  await until(() => client.evaluate(`document.querySelector('[data-action="api-reconcile"]')`))
  assert.equal(state.approvals, 1)
  assert.equal(await client.evaluate(`document.querySelector('button[value="execute"]').disabled`), true)
  await client.evaluate(`document.querySelector('[data-action="api-reconcile"]').click()`)
  assert.equal(state.approvals, 1)
  for (const width of [320, 390]) {
    await client.phone(width)
    await client.evaluate(`document.documentElement.dir = 'rtl'; document.documentElement.style.fontSize = '200%'`)
    const result = await client.evaluate(geometry)
    assert.equal(result.overflow, false, JSON.stringify(result)); assert.deepEqual(result.smallButtons, []); assert.equal(result.duplicateIds, 0); assert.equal(result.badText, false)
  }
  if (process.env.MOBILE_SCREENSHOT_DIR) {
    mkdirSync(process.env.MOBILE_SCREENSHOT_DIR, { recursive: true })
    const screenshot = await client.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    writeFileSync(join(process.env.MOBILE_SCREENSHOT_DIR, 'advisor-phone.png'), Buffer.from(screenshot.data, 'base64'))
    await client.evaluate(`document.documentElement.dir='ltr'; document.documentElement.style.fontSize='100%'`)
    const normal = await client.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    writeFileSync(join(process.env.MOBILE_SCREENSHOT_DIR, 'advisor-phone-normal.png'), Buffer.from(normal.data, 'base64'))
  }
})

// Keep development-server probes after production-build smoke tests: Vite resolves NODE_ENV when starting a server.
test('real server identity change clears private drafts, cached answers, grants and delayed inbox responses in the composed browser', { skip: !chrome, timeout: 90000 }, async t => {
  const port = await rolloutPort(), origin = `http://127.0.0.1:${port}`
  const fixture = await rolloutFixture(t, { browserOrigin: origin })
  await fixture.seed()
  const request = async (identity, goal) => {
    const result = await fixture.call(identity, 'POST', '/v1/registration/override-request', { goal, rationale: 'Review the current published college record.' })
    assert.equal(result.status, 202)
    return result.body.proposal
  }
  const own = await request('student', 'OWN-STUDENT-REQUEST')
  const other = await request('student-other', 'OTHER-STUDENT-PRIVATE-REQUEST')
  const root = fileURLToPath(new URL('..', import.meta.url))
  const server = await createServer({ configFile: false, envDir: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port, strictPort: true }, plugins: [{ name: 'real-identity-composition-probe', configureServer(vite) {
    vite.middlewares.use(async (req, res, next) => {
      if (new URL(req.url, origin).pathname !== '/identity-probe') return next()
      const html = `<!doctype html><html lang="en"><div id="app"></div><script type="module">
        import {createHost} from '@highered/ui-kernel';import {mountHost} from '@highered/ui-kernel/bootstrap';import {suiteModules} from '/src/suite.js';
        const advisor=${JSON.stringify(fixture.tokens.advisor)};window.sessionToken=advisor;window.holdInbox=false;
        const fetchImpl=async(address,options)=>{const credential=window.sessionToken;const result=await fetch(address,{...options,headers:{...options.headers,authorization:'Bearer '+credential}});if(window.holdInbox&&credential===advisor&&new URL(address).pathname==='/v1/platform/inbox')return new Promise(resolve=>{window.releaseInbox=()=>resolve(result)});return result;};
        window.rolloutStore=createHost({modules:suiteModules,platform:{url:${JSON.stringify(fixture.url)},development:true,fetchImpl}});mountHost({root:document.querySelector('#app'),store:window.rolloutStore});
      </script></html>`
      res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml(req.url, html))
    })
  } }] })
  t.after(async () => { await server.close() })
  await server.listen()
  const client = await browser(t)
  await client.command('Page.navigate', { url: `${origin}/identity-probe` })
  try { await until(() => client.evaluate(`document.querySelector('#app')?.textContent.includes(${JSON.stringify(other.id)}) && Boolean(document.querySelector('textarea[id="reason-${own.id}"]'))`)) }
  catch (error) { throw Error(`${error.message}: ${JSON.stringify(await client.evaluate(`({app:document.querySelector('#app')?.textContent.slice(0,1800),actor:window.rolloutStore?.getState().actor,identity:window.rolloutStore?.getState().identity.status,role:window.rolloutStore?.getState().role})`))}`) }
  await client.evaluate(`window.rolloutStore.ask('Plan my next two terms')`)
  await until(() => client.evaluate(`window.rolloutStore.getState().answer?.status === 'loaded'`))
  await client.evaluate(`document.querySelector('textarea[id="reason-${own.id}"]').value='PRIVATE-ADVISOR-DRAFT';document.querySelector('#intent-input').value='PRIVATE-ADVISOR-QUESTION';window.holdInbox=true;window.oldInbox=window.rolloutStore.load();true`)
  await until(() => client.evaluate(`typeof window.releaseInbox === 'function'`))
  await client.evaluate(`window.sessionToken=${JSON.stringify(fixture.tokens.student)};window.rolloutStore.refresh()`)
  await until(() => client.evaluate(`window.rolloutStore.getState().actor?.id==='rollout-student' && window.rolloutStore.getState().resources.proposals?.status==='loaded'`))
  const clean = async () => {
    const state = await client.evaluate(`({actor:window.rolloutStore.getState().actor,answer:window.rolloutStore.getState().answer,suggestion:window.rolloutStore.getState().suggestion,grants:window.rolloutStore.getState().grants||null,resources:JSON.stringify(window.rolloutStore.getState().resources),body:document.querySelector('#app').textContent,reason:document.querySelector('textarea[id="reason-${own.id}"]')?.value,input:document.querySelector('#intent-input')?.value,denied:window.rolloutStore.setRole('advisor')})`)
    assert.equal(state.actor.id, 'rollout-student')
    assert.deepEqual(state.actor.roles, ['student'])
    assert.equal(state.answer, null); assert.equal(state.suggestion, null); assert.equal(state.grants, null)
    assert.ok(state.reason === undefined || state.reason === ''); assert.equal(state.input, '')
    assert.equal(state.denied.ok, false)
    assert.ok(!state.resources.includes(other.id))
    assert.ok(!state.body.includes(other.id))
    assert.doesNotMatch(state.body + state.resources, /OTHER-STUDENT-PRIVATE-REQUEST|PRIVATE-ADVISOR-DRAFT|PRIVATE-ADVISOR-QUESTION/)
  }
  await clean()
  await client.evaluate(`window.releaseInbox();window.oldInbox`)
  await clean()
  await client.evaluate(`window.sessionToken=${JSON.stringify(fixture.tokens['advisor-other'])};window.rolloutStore.refresh()`)
  await until(() => client.evaluate(`window.rolloutStore.getState().actor?.id==='rollout-advisor-other' && Boolean(document.querySelector('textarea[id="reason-${own.id}"]'))`))
  assert.equal(await client.evaluate(`document.querySelector('textarea[id="reason-${own.id}"]').value`), '', 'Another reviewer must not inherit the prior reviewer’s draft for the same request.')
  assert.equal(await client.evaluate(`document.querySelector('#intent-input').value`), '')
})
