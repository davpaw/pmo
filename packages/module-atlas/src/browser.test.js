import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'vite'
import { atlasViteConfig } from '../vite.config.js'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })
const until = async fn => { for (let n = 0; n < 400; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Atlas browser did not settle') }

test('standalone Atlas opens, filters, switches layouts and restores drawer focus at narrow widths and in RTL', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const server = await createServer({ root, configFile: join(root, 'vite.config.js'), server: { host: '127.0.0.1', port: 0, strictPort: false }, define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify('') }, logLevel: 'error' })
  t.after(() => server.close())
  await server.listen()
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`
  const profile = mkdtempSync(join(tmpdir(), 'highered-atlas-browser-'))
  let socket
  const child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  t.after(async () => {
    socket?.close()
    if (child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped }
    rmSync(profile, { recursive: true, force: true })
  })
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map(), requests = [], errors = [], responses = []
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data)
    if (data.method === 'Network.requestWillBeSent') requests.push(data.params.request.url)
    if (data.method === 'Network.responseReceived') { const url = new URL(data.params.response.url); responses.push({ origin: url.origin, path: url.pathname, status: data.params.response.status }) }
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text)
    const resolve = pending.get(data.id)
    if (resolve) { pending.delete(data.id); resolve(data) }
  })
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    pending.set(id, data => data.error ? reject(Error(JSON.stringify(data.error))) : resolve(data.result))
    socket.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails))
    return result.result?.value
  }
  await call('Runtime.enable')
  await call('Network.enable')
  await call('Page.navigate', { url })
  await until(() => evaluate('Boolean(document.querySelector(".atlas-matrix"))')).catch(async error => { throw Error(`${error.message}: ${JSON.stringify(errors)}; ${await evaluate('document.body.innerText')}`) })
  assert.equal(await evaluate('location.hash'), '#/atlas')
  assert.equal(requests.some(path => /ui-suite|ui-student|ui-advisor|ui-registrar/.test(path)), false, 'no role or suite source loaded')
  await evaluate(`(() => { const input = document.querySelector('#atlas-query'); input.value = 'parking'; input.dispatchEvent(new Event('change', { bubbles: true })); })()`)
  assert.equal(await evaluate('document.querySelectorAll(".atlas-rowhead").length'), 1)
  await evaluate(`(() => { const input = document.querySelector('#atlas-query'); input.value = ''; input.dispatchEvent(new Event('change', { bubbles: true })); })()`)
  for (const mode of ['roles', 'modules', 'screens', 'packages', 'matrix']) {
    await evaluate(`document.querySelector('[data-action="atlas-layout"][data-mode="${mode}"]').click()`)
    assert.equal(await evaluate(`document.querySelector('[data-mode="${mode}"]').getAttribute('aria-pressed')`), 'true')
  }
  for (const dir of ['ltr', 'rtl']) for (const scale of [1, 2]) {
    await call('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: false })
    await evaluate(`document.documentElement.dir = '${dir}'; document.documentElement.style.fontSize = '${100 * scale}%'; document.querySelector('.atlas-cell').focus(); document.querySelector('.atlas-cell').click()`)
    assert.equal(await evaluate('document.activeElement.id'), 'drawer-close')
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    assert.equal(await evaluate('Boolean(document.querySelector(".drawer"))'), false)
    assert.equal(await evaluate('document.activeElement.classList.contains("atlas-cell")'), true)
    assert.ok(await evaluate('document.documentElement.scrollWidth - innerWidth <= 1'), `${dir} at ${scale * 100}% text has no page overflow: ${await evaluate('JSON.stringify([...document.querySelectorAll("#app *")].filter(el => !el.closest(".atlas-scroll") && el.getBoundingClientRect().right > innerWidth + 1).slice(0,8).map(el => [el.tagName, el.className, el.getBoundingClientRect().width]))')}`)
  }
  assert.deepEqual(errors, [])

  // Exercise the endpoint-shaped shared configuration that previously duplicated /v1/platform.
  const paths = []
  let apiOrigin
  const api = createHttpServer((request, response) => {
    response.setHeader('access-control-allow-origin', request.headers.origin || '*')
    response.setHeader('access-control-allow-credentials', 'true')
    response.setHeader('access-control-allow-headers', 'authorization')
    if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return }
    paths.push(request.url)
    const parameters = new URL(request.url, 'http://fixture.local').searchParams
    const cookies = request.headers.cookie || ''
    const cookie = name => `${name}=confirmed; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60`
    const redirect = (location, setCookie) => { response.writeHead(302, { location, ...(setCookie ? { 'set-cookie': setCookie } : {}) }); response.end() }
    if (request.url.startsWith('/v1/platform/auth/login')) return redirect(`${apiOrigin}/v1/platform/stub-idp/authorize?redirect_uri=${encodeURIComponent('http://127.0.0.1:5180/v1/platform/auth/callback')}${parameters.get('login_hint') === 'admin' ? '&login_hint=admin' : ''}`, cookie('__Host-atlas_test_binding'))
    if (request.url.startsWith('/v1/platform/stub-idp/authorize') && parameters.get('login_hint') === 'admin' && cookies.includes('__Host-atlas_test_binding=confirmed')) return redirect('http://127.0.0.1:5180/v1/platform/auth/callback')
    if (request.url.startsWith('/v1/platform/stub-idp/authorize?redirect_uri=')) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'" })
      response.end(`<h1>Choose an account</h1><a id="test-admin" href="${apiOrigin}/v1/platform/stub-idp/authorize?login_hint=admin">Fixture administrator</a>`)
      return
    }
    if (request.url === '/v1/platform/stub-idp/authorize?login_hint=admin' && cookies.includes('__Host-atlas_test_binding=confirmed')) return redirect('http://127.0.0.1:5180/v1/platform/auth/callback')
    if (request.url === '/v1/platform/auth/callback' && cookies.includes('__Host-atlas_test_binding=confirmed')) return redirect('/#/atlas', cookie('__Host-atlas_test_session'))
    response.setHeader('content-type', 'application/json')
    if (request.url === '/v1/platform/auth/session' && cookies.includes('__Host-atlas_test_session=confirmed')) {
      response.writeHead(200); response.end(JSON.stringify({ actor: { id: 'fixture-admin', roles: ['institution-admin'] } })); return
    }
    if (request.url === '/v1/platform/profile') { response.writeHead(200); response.end(JSON.stringify({ version: 1, profile: {} })); return }
    response.writeHead(request.url === '/v1/platform/auth/session' ? 401 : 404)
    response.end(JSON.stringify({ error: { code: request.url === '/v1/platform/auth/session' ? 'AUTHENTICATION_REQUIRED' : 'NOT_FOUND' } }))
  })
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve))
  t.after(() => { api.closeAllConnections(); return new Promise(resolve => api.close(resolve)) })
  apiOrigin = `http://127.0.0.1:${api.address().port}`
  const config = atlasViteConfig({ platformUrl: `${apiOrigin}/v1/platform` })
  const configured = await createServer({ ...config, root, configFile: false, server: { ...config.server, port: 0, strictPort: false }, define: {
    ...config.define,
    'import.meta.env.VITE_PLATFORM_DEV_TOKEN': JSON.stringify(''),
  }, logLevel: 'error' })
  t.after(() => configured.close())
  await configured.listen()
  const configuredOrigin = `http://localhost:${configured.httpServer.address().port}`
  await call('Page.navigate', { url: `http://127.0.0.1:${configured.httpServer.address().port}/` })
  await until(() => paths.length && evaluate(`Boolean(document.querySelector('a[href*="/auth/login"]'))`))
  assert.deepEqual(paths, ['/v1/platform/auth/session'])
  const login = new URL(await evaluate(`document.querySelector('a[href*="/auth/login"]').href`))
  assert.equal(`${login.origin}${login.pathname}`, `${configuredOrigin}/v1/platform/auth/login`)
  assert.equal(await evaluate('Boolean(document.querySelector(".atlas-matrix"))'), false, 'configured mode does not show Atlas before authentication')
  assert.equal(await evaluate('location.origin'), configuredOrigin, 'IP entry redirects to the canonical localhost origin')
  await evaluate(`document.querySelector('a[href*="/auth/login"]').click()`)
  await until(() => evaluate('Boolean(document.querySelector("#login-account"))'))
  assert.equal(await evaluate('document.querySelector("#login-account").value'), 'Ian Admin')
  assert.equal(await evaluate('document.querySelectorAll("form").length'), 1)
  assert.equal(await evaluate('document.querySelectorAll("a[href*=login_hint], select").length'), 0, 'no list of other accounts')
  await evaluate('document.querySelector("form button[type=submit]").click()')
  await until(() => evaluate('Boolean(document.querySelector(".atlas-matrix"))'))
  assert.equal(await evaluate('location.origin + location.hash'), `${configuredOrigin}#/atlas`)
  assert.equal(await evaluate('document.cookie.includes("atlas_test")'), false, 'authentication cookies remain HttpOnly')
  const cookies = (await call('Network.getCookies', { urls: [configuredOrigin] })).cookies
  assert.ok(cookies.some(cookie => cookie.name === '__Host-atlas_test_session' && cookie.secure && cookie.httpOnly))
  assert.deepEqual(errors, [])

  if (process.env.ATLAS_TEST_SIMULATED_SIGN_IN === '1') {
    await call('Page.navigate', { url: 'http://localhost:5200/' })
    await until(() => evaluate(`Boolean(document.querySelector('a[href*="/auth/login"]'))`))
    await evaluate(`document.querySelector('a[href*="/auth/login"]').click()`)
    await until(() => evaluate('Boolean(document.querySelector("#login-account"))'))
    assert.equal(await evaluate('document.querySelector("#login-account").value'), 'Ian Admin')
    assert.equal(await evaluate('document.body.innerText.includes("Local demonstration sign-in")'), true, 'live check is limited to the local simulated provider')
    await evaluate('document.querySelector("form button[type=submit]").click()')
    await until(() => evaluate('Boolean(document.querySelector(".atlas-matrix"))')).catch(async error => {
      const cookieMeta = (await call('Network.getCookies', { urls: ['http://localhost:5200/'] })).cookies.map(({ name, domain, secure, httpOnly }) => ({ name, domain, secure, httpOnly }))
      throw Error(`${error.message}: ${await evaluate('JSON.stringify({origin: location.origin, path: location.pathname, body: document.body.innerText.slice(0, 1200)})')}; responses ${JSON.stringify(responses.filter(response => response.path.startsWith('/v1/')).slice(-10))}; cookie flags ${JSON.stringify(cookieMeta)}`)
    })
    assert.equal(await evaluate('location.origin + location.hash'), 'http://localhost:5200#/atlas')
    assert.deepEqual(errors, [])
    console.log('Verified the actual local simulated sign-in and return to Atlas on localhost:5200')
  }
})
