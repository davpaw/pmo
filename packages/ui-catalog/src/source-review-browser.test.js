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
  const until = async (fn, label) => { for (let n = 0; n < 400; n++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 10)) } throw Error(label) }
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { catalogManagerModule, registrarCatalogModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [catalogManagerModule, registrarCatalogModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label') || control.getAttribute('aria-labelledby'), `${label}: a control has no name`) }
    const inside = label => { for (const box of document.querySelectorAll('#app .card, #app .table-wrap')) { const r = box.getBoundingClientRect(); check(r.left >= -1 && r.right <= innerWidth + 1, `${label}: a block leaves the viewport`) } }
    for (const [language, dir, title, count, registrar, proposal, link] of [
      ['en-US', 'ltr', 'Source review', '3 conflicts are waiting for a decision.', 'Registrar value', 'Assistant proposal (draft)', 'Back to Releases: 3 open source conflicts block the draft.'],
      ['es-US', 'ltr', 'Revisión de fuentes', '3 conflictos están pendientes de decisión.', 'Valor del registrador', 'Propuesta del asistente (borrador)', 'Volver a Versiones: 3 conflictos de fuentes abiertos bloquean el borrador.'],
      ['es-US', 'rtl', 'Revisión de fuentes', '3 conflictos están pendientes de decisión.', 'Valor del registrador', 'Propuesta del asistente (borrador)', 'Volver a Versiones: 3 conflictos de fuentes abiertos bloquean el borrador.'],
      ['en-US', 'rtl', 'Source review', '3 conflicts are waiting for a decision.', 'Registrar value', 'Assistant proposal (draft)', 'Back to Releases: 3 open source conflicts block the draft.'],
    ]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setRole('catalog-manager')
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('releases'); store.navigate('source-review')
      await until(() => document.querySelector('[data-source-review]') && document.querySelector('#review-h')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      const text = document.querySelector('#main').innerText.replace(/\s+/g, ' ')
      check(text.includes(count), `${label}: the count is missing`)
      check(text.includes(link), `${label}: the link back to Releases is missing`)
      check(text.toLowerCase().includes(proposal.toLowerCase()) && document.querySelector('[data-assistant-proposal]'), `${label}: the assistant proposal is not labelled a draft`)
      check(document.querySelectorAll('[data-queue] [data-conflict]').length === 3, `${label}: not every conflict is queued`)
      check([...document.querySelectorAll('[data-compare] th[data-source]')].length === 2 && document.querySelector('[data-compare] th[data-source]').textContent.trim() === registrar, `${label}: the side-by-side compare is missing`)
      check(document.querySelector('[data-bulk] [data-source-wizard-start]') && document.querySelector('[data-compare] [data-source-wizard-start]'), `${label}: the decision wizards are missing`)
      fits(label); named(label); inside(label)
      // Choosing another conflict moves the comparison.
      const target = document.querySelector('[data-queue] [data-action=review-conflict]').dataset.id
      document.querySelector('[data-queue] [data-action=review-conflict]').click()
      await until(() => document.querySelector('[data-compare]')?.dataset.compare === target, `${label}: the comparison did not follow the chosen conflict`)
      fits(label + '/chosen')
    }
    // A decision is blocked until it is confirmed, then it is recorded with the reason.
    document.documentElement.dir = 'ltr'
    store.setPreferences({ language: 'en-US', locale: 'en-US', dir: 'ltr', textSize: 2 })
    store.navigate('releases'); store.navigate('source-review')
    await until(() => document.querySelector('[data-compare]'), 'the compare did not draw')
    const click = selector => { const el = document.querySelector(selector); check(el, `no control ${selector}`); el.click() }
    const wizard = () => document.querySelector('[data-compare] [data-source-wizard]')
    const step = () => wizard()?.querySelector('[data-wizard-step]')?.dataset.wizardStep
    click('[data-compare] [data-action=source-wizard-start]')
    await until(() => step() === 'choice', 'the wizard did not open on the choice')
    const hold = () => { fits('wizard/' + step()); named('wizard/' + step()); for (const b of wizard().querySelectorAll('button')) check(b.getBoundingClientRect().height >= 43.5, `wizard/${step()}: a button is under 44px`) }
    hold()
    click('[data-compare] [data-action=source-wz-next]')
    await until(() => wizard().querySelector('.ds-wizard__error')?.textContent.trim(), 'Next passed an unanswered choice')
    click('[data-compare] [data-action=source-wz-pick][data-value="approve:Registrar import"]')
    click('[data-compare] [data-action=source-wz-next]')
    await until(() => step() === 'reason', 'the reason step did not open')
    check(wizard().querySelector('[data-wizard-input]').value.length > 3, 'the suggested reason is missing')
    hold()
    click('[data-compare] [data-action=source-wz-next]')
    await until(() => step() === 'confirm', 'the confirmation step did not open')
    check(!wizard().querySelector('[data-action=source-wz-skip]'), 'the confirmation can be skipped')
    hold()
    click('[data-compare] [data-action=source-wz-next]')
    await until(() => wizard().querySelector('.ds-wizard__error')?.textContent.trim(), 'Next passed the unconfirmed confirmation')
    check(step() === 'confirm' && store.getState().sourceDecisions.length === 0, 'the confirmation was passed or a decision was recorded without it')
    click('[data-compare] [data-action=source-wz-pick]')
    click('[data-compare] [data-action=source-wz-next]')
    await until(() => step() === 'review', 'Review did not open')
    hold()
    check(store.getState().sourceDecisions.length === 0, 'a decision was recorded before Submit')
    click('[data-compare] [data-action=source-wz-submit]')
    await until(() => store.getState().sourceDecisions.length === 1, 'the decision was not recorded')
    const decision = store.getState().sourceDecisions[0]
    check(decision.decision === 'approve' && decision.reason.length > 3 && decision.by, 'the decision does not hold the person and the reason')
    await until(() => document.querySelector('[data-decision]'), 'the decision is not shown')
    fits('decided'); named('decided')
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Source review screen fits at 200% text in English and Spanish, left to right and right to left, and a decision needs its confirmation, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/source-review-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/source-review-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'catalog-source-review-browser-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true }) })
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/source-review-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
