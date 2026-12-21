import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.30.2: the student's Requests screen, connected to a platform that returns proposals, in a real browser.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async (fn, label) => { for (let n = 0; n < 400; n++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error(label) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const mode = new URL(location.href).searchParams.get('mode')
    const { requestResources, apiRequests } = await import('/src/index.js')
    const { createHost, defineModule, roleOf } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const studentLike = defineModule({
      headerLayout: 'rail', id: 'student', role: roleOf('student', 'requests'), routes: [{ id: 'requests', label: 'Requests', icon: 'R' }], views: { requests: () => '' }, reads: {}, grants: [], tour: [],
      platform: { roles: ['student'], domain: { ...apiRequests, viewState: true }, routes: { requests: mode === 'types' ? [requestResources.proposals, { ...requestResources.requestTypes, quiet: true }] : [requestResources.proposals] } },
    })
    const words = { 'en-US': { title: /Your requests|Change requests/, draft: 'Draft my request', empty: /no requests yet/, kinds: 'Start a request', due: /Decision due/, sent: /Sent to the assistant/, what: 'What changes' }, 'es-US': { title: /Your requests|Change requests/, draft: 'Redactar mi solicitud', empty: /Todavía no tiene solicitudes\./, kinds: 'Iniciar una solicitud', due: /Decisión para el/, sent: /Enviado al asistente/, what: 'Qué cambia' } }
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'ltr'], ['es-US', 'rtl'], ['en-US', 'rtl']]) {
      const label = `${language}/${dir}/${mode}`, w = words[language]
      localStorage.clear(); const old = document.querySelector('#app'); old.replaceWith(old.cloneNode(false)); document.documentElement.dir = dir
      const store = createHost({ modules: [studentLike], preferences: { language, locale: language, timeZone: 'UTC', textSize: 2, dir }, platform: { url: location.origin, development: true, online: navigator.onLine } })
      await store.ready
      mountHost({ root: document.querySelector('#app'), store })
      check(store.getState().remote === true, `${label}: not connected`)
      store.navigate('requests')
      await until(() => document.querySelector('[data-requests-screen=connected]'), `${label}: the screen did not draw`)
      const fits = step => check(document.documentElement.scrollWidth <= innerWidth + 1, `${label}/${step}: horizontal overflow (${document.documentElement.scrollWidth} > ${innerWidth})`)
      const named = step => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}/${step}: an unnamed control`) }
      const text = () => document.querySelector('#main').textContent
      // The connected shell draws the route's card heading (h2) and no h1 (owned by ui-kernel and the module); this screen adds no h1 and never skips a level.
      const levels = [...document.querySelectorAll('#main h1, #main h2, #main h3, #main h4, #main h5, #main h6')].map(h => Number(h.tagName[1]))
      check(document.querySelectorAll('#app h1').length <= 1 && levels.every((level, index) => index === 0 || level <= levels[index - 1] + 1), `${label}: heading levels ${levels.join(',')}`)
      check(!/Try: switch to computer science|No requests yet/.test(text()), `${label}: the canned example is shown`)
      if (mode === 'empty') {
        check(w.empty.test(text()), `${label}: no empty state`)
        const kinds = document.querySelectorAll('[data-request-kind]')
        check(kinds.length === 8, `${label}: ${kinds.length} kinds`)
        for (const kind of kinds) check(kind.querySelector('button[data-action=ask-preset]')?.dataset.text.length > 5, `${label}: a kind has no prefilled ask`)
        check(document.querySelector('[data-requests-start] h2')?.textContent.includes(w.kinds), `${label}: kinds not in the student's language`)
      } else if (mode === 'types') {
        const pills = [...document.querySelectorAll('[data-request-kind]')]
        check(pills.length === 3 && pills.map(pill => pill.dataset.requestKindType).join() === 'ask,ticket,change', `${label}: the pills are not the college's three active types (${pills.length})`)
        check(!/IT help desk|Ayuda de TI/.test(text()), `${label}: a retired type is shown`)
        check(pills.every(pill => pill.querySelector('[data-request-tag]')) && document.querySelector('[data-request-legend]') && document.querySelector('[data-request-try]'), `${label}: the tags, legend or hint are missing`)
        check(pills[0].textContent.includes(language === 'es-US' ? 'Qué hay de cena' : "What's for dinner"), `${label}: the pill words are not in the student's language`)
        check(pills.every(pill => pill.dataset.requestKindType === 'ask' ? pill.querySelector('button[data-action=ask-answer]')?.dataset.id === 'dinner' : pill.dataset.requestKindType === 'ticket' ? pill.querySelector('button[data-action=ticket-open]')?.dataset.id === 'room-issue' : pill.querySelector('button[data-action=ask-preset]')?.dataset.text.length > 3), `${label}: a pill has no prefilled words or no answer`)
      } else {
        check(w.due.test(text()), `${label}: the due line is missing`)
        check(document.querySelector('[data-requests-group=waiting] [data-request-line]') && /Registrar|registro académico|registrar/i.test(document.querySelector('[data-requests-group=waiting] [data-request-line]').textContent), `${label}: who decides is missing`)
        check(document.querySelectorAll('[data-requests-group]').length >= 2 && document.querySelectorAll('[data-request] [data-request-ref]').length >= 2, `${label}: the groups or the references are missing`)
        check(!/schemaVersion|intentId|agentId|workUnitId|Request, policy and audit details/.test(text()), `${label}: a record field name shows by default`)
      }
      if (mode === 'types') {
        // An ask is answered at once, from its source, below the list; asking again after the college disconnects the feed says so and shows no facts.
        document.querySelector('button[data-action=ask-answer]').click()
        await until(() => document.querySelector('[data-ask-answer=answered]'), `${label}: no answer`)
        check(/Soup/.test(text()) && document.querySelector('[data-ask-source]')?.textContent.includes('dining.menu') && /\d/.test(document.querySelector('[data-ask-source]').textContent), `${label}: the answer does not name its source and time`)
        check(document.querySelector('[data-ask-answer]').textContent.includes(language === 'es-US' ? 'Respuesta al instante' : 'Answered at once'), `${label}: the answer is not in the student's language`)
        check(!document.querySelector('[data-request-draft]') && (await (await fetch('/__log')).json()).every(item => item.method === 'GET'), `${label}: an ask made a draft or sent something`)
        fits('answer'); named('answer')
        document.querySelector('[data-ask-answer] button[data-action=ask-answer]').click()
        await until(() => document.querySelector('[data-ask-answer=not-connected]'), `${label}: no not-connected answer`)
        check(!document.querySelector('[data-ask-answer] dl') && !document.querySelector('[data-ask-answer]').textContent.includes('Soup'), `${label}: facts are shown for a source that is not connected`)
        fits('not-connected'); named('not-connected')
      }
      if (mode === 'types') {
        // A ticket pill opens the short form; empty fields are refused where they are; a sent ticket shows its reference and then appears in the student's list.
        document.querySelector('button[data-action=ticket-open]').click()
        await until(() => document.querySelector('[data-ticket-form]'), `${label}: the ticket form did not open`)
        check(document.querySelectorAll('[data-ticket-form] textarea').length === 3 && document.querySelector('[data-ticket-form]').textContent.includes('Residence life'), `${label}: the form fields or the office are missing`)
        fits('ticket-form'); named('ticket-form')
        document.querySelector('form[data-form=service-ticket]').requestSubmit()
        await until(() => document.querySelector('[data-ticket-form] .ds-field__error'), `${label}: empty fields were not refused`)
        check(!(await (await fetch('/__log')).json()).some(item => item.method === 'POST'), `${label}: an empty ticket was sent`)
        document.querySelector('#ticket-what').value = 'The heater does not turn on'
        document.querySelector('#ticket-where').value = 'Maple Hall, room 214'
        document.querySelector('#ticket-detail').value = 'Cold since Monday.'
        document.querySelector('form[data-form=service-ticket]').requestSubmit()
        await until(() => document.querySelector('[data-ticket-sent]'), `${label}: no reference after sending`)
        check(/T-[A-Z0-9]{6}/.test(document.querySelector('[data-ticket-sent]').textContent) && !document.querySelector('[data-ticket-form]'), `${label}: the reference is missing or the form stayed open`)
        await until(() => document.querySelector('[data-ticket] [data-ticket-reference]'), `${label}: the ticket is not in the list`)
        check(document.querySelector('[data-tickets]').textContent.includes(language === 'es-US' ? 'Sus tickets' : 'Your tickets') && /\d/.test(document.querySelector('[data-ticket-keep]').textContent), `${label}: the list or the retention line is missing or not in the student's language`)
        fits('ticket-list'); named('ticket-list')
        // The office's queue and one opened ticket fit the same way (drawn from fixture data).
        const { toHtml } = await import('@highered/shared-ui')
        const host = document.createElement('div'); host.id = 'office-probe'; document.querySelector('#app').append(host)
        const office = { ...store.getState(), role: 'housing-coordinator', actor: { id: 'housing-1', roles: ['housing-coordinator'] } }
        const row = { id: 'st-000001', reference: 'T-4F7K2Q', typeId: 'room-issue', office: 'residence-life', status: 'open', what: 'The heater does not turn on', where: 'Maple Hall, room 214', detail: 'Cold since Monday.', notes: [{ at: '2026-12-20T15:00:00Z', text: 'A technician is booked.' }], createdAt: '2026-12-20T14:14:00Z', updatedAt: '2026-12-20T15:00:00Z', studentId: 'student-1' }
        host.innerHTML = toHtml(apiRequests.render('inbox', { actorId: 'housing-1', queue: [], recent: [], ticketQueue: [row, { ...row, id: 'st-000002', status: 'in-progress', reference: 'T-7C1D9A' }] }, office)) + toHtml(apiRequests.render('detail', { ticket: row }, office))
        check(host.querySelector('[data-ticket-row]') && host.querySelector('[data-ticket-detail] form[data-form=ticket-office]'), `${label}: the office queue or the opened ticket is missing`)
        fits('ticket-office'); named('ticket-office')
        host.remove()
        await fetch('/__reset')
      }
      fits('list'); named('list')
      // Describe a change in words: a draft with labelled fields and its checks appears, and nothing is sent.
      document.querySelector('#requests-need').value = 'drop my chemistry class'
      document.querySelector('form[data-form=requests-draft]').requestSubmit()
      await until(() => document.querySelector('[data-request-draft=course]'), `${label}: no draft`)
      check(document.querySelectorAll('[data-request-draft=course] dt').length === 4 && text().includes(w.what), `${label}: the draft fields are not labelled`)
      check(document.querySelector('[data-draft-flag=missing-course]'), `${label}: the missing class is not flagged`)
      if (mode === 'open') check(document.querySelector('[data-draft-flag=conflict-open]'), `${label}: the open-request conflict is not flagged`)
      fits('draft'); named('draft')
      const before = await (await fetch('/__log')).json()
      check(!before.some(item => item.path === '/v1/platform/ai/route'), `${label}: something was sent before confirmation`)
      document.querySelector('[data-action=requests-send]').click()
      await until(() => document.querySelector('[data-request-notice=sent]'), `${label}: send did not complete`)
      const after = await (await fetch('/__log')).json()
      check(after.filter(item => item.path === '/v1/platform/ai/route').length === 1 && after.every(item => item.method === 'GET' || item.path === '/v1/platform/ai/route'), `${label}: more than the confirmed ask was sent`)
      check(w.sent.test(text()), `${label}: the sent notice is not in the student's language`)
      fits('sent'); named('sent')
      await fetch('/__reset')
    }
    result({ ok: true, mode })
  } catch (error) { result({ error: error.stack || error.message }) }
}

for (const mode of ['empty', 'open', 'types']) {
  test(`the connected Requests screen (${mode}) fits at 200% text in English and Spanish, left to right and right to left, and drafts before it sends, in a real browser`, { skip: !chrome, timeout: 120000 }, async t => {
    const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
    let log = [], asked = 0, tickets = []
    const proposals = mode !== 'open' ? [] : [
      { id: 'p1', status: 'awaiting_approval', revision: '1.1.0.0', agentId: 'agent', workUnitIds: ['highered.registration.registration-change'], intent: { goal: 'Drop MATH 120' }, createdAt: '2026-12-01T15:30:00Z', expiresAt: '2026-12-15T15:30:00Z', decision: { outcome: 'needs_approval', requiredApprovals: [{ role: 'registrar', policyId: 'a' }] }, effects: [{ workUnitId: 'highered.registration.registration-change', kind: 'outbox', notice: 'Approving records this decision and sends it to the registrar to carry out.' }], steps: [] },
      { id: 'p2', status: 'rejected', revision: '1.2.0.0', agentId: 'agent', workUnitIds: ['highered.support.appointment'], intent: { goal: 'Meet with support' }, createdAt: '2026-11-20T15:30:00Z', expiresAt: '2026-12-04T15:30:00Z', history: [{ status: 'rejected', at: '2026-11-22T10:00:00Z', detail: 'Section is closed.' }], effects: [], steps: [] },
    ]
    const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'requests-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
      if (path === '/__log') return send(log)
      if (path === '/__reset') { log = []; asked = 0; tickets = []; return send({}) }
      if (path.startsWith('/v1/')) {
        let raw = ''; for await (const chunk of req) raw += chunk
        log.push({ method: req.method, path })
        if (path.endsWith('/auth/session')) return send({ actor: { id: 'student-full', roles: ['student'] } })
        if (path === '/v1/platform/service-tickets' && req.method === 'POST') { const body = JSON.parse(raw || '{}'); const ticket = { id: 'st-000001', reference: 'T-4F7K2Q', typeId: body.typeId, office: 'residence-life', status: 'open', what: body.what, where: body.where, detail: body.detail ?? '', notes: [], createdAt: '2026-12-20T14:14:00Z', updatedAt: '2026-12-20T14:14:00Z', closedAt: null }; tickets = [ticket]; return send({ ticket }, 201) }
        if (path === '/v1/platform/proposals') return send({ proposals, serviceTickets: tickets, serviceTicketRetentionMonths: 12 })
        if (path === '/v1/platform/request-types') return send({ types: [{ id: 'dinner', kind: 'ask', source: 'dining.menu', words: { 'en-US': { title: "What's for dinner", example: 'What is for dinner?' }, 'es-US': { title: 'Qué hay de cena', example: '¿Qué hay de cena?' } } }, { id: 'room-issue', kind: 'ticket', office: 'residence-life', words: { 'en-US': { title: 'Room issue' }, 'es-US': { title: 'Problema de habitación' } } }, { id: 'housing', kind: 'change', source: 'highered.housing.housing-preference', words: { 'en-US': { title: 'Housing' }, 'es-US': { title: 'Vivienda' } } }, { id: 'it-help', kind: 'ticket', office: 'it', status: 'retired', retiredAt: '2026-12-20', words: { 'en-US': { title: 'IT help desk' }, 'es-US': { title: 'Ayuda de TI' } } }] })
        if (path === '/v1/platform/ask-answers/dinner') { asked += 1; return send({ answer: asked % 2 === 1 ? { typeId: 'dinner', source: { id: 'dining.menu', kind: 'feed', reference: 'DINING_FEED_REF' }, outcome: 'answered', readAt: '2026-12-20T17:42:00.000Z', facts: [{ label: 'Main hall', text: 'Soup, rice' }], notice: 'Labels are informational.' } : { typeId: 'dinner', source: { id: 'dining.menu', kind: 'feed', reference: 'DINING_FEED_REF' }, outcome: 'not-connected', readAt: null } }) }
        if (path === '/v1/platform/ai/route') return send({ service: { id: 'highered.registration.registration-change', label: 'Add, drop, or swap a class', effect: 'propose', method: 'POST', path: '/v1/registration/registration-change', parameters: [] } })
        return send({ error: { code: 'NOT_FOUND' } }, 404)
      }
      if (path !== '/requests-probe') return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(await vite.transformIndexHtml('/requests-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
    }) } }] })
    const profile = mkdtempSync(join(tmpdir(), 'requests-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/requests-probe?mode=${mode}` })
    const outcome = JSON.parse(await until(async () => { const value = await evaluate('document.querySelector("#result")?.textContent'); return value && value !== 'PENDING' ? value : null }))
    assert.equal(outcome.error, undefined, outcome.error)
    assert.equal(outcome.ok, true)
  })
}
