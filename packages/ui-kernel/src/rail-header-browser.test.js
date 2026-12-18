import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { createHost, defineModule, html, renderAppHtml, roleOf } from './index.js'
import { initialHostPreferences } from './preferences.js'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Steps 8.2.5 and 8.2.16: the brand bar and rail layout in real Chrome with the real tokens, shared patterns and kernel stylesheet. The page is a local file.
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const mods = [
  defineModule({ id: 'rb-advisor', headerLayout: 'rail', role: roleOf('advisor', 'inbox'), routes: [{ id: 'inbox', label: 'Inbox', icon: 'I' }, { id: 'more', label: 'More', icon: 'M' }], views: { inbox: () => html`<h1>Inbox</h1>`, more: () => html`<h1>More</h1>` } }),
  defineModule({ id: 'rb-auditor', role: roleOf('auditor', 'log'), routes: [{ id: 'log', label: 'Log', icon: 'L' }], views: { log: () => html`<h1>Log</h1>` } }),
]
const pageFor = language => {
  const store = createHost({ modules: mods, clock: () => new Date('2026-10-18T14:00:00Z'), preferences: initialHostPreferences({ language }, 'daylight', language) })
  return `<!doctype html><html lang="${language}" dir="ltr" data-theme="daylight"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${read('../../shared-personalization/src/tokens.css')}\n${read('../../shared-ui/src/patterns.css')}\n${read('../../shared-ui/src/theme-menu.css')}\n${read('./style.css').replace(/@import[^;]*;/g, '')}</style></head><body><div id="app">${renderAppHtml(store.getState(), store.meta)}</div></body></html>`
}

const inspect = `(() => {
  const shown = selector => { const el = document.querySelector(selector); return Boolean(el) && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0 }
  const rail = document.querySelector('.ds-rail'), bar = document.querySelector('.brand-bar')
  const visible = el => el.getClientRects().length > 0
  const focusable = [...document.querySelectorAll('a, button, input, select, summary')].filter(el => visible(el) || el.matches('a.skip'))
  const channels = value => { const [r, g, b] = value.match(/[\\d.]+/g).map(Number); return [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }) }
  const luminance = value => { const [r, g, b] = channels(value); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const ratio = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
  const edColor = bar ? getComputedStyle(bar.querySelector('.ed')).color : null
  const barBack = bar ? getComputedStyle(bar).backgroundColor : null
  const barBox = bar ? bar.getBoundingClientRect() : null
  // 8.2.37: the display, language and motion controls moved to the Preferences page; the rail keeps only the Preferences item.
  const link = document.querySelector('.ds-rail .rail-prefs-link .rail-item')
  const prefs = (() => {
    if (!link || !rail) return null
    const target = link.getBoundingClientRect(), box = rail.getBoundingClientRect()
    return { name: link.textContent.trim(), toggle: [Math.round(target.width), Math.round(target.height)], inside: target.left >= box.left - 1 && target.right <= box.right + 1, clipped: link.scrollWidth > link.clientWidth + 1 ? 1 : 0, controls: rail.querySelectorAll('[data-change="language"], [data-change="text-size"], [data-change="theme"], [data-change="reduced-motion"], .rail-prefs').length }
  })()
  const institution = document.querySelector('.rail-portal__name')
  const small = focusable.filter(el => el.closest('.ds-rail') && el.type !== 'checkbox' && !(el.getBoundingClientRect().height >= 43.5)).map(el => el.id || el.className || el.tagName)
  const headerMenu = (() => { const details = document.querySelector('#header-menu'); if (!details || !visible(details)) return null; details.open = true; const panel = details.querySelector('.header-menu-panel').getBoundingClientRect(); const out = { width: Math.round(panel.width), start: Math.round(panel.left), end: Math.round(panel.right), viewport: document.documentElement.clientWidth }; details.open = false; return out })()
  return {
    width: innerWidth, viewport: document.documentElement.clientWidth, overflow: document.documentElement.scrollWidth - innerWidth,
    railShown: shown('.ds-rail'), railWidth: rail ? Math.round(rail.getBoundingClientRect().width) : 0, railStart: rail ? Math.round(rail.getBoundingClientRect().left) : 0,
    barShown: shown('.brand-bar'), barWidth: barBox ? Math.round(barBox.width) : 0, barPosition: bar ? getComputedStyle(bar).position : null, barControls: bar ? bar.querySelectorAll('a, button, input, select, summary, [tabindex]').length : -1, barText: bar ? bar.querySelector('.wordmark').textContent.replace(/\\s+/g, '') : '',
    edContrast: edColor ? Math.round(ratio(edColor, barBack) * 100) / 100 : 0,
    demoBar: shown('.ds-rail .ds-demo-bar'), ask: shown('.ds-main .ask-first .ds-ask'), railAsk: shown('.ds-rail .ds-ask'), compact: shown('.compact-topbar'),
    portal: shown('.rail-portal'), person: shown('.rail-person'), institutionSize: institution ? parseFloat(getComputedStyle(institution).fontSize) : 0, rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
    cards: rail ? [...rail.children].slice(0, 2).map(el => el.className) : [],
    order: focusable.map(el => el.closest('.ds-ask') ? 'ask' : el.closest('.ds-rail > .rail, .ds-rail nav') ? 'rail-nav' : el.closest('.ds-demo-bar') ? 'session' : el.closest('.compact-topbar') ? 'compact' : el.className || el.tagName),
    prefs, small, headerMenu,
    scenario: Boolean(document.querySelector('.ds-rail #rail-role-select')),
    resets: [...document.querySelectorAll('[data-action="reset"]')].filter(visible).map(el => el.closest('.ds-rail') ? 'rail' : 'page'),
    scenarios: [...document.querySelectorAll('select[data-change="role"]')].filter(visible).map(el => el.closest('.ds-rail') ? 'rail' : 'page'),
    labelled: [...document.querySelectorAll('.ds-rail input, .ds-rail select')].every(el => document.querySelector('label[for="' + el.id + '"]'))
  }
})()`

test('the brand bar and rail show at 768px and wider and the compact header below, in both languages, directions and at 200% text', { skip: !chrome, timeout: 240000 }, async t => {
  const profile = mkdtempSync(join(tmpdir(), 'ui-kernel-rail-'))
  writeFileSync(join(profile, 'en.html'), pageFor('en-US'))
  writeFileSync(join(profile, 'es.html'), pageFor('es-US'))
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
  const look = async (file, width, dir, scale) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await call('Page.navigate', { url: pathToFileURL(join(profile, file)).href })
    await until(async () => (await evaluate('document.readyState')) === 'complete' && (await evaluate('Boolean(document.querySelector(".ds-shell"))')))
    await evaluate(`document.documentElement.dir = ${JSON.stringify(dir)}; document.documentElement.style.fontSize = '${scale * 100}%'`)
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    return evaluate(inspect)
  }
  for (const [file, session] of [['en.html', 'Prototype'], ['es.html', 'Prototipo']]) for (const dir of ['ltr', 'rtl']) for (const scale of [1, 2]) {
    for (const width of [768, 1024, 1440]) {
      const got = await look(file, width, dir, scale), label = `${file} ${width}px ${dir} x${scale}`
      assert.deepEqual([got.railShown, got.barShown, got.demoBar, got.ask, got.compact, got.portal, got.person], [true, true, true, true, false, true, true], label)
      assert.deepEqual(got.cards, ['rail-portal', 'rail-person'], `${label}: the institution card and the person card are first in the rail`)
      assert.equal(got.railWidth, 340, label)
      assert.equal(dir === 'rtl' ? got.railStart + got.railWidth : got.railStart, dir === 'rtl' ? got.viewport : 0, `${label}: rail at the layout viewport start edge (excluding the vertical scrollbar)`)
      assert.ok(got.overflow <= 1, `${label}: horizontal overflow ${got.overflow}`)
      assert.equal(got.barWidth, got.viewport, `${label}: the brand bar spans the full width`)
      assert.equal(got.barPosition, 'sticky', `${label}: the brand bar is sticky`)
      assert.equal(got.barControls, 0, `${label}: the header holds the brand only, no control`)
      assert.equal(got.barText, 'HigherEd', `${label}: the header text is the brand`)
      assert.ok(got.edContrast >= 4.5, `${label}: Ed on the bar is ${got.edContrast}:1`)
      assert.equal(got.institutionSize, 1.75 * got.rem, `${label}: the institution name is 1.75rem`)
      assert.ok(got.labelled, `${label}: controls have labels`)
      assert.ok(got.scenario, `${label}: the session scenario choice is in the rail in demo mode`)
      assert.deepEqual(got.scenarios, ['rail'], `${label}: the scenario choice is in the rail and nowhere else on the page`)
      assert.deepEqual(got.resets, ['rail'], `${label}: Reset demo is in the rail and nowhere else on the page`)
      assert.deepEqual(got.small, [], `${label}: rail controls under 44px`)
      const order = got.order
      assert.equal(got.railAsk, false, `${label}: the ask box left the rail for the top of the main column (8.2.20)`)
      assert.ok(order.indexOf('rail-nav') < order.indexOf('session') && order.indexOf('session') < order.indexOf('ask'), `${label}: keyboard order is routes (with the Preferences item), session tools, then the ask box that opens the main column: ${order}`)
      assert.ok(!order.includes('compact'), `${label}: no compact header control is reachable beside the rail`)
      assert.equal(got.prefs.name, file === 'en.html' ? 'Preferences' : 'Preferencias', `${label}: the Preferences item has a visible name`)
      assert.ok(got.prefs.toggle[0] >= 44 && got.prefs.toggle[1] >= 44, `${label}: preferences target ${got.prefs.toggle}`)
      assert.ok(got.prefs.inside, `${label}: the Preferences item stays inside the rail`)
      assert.equal(got.prefs.clipped, 0, `${label}: the Preferences item is not clipped`)
      assert.equal(got.prefs.controls, 0, `${label}: the rail holds no display, language or motion control any more`)
    }
    for (const width of [320, 360, 767]) {
      const got = await look(file, width, dir, scale), label = `${file} ${width}px ${dir} x${scale}`
      assert.deepEqual([got.railShown, got.barShown, got.compact], [false, false, true], label)
      assert.deepEqual(got.resets, ['page'], `${label}: on a phone Reset demo is in the page footer, once`)
      assert.ok(got.overflow <= 1, `${label}: horizontal overflow ${got.overflow}`)
      assert.ok(got.headerMenu, `${label}: the menu opens`)
      assert.ok(got.headerMenu.start >= 0 && got.headerMenu.end <= got.headerMenu.viewport && got.headerMenu.width >= got.headerMenu.viewport - 2 * 12 * scale - 2, `${label}: the menu is the full width of the phone ${JSON.stringify(got.headerMenu)}`)
    }
  }
})
