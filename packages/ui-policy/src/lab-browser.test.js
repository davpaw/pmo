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
    const { policyModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const { defineModule, roleOf } = await import('@highered/ui-kernel')
    const reviewer = defineModule({ ...policyModule, id: 'policy-lab-fixture', role: roleOf('registrar', 'studio'), grants: ['policy.review'] })
    const store = createHost({ modules: [policyModule, reviewer], preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const W = innerWidth
    const fits = label => check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow at ${W}px (content ${document.documentElement.scrollWidth})`)
    const named = label => { for (const control of document.querySelectorAll('#app input:not([type=hidden]), #app textarea, #app select, #app button')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label') || control.getAttribute('aria-labelledby'), `${label}: a control has no name`) }
    const inside = label => { for (const control of document.querySelectorAll('#app main .stack button, #app main .stack input')) { if (!control.offsetParent) continue; const box = control.getBoundingClientRect(); check(box.left >= -1 && box.right <= innerWidth + 1, `${label}: a control leaves the viewport (${control.outerHTML.slice(0, 80)})`); check(box.height >= 43, `${label}: a control is under 44px (${box.height}): ${control.outerHTML.slice(0, 80)}`) } }
    const rows = {
      'en-US': ['Simulation lab', 'Synthetic standalone demonstration', 'A simulation never publishes a policy.', 'No draft is open.', 'Sample data', 'Cases that differ', 'no longer flagged', 'appears in its review packet', 'Run again with this value', 'can be sent for review from the Policy studio'],
      'es-US': ['Laboratorio de simulación', 'Demostración independiente con datos sintéticos', 'Una simulación nunca publica una política.', 'No hay ningún borrador abierto.', 'Datos de muestra', 'Casos que difieren', 'ya no se marca', 'aparece en su expediente de revisión', 'Ejecutar de nuevo con este valor', 'se puede enviar a revisión desde el Estudio de políticas'],
    }
    const cases = [['en-US', 'ltr'], ['es-US', 'ltr'], ['es-US', 'rtl'], ['en-US', 'rtl']]
    for (const [language, dir] of cases) {
      const [title, banner, nopublish, empty, sample, differ, released, attached, again, ready] = rows[language]
      const label = `${language}/${dir}/2/${W}`
      document.documentElement.dir = dir
      store.reset()
      store.setPreferences({ language, locale: language, dir, textSize: 2 })
      store.setRole('policy')
      store.navigate('policy-simulation')
      document.querySelector('[data-action="policy-details"][aria-expanded="false"]')?.click()
      await until(() => document.querySelector('#app h1')?.textContent.includes(title), `${label}: the screen did not draw`)
      check(document.documentElement.dir === dir, `${label}: direction not applied`)
      check(document.querySelectorAll('#app h1').length === 1, `${label}: not one h1`)
      check(document.querySelector('[data-source=synthetic]')?.textContent.includes(banner), `${label}: the synthetic banner is missing`)
      let text = document.querySelector('#app main').textContent
      for (const word of [nopublish, empty]) check(text.includes(word), `${label}: '${word}' is missing`)
      fits(label + '/empty'); named(label + '/empty'); inside(label + '/empty')
      const made = store.createDraft('pol-overload', 21)
      await until(() => document.querySelector('[data-lab-norun]'), `${label}: the draft is not listed`)
      check(document.querySelector('[data-form=lab-run] [name=value]').max === '24' && document.querySelector('[data-form=lab-run] [name=value]').min === '15', `${label}: the value is not limited to the allowed range`)
      check(document.querySelector('#app main').textContent.includes(sample), `${label}: the sample label is missing`)
      fits(label + '/norun'); named(label + '/norun'); inside(label + '/norun')
      document.querySelector('[data-form=lab-run] button[type=submit]').click()
      await until(() => document.querySelector('[data-lab-result]'), `${label}: the run was not shown`)
      check(store.getState().drafts[0].simulation?.newValue === 21, `${label}: the run was not recorded on the draft`)
      text = document.querySelector('#app main').textContent
      for (const word of [differ, released, attached, again, ready]) check(text.includes(word), `${label}: '${word}' is missing`)
      check(!/\[object|undefined|NaN/.test(text), `${label}: a value leaked into the text`)
      fits(label + '/run'); named(label + '/run'); inside(label + '/run')
      const form = document.querySelector('[data-form=lab-run]')
      form.elements.value.value = '16'
      form.querySelector('button[type=submit]').click()
      await until(() => store.getState().drafts[0].simulation?.newValue === 16, `${label}: the new value was not run`)
      await until(() => document.querySelector('[data-flip]'), `${label}: no case is listed as changing`)
      check(document.querySelector('[data-flip]').textContent.length > 10, `${label}: the changing case has no reason`)
      fits(label + '/rerun'); named(label + '/rerun'); inside(label + '/rerun')
    }
    result({ ok: true })
  } catch (error) { result({ error: error.stack }) }
}

test('the policy Simulation lab tab fits at 200% text in English and Spanish, left to right and right to left, at desktop and 320px, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'lab-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/lab-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/lab-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'policy-lab-browser-'))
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
  for (const width of [1024, 320]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/lab-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('innerWidth === ' + width + ' ? document.querySelector("#result")?.textContent : null'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, `${width}px: ${result.error}`)
    assert.equal(result.ok, true)
  }
})
