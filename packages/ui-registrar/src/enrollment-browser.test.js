import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.23.13: the registrar Enrollment screen in a real browser, in English and Spanish, left to right and right to left, at 200% text.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const until = async (fn, label) => { for (let n = 0; n < 400; n++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 10)) } throw Error(label + ': ' + document.body.innerText.replace(/\s+/g, ' ').slice(0, 400)) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { registrarModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [registrarModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    const inside = (label, node) => check([...node.querySelectorAll('*')].every(item => { const r = item.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 }), `${label}: content leaves the viewport`)
    const COMBOS = [
      ['en-US', 'ltr', 'Enrollment', 'Seats left', '0 of 4 done', 'Reason (student sees it)', 'Draft a reason', 'Review reason', 'Confirm clearing the hold for Chen Wei', 'Clear the hold'],
      ['es-US', 'ltr', 'Matrícula', 'Cupos disponibles', '0 de 4 listos', 'Motivo (lo ve el estudiante)', 'Redactar motivo', 'Revisar motivo', 'Confirmar la eliminación de la retención de Chen Wei', 'Eliminar la retención'],
      ['es-US', 'rtl', 'Matrícula', 'Cupos disponibles', '0 de 4 listos', 'Motivo (lo ve el estudiante)', 'Redactar motivo', 'Revisar motivo', 'Confirmar la eliminación de la retención de Chen Wei', 'Eliminar la retención'],
      ['en-US', 'rtl', 'Enrollment', 'Seats left', '0 of 4 done', 'Reason (student sees it)', 'Draft a reason', 'Review reason', 'Confirm clearing the hold for Chen Wei', 'Clear the hold'],
    ]
    let run = 0
    for (const [language, dir, title, seats, checklist, reasonLabel, draftLabel, reviewLabel, confirmTitle, clearLabel] of COMBOS) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('inbox'); store.navigate('enrollment')
      await until(() => document.querySelector('[data-enrollment]') && document.querySelector('h1')?.textContent === title, `${label}: the screen did not draw`)
      const app = document.querySelector('#app')
      check(app.querySelectorAll('h1').length === 1, `${label}: not one h1`)
      check(app.textContent.includes(seats) && app.textContent.includes(checklist), `${label}: key content is not in the person's language`)
      check(run > 0 || !document.querySelector('[data-checklist]') && !document.querySelector('form[data-form=clear-hold]'), `${label}: the checklist or form is on screen before a student is opened`)
      document.querySelector('[data-action=enrollment-open][data-id=app-sofia]').click()
      await until(() => document.querySelector('[data-checklist=app-sofia]'), `${label}: Checklist did not open the student`)
      check(document.querySelectorAll('[data-checklist=app-sofia] li').length === 4, `${label}: the checklist items are not all listed`)
      check([...document.querySelectorAll('[data-checklist] li')].every(li => /\S/.test(li.querySelector('small')?.textContent || '')), `${label}: an item has no owner`)
      document.querySelector('[data-action=enrollment-open][data-id=app-chen]').click()
      await until(() => document.querySelector('label[for=hold-hold-id]'), `${label}: Clear hold did not open the form`)
      check(document.querySelector('label[for=hold-hold-id]')?.textContent === reasonLabel, `${label}: the reason box is not labelled`)
      check(document.querySelector('[data-enrollment-switch] #enrollment-program') && document.querySelector('[data-enrollment-switch] #enrollment-term'), `${label}: no program and term switcher`)
      fits(label); named(label); inside(label, app)
      // The holds-only filter hides the student with no hold.
      const filter = document.querySelector('[data-change=enrollment-holds-only]')
      filter.click()
      await until(() => !document.querySelector('[data-app=app-sofia]') && document.querySelector('[data-app=app-chen]'), `${label}: the holds filter did not apply`)
      document.querySelector('[data-change=enrollment-holds-only]').click()
      await until(() => document.querySelector('[data-app=app-sofia]'), `${label}: the holds filter did not clear`)
      // Draft, edit, review: nothing is cleared yet.
      document.querySelector('[data-action=enrollment-draft]').click()
      await until(() => /Identity document not verified/.test(document.querySelector('#hold-hold-id')?.value || ''), `${label}: no draft`)
      check(document.querySelector('[data-action=enrollment-draft]').textContent.trim() === draftLabel, `${label}: the draft button is not in the person's language`)
      const box = document.querySelector('#hold-hold-id')
      box.value = box.value + ' ✓'
      fits(label + '/draft'); named(label + '/draft')
      document.querySelector('form[data-form=clear-hold] button[type=submit]').click()
      await until(() => document.querySelector('form[data-form=confirm-clear-hold]'), `${label}: no confirmation`)
      const confirm = document.querySelector('form[data-form=confirm-clear-hold]')
      check(confirm.querySelector('h3').textContent === confirmTitle, `${label}: the confirmation title is wrong`)
      check(/✓/.test(confirm.querySelector('[data-confirm-reason]').textContent) && confirm.querySelector('[data-confirm-effect]').textContent.includes('Chen Wei'), `${label}: the confirmation does not repeat the reason and effect`)
      check(store.getState().applications.find(item => item.id === 'app-chen').holds.length === 1, `${label}: the hold was cleared before it was confirmed`)
      fits(label + '/confirm'); named(label + '/confirm'); inside(label + '/confirm', confirm)
      check(getComputedStyle(document.documentElement).direction === dir || document.documentElement.dir === dir, `${label}: direction not applied`)
      run++
      if (run < COMBOS.length) { document.querySelector('[data-action=enrollment-back]').click(); await until(() => !document.querySelector('form[data-form=confirm-clear-hold]') && /✓/.test(document.querySelector('#hold-hold-id').value), `${label}: Back lost the edit`); continue }
      // The last pass confirms: an unticked box clears nothing; a ticked one clears the hold.
      confirm.querySelector('button[type=submit]').click()
      await frame()
      check(store.getState().applications.find(item => item.id === 'app-chen').holds.length === 1, `${label}: cleared without the effect being confirmed`)
      document.querySelector('input[name=effect]').click()
      document.querySelector('form[data-form=confirm-clear-hold] button[type=submit]').click()
      await until(() => store.getState().applications.find(item => item.id === 'app-chen').holds.length === 0 && !document.querySelector('[data-hold-row]'), `${label}: the hold did not clear after confirmation`)
      fits(label + '/cleared'); named(label + '/cleared')
    }
    result({ ok: true, width: W })
  } catch (error) { result({ error: error.stack }) }
  function frame() { return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))) }
}

test('the registrar Enrollment screen fits at 200% text in English and Spanish, left to right and right to left, and clears a hold only after confirmation, in a real browser at 320px and 1024px', { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'enrollment-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/enrollment-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/enrollment-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></body></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'registrar-enrollment-browser-'))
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
  for (const width of [320, 1024]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/enrollment-probe` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.width, width)
  }
})
