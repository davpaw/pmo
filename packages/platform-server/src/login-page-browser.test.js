import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createOidcAuthenticator } from './oidc.js'
import { createSignIn } from './sign-in.js'
import { createStubIdentityProvider } from './stub-idp.js'
import { createPlatformServer } from './server.js'
import { createHarness } from './test-harness.js'
import { delay, launchFixtureProcess, until } from './browser-journeys.test-support.mjs'

// The front door in a real Chrome with a virtual device that has a screen lock (WebAuthn domain): the college login, the offer, the
// face unlock sign-in, a cancelled prompt, a removed device, and the layout at 320px, 200% text and right to left. No camera is used.
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((candidate) => fs.existsSync(candidate))
const freePort = () => new Promise((resolve) => { const probe = net.createServer().listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) }) })

test('front door in a real browser: offer after the college login, face unlock sign-in, standard login always there', { skip: !chrome && 'Chrome is not installed here', timeout: 120000 }, async (t) => {
  const cleanup = []
  t.after(async () => { for (const step of cleanup.reverse()) await step() })
  const port = await freePort()
  const origin = `http://localhost:${port}`
  const ISSUER = 'https://stub-idp.localhost', BASE = `${origin}/v1/platform/stub-idp`, REDIRECT = `${origin}/v1/platform/auth/callback`
  const now = () => new Date().toISOString()
  const stub = createStubIdentityProvider({ issuer: ISSUER, baseUrl: BASE, users: [{ login: 'registrar', sub: 'stub-registrar', name: 'Reg Istrar', email: 'registrar@stub.example', groups: ['stub-registrar'] }], now, clients: [{ clientId: 'c1', redirectUris: [REDIRECT] }] })
  const authenticator = createOidcAuthenticator({ issuer: ISSUER, audience: ['c1'], jwks: stub.jwks(), roleMap: { 'stub-registrar': 'registrar' }, now })
  const signIn = createSignIn({ issuer: ISSUER, clientId: 'c1', redirectUri: REDIRECT, authorizationEndpoint: `${BASE}/authorize`, tokenEndpoint: `${BASE}/token`, authenticator, sessionSecret: 'a-session-secret-that-is-long-enough-for-use', fetchImpl: stub.fetch, allowLoopbackHttp: true, now })
  const h = createHarness({ apiOptions: { signIn, stubIdentityProvider: stub, now, passkeys: { rpId: 'localhost', origins: [origin], recentLoginSeconds: 600, reloginDays: 30 }, authenticator: { authenticate: (headers) => signIn.authenticate(headers) } } })
  const server = createPlatformServer({ api: h.api })
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  cleanup.push(() => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve) }))

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-front-door-chrome-'))
  cleanup.push(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 }))
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(HIGHERED_|PLATFORM_|VITE_|PMO_AGENT_|OPENAI_|ANTHROPIC_)/.test(name)))
  const proc = launchFixtureProcess(chrome, [`--user-data-dir=${dir}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], env, os.tmpdir(), cleanup)
  const debugPort = await until(() => { try { const value = fs.readFileSync(path.join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; return /^\d+$/.test(value) && value } catch { return false } }, 'Chrome startup')
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  const socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
  cleanup.push(() => socket.close())
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  const pending = new Map(); const problems = []; let id = 0
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) { const { resolve, reject } = pending.get(message.id); pending.delete(message.id); message.error ? reject(Error(message.error.message)) : resolve(message.result) }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') problems.push(message.params.entry.text)
    if (message.method === 'Runtime.exceptionThrown') problems.push(message.params.exceptionDetails.text)
  })
  const command = (method, params = {}) => new Promise((resolve, reject) => { const next = ++id; pending.set(next, { resolve, reject }); socket.send(JSON.stringify({ id: next, method, params })) })
  const evaluate = async (expression) => { const r = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value }
  await command('Page.enable'); await command('Log.enable'); await command('Runtime.enable'); await command('Network.enable')
  await command('WebAuthn.enable')
  const { authenticatorId } = await command('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
  const go = async (url) => { await command('Page.navigate', { url }); await delay(150); await until(() => evaluate(`document.readyState === 'complete'`), `load ${url}`) }
  const visible = (state) => evaluate(`(() => { const el = document.querySelector('[data-state="${state}"]'); return Boolean(el) && !el.hidden && el.getClientRects().length > 0 })()`)
  const url = () => evaluate('location.pathname + location.search')
  const SIGN_IN = `${origin}/v1/platform/auth/sign-in?returnTo=%2F`

  // 1. First visit: the college login is the way in; the layout holds at 320px, at 200% text and right to left; keyboard only, with a visible focus.
  await go(SIGN_IN)
  await until(() => visible('first'), 'first state')
  assert.equal(await visible('returning'), false, 'no face unlock on a device with none')
  await command('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true })
  const overflow = () => evaluate(`document.documentElement.scrollWidth - document.documentElement.clientWidth`)
  assert.ok(await overflow() <= 0, 'no sideways scroll at 320px')
  await evaluate(`document.documentElement.style.fontSize = '200%'`)
  assert.ok(await overflow() <= 0, 'no sideways scroll at 200% text')
  await evaluate(`document.documentElement.dir = 'rtl'`)
  assert.ok(await overflow() <= 0, 'no sideways scroll right to left')
  const sizes = await evaluate(`[...document.querySelectorAll('a.btn:not([hidden]), button.btn')].filter((el) => el.getClientRects().length).map((el) => el.getBoundingClientRect().height)`)
  assert.ok(sizes.length && sizes.every((height) => height >= 44), `every visible control is at least 44px tall (${sizes})`)
  await evaluate(`document.documentElement.style.fontSize = ''; document.documentElement.dir = 'ltr'`)
  await command('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false })
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  const focus = await evaluate(`(() => { const el = document.activeElement; const style = getComputedStyle(el); return { tag: el.tagName, label: el.closest('label') && el.closest('label').textContent, outline: style.outlineStyle, width: style.outlineWidth } })()`)
  assert.equal(focus.tag, 'SELECT', 'with the simulated sign-in the first stop is the drop-down of people')
  assert.match(focus.label, /Sign in as/, 'it has a visible label')
  assert.notEqual(focus.outline, 'none'); assert.ok(parseFloat(focus.width) >= 2, 'a visible focus ring')
  // Reduced motion stops the scan; the face is hidden from assistive technology.
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.scan')).animationName`), 'none')
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  assert.equal(await evaluate(`document.querySelector('svg').getAttribute('aria-hidden')`), 'true')

  // 2. The college login, then the offer; turning it on makes a passkey on the device.
  await evaluate(`document.querySelector('[data-state="first"] [data-pick-go]').click()`)
  // The stand-in college signs the only person in at once, as a college with a single sign-in session would.
  await until(() => visible('offer'), 'the offer after the college login')
  assert.match(await url(), /^\/v1\/platform\/auth\/sign-in\?offer=1&returnTo=%2F$/)
  assert.match(await evaluate(`document.querySelector('h1:not([hidden])') && document.querySelector('[data-state="offer"] h1').textContent`), /Turn on face unlock for this device\?/)
  await evaluate(`document.querySelector('[data-do="enroll"]').click()`)
  await until(() => visible('done'), 'face unlock is turned on')
  assert.equal(await evaluate(`localStorage.getItem('highered.faceUnlock')`), 'enrolled')
  const stored = await command('WebAuthn.getCredentials', { authenticatorId })
  assert.equal(stored.credentials.length, 1, 'the device holds the passkey')

  // 3. Skipping does not touch the session, and is not asked again: sign out the offer, come back after another login.
  await command('Network.clearBrowserCookies')
  await evaluate(`localStorage.setItem('highered.faceUnlock', 'declined')`)
  await go(`${origin}/v1/platform/auth/sign-in?offer=1&returnTo=%2F`)
  await until(async () => (await url()) === '/', 'a declined device goes straight on and is not asked again')

  // 4. A returning device: the face button leads, the college login stays beside it, and the device prompt signs in.
  await evaluate(`localStorage.setItem('highered.faceUnlock', 'enrolled')`)
  await go(SIGN_IN)
  await until(() => visible('returning'), 'the returning state')
  assert.equal(await evaluate(`document.querySelector('[data-state="returning"] .btn.primary').textContent`), 'Sign in with face unlock')
  assert.equal(await evaluate(`document.querySelector('[data-state="returning"] a.btn').textContent`), 'Use your college login')
  await command('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false })
  await evaluate(`document.querySelector('[data-do="sign-in"]').click()`)
  await until(() => visible('problem'), 'a cancelled prompt shows the plain reason')
  assert.match(await evaluate(`[...document.querySelectorAll('[data-message]')].find((el) => !el.hidden).textContent`), /cancelled the prompt|Face unlock could not sign you in/)
  assert.ok(await evaluate(`Boolean(document.querySelector('[data-state="problem"] [data-pick-go]'))`), 'the sign-in is still there')
  await command('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true })
  await evaluate(`document.querySelector('[data-state="problem"] [data-do="sign-in"]').click()`)
  await until(async () => (await url()) === '/', 'the face unlock sign-in lands on the return address')
  await go(SIGN_IN) // the API's own answers carry a policy that blocks script requests, so the calls below are made from the page
  const session = await evaluate(`fetch('/v1/platform/auth/session', { credentials: 'same-origin' }).then(async (r) => ({ status: r.status, body: await r.json() }))`)
  assert.equal(session.status, 200)
  assert.deepEqual(session.body.actor.roles, ['registrar'])

  // 5. A removed device can no longer sign in: the page says so, clears its own hint and leaves the college login.
  const list = await evaluate(`fetch('/v1/platform/auth/passkeys', { credentials: 'same-origin' }).then((r) => r.json())`)
  assert.equal(list.passkeys.length, 1)
  const removed = await evaluate(`fetch('/v1/platform/auth/passkeys/remove', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: ${JSON.stringify(list.passkeys[0].id)} }) }).then((r) => r.status)`)
  assert.equal(removed, 200)
  await command('Network.clearBrowserCookies')
  await go(SIGN_IN)
  await until(() => visible('returning'), 'the device still believes it has face unlock')
  await evaluate(`document.querySelector('[data-do="sign-in"]').click()`)
  await until(() => visible('problem'), 'the removed passkey is refused')
  assert.equal(await evaluate(`localStorage.getItem('highered.faceUnlock')`), null)
  assert.equal((await evaluate(`fetch('/v1/platform/auth/session', { credentials: 'same-origin' }).then((r) => r.status)`)), 401)

  assert.deepEqual(problems.filter((text) => /Content Security Policy|Refused to/i.test(text)), [], 'the nonce script and style run under the header')
})
