import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    const { studentModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    const offerRoute = innerWidth < 768 ? 'registration' : 'home'
    const root = document.querySelector('#app')
    mountHost({ root, store })
    const fits = label => { check(document.documentElement.scrollWidth <= innerWidth + 1, `${label}: horizontal overflow at ${innerWidth}px (${document.documentElement.scrollWidth})`) }
    const card = () => document.querySelector('[data-acceptance]')
    const named = label => { for (const control of card().querySelectorAll('input:not([type=hidden]), select, button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const click = selector => { const el = card().querySelector(selector); check(el, `missing ${selector}`); el.click() }
    // 8.27.28: below 768px Home is the mobile shell, so the offer is opened from the Your offer card (Registration and events).
    if (innerWidth < 768) { store.navigate('registration'); await frame() }
    check(card()?.dataset.acceptance === 'open', 'Home does not show the open offer')
    fits('offer'); named('offer')
    if (new URL(location.href).searchParams.get('mode') === 'keyboard') { result({ ok: true, width: innerWidth }); return }
    check(!card().querySelector('#sms-number') && !card().querySelector('[name=smsOn]') && !card().innerText.includes('Text reminders'), 'Text reminders are not on the Home offer')
    click('[data-action="offer-ask"][data-decision="accept"]')
    check(card().querySelector('[data-offer-confirm="accept"]'), 'No confirmation before accepting')
    check(store.getState().acceptance.status === 'open', 'Asking accepted the offer')
    fits('confirm')
    click('[data-action="offer-confirm"]')
    check(card().dataset.acceptance === 'accepted' && card().querySelector('[data-task="housing"]'), 'Accepting did not open the tasks')
    fits('tasks'); named('tasks')
    store.navigate('housing'); await frame()
    const dorms = () => document.querySelector('[data-dorms]')
    check(dorms() && dorms().querySelectorAll('[data-residence]').length >= 2, 'The dorm screen does not compare residences')
    const wizard = () => dorms().querySelector('[data-housing-wizard]')
    const act = async (selector) => { const el = wizard().querySelector(selector); check(el, `missing ${selector}`); el.click(); await frame() }
    const step = () => wizard()?.dataset.housingStep
    check(wizard() && step() === 'sleep' && wizard().querySelector('[role=progressbar]'), 'No housing wizard on its first step')
    check(!wizard().querySelector('select, input[type=checkbox]'), 'The wizard still shows form controls for short lists')
    check(/not a room assignment/.test(wizard().textContent), 'The first step does not say it is a request')
    await act('[data-action=housing-wz-next]')
    check(step() === 'sleep' && wizard().querySelector('.ds-wizard__error[role=alert]').textContent.trim(), 'Next passed a required question without an answer')
    fits('errors')
    const pickOption = async (value) => { await act(`[data-action=housing-wz-pick][data-value="${value}"]`); await act('[data-action=housing-wz-next]') }
    await pickOption('early'); await pickOption('rarely'); await pickOption('4'); await pickOption('no')
    check(step() === 'accessible', 'The wizard did not reach the accessible room question')
    await act('[data-action=housing-wz-next]')
    await pickOption('oak-hall'); await pickOption('elm-house')
    await act('[data-action=housing-wz-skip]')
    check(step() === 'review' && wizard().querySelectorAll('[data-action=housing-wz-edit]').length >= 8, 'The wizard has no Review step with an Edit link per answer')
    fits('review')
    await act('[data-action=housing-wz-submit]')
    check(dorms().querySelector('[data-housing-saved]'), 'Saving did not show the saved request')
    check(/not a room assignment/.test(dorms().textContent), 'The saved request does not say it is not an assignment')
    fits('saved')
    store.navigate(offerRoute); await frame()
    check(card().querySelector('[data-id-card]') && card().querySelectorAll('li[data-plan]').length === 4, 'The ID card preview or the four plans are missing')
    fits('id and plans'); named('id and plans')
    click('[data-action="id-request"]')
    check(/Waiting for photo review/.test(card().textContent) && !card().querySelector('[data-action="id-request"]'), 'Requesting the ID did not show its stage')
    click('[data-plan="block-160"] button')
    check(card().querySelector('[data-plan="block-160"] button').getAttribute('aria-pressed') === 'true', 'The chosen plan is not marked')
    check(/not a charge/.test(card().textContent), 'The meal plan choice does not say it is not a charge')
    check([...card().querySelectorAll('li[data-task]')].map(item => item.dataset.state).join() === 'todo,done,done,done', 'Task states are wrong')
    fits('all done')
    const dues = () => document.querySelector('[data-due]')
    store.navigate('registration'); await frame()
    check(dues() && dues().querySelectorAll('[data-due-item]').length === 1 && dues().querySelector('[data-due-item=deposit]'), 'The registration route does not list the pending deposit')
    check(dues().querySelector('.ds-pill') && /▲|○|■/.test(dues().textContent), 'The due level has no word or glyph')
    fits('registration')
    for (const control of dues().querySelectorAll('button')) check(control.textContent.trim(), 'A due-date link has no name')
    store.navigate(offerRoute); await frame()
    for (const [language, dir] of [['es-US', 'ltr'], ['en-US', 'rtl'], ['es-US', 'rtl']]) {
      store.setPreferences({ language, dir, textSize: 2 }); await frame()
      fits(`${language}/${dir}/large`); named(`${language}/${dir}`)
      store.navigate('registration'); store.setRegistrationUi({ pending: null, sent: null, notice: null, compare: true, dates: true }); await frame()
      fits(`${language}/${dir}/large/registration`)
      check([...document.querySelectorAll('[data-registration-compare] .ds-pill')].length > 0, 'The registration options show no chips to check')
      check([...document.querySelectorAll('.table-wrap')].every(el => { const box = el.getBoundingClientRect(); return box.left >= -1 && box.right <= innerWidth + 1 }), `${language}/${dir}/large: the options table leaves the viewport`)
      const box = dues().getBoundingClientRect()
      check(box.left >= -1 && box.right <= innerWidth + 1, `${language}/${dir}/large: the due list leaves the viewport`)
      check([...dues().querySelectorAll('*')].every(el => el.getBoundingClientRect().right <= innerWidth + 1), `${language}/${dir}/large: something in the due list overflows`)
      store.navigate('home'); await frame()
      if (innerWidth < 768) {
        // 8.27.28: narrow Home is the mobile shell; the offer is one of its cards and opens Registration and events.
        check(document.querySelector('.ds-mobile [data-card-id=offer] [data-action=navigate][data-route=registration]'), `${language}/${dir}/large: the mobile home has no offer card`)
        fits(`${language}/${dir}/large/mobile home`)
        store.navigate('registration'); await frame()
        continue
      }
      const toggles = [...document.querySelectorAll('[data-action="home-toggle"]')]
      check(toggles.length === 3 && toggles.every(el => el.textContent.trim() && el.getAttribute('aria-expanded') === 'false'), `${language}/${dir}/large: the collapsed Home cards have no named toggle`)
      check(document.querySelector('[data-home-card="offer"][data-open="true"]'), `${language}/${dir}/large: the urgent offer card is not the open one`)
      check(/\d/.test(document.querySelector('#next-title').closest('section').textContent), `${language}/${dir}/large: the next move shows no date`)
    }
    store.setPreferences({ language: 'en-US', dir: 'ltr', textSize: 1 })
    result({ ok: true, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('accepting an offer and giving housing preferences works in a real browser at 320px and 1024px, in two languages and both directions', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'acceptance-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/acceptance-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/acceptance-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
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
  for (const [width, mode] of [[320, 'journey'], [1024, 'journey'], [320, 'keyboard']]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/acceptance-probe?mode=${mode}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.ok, true)
    assert.equal(result.width, width)
    if (mode === 'keyboard') {
      // The decision is reachable and operable from the keyboard alone: focus the button, press Enter, then Space on the confirmation.
      await evaluate('document.querySelector("[data-action=offer-ask][data-decision=accept]").focus()')
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r' })
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' })
      assert.equal(await evaluate('Boolean(document.querySelector("[data-offer-confirm=accept]"))'), true)
      assert.equal(await evaluate('document.querySelector("[data-acceptance]").dataset.acceptance'), 'open')
      await evaluate('document.querySelector("[data-action=offer-confirm]").focus()')
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', text: ' ' })
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space' })
      assert.equal(await evaluate('document.querySelector("[data-acceptance]").dataset.acceptance'), 'accepted')
    }
  }
})
