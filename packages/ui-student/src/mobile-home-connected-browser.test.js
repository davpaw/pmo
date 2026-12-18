import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.27.54: the student's mobile home in the connected host (a platform URL answered by this page with synthetic fields), through the
// real bootstrap, in real Chrome. Every card is drawn from a field the platform returned, none is labelled demonstration, and a denied read withholds its card.
const probe = async () => {
  window.addEventListener('unhandledrejection', (event) => { window.probeError = String(event.reason?.stack || event.reason) })
  window.addEventListener('error', (event) => { window.probeError = String(event.message) })
  const query = new URL(location.href).searchParams
  const language = query.get('language'), dir = query.get('dir'), textSize = Number(query.get('size')), deny = query.get('deny') === '1'
  document.documentElement.dir = dir
  const { studentModule } = await import('/src/index.js')
  const home = studentModule.platform.routes.home
  const soon = new Date(Date.now() + 10 * 864e5).toISOString()
  const fields = {
    'highered.registration.schedule': { found: true, credits: 4, canRegister: true, meetings: ['M', 'Tu', 'W', 'Th', 'F', 'Sa', 'Su'].map((day, index) => ({ id: `m${index}`, courseId: 'BIO 210', days: [day], start: '23:59', end: '23:59' })), waitlist: [], holds: [] },
    'highered.finances.account-balance': { found: true, balanceCents: 45025, charges: [{ id: 'c1', description: 'Tuition', amountCents: 45025 }], credits: [], plan: { installments: 3, paid: 0, installmentCents: 15008, nextDueAt: '2030-11-15' } },
    'highered.enrollment.offer': { found: true, offerId: 'o-9', status: 'open', deadline: soon, depositCents: 25000, tasks: {} },
    proposals: { proposals: [{ id: 'p1', status: 'awaiting_approval' }, { id: 'p2', status: 'awaiting_approval' }, { id: 'p3', status: 'executed' }] },
    'highered.academics.degree-progress': { found: true, major: 'Biology', creditsEarned: 100, creditsToGraduate: 120, creditsLeft: 20, coreRequired: 10, coreDone: 6, coreRemaining: [] },
  }
  const byPath = Object.fromEntries(home.map((resource) => [resource.path, resource.id]))
  const original = window.fetch.bind(window)
  window.platformCalls = []
  const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  window.fetch = async (url, options = {}) => {
    if (!String(url).startsWith('https://college.example')) return original(url, options)
    const path = new URL(url).pathname
    window.platformCalls.push(path)
    if (path.endsWith('session')) return answer({ actor: { id: 'synthetic-student', roles: ['student'] } })
    const id = byPath[path]
    if (id === 'highered.finances.account-balance' && deny) return answer({ error: { code: 'ROLE_REQUIRED' } }, 403)
    return id && fields[id] ? answer({ data: fields[id] }) : answer({ data: { found: false } })
  }
  const { bootstrap } = await import('@highered/ui-kernel/bootstrap')
  localStorage.clear()
  const store = bootstrap({ modules: [studentModule], platformUrl: 'https://college.example', root: document.querySelector('#app') })
  await store.ready
  store.setPreferences({ language, locale: language, dir, textSize })
  window.probeStore = store
  window.probeReady = true
}

for (const width of [320, 390, 767]) test(`the student mobile home in the connected host at ${width}px, in two languages, both directions and 200% text, in a real browser`, { skip: !chrome, timeout: 240000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'mobile-home-connected-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/mobile-home-connected-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/mobile-home-connected-probe', '<!doctype html><html lang="en-US"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-mobile-connected-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen(); const appPort = server.httpServer.address().port
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 600; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => { const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text); return result.value }
  const open = async (language, dir, size, deny, expected) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await call('Page.navigate', { url: `http://127.0.0.1:${appPort}/mobile-home-connected-probe?language=${language}&dir=${dir}&size=${size}&deny=${deny ? 1 : 0}` })
    await until(async () => { if (await evaluate('window.probeReady === true')) return true; const failed = await evaluate('window.probeError || ""'); if (failed) throw Error(failed); return false }).catch(async error => { throw Error(`${error.message}: ${await evaluate('String(window.probeError) + " || " + document.body.innerText.slice(0, 600)')}`) })
    // The cards read the platform: wait until every shown card has its field (no card still says it is loading or not available).
    await until(async () => evaluate(`(() => { const cards = [...document.querySelectorAll('.mobile-card .ds-summary')]; return cards.length === ${expected} && cards.every(card => !/not available yet|aún no está disponible/.test(card.textContent)) })()`)).catch(async error => { throw Error(`${error.message}: ${await evaluate('window.platformCalls.join(" ") + " || " + document.querySelector("#app").innerText.slice(0, 900)')}`) })
  }
  const inspect = `(() => {
    const visible = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
    const root = document.querySelector('#app')
    const bad = [...root.querySelectorAll('*')].filter((el) => visible(el) && (el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1)).slice(0, 3).map((el) => el.tagName + '.' + el.className)
    const named = [...root.querySelectorAll('button, input:not([type=hidden]), select')].filter(visible).filter((el) => !(el.labels?.length || el.textContent.trim() || el.getAttribute('aria-label'))).map((el) => el.outerHTML.slice(0, 80))
    return { shell: Boolean(root.querySelector('.ds-mobile')), compact: Boolean(root.querySelector('.compact-topbar')), h1: [...root.querySelectorAll('h1')].filter(visible).length, overflow: document.documentElement.scrollWidth - innerWidth, bad, named,
      ids: [...root.querySelectorAll('[id]')].map((el) => el.id).filter((id, i, all) => all.indexOf(id) !== i), dir: document.documentElement.dir,
      summaries: Object.fromEntries([...root.querySelectorAll('.mobile-card')].map((card) => [card.dataset.cardId, card.querySelector('.ds-summary').textContent.replace(/\\s+/g, ' ').trim()])) }
  })()`
  for (const language of ['en-US', 'es-US']) for (const dir of ['ltr', 'rtl']) for (const size of [1, 2]) {
    const where = `${width}px ${language} ${dir} x${size}`
    await open(language, dir, size, false, 5)
    const got = await evaluate(inspect)
    assert.equal(got.shell, true, `${where}: mobile shell shown`)
    assert.equal(got.compact, false, `${where}: no compact header beside it`)
    assert.equal(got.h1, 1, `${where}: one h1`)
    assert.ok(got.overflow <= 1, `${where}: horizontal overflow ${got.overflow} ${got.bad}`)
    assert.deepEqual(got.bad, [], `${where}: nothing past the edge`)
    assert.deepEqual(got.named, [], `${where}: every control is named`)
    assert.deepEqual(got.ids, [], `${where}: no id repeats`)
    assert.equal(got.dir, dir)
    const all = Object.values(got.summaries).join(' | ')
    assert.doesNotMatch(all, /emonstrat|emostraci|1,240/, `${where}: a connected card carries no demonstration figure or label: ${all}`)
    const spanish = language === 'es-US'
    assert.match(got.summaries['next-class'], /BIO 210/, `${where}: next class from the schedule read`)
    assert.match(got.summaries.balance, /450\.25/, `${where}: balance from the account read`)
    assert.match(got.summaries.offer, spanish ? /Necesita una respuesta antes del .+250\.00/ : /Needs an answer by .+\$250\.00/, `${where}: offer from the offer read`)
    assert.match(got.summaries.decision, spanish ? /2 solicitudes esperan una decisión/ : /2 requests are waiting for a decision/, `${where}: decisions from the proposals read`)
    assert.match(got.summaries.degree, spanish ? /20 créditos/ : /20 credits left/, `${where}: degree from the audit read`)
  }
  // A read the platform denied withholds its card and says so; the others still show.
  await open('en-US', 'ltr', 2, true, 4)
  const denied = await evaluate(inspect)
  assert.deepEqual(Object.keys(denied.summaries).sort(), ['decision', 'degree', 'next-class', 'offer'])
  assert.ok(denied.overflow <= 1 && denied.h1 === 1)
  assert.match(await evaluate("document.querySelector('#app').innerText"), /not shown because your role/)
})
