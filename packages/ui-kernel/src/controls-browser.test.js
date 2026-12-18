import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { button, statusPill, toHtml } from '@highered/shared-ui'
import { chip } from './ui.js'
import { shellMessage } from './shell-copy.js'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.6: the kernel buttons and pills in real Chrome with the real tokens, shared patterns and kernel stylesheet.
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const TONES = [['neutral', 'status.offer.declined'], ['info', 'outcomeNote'], ['ok', 'outcomePass'], ['warn', 'outcomeReview'], ['danger', 'status.task.overdue']]
const markup = language => {
  const preferences = { language }
  return `<main><h1>${shellMessage(preferences, 'workspace')}</h1>
  <p id="buttons">${[button({ label: shellMessage(preferences, 'refresh'), data: { action: 'api-refresh' } }), button({ label: shellMessage(preferences, 'ask'), kind: 'primary' }), button({ label: shellMessage(preferences, 'resetDemo'), kind: 'approve' }), button({ label: shellMessage(preferences, 'dismiss'), kind: 'decline' })].map(toHtml).join(' ')}</p>
  <p id="legacy"><button class="btn" id="legacy-btn">${shellMessage(preferences, 'refresh')}</button></p>
  <ul id="pills">${TONES.map(([tone, key]) => `<li>${toHtml(statusPill({ label: shellMessage(preferences, key), tone }))}</li>`).join('')}</ul>
  <ul id="chips">${TONES.map(([tone, key]) => `<li>${toHtml(chip(shellMessage(preferences, key), tone, preferences))}</li>`).join('')}</ul></main>`
}
const page = language => `<!doctype html><html lang="${language}" dir="ltr" data-theme="daylight"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${read('../../shared-personalization/src/tokens.css')}\n${read('../../shared-ui/src/patterns.css')}\n${read('./style.css').replace(/@import[^;]*;/g, '')}</style></head><body>${markup(language)}</body></html>`

const inspect = `(() => {
  const css = el => getComputedStyle(el)
  const buttons = [...document.querySelectorAll('#buttons button, #legacy-btn')]
  const pills = [...document.querySelectorAll('#pills .ds-pill, #chips .ds-pill')]
  return {
    overflow: document.documentElement.scrollWidth - innerWidth,
    h1: document.querySelectorAll('h1').length,
    buttons: buttons.map(el => ({ name: el.textContent.trim(), radius: css(el).borderTopLeftRadius, height: el.getBoundingClientRect().height, border: css(el).borderTopColor, bg: css(el).backgroundColor, width: css(el).borderTopWidth })),
    pills: pills.map(el => ({ text: el.textContent.trim(), radius: css(el).borderTopLeftRadius, tone: el.className, border: css(el).borderTopColor, shown: el.getBoundingClientRect().width > 0 }))
  }
})()`

test('kernel buttons and pills take the shared shapes in both languages and directions at 200% text', { skip: !chrome, timeout: 120000 }, async t => {
  const profile = mkdtempSync(join(tmpdir(), 'ui-kernel-controls-'))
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
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  for (const language of ['en-US', 'es-US']) {
    writeFileSync(join(profile, `${language}.html`), page(language))
    for (const dir of ['ltr', 'rtl']) for (const scale of [1, 2]) for (const width of [320, 1024]) {
      const label = `${language} ${dir} x${scale} ${width}px`
      await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
      await call('Page.navigate', { url: pathToFileURL(join(profile, `${language}.html`)).href })
      await until(async () => (await evaluate('document.readyState')) === 'complete' && (await evaluate('Boolean(document.querySelector("#pills li"))')))
      await evaluate(`document.documentElement.dir = ${JSON.stringify(dir)}; document.documentElement.style.fontSize = '${scale * 100}%'`)
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
      const got = await evaluate(inspect)
      assert.ok(got.overflow <= 1, `${label}: horizontal overflow ${got.overflow}`)
      assert.equal(got.h1, 1, label)
      assert.equal(got.buttons.length, 5, label)
      for (const b of got.buttons) {
        assert.equal(b.radius, '10px', `${label}: ${b.name} radius`)
        assert.ok(b.name.length > 0 && b.height >= 44, `${label}: ${b.name} is named and 44px tall (${b.height})`)
      }
      const [secondary, primary, approve, decline, legacy] = got.buttons
      assert.equal(legacy.radius, secondary.radius, label)
      assert.equal(legacy.border, secondary.border, `${label}: .btn matches the secondary button`)
      assert.notEqual(primary.bg, secondary.bg, label)
      assert.equal(approve.bg, secondary.bg, `${label}: Approve is an outline, not filled`)
      assert.equal(decline.bg, secondary.bg, `${label}: Decline is an outline, not filled`)
      assert.notEqual(approve.border, secondary.border, label)
      assert.notEqual(decline.border, secondary.border, label)
      assert.notEqual(approve.border, decline.border, label)
      assert.equal(got.pills.length, 10, label)
      for (const p of got.pills) assert.ok(p.shown && p.text.length > 1 && p.radius === '999px', `${label}: pill "${p.text}" carries a word`)
      const tones = got.pills.slice(0, 5).map(p => p.border)
      assert.equal(new Set(tones).size, 5, `${label}: five distinct tones`)
      assert.deepEqual(got.pills.slice(5).map(p => p.border), tones, `${label}: kernel chip matches statusPill`)
    }
  }
})
