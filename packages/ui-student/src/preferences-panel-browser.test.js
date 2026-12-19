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
  const until = async (fn, label) => { for (let n = 0; n < 500; n++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 10)) } throw Error(label) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { studentModule, setAccountPreferences } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [studentModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    document.querySelector('[data-action="open-preferences"]').click()
    store.toggleHomeCard('prefs') // the form opens on request (8.2.38)
    await until(() => document.querySelector('#preferences-form'), 'The panel did not draw')
    const form = () => document.querySelector('#preferences-form'), field = name => form().elements.namedItem(name)
    const fire = (el, type = 'change') => el.dispatchEvent(new Event(type, { bubbles: true }))
    const named = label => {
      for (const el of form().querySelectorAll('input:not([type=hidden]), select')) {
        const wrapped = el.closest('label'), byFor = el.id && form().querySelector(`label[for="${el.id}"]`)
        check((wrapped || byFor)?.textContent.trim(), `${label}: ${el.name} has no name`)
      }
    }
    const fits = label => check(document.documentElement.scrollWidth <= innerWidth + 1, `${label}: horizontal overflow ${document.documentElement.scrollWidth} > ${innerWidth}`)

    // Locale is a labelled choice that shows a sample date and number in each format.
    const locale = field('locale')
    check(locale.tagName === 'SELECT', 'Locale is not a choice')
    check([...locale.options].length >= 8 && [...locale.options].every(option => /\p{Nd}/u.test(option.textContent) && option.textContent.includes(':')), 'A locale choice has no example')
    check(/12\/31\/26/.test(locale.selectedOptions[0].textContent) && /1,234,567\.89/.test(locale.selectedOptions[0].textContent), 'The chosen locale shows no example: ' + locale.selectedOptions[0].textContent)

    // Time zones show cities, and a typed city picks the zone.
    const zone = field('timeZone')
    check(/^New York \(GMT-[45]\)$/.test(zone.selectedOptions[0].textContent), 'The zone is not shown by city: ' + zone.selectedOptions[0].textContent)
    check(![...zone.options].some(option => option.textContent === option.value && option.value.includes('/')), 'A raw zone id is shown')
    const search = field('timeZoneSearch')
    check(search.list && search.list.options.length > 100, 'The search has no suggestions')
    search.value = 'chicago'; fire(search)
    await until(() => zone.value === 'America/Chicago', 'The city search did not pick the zone')
    await until(() => /Chicago/.test(document.querySelector('[data-region=zone]').textContent), 'The example did not follow the searched city')
    search.value = 'Atlantis'; fire(search)
    await until(() => /No time zone matches/.test(document.querySelector('#preferences-issues').textContent), 'No-match was not said')
    check(zone.value === 'America/Chicago', 'A failed search changed the zone')

    // Notification choices sit beside the text opt-in; the account consent is off and unavailable until a host can keep it.
    for (const name of ['notifyEmail', 'notifyText', 'notifyInApp']) check(field(name)?.type === 'checkbox', name + ' is missing')
    check(field('notifyInApp').checked && !field('notifyEmail').checked && !field('notifyText').checked, 'Unexpected notification defaults')
    check(document.querySelector('[data-text-optin]'), 'The Home text opt-in state is not shown beside the choices')
    check(field('keepOnAccount').disabled && !field('keepOnAccount').checked, 'The account consent is not disabled without a host')
    field('notifyEmail').checked = true; fire(field('notifyEmail'))
    form().requestSubmit()
    await until(() => store.getState().prefsStatus === 'saved', 'Save did not finish')
    await until(() => field('notifyEmail')?.checked, 'The notification choice was not kept for the visit')
    check(JSON.parse(localStorage.getItem('highered-preferences-v1')).timeZone === 'America/Chicago', 'The zone was not saved')
    check(!/notif/i.test(localStorage.getItem('highered-preferences-v1')), 'Notification choices leaked into the device store')

    // With a host that can keep them, nothing is sent until the student agrees; then only display and notification choices go.
    const sent = []
    setAccountPreferences(async payload => { sent.push(payload); return { ok: true } })
    store.navigate('home'); document.querySelector('[data-action="open-preferences"]').click()
    await until(() => form() && field('keepOnAccount') && !field('keepOnAccount').disabled, 'The consent did not become available')
    field('notifyText').checked = true; fire(field('notifyText'))
    form().requestSubmit()
    await until(() => store.getState().prefsStatus === 'saved', 'Save without consent did not finish')
    check(sent.length === 0, 'Preferences were sent without consent')
    await until(() => field('keepOnAccount') && !field('keepOnAccount').checked, 'The screen did not redraw')
    field('keepOnAccount').checked = true
    form().requestSubmit()
    await until(() => store.getState().prefsStatus === 'savedAccount', 'Save with consent did not finish')
    check(sent.length === 1, 'Consent did not send once')
    check(JSON.stringify(Object.keys(sent[0]).sort()) === JSON.stringify(['density', 'language', 'locale', 'notifications', 'reducedMotion', 'textSize', 'theme', 'timeZone']), 'The payload has other fields: ' + Object.keys(sent[0]))
    check(sent[0].notifications.email === true && sent[0].notifications.text === true, 'The notification choices were not sent')
    await until(() => field('keepOnAccount')?.checked, 'The consent was not shown as given')
    field('keepOnAccount').checked = false
    form().requestSubmit()
    await until(() => store.getState().prefsStatus === 'accountRemoved', 'Withdrawing did not finish')
    check(sent.length === 2 && sent[1] === null, 'Withdrawal was not sent')
    setAccountPreferences(null)

    // Every combination of language, direction and 200% text.
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'ltr'], ['en-US', 'rtl'], ['es-US', 'rtl']]) {
      const label = `${language}/${dir}/200%`
      store.setPreferences({ language, locale: language, dir, textSize: 2 }); store.navigate('home'); document.querySelector('[data-action="open-preferences"]').click()
      await until(() => document.querySelector('#preferences-form') && document.documentElement.lang === language && document.documentElement.dir === dir, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(document.querySelector('#preferences-form-title').textContent === (language === 'es-US' ? 'Preferencias' : 'Preferences'), `${label}: title language`)
      check(document.querySelector('[data-prefs-notifications] legend').textContent === (language === 'es-US' ? 'Notificaciones' : 'Notifications'), `${label}: notifications legend`)
      check(!/colour/i.test(document.body.textContent), `${label}: British spelling shown`)
      named(label); fits(label)
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the shared Preferences panel offers a locale choice, city time zones with search, notification choices and consent, at 200% text in English and Spanish, left to right and right to left, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/prefs-panel-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/prefs-panel-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'student-prefs-panel-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/prefs-panel-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
