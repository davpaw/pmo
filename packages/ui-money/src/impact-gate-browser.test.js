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
    const { aidDirectorModule, aidReviewerModule, accountsModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`) }
    store.setRole('aid-reviewer')
    check(store.proposeEligibility({ minGpa: 2.5 }).code === 'ELIGIBILITY_BLOCKED', 'the large change was not blocked')
    let run = 0
    for (const [language, dir, title, blocked, refused] of [['en-US', 'ltr', 'Limit on newly at-risk students', 'Blocked', 'cannot be more than 20%'], ['es-US', 'ltr', 'Límite de estudiantes recién en riesgo', 'Bloqueada', 'no puede ser mayor que 20 %'], ['es-US', 'rtl', 'Límite de estudiantes recién en riesgo', 'Bloqueada', 'no puede ser mayor que 20 %'], ['en-US', 'rtl', 'Limit on newly at-risk students', 'Blocked', 'cannot be more than 20%']]) {
      const label = `${language}/${dir}/2`
      document.documentElement.dir = dir
      store.setRole('aid-director')
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('eligibility'); store.navigate('impact-gate')
      await until(() => document.querySelector('[data-impact-gate]') && document.querySelector('#gate-h')?.textContent === title, `${label}: the screen did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1 (${document.querySelectorAll('#app h1').length})`)
      check(document.querySelector('[data-gate-value]') && document.querySelector('[data-gate-setby]') && document.querySelector('[data-gate-headcount]'), `${label}: the current value, who set it or the headcount is missing`)
      check(document.querySelector('[data-gate-checks]').textContent.includes(blocked), `${label}: the blocked proposal is not listed`)
      fits(label); named(label)
      // A typed percentage shows its headcount before it is saved.
      const field = document.querySelector('#gate-pct')
      field.value = '10'; field.dispatchEvent(new Event('change', { bubbles: true }))
      await until(() => document.querySelector('[data-gate-typed]'), `${label}: no headcount for the typed value`)
      check(/\d/.test(document.querySelector('[data-gate-typed]').textContent), `${label}: the typed headcount has no number`)
      fits(label + '/typed'); named(label + '/typed')
      // Above the ceiling is refused with a plain reason and nothing is saved.
      const before = store.getState().ledger.length
      document.querySelector('#gate-pct').value = '25'
      document.querySelector('form[data-form=impact-gate]').requestSubmit()
      await until(() => document.querySelector('[data-gate-error=over-ceiling]'), `${label}: no refusal above 20 percent`)
      check(document.querySelector('[data-gate-error]').textContent.includes(refused), `${label}: the reason is not in the user's language`)
      check(store.getState().ledger.length === before && store.getState().impactGate.maxNewlyAtRiskPct === (run === 0 ? 5 : 5 + run), `${label}: a refused save changed something`)
      fits(label + '/refused'); named(label + '/refused')
      // A valid save is recorded.
      const next = 6 + run++
      document.querySelector('#gate-pct').value = String(next)
      document.querySelector('form[data-form=impact-gate]').requestSubmit()
      await until(() => store.getState().impactGate.maxNewlyAtRiskPct === next && document.querySelector('[data-gate-setby]')?.textContent.includes('('), `${label}: the save was not shown with who set it`)
      check(store.getState().ledger.length === before + 1 && store.getState().ledger.at(-1).action === 'policy.eligibility_impact_gate_changed', `${label}: the save was not recorded`)
      fits(label + '/saved')
      // The reviewer's view: definitions, the latest result against the limit, and a note sent only after confirmation.
      store.setRole('aid-reviewer')
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.navigate('eligibility'); store.navigate('impact-gate')
      await until(() => document.querySelector('[data-gate-define]') && document.querySelector('#gate-h')?.textContent === title, `${label}: the reviewer view did not draw`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}/reviewer: not one h1`)
      check(!document.querySelector('form[data-form=impact-gate]'), `${label}/reviewer: the reviewer has the limit form`)
      check(document.querySelector('[data-gate-base]').textContent.match(/\d/), `${label}/reviewer: the base of the percentage has no number`)
      check(document.querySelector('[data-gate-fit=over]') && /\d/.test(document.querySelector('[data-gate-modeled]').textContent), `${label}/reviewer: the latest result is not shown against the limit`)
      const notes = store.getState().impactGateNotes.length, limit = store.getState().impactGate.maxNewlyAtRiskPct, entries = store.getState().ledger.length
      fits(label + '/reviewer'); named(label + '/reviewer')
      document.querySelector('[data-action=gate-note-ask]').click()
      await until(() => document.querySelector('[data-gate-note-confirm]'), `${label}: no confirmation was asked for`)
      check(store.getState().impactGateNotes.length === notes && store.getState().ledger.length === entries, `${label}: the note was sent before confirmation`)
      fits(label + '/confirm'); named(label + '/confirm')
      document.querySelector('[data-action=gate-note-send]').click()
      await until(() => document.querySelector('[data-gate-note-sent]'), `${label}: the sent note was not acknowledged`)
      check(store.getState().impactGateNotes.length === notes + 1 && store.getState().impactGate.maxNewlyAtRiskPct === limit && store.getState().ledger.at(-1).action === 'eligibility.gate_note_sent', `${label}: the note was not recorded or the limit changed`)
      fits(label + '/sent')
    }
    document.documentElement.dir = 'ltr'
    store.setRole('aid-reviewer'); store.setPreferences({ language: 'en-US', locale: 'en-US', dir: 'ltr', textSize: 2 }); store.navigate('impact-gate')
    await until(() => document.querySelector('[data-impact-gate]'), 'the reviewer view did not draw')
    check(!document.querySelector('form[data-form=impact-gate]'), 'the reviewer has the form')
    fits('reviewer')
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the Newly at-risk limit screen fits at 200% text in English and Spanish, left to right and right to left, through typing, refusal and save, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'header-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/impact-gate-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/impact-gate-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'money-impact-gate-browser-'))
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
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/impact-gate-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
