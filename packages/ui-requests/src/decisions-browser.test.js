import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.30.3: the registrar's Decisions screen, connected to a platform that returns an inbox, in a real browser.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async (fn, label) => { for (let n = 0; n < 400; n++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error(label) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const mode = new URL(location.href).searchParams.get('mode')
    const { requestResources, apiRequests } = await import('/src/index.js')
    const { createHost, defineModule, roleOf } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const roleId = mode === 'steward' ? 'data-steward' : 'registrar'
    const registrarLike = defineModule({
      headerLayout: 'rail', id: roleId, role: roleOf(roleId, 'inbox'), routes: [{ id: 'inbox', label: 'Decisions', icon: 'D' }], views: { inbox: () => '' }, reads: {}, grants: [], tour: [],
      platform: { roles: [roleId], domain: apiRequests, routes: { inbox: [requestResources.inbox] } },
    })
    const steward = mode === 'steward'
    const words = { 'en-US': { read: /Inbox read/, routed: steward ? 'Publish a report' : 'Add, drop or swap a class', draft: 'Draft a reason to approve', due: 'Decision due' }, 'es-US': { read: /Bandeja leída/, routed: steward ? 'Publicar un informe' : 'Agregar, dar de baja o cambiar una clase', draft: 'Redactar un motivo para aprobar', due: 'Decisión debida' } }
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'ltr'], ['es-US', 'rtl'], ['en-US', 'rtl']]) {
      const label = `${language}/${dir}/${mode}`, w = words[language]
      localStorage.clear(); const old = document.querySelector('#app'); old.replaceWith(old.cloneNode(false)); document.documentElement.dir = dir
      await fetch('/__reset')
      const store = createHost({ modules: [registrarLike], preferences: { language, locale: language, timeZone: 'UTC', textSize: 2, dir }, platform: { url: location.origin, development: true, online: navigator.onLine } })
      await store.ready
      mountHost({ root: document.querySelector('#app'), store })
      store.navigate('inbox')
      await until(() => document.querySelector('[data-inbox-read]'), `${label}: the screen did not draw`)
      const fits = step => check(document.documentElement.scrollWidth <= innerWidth + 1, `${label}/${step}: horizontal overflow (${document.documentElement.scrollWidth} > ${innerWidth})`)
      const named = step => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}/${step}: an unnamed control`) }
      const text = () => document.querySelector('#main').textContent
      const levels = [...document.querySelectorAll('#main h1, #main h2, #main h3, #main h4, #main h5, #main h6')].map(h => Number(h.tagName[1]))
      check(document.querySelectorAll('#app h1').length <= 1 && levels.every((level, index) => index === 0 || level <= levels[index - 1] + 1), `${label}: heading levels ${levels.join(',')}`)
      check(w.read.test(document.querySelector('[data-inbox-read]').textContent) && /2026/.test(document.querySelector('[data-inbox-read]').textContent), `${label}: what was read and when is missing`)
      if (mode === 'empty' || mode === 'steward') {
        check(document.querySelector('[data-inbox-empty]') && text().includes(w.routed) && document.querySelectorAll('[data-routed-unit]').length === (steward ? 3 : 9), `${label}: the routed kinds are missing`)
        check(steward ? !/student plan|plan de un estudiante|not listed here|no se listan/i.test(text()) : /student plan|plan de un estudiante/i.test(text()), `${label}: the student-plan sentence is wrong for this role`)
      } else {
        const facts = document.querySelector('[data-decision-facts]')
        check(facts && facts.querySelector('[data-fact=asked]').textContent === 'S100' && /Approving records this decision/.test(facts.textContent) && /2026/.test(facts.querySelector('[data-fact=due]').textContent) && facts.querySelector('[data-fact=decides]').textContent.length > 3, `${label}: the facts are missing`)
        check(document.querySelector('[data-request-reason]')?.textContent.includes('Section is closed'), `${label}: the reason of the decided request is missing`)
        fits('list'); named('list')
        const reason = document.querySelector('#reason-p1'), before = await (await fetch('/__log')).json()
        check(reason && reason.value === '', `${label}: the reason box is not empty`)
        const drafter = [...document.querySelectorAll('[data-action=requests-draft-reason]')].find(b => b.textContent.includes(w.draft))
        check(drafter, `${label}: no draft button in the registrar's language`)
        drafter.click()
        check(reason.value.includes('Drop MATH 120') && reason.value.length > 30, `${label}: the draft did not fill the reason box`)
        const afterDraft = await (await fetch('/__log')).json()
        check(afterDraft.length === before.length && !afterDraft.some(item => item.method === 'POST'), `${label}: the draft sent something`)
        reason.value = reason.value + ' Checked with the department.'
        fits('draft'); named('draft')
        document.querySelector('button[name=decision][value=approve]').click()
        await until(async () => (await (await fetch('/__log')).json()).some(item => item.method === 'POST'), `${label}: the confirmed decision was not sent`)
        const posts = (await (await fetch('/__log')).json()).filter(item => item.method === 'POST')
        check(posts.length === 1 && posts[0].path === '/v1/platform/proposals/p1/approve' && JSON.parse(posts[0].body).rationale.endsWith('Checked with the department.'), `${label}: the decision did not carry the edited reason once`)
      }
      fits('end'); named('end')
    }
    result({ ok: true, mode })
  } catch (error) { result({ error: error.stack || error.message }) }
}

for (const mode of ['empty', 'waiting', 'steward']) {
  test(`the connected Decisions screen (${mode}) fits at 200% text in English and Spanish, left to right and right to left, and records a reason only on confirmation, in a real browser`, { skip: !chrome, timeout: 120000 }, async t => {
    const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
    let log = []
    const queue = mode === 'empty' || mode === 'steward' ? [] : [{ id: 'p1', status: 'awaiting_approval', revision: '1.1.0.0', agentId: 'agent', subjectId: 'S100', workUnitIds: ['highered.registration.registration-change'], intent: { goal: 'Drop MATH 120' }, createdAt: '2026-12-14T15:30:00Z', expiresAt: '2026-12-16T15:30:00Z', decision: { outcome: 'needs_approval', requiredApprovals: [{ role: 'registrar', policyId: 'a' }] }, effects: [{ notice: 'Approving records this decision and sends it to the registrar to carry out.' }], steps: [] }]
    const recent = mode === 'empty' || mode === 'steward' ? [] : [{ id: 'p2', status: 'rejected', revision: '1.2.0.0', agentId: 'agent', subjectId: 'S200', workUnitIds: ['highered.records.record-correction'], intent: { goal: 'Correct a record' }, createdAt: '2026-12-10T15:30:00Z', expiresAt: '2026-12-24T15:30:00Z', decision: { requiredApprovals: [{ role: 'registrar' }] }, history: [{ status: 'rejected', at: '2026-12-11T10:00:00Z', detail: 'Section is closed.' }], effects: [], steps: [] }]
    const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'decisions-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
      if (path === '/__log') return send(log)
      if (path === '/__reset') { log = []; return send({}) }
      if (path.startsWith('/v1/')) {
        let raw = ''; for await (const chunk of req) raw += chunk
        log.push({ method: req.method, path, body: raw })
        if (path.endsWith('/auth/session')) return send(mode === 'steward' ? { actor: { id: 'steward-1', roles: ['data-steward'] } } : { actor: { id: 'registrar-1', roles: ['registrar'] } })
        if (path === '/v1/platform/inbox') return send({ actorId: mode === 'steward' ? 'steward-1' : 'registrar-1', queue, recent })
        if (path === '/v1/platform/proposals/p1/approve') return send({ proposal: { id: 'p1', status: 'approved' } })
        return send({ error: { code: 'NOT_FOUND' } }, 404)
      }
      if (path !== '/decisions-probe') return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(await vite.transformIndexHtml('/decisions-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
    }) } }] })
    const profile = mkdtempSync(join(tmpdir(), 'decisions-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/decisions-probe?mode=${mode}` })
    const outcome = JSON.parse(await until(async () => { const value = await evaluate('document.querySelector("#result")?.textContent'); return value && value !== 'PENDING' ? value : null }))
    assert.equal(outcome.error, undefined, outcome.error)
    assert.equal(outcome.ok, true)
  })
}
