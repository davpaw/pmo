import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { createHost, defineModule, html, renderAppHtml, roleOf } from './index.js'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.5: the rail layout in real Chrome with the real tokens, shared patterns and kernel stylesheet. The page is a local file.
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const module = defineModule({ id: 'rb-advisor', headerLayout: 'rail', role: roleOf('advisor', 'inbox'), routes: [{ id: 'inbox', label: 'Inbox', icon: 'I' }, { id: 'more', label: 'More', icon: 'M' }], views: { inbox: () => html`<h1>Inbox</h1>`, more: () => html`<h1>More</h1>` } })
const store = createHost({ modules: [module], clock: () => new Date('2026-10-18T14:00:00Z') })
const page = `<!doctype html><html lang="en" dir="ltr" data-theme="daylight"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${read('../../shared-personalization/src/tokens.css')}\n${read('../../shared-ui/src/patterns.css')}\n${read('./style.css').replace(/@import[^;]*;/g, '')}</style></head><body><div id="root">${renderAppHtml(store.getState(), store.meta)}</div></body></html>`

const inspect = `(() => {
  const shown = selector => { const el = document.querySelector(selector); return Boolean(el) && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0 }
  const rail = document.querySelector('.ds-rail')
  const focusable = [...document.querySelectorAll('a, button, input, select')].filter(el => el.offsetParent !== null || el.matches('a.skip'))
  return {
    width: innerWidth, viewport: document.documentElement.clientWidth, overflow: document.documentElement.scrollWidth - innerWidth,
    railShown: shown('.ds-rail'), railWidth: rail ? Math.round(rail.getBoundingClientRect().width) : 0, railStart: rail ? Math.round(rail.getBoundingClientRect().left) : 0,
    demoBar: shown('.ds-demo-bar'), ask: shown('.ds-rail .ds-ask'), compact: shown('.compact-topbar'),
    order: focusable.map(el => el.closest('.ds-ask') ? 'ask' : el.closest('.ds-rail') ? 'rail-nav' : el.closest('.ds-demo-bar') ? 'demo-bar' : el.closest('.compact-topbar') ? 'compact' : el.className || el.tagName),
    display: (() => { const toggle = document.querySelector('.ds-demo-bar .theme-menu__toggle'), menu = toggle?.closest('details'); if (!menu) return null; const size = toggle.getBoundingClientRect(); menu.open = true; const panel = menu.querySelector('.theme-menu__panel').getBoundingClientRect(); const out = { name: toggle.textContent.trim(), size: [Math.round(size.width), Math.round(size.height)], inside: panel.left >= -1 && panel.right <= document.documentElement.clientWidth + 1, controls: ['wide-language-select', 'wide-text-size-select', 'wide-theme-select', 'wide-motion-select'].map(id => Boolean(document.querySelector('#' + id) && document.querySelector('label[for="' + id + '"]'))) }; menu.open = false; return out })(),
    labelled: [...document.querySelectorAll('.ds-rail input, .ds-demo-bar select')].every(el => document.querySelector('label[for="' + el.id + '"]'))
  }
})()`

test('the rail layout shows at 768px and wider and the compact header below, in both directions and at 200% text', { skip: !chrome, timeout: 120000 }, async t => {
  const profile = mkdtempSync(join(tmpdir(), 'ui-kernel-rail-'))
  writeFileSync(join(profile, 'page.html'), page)
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } rmSync(profile, { recursive: true, force: true }) })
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
  const look = async (width, dir, scale) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await call('Page.navigate', { url: pathToFileURL(join(profile, 'page.html')).href })
    await until(async () => (await evaluate('document.readyState')) === 'complete' && (await evaluate('Boolean(document.querySelector(".ds-shell"))')))
    await evaluate(`document.documentElement.dir = ${JSON.stringify(dir)}; document.documentElement.style.fontSize = '${scale * 100}%'`)
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    return evaluate(inspect)
  }
  for (const dir of ['ltr', 'rtl']) for (const scale of [1, 2]) {
    for (const width of [768, 1024, 1440]) {
      const got = await look(width, dir, scale), label = `${width}px ${dir} x${scale}`
      assert.deepEqual([got.railShown, got.demoBar, got.ask, got.compact], [true, true, true, false], label)
      assert.equal(got.railWidth, 340, label)
      assert.equal(dir === 'rtl' ? got.railStart + got.railWidth : got.railStart, dir === 'rtl' ? got.viewport : 0, `${label}: rail at the layout viewport start edge (excluding the vertical scrollbar)`)
      assert.ok(got.overflow <= 1, `${label}: horizontal overflow ${got.overflow}`)
      assert.ok(got.labelled, `${label}: controls have labels`)
      assert.equal(got.display.name, 'Display', `${label}: Display menu is in the demo bar`)
      assert.ok(got.display.size[0] >= 44 && got.display.size[1] >= 44, `${label}: Display tap target ${got.display.size}`)
      assert.ok(got.display.inside && got.display.controls.every(Boolean), `${label}: Display panel stays on screen with labelled controls ${JSON.stringify(got.display)}`)
      const firstRail = got.order.indexOf('ask')
      assert.ok(got.order.indexOf('demo-bar') < firstRail && firstRail < got.order.indexOf('rail-nav'), `${label}: keyboard order is demo bar, ask box, then routes: ${got.order}`)
    }
    for (const width of [320, 767]) {
      const got = await look(width, dir, scale), label = `${width}px ${dir} x${scale}`
      assert.deepEqual([got.railShown, got.demoBar, got.compact], [false, false, true], label)
      assert.ok(got.overflow <= 1, `${label}: horizontal overflow ${got.overflow}`)
    }
  }
})
