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
    const { composedSections } = await import('/src/composed.js')
    const { toHtml } = await import('@highered/shared-ui')
    await import('@highered/ui-kernel/bootstrap')
    const want = Number(new URL(location.href).searchParams.get('w'))
    const over = el => el.getBoundingClientRect().right > want + 1
    const fits = label => { const out = [...document.querySelectorAll('#app *')].filter(el => over(el) && ![...el.children].some(over) && !el.closest('.table-wrap')).slice(0, 5).map(el => `${el.tagName}.${el.className} ${Math.round(el.getBoundingClientRect().right)} "${(el.textContent || '').trim().slice(0, 40)}"`); check(out.length === 0 && document.documentElement.scrollWidth <= want + 1, `${label}: horizontal overflow at ${want}px (${document.documentElement.scrollWidth}): ${out.join(' | ')}`) }
    const CLASS = 'bio-201-p2'
    const people = [{ studentId: 'S-101', name: 'Mateo Santos With A Very Long Family Name Indeed', section: 'A' }, { studentId: 'S-102', name: 'Riya Patel', section: 'A' }, { studentId: 'S-103', name: 'Noah Green', section: 'B' }]
    const grades = { found: true, classId: CLASS, assignmentId: 'course', lock: 'open', assignments: [{ id: 'course', title: 'Course grade' }, { id: 'a-1', title: 'Midterm Exam With A Long Title For Narrow Screens' }], summary: { total: 3, graded: 1, missing: ['S-102', 'S-103'], average: 3.7 },
      grades: [{ ...people[0], grade: 'A-', comment: 'Strong lab write-up with a long comment that must wrap inside the narrow screen', source: 'lms', at: '2026-12-14T10:00:00.000Z' }, people[1], people[2]] }
    const lms = { classId: CLASS, importId: 'i1', via: 'api', kind: 'grades', rows: [{ k: 'S-101|course', s: 'changed', n: 'Mateo Santos', g: 'B', c: 'A-' }, { k: 'S-999|course', s: 'unmatched', n: null, g: 'A', c: null }] }
    const base = (language, dir, textSize) => ({
      preferences: { language, locale: language, dir, textSize }, actor: { id: 'rollout-educator', roles: ['educator'] }, identity: { status: 'loaded' }, connection: { online: true }, route: 'gradebook',
      viewState: { educator: { classId: CLASS, lms } },
      resources: { 'educator-classes': { status: 'loaded', data: { data: { classes: [{ id: CLASS, title: 'Biology 201', term: 'Fall 2026', sections: ['A', 'B'], students: 3 }] } } }, 'educator-grades': { status: 'loaded', data: { data: grades } }, 'educator-requests': { status: 'loaded', data: { data: { proposals: [] } } } },
    })
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 2], ['es-US', 'rtl', 2]]) {
      document.documentElement.dir = dir; document.documentElement.lang = language
      for (const route of ['classes', 'gradebook', 'grade-intake', 'grade-history']) {
        const label = `${language}/${dir}/${textSize}/${route}`
        document.querySelector('#app').innerHTML = `<main>${toHtml(composedSections[route].render({ ...base(language, dir, textSize), route }, {}))}</main>`; await frame()
        check(document.querySelector('[data-educator-privacy]'), `${label}: the privacy panel is missing`)
        if (route === 'grade-intake') check(document.querySelector('#app').textContent.includes('Mateo Santos'), `${label}: the LMS panel is missing`)
        fits(label)
        for (const control of document.querySelectorAll('main input, main select, main button, main textarea')) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: a control has no name`)
      }
    }
    result({ ok: true, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}

test('the composed Educator screens fit at 320px and 1024px in English and Spanish at large text, in a real browser', { skip: !chrome, timeout: 90000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'acceptance-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/composed-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/composed-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'educator-composed-browser-'))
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
    await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/composed-probe?w=${width}` })
    const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
    assert.equal(result.error, undefined, result.error)
    assert.equal(result.ok, true)
    assert.equal(result.width, width)
  }
})
