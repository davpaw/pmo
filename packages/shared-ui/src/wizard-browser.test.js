import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { FIXTURE_STEPS } from './wizard-fixture.js'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.24: the shared wizard in real Chrome with the real tokens and patterns stylesheets. Keyboard use, en-US and es-US,
// left to right and right to left, normal and 200% text, 320px and desktop widths, three themes, and no overflow. The page is
// served from a throwaway local server and nothing is sent anywhere. Set WIZARD_SHOTS to a directory to also save screenshots.
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const LONG = 'Supercalifragilisticexpialidocious'.repeat(2)
const steps = FIXTURE_STEPS.map(step => step.id === 'sleep' ? { ...step, question: { en: `${step.question.en} ${LONG}`, es: `${step.question.es} ${LONG}` } } : step)

const pageHtml = `<!doctype html><html lang="en" dir="ltr" data-theme="daylight"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/patterns.css"><style>body{margin:0;padding:var(--space-3)}</style></head><body><div id="app"></div><script type="module">
import { createWizard, wizardView } from '/wizard.js'
import { toHtml } from '/html.js'
const steps = ${JSON.stringify(steps)}
let w = createWizard(steps), locale = 'en-US', error = null, help = '', submitted = null
const ANSWERS = { sleep: 'early', tidy: '4', accessible: 'yes', consent: 'yes', choice1: 'Forbes Hall', choice2: 'Oakland Hall' }
const app = document.getElementById('app')
const render = (focus = true) => { app.innerHTML = toHtml(wizardView({ wizard: w, locale, heading: locale === 'es-US' ? 'Preferencias de vivienda estudiantil' : 'Student housing preferences', error, help, doneBody: submitted ? '<h1 id="wz-title" tabindex="-1">' + (locale === 'es-US' ? 'Enviado' : 'Sent') + '</h1>' : null })); if (focus) app.querySelector('[tabindex="-1"]')?.focus({ preventScroll: true }) }
const act = (el) => {
  const a = el.dataset.action
  if (a === 'wz-pick') { const step = w.current(); const cur = w.answers[step.id]; w.answer(step.id, step.kind === 'check' && cur === el.dataset.value ? '' : el.dataset.value); error = null; render(false); app.querySelector('[data-action="wz-pick"][aria-pressed="true"]')?.focus(); return }
  if (a === 'wz-next') { const r = w.next(); error = r.ok ? null : r.error; help = ''; render(r.ok); return }
  if (a === 'wz-back') { w.back(); error = null; help = ''; render() }
  if (a === 'wz-skip') { w.skip(); error = null; help = ''; render() }
  if (a === 'wz-edit') { w.goTo(el.dataset.id); error = null; render() }
  if (a === 'wz-later') { w.saveForLater(); window.__saved = w.saved; render(false) }
  if (a === 'wz-help') { help = w.current().help?.[locale.slice(0, 2)] ?? ''; render(false) }
  if (a === 'wz-help-close') { help = ''; render(false) }
  if (a === 'wz-submit') { const r = w.submit(); error = r.ok ? null : r.error; if (r.ok) { submitted = r.answers; window.__submitted = r.answers }; render() }
}
app.addEventListener('click', (event) => { const el = event.target.closest('[data-action]'); if (el) act(el) })
window.__set = ({ view, loc, dir, theme, scale }) => {
  locale = loc; error = null; help = ''; submitted = null; window.__submitted = null
  document.documentElement.lang = loc.slice(0, 2); document.documentElement.dir = dir; document.documentElement.dataset.theme = theme
  document.documentElement.style.setProperty('--preference-text-scale', String(scale)); document.documentElement.style.fontSize = scale * 100 + '%'
  w = createWizard(steps)
  if (view === 'step') w.goTo('sleep')
  if (view === 'scale') { w.answer('sleep', 'early'); w.goTo('tidy') }
  if (view === 'consent') { w.goTo('consent') }
  if (view === 'review' || view === 'review-missing' || view === 'help') for (const [id, v] of Object.entries(ANSWERS)) { if (view === 'review-missing' && id === 'consent') continue; w.answer(id, v) }
  if (view === 'review' || view === 'review-missing') { w.goTo(w.total - 1); if (view === 'review-missing') { error = 'missing' } }
  if (view === 'help') { w.goTo('sleep'); help = steps[0].help[loc.slice(0, 2)] }
  render(false)
}
window.__ready = true
</script></body></html>`

const inspect = `(() => {
  const problems = [], W = innerWidth, dir = document.documentElement.dir
  if (document.documentElement.scrollWidth > W + 1) problems.push('horizontal overflow: content ' + document.documentElement.scrollWidth + ' in ' + W)
  const outside = [...document.querySelectorAll('body *')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > W + 1) })
  if (outside.length) problems.push('outside the viewport: ' + outside.slice(0, 3).map(el => el.className || el.tagName).join(', '))
  const small = [...document.querySelectorAll('button')].filter(el => el.offsetParent !== null).filter(el => { const r = el.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5 })
  if (small.length) problems.push('touch target under 44px: ' + small.slice(0, 3).map(el => el.textContent.trim().slice(0, 20)).join(', '))
  const back = document.querySelector('[data-action="wz-back"]'), last = document.querySelector('[data-action="wz-next"], [data-action="wz-submit"]')
  if (back && last) { const a = back.getBoundingClientRect(), b = last.getBoundingClientRect(); if (a.top === b.top && (dir === 'rtl' ? a.left < b.left : a.left > b.left)) problems.push('Back is not at the start edge in ' + dir) }
  const bar = document.querySelector('[role="progressbar"]'); if (!bar || !bar.getAttribute('aria-label')) problems.push('no named progress bar')
  const title = document.querySelector('.ds-wizard__title'); if (!title || !title.textContent.trim()) problems.push('no title')
  // A word that would fit on a line must not be split across two (8.2.36). Words wider than their row or header may still break.
  const split = []
  for (const el of document.querySelectorAll('.ds-wizard__heading, .ds-wizard__row dt, .ds-wizard__row dd, .ds-wizard__edit button')) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const match of node.data.matchAll(/\\S+/g)) {
        const range = document.createRange(); range.setStart(node, match.index); range.setEnd(node, match.index + match[0].length)
        const lines = new Set([...range.getClientRects()].map(rect => Math.round(rect.top)))
        if (lines.size < 2) continue
        const probe = document.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap'
        const style = getComputedStyle(el); probe.style.font = style.font; probe.style.letterSpacing = style.letterSpacing; probe.style.textTransform = style.textTransform; probe.textContent = match[0]
        document.body.append(probe); const natural = probe.getBoundingClientRect().width; probe.remove()
        const box = el.closest('.ds-wizard__row, .ds-wizard__top') ?? el, bs = getComputedStyle(box), room = box.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight)
        if (natural <= room) split.push((el.className || el.tagName) + ': ' + match[0])
      }
    }
  }
  if (split.length) problems.push('word split inside: ' + split.slice(0, 3).join(', '))
  return problems
})()`

test('the wizard works by keyboard and holds at 320px and desktop, both locales and directions, 200% text and three themes', { skip: !chrome, timeout: 240000 }, async t => {
  const profile = mkdtempSync(join(tmpdir(), 'shared-ui-wizard-'))
  const files = { '/tokens.css': ['../../shared-personalization/src/tokens.css', 'text/css'], '/patterns.css': ['./patterns.css', 'text/css'], '/wizard.js': ['./wizard.js', 'text/javascript'], '/html.js': ['./html.js', 'text/javascript'], '/escape.js': ['./escape.js', 'text/javascript'] }
  const server = createServer((request, response) => {
    const path = request.url.split('?')[0]
    if (path === '/page.html') { response.writeHead(200, { 'content-type': 'text/html' }); return response.end(pageHtml) }
    const file = files[path]
    if (!file) { response.writeHead(404); return response.end() }
    response.writeHead(200, { 'content-type': file[1] }); response.end(read(file[0]))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  let child, socket
  t.after(async () => { socket?.close(); server.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 600; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(entry => entry.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, returnByValue: true }); if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails.exception?.description ?? result.exceptionDetails)); return result.result?.value }
  const open = async (width, height = 800) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 })
    await call('Page.navigate', { url: `${base}/page.html` })
    await until(async () => (await evaluate('document.readyState')) === 'complete' && (await evaluate('window.__ready === true')))
  }
  const settle = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  const key = async name => { for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: name, code: name === ' ' ? 'Space' : name, windowsVirtualKeyCode: { Tab: 9, Enter: 13, ' ': 32 }[name], text: type === 'keyDown' && name === 'Enter' ? '\r' : type === 'keyDown' && name === ' ' ? ' ' : undefined }) }
  const active = () => evaluate('(() => { const a = document.activeElement; return a ? (a.dataset.action || a.id || a.tagName) + (a.dataset.value ? ":" + a.dataset.value : "") : "" })()')
  const tabTo = async target => { for (let n = 0; n < 30; n++) { await key('Tab'); if ((await active()) === target) return } throw Error(`Tab never reached ${target}; at ${await active()}`) }
  const text = selector => evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent.trim()`)
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const nextStep = async () => { await tabTo('wz-next'); await key('Enter'); await settle() }

  // Keyboard: Next is blocked on a required step; choose with Space; reach Review and Submit with the keyboard.
  await open(1024)
  await evaluate("__set({ view: 'step', loc: 'en-US', dir: 'ltr', theme: 'daylight', scale: 1 })"); await settle()
  await nextStep()
  assert.match(await text('.ds-wizard__error'), /Answer this question/, 'Next on an unanswered required step is blocked')
  assert.match(await text('.ds-wizard__step-of'), /Step 1 of 7/)
  await tabTo('wz-pick:early'); await key(' '); await settle()
  assert.equal(await active(), 'wz-pick:early', 'focus stays on the chosen option')
  assert.equal(await evaluate('document.querySelector("[aria-pressed=true]").dataset.value'), 'early')
  await nextStep()
  assert.match(await text('.ds-wizard__step-of'), /Step 2 of 7/)
  assert.equal(await evaluate('document.activeElement.classList.contains("ds-wizard__title")'), true, 'focus moves to the new step title')
  await click('[data-action="wz-pick"][data-value="4"]')
  await nextStep()
  assert.match(await text('.ds-wizard__step-of'), /Step 3 of 7/)
  await tabTo('wz-skip'); await key('Enter'); await settle()
  assert.match(await text('.ds-wizard__title'), /housing office/, 'the optional step is skipped; the consent step is next')
  assert.equal(await evaluate('Boolean(document.querySelector(\'[data-action="wz-skip"]\'))'), false, 'a consent step offers no Skip')
  await nextStep()
  assert.match(await text('.ds-wizard__error'), /Answer this question/, 'consent cannot be passed')
  await tabTo('wz-pick:yes'); await key('Enter'); await settle()
  await nextStep()
  await click('[data-action="wz-pick"][data-value="Forbes Hall"]')
  await nextStep()
  await tabTo('wz-skip'); await key('Enter'); await settle()
  assert.match(await text('.ds-wizard__step-of'), /Step 7 of 7/)
  assert.equal(await evaluate('document.querySelectorAll(\'[data-action="wz-edit"]\').length'), 6, 'Review lists every question with an Edit link')
  await click('[data-action="wz-edit"][data-id="tidy"]'); await settle()
  assert.match(await text('.ds-wizard__title'), /How tidy/)
  assert.equal(await evaluate('document.querySelector("[aria-pressed=true]").dataset.value'), '4', 'Edit keeps the answer')
  for (let n = 0; n < 6 && !/Step 7 of 7/.test(await text('.ds-wizard__step-of')); n++) {
    await tabTo(await evaluate('Boolean(document.querySelector(\'[data-action="wz-next"]\'))') ? 'wz-next' : 'wz-skip'); await key('Enter'); await settle()
  }
  await tabTo('wz-submit'); await key('Enter'); await settle()
  assert.deepEqual(await evaluate('window.__submitted'), { sleep: 'early', tidy: '4', consent: 'yes', choice1: 'Forbes Hall' }, 'Submit sends exactly what Review listed')

  // Layout: every view, locale, direction, text size and theme at 320px and desktop.
  const shots = process.env.WIZARD_SHOTS
  if (shots) mkdirSync(shots, { recursive: true })
  let checked = 0
  for (const width of [320, 1024]) {
    await open(width)
    for (const view of ['step', 'scale', 'consent', 'help', 'review', 'review-missing']) for (const loc of ['en-US', 'es-US']) for (const dir of ['ltr', 'rtl']) for (const scale of [1, 2]) for (const theme of ['daylight', 'midnight', 'access']) {
      await evaluate(`__set(${JSON.stringify({ view, loc, dir, theme, scale })})`); await settle()
      if (process.env.WIZARD_DEBUG) console.log(view, loc, dir, width, await evaluate('JSON.stringify([innerWidth, document.documentElement.scrollWidth, document.querySelector(".ds-wizard").getBoundingClientRect().toJSON()])'))
      assert.deepEqual(await evaluate(inspect), [], `${view}, ${loc}, ${dir}, text x${scale}, ${theme}, ${width}px`)
      if (shots && ((theme === 'daylight' && scale === 1 && dir === (loc === 'es-US' ? 'rtl' : 'ltr')) || (scale === 2 && theme === 'access' && loc === 'en-US' && dir === 'ltr'))) {
        const image = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height: 800, scale: 1 } }); writeFileSync(join(shots, `${view}-${loc}-${dir}-x${scale}-${theme}-${width}.png`), Buffer.from(image.data, 'base64'))
      }
      checked++
    }
  }
  assert.equal(checked, 2 * 6 * 2 * 2 * 2 * 3)
})
