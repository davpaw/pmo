import test from 'node:test'
import { randomBytes } from 'node:crypto'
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

test('Atlas challenges directly, protects the credential and restores its destination with secure cookies', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const secret = randomBytes(32).toString('base64url')
  let accepted = false, unavailable = false, retainSession = true
  const paths = []
  const api = createHttpServer((request, response) => {
    paths.push(request.url)
    response.setHeader('content-type', 'application/json')
    response.setHeader('cache-control', 'no-store')
    let status = 404, body = { error: { code: 'NOT_FOUND' } }
    if (request.url === '/v1/platform/atlas/session') {
      status = 401
      body = { error: { code: 'AUTHENTICATION_REQUIRED' } }
      if (unavailable) status = 503
      else if (request.method === 'POST' && request.headers.authorization === `Bearer ${secret}`) {
        accepted = true; status = 200; body = { authenticated: true }
        response.setHeader('set-cookie', '__Host-atlas_test_session=confirmed; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=60')
      } else if (request.method === 'GET' && accepted && retainSession && request.headers.cookie?.includes('__Host-atlas_test_session=confirmed')) {
        status = 200; body = { actor: { id: 'fixture-admin', roles: ['institution-admin'] }, authentication: 'atlas-key' }
      }
    } else if (request.url === '/v1/platform/profile') { status = 200; body = { version: 1, profile: {} } }
    response.writeHead(status); response.end(JSON.stringify(body))
  })
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve))
  t.after(() => { api.closeAllConnections(); return new Promise(resolve => api.close(resolve)) })
  const config = atlasViteConfig({ platformUrl: `http://127.0.0.1:${api.address().port}/v1/platform` })
  const server = await createServer({ ...config, root, configFile: false, server: { ...config.server, port: 0, strictPort: false }, logLevel: 'error' })
  t.after(() => server.close())
  await server.listen()
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`
  const profile = mkdtempSync(join(tmpdir(), 'highered-atlas-browser-'))
  let socket
  const child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  t.after(async () => {
    socket?.close()
    if (child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped }
    // Chrome's helper processes can still be writing to the profile for a moment after the browser exits, so retry the delete.
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  })
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const primaryPage = pages.find(page => page.type === 'page')
  socket = new WebSocket(primaryPage.webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map(), requests = [], errors = [], responses = [], navigations = []
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data)
    if (data.method === 'Page.frameNavigated' && !data.params.frame.parentId) navigations.push(data.params.frame.url)
    if (data.method === 'Network.requestWillBeSent') requests.push(data.params.request.url)
    if (data.method === 'Network.responseReceived') { const url = new URL(data.params.response.url); responses.push({ origin: url.origin, path: url.pathname, status: data.params.response.status }) }
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text)
    const resolve = pending.get(data.id)
    if (resolve) { pending.delete(data.id); resolve(data) }
  })
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    // The error is made here, at the call site, so a rejected call names the test line that made it.
    const site = new Error()
    pending.set(id, data => data.error ? reject(Error(`${method} ${JSON.stringify(data.error)}; top-level navigations so far: ${JSON.stringify(navigations)}; expression: ${String(params.expression ?? '').slice(0, 120)}; called from: ${String(site.stack).split('\n').slice(2, 6).join(' | ')}`)) : resolve(data.result))
    socket.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails))
    return result.result?.value
  }
  await call('Runtime.enable')
  await call('Network.enable')
  await call('Page.enable')
  await call('Page.navigate', { url })
  // The dev server redirects 127.0.0.1 to localhost (secure cookies), so the page is replaced while it loads. A call made during
  // that replacement is rejected with 'Inspected target navigated or closed'. Wait for the final page, tolerating only that error,
  // and only here: a navigation anywhere later in the test is a real failure and still fails it.
  const replaced = error => /Inspected target navigated or closed|Execution context was destroyed|Cannot find context/.test(error.message)
  await until(async () => { try { return (await evaluate('location.hostname + " " + document.readyState')) === 'localhost complete' } catch (error) { if (replaced(error)) return false; throw error } })
  // The page can still be replaced once more after it first reports complete (the dev server reloads when it finds new dependencies).
  // This wait only reads the page, so retrying it across that replacement is safe; every assertion below still runs on the final page.
  const dialogReady = () => until(async () => { try { return await evaluate('Boolean(document.querySelector("dialog[open] #atlas-secret-key:not(:disabled)"))') } catch (error) { if (replaced(error)) return false; throw error } })
  await dialogReady()
  assert.equal(await evaluate('location.hostname'), 'localhost')
  assert.equal(await evaluate('location.hash'), '#/atlas')
  assert.equal(await evaluate('document.activeElement.id'), 'atlas-secret-key')
  assert.equal(await evaluate('document.querySelector("#atlas-secret-key").type'), 'password')
  assert.equal(await evaluate('Boolean(document.querySelector(".atlas-matrix"))'), false)
  assert.equal(await evaluate('/session ended|connection changed|Choose an account|Sign in with your college/i.test(document.body.innerText)'), false)
  assert.equal(paths.includes('/v1/platform/auth/session'), false)
  assert.equal(await evaluate('document.querySelectorAll("select, #login-account").length'), 0)
  const leaveAndReturn = async () => {
    const other = await call('Target.createTarget', { url: 'about:blank' })
    await call('Target.activateTarget', { targetId: other.targetId })
    await until(() => evaluate('document.visibilityState === "hidden"'))
    await call('Target.activateTarget', { targetId: primaryPage.id })
    await until(() => evaluate('document.visibilityState === "visible"'))
    await call('Target.closeTarget', { targetId: other.targetId })
  }
  const submit = async key => {
    await evaluate('document.querySelector("#atlas-secret-key").focus()')
    await call('Input.insertText', { text: key })
    const button = await evaluate(`(() => { const b = document.querySelector('form[data-form="atlas-key"] button[type="submit"]'); const r = b.getBoundingClientRect(); return { disabled: b.disabled, x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
    assert.equal(button.disabled, false, 'visible Sign in button remains usable after returning to the tab')
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: button.x, y: button.y, button: 'left', clickCount: 1 })
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: button.x, y: button.y, button: 'left', clickCount: 1 })
  }
  await submit(randomBytes(32).toString('base64url'))
  await until(() => evaluate('Boolean(document.querySelector("[role=alert]"))'))
  assert.equal(await evaluate('document.activeElement.id'), 'atlas-auth-error', 'a rejected sign-in moves focus to its visible error')
  assert.equal(await evaluate('document.querySelector("#atlas-secret-key").value'), '')
  assert.equal(await evaluate('Boolean(document.querySelector(".atlas-matrix"))'), false)
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await until(() => evaluate('!document.querySelector("dialog")'))
  assert.equal(await evaluate('document.activeElement.dataset.action'), 'atlas-auth-retry')
  await evaluate('document.querySelector("[data-action=atlas-auth-retry]").click()')
  await dialogReady()
  for (const dir of ['ltr', 'rtl']) for (const scale of [1, 2]) {
    await call('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: false })
    await evaluate(`document.documentElement.dir = '${dir}'; document.documentElement.style.fontSize = '${scale * 100}%'`)
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), `${dir} ${scale}: no page overflow`)
    assert.ok(await evaluate('document.querySelector("dialog").getBoundingClientRect().width <= innerWidth'), 'dialog fits narrow viewport')
    assert.ok(await evaluate('document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth + 1'), 'dialog content fits without horizontal scrolling')
  }
  await evaluate("document.documentElement.style.fontSize = ''; document.documentElement.dir = 'ltr'")
  await leaveAndReturn()
  await submit(secret)
  await until(() => evaluate('Boolean(document.querySelector(".atlas-matrix"))'))
  assert.equal(await evaluate('location.hash'), '#/atlas')
  assert.equal(await evaluate('Boolean(document.querySelector("dialog"))'), false)
  assert.equal(await evaluate('document.cookie.includes("atlas_test")'), false)
  const cookies = (await call('Network.getCookies', { urls: [await evaluate('location.origin')] })).cookies
  assert.ok(cookies.some(cookie => cookie.name === '__Host-atlas_test_session' && cookie.secure && cookie.httpOnly))
  assert.equal(await evaluate(`JSON.stringify([location.href, localStorage, sessionStorage, document.body.innerHTML]).includes(${JSON.stringify(secret)})`), false)
  assert.equal(requests.some(path => path.includes(secret)), false)
  await evaluate(`(() => { const input = document.querySelector('#atlas-query'); input.value = 'parking'; input.dispatchEvent(new Event('change', { bubbles: true })); })()`)
  assert.equal(await evaluate('document.querySelectorAll(".atlas-rowhead").length'), 1)
  await evaluate(`(() => { const input = document.querySelector('#atlas-query'); input.value = ''; input.dispatchEvent(new Event('change', { bubbles: true })); })()`)
  for (const mode of ['roles', 'modules', 'screens', 'matrix']) {
    await evaluate(`document.querySelector('[data-action="atlas-layout"][data-mode="${mode}"]').click()`)
    assert.equal(await evaluate(`document.querySelector('[data-mode="${mode}"]').getAttribute('aria-pressed')`), 'true')
  }
  // Below 768px the host-view menu stays at the header's inline end, with a panel sized by the viewport rather than its icon.
  // From 768px the header is the brand only and the personal choices are on the Preferences page the left rail item opens (8.2.37); the rail holds no display panel.
  const keypress = async (key, code, number) => {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: number, ...(key === 'Enter' ? { text: '\r' } : {}) })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: number })
  }
  const menuFor = width => width >= 768 ? { menu: '.prefs-page', toggle: '.ds-rail [data-action="open-preferences"]', panel: '.prefs-display', header: '.ds-rail' } : { menu: '#theme-menu', toggle: '#theme-menu-toggle', panel: '.display-menu__panel', header: '.topbar--host' }
  for (const language of ['en-US', 'es-US']) {
    await evaluate(`document.querySelector('#language-select').value='${language}'; document.querySelector('#language-select').dispatchEvent(new Event('change',{bubbles:true}))`)
  for (const width of [320, 469, 938, 1280]) for (const dir of ['ltr', 'rtl']) for (const scale of [1, 2]) {
    const where = menuFor(width)
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await evaluate(`document.documentElement.dir = '${dir}'; document.documentElement.style.fontSize = '${scale * 100}%'`)
    // Changing the width and text size makes the app render again a few tens of milliseconds later, and that render replaces the control
    // that holds focus, so one Enter can land on the page body. Focus the control and press Enter again until the effect shows. The state
    // is read first so a press that worked is never repeated (Enter toggles the narrow menu), and the geometry checks below still run.
    const opened = () => evaluate(width >= 768 ? `Boolean(document.querySelector("${where.menu}")) && Boolean(document.querySelector('#page-language-select'))` : `Boolean(document.querySelector("${where.menu}")?.open)`)
    await until(async () => {
      if (await opened()) return true
      await evaluate(`document.querySelector('${where.toggle}')?.focus()`)
      await keypress('Enter', 'Enter', 13)
      await new Promise(resolve => setTimeout(resolve, 100))
      return opened()
    })
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    const geometry = await evaluate(`(() => {
      const header = document.querySelector('${where.header}'), toggle = document.querySelector('${where.toggle}'), panel = document.querySelector('${where.panel}')
      const h = header.getBoundingClientRect(), b = toggle.getBoundingClientRect(), p = panel.getBoundingClientRect(), style = getComputedStyle(header)
      return { viewport: document.documentElement.clientWidth, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        buttonEnd: '${dir}' === 'rtl' ? b.left : b.right, headerEnd: '${dir}' === 'rtl' ? h.left + parseFloat(style.paddingInlineEnd) : h.right - parseFloat(style.paddingInlineEnd),
        railLeft: h.left, railRight: h.right, toggleLeft: b.left, toggleRight: b.right, headerText: ${width >= 768} ? document.querySelector('.brand-bar').textContent.replace(/\\s+/g, '') : '',
        left: p.left, right: p.right, top: p.top, bottom: p.bottom, width: p.width,
        truncated: [...panel.querySelectorAll('select')].filter(select => { const style = getComputedStyle(select), canvas = document.createElement('canvas').getContext('2d'); canvas.font = style.font; return Math.max(...[...select.options].map(option => canvas.measureText(option.textContent).width)) > select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 24 }).map(select => select.id),
        clipped: panel.scrollWidth > panel.clientWidth + 1,
        controls: [...panel.querySelectorAll('select')].every(el => el.getBoundingClientRect().width >= p.width - 4 * parseFloat(getComputedStyle(panel).paddingInlineStart)) }
    })()`)
    const label = `${language} ${width}px ${dir} x${scale}`
    if (width >= 768) {
      assert.equal(geometry.headerText, 'HHigherEd', `${label}: the header is the brand only`)
      assert.ok(geometry.toggleLeft >= geometry.railLeft - 1 && geometry.toggleRight <= geometry.railRight + 1, `${label}: the Preferences item is in the rail ${JSON.stringify(geometry)}`)
      assert.ok(geometry.left >= geometry.railRight - 1 || geometry.right <= geometry.railLeft + 1, `${label}: the controls are on the page, not in the rail ${JSON.stringify(geometry)}`)
      assert.equal(await evaluate('document.querySelectorAll(".ds-rail [data-change=\\\"language\\\"], .ds-rail [data-change=\\\"text-size\\\"], .ds-rail [data-change=\\\"theme\\\"], .ds-rail [data-change=\\\"reduced-motion\\\"], .rail-prefs").length'), 0, `${label}: the rail holds no display, language or motion control`)
    } else {
      assert.ok(Math.abs(geometry.buttonEnd - geometry.headerEnd) <= 2, `${label}: hamburger at inline end ${JSON.stringify(geometry)}`)
    }
    assert.ok(geometry.left >= -1 && geometry.right <= geometry.viewport + 1, `${label}: panel inside viewport ${JSON.stringify(geometry)}`)
    assert.ok(geometry.width >= (width >= 768 ? 250 : Math.min(280, geometry.viewport - 50)), `${label}: readable panel width ${geometry.width}`)
    if (width >= 768) assert.deepEqual(geometry.truncated, [], `${label}: an option is truncated in the rail`)
    assert.ok(width >= 768 ? !geometry.clipped && geometry.controls : geometry.bottom <= 901 && geometry.top >= 0 && !geometry.clipped && geometry.controls, `${label}: reachable controls ${JSON.stringify(geometry)}`)
    assert.ok(geometry.overflow <= 1, `${label}: no horizontal document overflow`)
    if (width < 768) {
      await keypress('Escape', 'Escape', 27)
      assert.equal(await evaluate(`document.querySelector("${where.menu}").open`), false)
      assert.equal(await evaluate('document.activeElement.id'), where.toggle.slice(1))
    }
  }
  }
  await evaluate("document.querySelector('#language-select').value='en-US'; document.querySelector('#language-select').dispatchEvent(new Event('change',{bubbles:true})); document.documentElement.dir = 'ltr'; document.documentElement.style.fontSize = ''")
  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await evaluate("if (!document.querySelector('#page-theme-select')) document.querySelector('.ds-rail [data-action=open-preferences]').click()")
  await until(() => evaluate("Boolean(document.querySelector('#page-theme-select'))"))
  await evaluate("document.querySelector('#page-theme-select').value='midnight'; document.querySelector('#page-theme-select').dispatchEvent(new Event('change',{bubbles:true}))")
  assert.equal(await evaluate('document.documentElement.dataset.theme'), 'midnight')
  assert.equal(await evaluate('Boolean(document.querySelector("#page-theme-select"))'), true, 'changing a setting keeps the Preferences page open')
  await evaluate("document.querySelector('#page-text-size-select').value='2'; document.querySelector('#page-text-size-select').dispatchEvent(new Event('change',{bubbles:true}))")
  assert.equal(await evaluate('getComputedStyle(document.documentElement).fontSize'), '32px')
  await evaluate("document.querySelector('#page-text-size-select').value='1'; document.querySelector('#page-text-size-select').dispatchEvent(new Event('change',{bubbles:true}))")
  await evaluate("document.querySelector('#page-theme-select').value='daylight'; document.querySelector('#page-theme-select').dispatchEvent(new Event('change',{bubbles:true})); document.querySelector('#page-theme-select').focus()")
  accepted = false
  await call('Page.reload')
  await dialogReady()
  assert.equal(await evaluate('Boolean(document.querySelector(".atlas-matrix"))'), false)
  unavailable = true
  await submit(secret)
  await until(() => evaluate('Boolean(document.querySelector("[role=alert]"))'))
  assert.equal(await evaluate('Boolean(document.querySelector(".atlas-matrix"))'), false)
  assert.equal(await evaluate('document.querySelector("[role=alert]").innerText.includes("could not verify")'), true)

  unavailable = false
  retainSession = false
  await submit(secret)
  await until(() => evaluate('Boolean(document.querySelector("[role=alert]"))'))
  assert.equal(await evaluate('document.querySelector("[role=alert]").innerText.includes("key was accepted")'), true)
  assert.equal(await evaluate('Boolean(document.querySelector(".atlas-matrix"))'), false)
  assert.equal(await evaluate('document.querySelector("#atlas-secret-key").value'), '')

  // Optional verification against a real locally running platform; only a private file reference enters the test environment.
  if (process.env.ATLAS_TEST_KEY_FILE && process.env.ATLAS_TEST_URL) {
    const liveKey = readFileSync(process.env.ATLAS_TEST_KEY_FILE, 'utf8').trim()
    await call('Network.clearBrowserCookies')
    await call('Page.navigate', { url: process.env.ATLAS_TEST_URL })
    await dialogReady()
    await leaveAndReturn()
    await submit(liveKey)
    await until(() => evaluate('Boolean(document.querySelector(".atlas-matrix"))'))
    assert.equal(await evaluate('Boolean(document.querySelector("dialog"))'), false)
    assert.equal(await evaluate(`JSON.stringify([location.href, localStorage, sessionStorage, document.body.innerHTML]).includes(${JSON.stringify(liveKey)})`), false)
    const liveCookies = (await call('Network.getCookies', { urls: [process.env.ATLAS_TEST_URL] })).cookies
    assert.ok(liveCookies.some(cookie => cookie.name === '__Host-he_session' && cookie.secure && cookie.httpOnly))
  }
  assert.deepEqual(errors, [])
})
