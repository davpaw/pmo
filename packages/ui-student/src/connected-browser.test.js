import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Steps 8.46.5: the connected Home acts on the acceptance workflow in a real browser. The server is a fixture that records what is sent.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const until = async fn => { for (let n = 0; n < 300; n++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)) } throw Error('The page did not settle') }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' }, platform: { url: location.origin, development: true, online: navigator.onLine } })
    window.connectedStore = store
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    // Below 768px the connected landing route is the shared mobile shell (8.2.11): the AI section and the student's cards. The Home workflow below is drawn from 768px up.
    if (W < 768) {
      await until(() => document.querySelector('.ds-mobile'))
      check(document.querySelectorAll('h1').length === 1 && !document.querySelector('.compact-topbar') && !document.querySelector('[data-connected-offer]'), 'The phone landing is not the mobile shell alone')
      await until(() => document.querySelector('[data-card-id=offer] [data-action=navigate][data-route=registration]'))
      for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 1], ['en-US', 'rtl', 2], ['es-US', 'rtl', 2]]) {
        store.setPreferences({ language, dir, textSize }); await frame()
        check(innerWidth === W && document.documentElement.scrollWidth <= W + 1, `mobile shell ${language}/${dir}/${textSize}: horizontal overflow at ${W}px`)
        check(document.querySelector('#intent-input') && document.querySelector('[data-card-id=offer] [data-action=ask-preset]'), `mobile shell ${language}/${dir}/${textSize}: the ask or the offer card is missing`)
      }
      result({ ok: true, width: innerWidth, posted: await (await fetch('/fixture/posts')).json() })
      return
    }
    await until(() => document.querySelector('[data-connected-offer]'))
    const fits = label => { check(innerWidth === W && document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (viewport ${innerWidth}, content ${document.documentElement.scrollWidth}; wide: ${[...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > W + 1 || el.getBoundingClientRect().left < -1).slice(0, 4).map(el => el.tagName + '.' + el.className + '/' + (el.id || el.dataset.action || el.name || '')).join(' | ')})`) }
    const card = () => document.querySelector('[data-connected-offer]')
    const named = label => { for (const control of card().querySelectorAll('input:not([type=hidden]), select, button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const click = selector => { const el = card().querySelector(selector); check(el, `missing ${selector}`); el.click() }
    check(card().dataset.connectedOffer === 'open' && card().querySelector('[data-acceptance=open]'), 'Home does not show the open offer')
    // Home shows one card for the requests that need attention (8.27.59), in both languages and directions, with no floating links.
    await until(() => document.querySelector('[data-home-requests]'))
    for (const [language, dir, textSize, title, open] of [['en-US', 'ltr', 1, 'Needs your attention', 'Open this request'], ['es-US', 'ltr', 1, 'Requiere su atención', 'Abrir esta solicitud'], ['en-US', 'rtl', 2, 'Needs your attention', 'Open this request'], ['es-US', 'rtl', 2, 'Requiere su atención', 'Abrir esta solicitud']]) {
      store.setPreferences({ language, dir, textSize }); await frame()
      const home = document.querySelector('[data-home-requests]'), label = `home requests ${language}/${dir}/${textSize}`
      check(home && home.textContent.includes(title) && home.querySelectorAll('[data-home-request]').length === 2, `${label}: the card is missing or counts the decided request`)
      check([...home.querySelectorAll('button')].every(button => button.textContent.includes(open)), `${label}: a request does not open`)
      check(!/See all my requests|Start another request|Ver todas mis solicitudes|Iniciar otra solicitud/.test(document.body.textContent), `${label}: a floating request link is still shown`)
      check(innerWidth === W && document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px`)
    }
    store.setPreferences({ language: 'en-US', dir: 'ltr', textSize: 1 }); await frame()
    fits('offer'); named('offer')
    check(!card().querySelector('[name=smsOn]') && !card().querySelector('#sms-number'), 'Text reminders are not on the connected Home offer')
    click('[data-action="offer-ask"][data-decision="accept"]'); await frame()
    check(card().querySelector('[data-offer-confirm="accept"]'), 'No confirmation before accepting')
    fits('confirm')
    click('[data-action="offer-confirm"]')
    await until(() => document.querySelector('[data-connected-notice="sent"]'))
    check(/Confirm it under/.test(document.querySelector('[data-connected-notice]').textContent), 'The student is not told where to confirm')
    fits('sent')
    // The college records the confirmed acceptance; the next read shows the tasks.
    await fetch('/fixture/accept', { method: 'POST' })
    await store.refresh()
    await until(() => document.querySelector('[data-connected-offer=accepted]'))
    check(card().querySelector('[data-task="housing"]') && !card().querySelector('[data-form="housing-preferences"]') && card().querySelector('[data-id-photo="start"]') && !card().querySelector('#id-photo-ref'), 'The tasks and the photo panel are missing')
    check(card().querySelectorAll('li[data-plan]').length === 2, 'The plans come from the read')
    fits('tasks'); named('tasks')
    store.navigate('housing'); await until(() => document.querySelectorAll('[data-dorms] [data-residence]').length === 2)
    const dorms = () => document.querySelector('[data-dorms]')
    check(dorms().querySelectorAll('[data-residence]').length === 2, 'The residences come from the read')
    const wizard = () => dorms().querySelector('[data-housing-wizard]')
    const act = async (selector) => { const el = wizard().querySelector(selector); check(el, `missing ${selector}`); el.click(); await frame() }
    const pickOption = async (value) => { await act(`[data-action=housing-wz-pick][data-value="${value}"]`); await act('[data-action=housing-wz-next]') }
    await act('[data-action=housing-wz-next]')
    check(wizard().dataset.housingStep === 'sleep' && wizard().querySelector('.ds-wizard__error[role=alert]').textContent.trim(), 'An empty first question did not name what is missing')
    fits('errors')
    await pickOption('early'); await pickOption('rarely'); await pickOption('4'); await pickOption('no'); await act('[data-action=housing-wz-next]')
    await pickOption('oak-hall'); await act('[data-action=housing-wz-skip]'); await act('[data-action=housing-wz-skip]')
    check(wizard().dataset.housingStep === 'review', 'The wizard did not reach Review')
    await act('[data-action=housing-wz-submit]')
    await until(() => document.querySelector('[data-connected-notice="sent"]'))
    store.navigate('home'); await until(() => document.querySelector('[data-connected-offer=accepted]'))
    // The ID card photo (8.27.58): a fake camera that records when it opens and stops; nothing is sent until the student confirms.
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480
    const paint = canvas.getContext('2d'); setInterval(() => { paint.fillStyle = '#456'; paint.fillRect(0, 0, 640, 480); paint.fillStyle = '#fc8'; paint.fillRect(250, 100, 140, 200) }, 40)
    let opened = 0, stopped = 0
    navigator.mediaDevices.getUserMedia = async () => { opened++; const live = canvas.captureStream(15); for (const track of live.getTracks()) { const stop = track.stop.bind(track); track.stop = () => { stopped++; stop() } } return live }
    const photoCount = async () => (await (await fetch('/fixture/photos')).json()).length
    check(await photoCount() === 0 && opened === 0, 'The camera opened or a photo was sent before the student chose')
    click('[data-action="id-photo-take"]'); await until(() => document.querySelector('[data-id-photo="live"] video#id-photo-video')?.videoWidth > 0)
    check(opened === 1, 'The camera did not open once when the student chose Take photo')
    click('[data-action="id-photo-capture"]'); await until(() => document.querySelector('[data-id-photo="preview"] img[src^="data:image/jpeg"]'))
    check(stopped >= 1 && await photoCount() === 0, 'The camera kept running, or the photo was sent before confirming')
    click('[data-action="id-photo-retake"]'); await until(() => document.querySelector('[data-id-photo="live"] video#id-photo-video')?.videoWidth > 0)
    const stoppedBefore = stopped
    store.navigate('housing'); await until(() => stopped > stoppedBefore)
    store.navigate('home'); await until(() => document.querySelector('[data-connected-offer=accepted]'))
    check(card().querySelector('[data-id-photo="start"]'), 'A photo panel without a camera did not go back to the start')
    click('[data-action="id-photo-take"]'); await until(() => document.querySelector('[data-id-photo="live"] video#id-photo-video')?.videoWidth > 0)
    click('[data-action="id-photo-capture"]'); await until(() => document.querySelector('[data-id-photo="preview"]'))
    fits('photo preview'); named('photo preview')
    click('[data-action="id-photo-send"]')
    await until(() => document.querySelector('[data-id-photo="sent"]'))
    check(await photoCount() === 1, 'The confirmed photo was not sent once')
    click('[data-plan="unlimited"] button')
    await until(() => document.querySelector('[data-connected-notice="sent"]'))
    // Large text is checked at every width: the shared header and status pill wrap and shrink (8.1.27).
    for (const [language, dir, textSize] of [['es-US', 'ltr', 1], ['en-US', 'rtl', 1], ['es-US', 'rtl', 1], ['en-US', 'ltr', 2], ['es-US', 'ltr', 2], ['en-US', 'rtl', 2], ['es-US', 'rtl', 2]]) {
      store.setPreferences({ language, dir, textSize }); await frame(); await until(() => document.querySelector('[data-connected-offer=accepted]'))
      fits(`${language}/${dir}/${textSize}`)
      const bar = document.querySelector('.compact-topbar')
      check(bar && [...bar.querySelectorAll('*')].every(el => { const r = el.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1 }), `${language}/${dir}/${textSize}: the header leaves the viewport`)
      named(`${language}/${dir}`)
      const box = card().getBoundingClientRect()
      check([...card().querySelectorAll('*:not(option)')].every(el => { const r = el.getBoundingClientRect(); return r.right <= box.right + 1 && r.left >= box.left - 1 }), `${language}/${dir}/${textSize}: something in the card leaves its box (${innerWidth}: ${[...card().querySelectorAll('*:not(option)')].filter(el => { const r = el.getBoundingClientRect(); return r.right > box.right + 1 || r.left < box.left - 1 }).slice(0, 4).map(el => el.tagName + '.' + el.className + '/' + (el.id || el.name || el.dataset.action || el.textContent.slice(0, 20)) + ' ' + Math.round(el.getBoundingClientRect().left) + '-' + Math.round(el.getBoundingClientRect().right) + ' box ' + Math.round(box.left) + '-' + Math.round(box.right)).join(' | ')})`)
    }
    const posted = await (await fetch('/fixture/posts')).json()
    result({ ok: true, width: innerWidth, posted })
  } catch (error) { result({ error: error.stack || error.message }) }
}

test('the connected Home acts on the acceptance workflow in a real browser at 320px, 768px and 1024px, in two languages and both directions', { skip: !chrome, timeout: 150000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const fixture = { accepted: false, posts: [], photos: [] }
  const OFFER = () => ({ found: true, offerId: 'offer-1', revision: 'rev-1', status: fixture.accepted ? 'accepted' : 'open', depositCents: 50000, deadline: '2099-12-20T17:00:00.000Z', deposit: null, smsConsent: { active: fixture.accepted },
    ...(fixture.accepted ? { tasks: { deposit: { status: 'open', dueAt: '2099-12-20T17:00:00.000Z' }, housing: { status: 'open', dueAt: '2099-12-20T17:00:00.000Z' }, 'student-id': { status: 'open', dueAt: '2099-12-20T17:00:00.000Z' }, 'meal-plan': { status: 'open', dueAt: '2099-12-20T17:00:00.000Z' } },
      plans: [{ id: 'commuter-50', name: 'Commuter 50', swipes: 50, flexCents: 10000, priceCents: 60000 }, { id: 'unlimited', name: 'Unlimited', swipes: 400, flexCents: 20000, priceCents: 330000 }] } : { tasks: {} }) })
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'connected-acceptance-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    const path = new URL(req.url, 'http://localhost').pathname
    const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
    if (path === '/fixture/accept') { fixture.accepted = true; return send({ ok: true }) }
    if (path === '/fixture/posts') return send(fixture.posts)
    if (path === '/fixture/photos') return send(fixture.photos)
    if (path.startsWith('/v1/')) {
      let raw = ''; for await (const chunk of req) raw += chunk
      if (path.endsWith('/auth/session')) return send({ actor: { id: 'student-full', roles: ['student'] } })
      if (path === '/v1/platform/id-photo' && req.method === 'PUT') { const sent = JSON.parse(raw || '{}'); fixture.photos.push({ contentType: sent.contentType, bytes: Buffer.from(sent.data ?? '', 'base64').length }); return send({ held: true, photoRef: 'photos/fixture-1.jpg' }, 201) }
      if (req.method === 'POST') { fixture.posts.push({ path, payload: JSON.parse(raw || '{}').payload }); return send({ proposal: { id: `p-${fixture.posts.length}`, status: 'awaiting_approval' } }, 202) }
      if (path === '/v1/enrollment/offer') return send({ data: OFFER() })
      if (path === '/v1/housing/available-rooms') return send({ data: { byBuilding: [{ name: 'Oak Hall', kind: 'first-year', open: 12 }, { name: 'Elm House', kind: 'first-year', open: 3 }] } })
      if (path === '/v1/housing/assignment') return send({ data: { found: false } })
      if (path === '/v1/housing/housing-request') return send({ data: { found: false } })
      if (path === '/v1/platform/proposals') return send({ proposals: [
        { id: 'p1', status: 'awaiting_approval', workUnitIds: ['highered.registration.registration-change'], title: 'Swap my chemistry lab', expiresAt: '2999-01-01T00:00:00Z', decision: { requiredApprovals: [{ role: 'registrar' }] } },
        { id: 'p2', status: 'approved', workUnitIds: ['highered.academics.academic-plan'], title: 'Add a minor to my plan', expiresAt: '2999-01-01T00:00:00Z', decision: { requiredApprovals: [{ role: 'advisor' }] } },
        { id: 'p3', status: 'executed', workUnitIds: ['highered.registration.registration-change'], title: 'Done', expiresAt: '2999-01-01T00:00:00Z', decision: { requiredApprovals: [] } },
      ] })
      return send({ error: { code: 'NOT_FOUND' } }, 404)
    }
    if (path !== '/connected-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/connected-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-acceptance-browser-'))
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
  for (const width of [320, 768, 1024]) {
    fixture.accepted = false; fixture.posts.length = 0; fixture.photos.length = 0
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/connected-probe` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.width, width)
    if (width < 768) { assert.deepEqual(result.posted, [], 'the phone landing sends nothing'); continue }
    assert.deepEqual(result.posted.map((post) => post.path), ['/v1/enrollment/acceptance', '/v1/housing/housing-preference', '/v1/identity/first-card', '/v1/dining/plan-choice'])
    assert.deepEqual(result.posted[0].payload, { decision: 'accept', expectedRevision: 'rev-1' })
    assert.deepEqual(result.posted[2].payload, { photoRef: 'photos/fixture-1.jpg' })
    assert.deepEqual(result.posted[3].payload, { planId: 'unlimited', housingStatus: 'unknown' })
  }
})
