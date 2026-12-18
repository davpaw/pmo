import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { raw, toHtml } from './html.js'
import { mobileShell, summaryCard } from './patterns.js'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.37.6: the mobile shell and summary card in real Chrome with the real tokens and patterns stylesheet, at 320px and 390px, left to
// right and right to left, at normal and 200% text, in the three themes. Nothing is sent anywhere; the page is a local file.
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const LONG = 'Supercalifragilisticexpialidocious'.repeat(3)
const card = (id, extra = {}) => summaryCard({ id, title: `Next class ${LONG}`, value: `Biology 101 ${LONG}`, detail: 'Room 204 in the science building', status: { label: 'Today', tone: 'info' }, ask: { label: 'Ask about it', text: 'Tell me about my next class' }, open: { label: 'Open the schedule', data: { action: 'navigate', route: 'schedule' } }, ...extra })
const page = menuOpen => `<!doctype html><html lang="en" dir="ltr" data-theme="daylight"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${read('../../shared-personalization/src/tokens.css')}\n${read('./patterns.css')}\nbody{margin:0}</style></head><body>${toHtml(mobileShell({
  title: `Alex Rivera ${LONG}`, menuLabel: 'Menu', menuOpen, menu: raw('<a href="#home">Home</a><a href="#schedule">Schedule</a><a href="#money">Money</a>'),
  ask: { label: 'Ask or tell me anything', submitLabel: 'Ask', suggestions: ['What is due this week?', 'Show my balance'] }, aiLabel: 'Assistant',
  cardsLabel: 'Summaries', cards: [card('a'), card('b'), card('c', { open: null }), card('d'), card('e')],
}))}</body></html>`

const inspect = `(() => {
  const problems = [], W = innerWidth, dir = document.documentElement.dir
  const box = selector => document.querySelector(selector)?.getBoundingClientRect()
  if (document.documentElement.scrollWidth > W + 1) problems.push('horizontal overflow: content ' + document.documentElement.scrollWidth + ' in ' + W)
  const outside = [...document.querySelectorAll('body *')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > W + 1) })
  if (outside.length) problems.push('outside the viewport: ' + outside.slice(0, 3).map(el => el.className || el.tagName).join(', '))
  const small = [...document.querySelectorAll('button, input, a')].filter(el => el.offsetParent !== null).filter(el => { const r = el.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5 })
  if (small.length) problems.push('touch target under 44px: ' + small.slice(0, 3).map(el => (el.textContent || el.name || el.tagName).trim().slice(0, 20)).join(', '))
  const ai = box('.ds-mobile__ai'), firstCard = box('.ds-summary'), header = box('.ds-mobile__header')
  if (!(header.top < ai.top && ai.top < firstCard.top)) problems.push('order is not header, AI section, cards')
  const toggle = box('.ds-mobile__menu-toggle')
  if (dir === 'rtl' ? toggle.right < W - 40 : toggle.left > 40) problems.push('the hamburger is not at the start edge in ' + dir)
  const open = document.querySelector('.ds-mobile__menu-toggle').getAttribute('aria-expanded') === 'true'
  const menuShown = getComputedStyle(document.querySelector('.ds-mobile__menu')).display !== 'none'
  if (open !== menuShown) problems.push('menu shown=' + menuShown + ' but aria-expanded=' + open)
  if (document.querySelectorAll('.ds-summary').length !== 5) problems.push('expected five cards')
  return problems
})()`

test('the mobile shell and summary card hold at 320px and 390px, both directions, 200% text and three themes', { skip: !chrome, timeout: 120000 }, async t => {
  const profile = mkdtempSync(join(tmpdir(), 'shared-ui-mobile-patterns-'))
  writeFileSync(join(profile, 'closed.html'), page(false))
  writeFileSync(join(profile, 'open.html'), page(true))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 600; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(entry => entry.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error('Chrome did not answer ' + method + ' within 30 s')) }, 30000); pending.set(id, value => { clearTimeout(timer); resolve(value) }); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  let checked = 0
  for (const file of ['closed', 'open']) for (const width of [320, 390]) for (const dir of ['ltr', 'rtl']) for (const scale of [1, 2]) for (const theme of ['daylight', 'midnight', 'access']) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: true })
    await call('Page.navigate', { url: pathToFileURL(join(profile, `${file}.html`)).href })
    await until(async () => (await evaluate('document.readyState')) === 'complete' && (await evaluate('Boolean(document.querySelector(".ds-mobile"))')))
    await evaluate(`document.documentElement.dir = ${JSON.stringify(dir)}; document.documentElement.dataset.theme = ${JSON.stringify(theme)}; document.documentElement.style.setProperty('--preference-text-scale', '${scale}')`)
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    const problems = await evaluate(inspect)
    assert.deepEqual(problems, [], `${file} menu, ${width}px, ${dir}, text x${scale}, ${theme}`)
    checked++
  }
  assert.equal(checked, 48)
})
