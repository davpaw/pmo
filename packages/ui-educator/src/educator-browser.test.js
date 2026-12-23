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
    const { educatorModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [educatorModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const want = Number(new URL(location.href).searchParams.get('w'))
    const over = el => el.getBoundingClientRect().right > want + 1
    const fits = label => { const out = [...document.querySelectorAll('#app *')].filter(el => over(el) && ![...el.children].some(over) && !el.closest('.table-wrap')).slice(0, 5).map(el => `${el.tagName}.${el.className} ${Math.round(el.getBoundingClientRect().right)} "${(el.textContent || '').trim().slice(0, 40)}"`); check(out.length === 0 && document.documentElement.scrollWidth <= want + 1, `${label}: horizontal overflow at ${want}px (${document.documentElement.scrollWidth}): ${out.join(' | ')}`) }
    store.setRole('educator'); store.navigate('classes'); await frame()
    check(store.selectClass('bio-201-p2').ok, 'The class did not open')
    store.reportRosterProblem({ id: 'bio-201-p2', note: 'Mateo Santos dropped the class this week' }); await frame()
    check(store.saveGrade({ id: 'bio-201-p2', studentId: store.getState().roster[0].id, grade: 'B+', comment: 'Strong lab write-up with a long comment that must wrap inside the narrow screen', advance: true }).ok, 'The grade did not save')
    check(store.stageIntake({ id: 'bio-201-p2', method: 'csv', text: 'Name,Grade\nMateo Santos,A\nSomeone Unknown With A Very Long Name,B/B+\nRiya Patel,banana' }).ok, 'The text did not stage')
    store.navigate('gradebook'); await frame()
    const before = document.querySelector('[data-form="grade-entry"]').dataset.student
    document.querySelector('#gb-grade').value = 'A'
    document.querySelector('[data-form="grade-entry"] button[value="next"]').click(); await frame()
    check(document.activeElement?.id === 'gb-grade', `Focus did not move to the grade field after save and next (on ${document.activeElement?.tagName}.${document.activeElement?.id})`)
    check(document.querySelector('[data-form="grade-entry"]').dataset.student !== before, 'Save and next did not move to the next student')
    document.querySelector('[data-action="prev-student"]').click(); await frame()
    check(document.activeElement?.id === 'gb-grade', 'Focus did not move to the grade field after Previous')
    check(document.querySelector('[data-form="grade-entry"]').dataset.student === before, 'Previous did not return to the earlier student')
    store.navigate('classes'); await frame()
    check(document.querySelector('[data-class-status="bio-201-p2"]'), 'The class status is missing')
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 2], ['es-US', 'rtl', 2]]) {
      store.setPreferences({ language, locale: language, dir, textSize }); await frame()
      for (const route of ['classes', 'gradebook', 'grade-intake', 'grade-history', 'class-setup']) {
        store.navigate(route); await frame()
        const label = `${language}/${dir}/${textSize}/${route}`
        check(document.querySelector({ classes: '[data-educator-classes]', gradebook: '[data-educator-gradebook]', 'grade-intake': '[data-educator-intake]', 'grade-history': '[data-educator-history]', 'class-setup': '[data-educator-setup]' }[route]), `${label}: the screen is missing`)
        fits(label)
        const railText = document.querySelector('.ds-rail')?.textContent || ''
        const names = { 'en-US': { classes: 'My classes', gradebook: 'Gradebook', 'grade-intake': 'Intake', 'grade-history': 'History', 'class-setup': 'Class setup' }, 'es-US': { classes: 'Mis clases', gradebook: 'Libro de calificaciones', 'grade-intake': 'Ingreso', 'grade-history': 'Historial', 'class-setup': 'Configuración de la clase' } }[language]
        for (const [id, name] of Object.entries(names)) check(railText.includes(name), `${label}: the rail does not show "${name}" for ${id}`)
        for (const control of document.querySelectorAll('main input, main select, main button')) check(control.labels?.length || control.textContent.trim(), `${label}: a control has no name`)
      }
    }
    result({ ok: true, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('the Educator screens fit at 320px and 1024px in English and Spanish at large text, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'acceptance-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/educator-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/educator-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'educator-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/educator-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.ok, true)
    assert.equal(result.width, width)
  }
})
