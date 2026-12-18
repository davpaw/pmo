import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.2.18: the Preferences page, preset gallery and theme editor in real Chrome with the real tokens, shared patterns and kernel
// stylesheet, driven through the real bootstrap. Only synthetic fixture data is rendered.
const page = () => {
  const params = new URL(location.href).searchParams
  const seed = JSON.parse(params.get('seed') || 'null')
  if (seed && sessionStorage.getItem('seeded') !== params.get('n')) { localStorage.clear(); localStorage.setItem('highered-preferences-v1', JSON.stringify({ version: 1, ...seed })); sessionStorage.setItem('seeded', params.get('n')) }
  const run = async () => {
    const { bootstrap } = await import('/src/bootstrap.js')
    const { defineModule, html, roleOf } = await import('/src/index.js')
    const mod = defineModule({ id: 'tb-advisor', headerLayout: 'rail', role: roleOf('advisor', 'inbox'), routes: [{ id: 'inbox', label: 'Inbox', icon: 'I' }, { id: 'more', label: 'More', icon: 'M' }], views: { inbox: () => html`<h1>Inbox</h1><p>Fixture inbox</p>`, more: () => html`<h1>More</h1>` } })
    window.__store = bootstrap({ modules: [mod], root: document.querySelector('#app') })
    document.title = 'ready'
  }
  run().catch(error => { document.title = 'error: ' + error.message })
}

test('the Preferences page: presets, token editor, contrast refusal, persistence and reset, in real Chrome', { skip: !chrome, timeout: 240000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'kernel-theme-'))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'theme-probe', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/theme-probe') return next()
    const source = '<!doctype html><html lang="en-US"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module">(' + page.toString() + ')()</script></body></html>'
    res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/theme-probe', source))
  }) } }] })
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen(); const port = server.httpServer.address().port
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 300; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const debugPort = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
  socket = new WebSocket(pages.find(item => item.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let sequence = 0
  const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data); const handlers = pending.get(data.id); if (handlers) { pending.delete(data.id); data.error ? handlers.reject(Error(data.error.message)) : handlers.resolve(data.result) } })
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => { const out = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (out.exceptionDetails) throw Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text); return out.result.value }
  const frame = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  let opened = 0
  const open = async (width, { language = 'en-US', dir = 'ltr', size = 1, seed = null } = {}) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    const prefs = { language, locale: language, dir, textSize: size, ...(seed || {}) }
    await call('Page.navigate', { url: 'about:blank' })
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/theme-probe?n=${++opened}&seed=${encodeURIComponent(JSON.stringify(prefs))}` })
    await until(async () => (await evaluate('document.title')) === 'ready')
    await evaluate('new Promise(resolve => setTimeout(resolve, 100))')
    await frame()
  }
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const drive = (id, value) => evaluate(`(() => { const el = document.getElementById(${JSON.stringify(id)}); el.value = ${JSON.stringify(value)}; el.focus(); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  const saved = () => evaluate(`JSON.parse(localStorage.getItem('highered-preferences-v1'))`)
  const inline = names => evaluate(`${JSON.stringify(names)}.map(name => document.documentElement.style.getPropertyValue(name))`)
  const EDIT = ['--accent', '--bg', '--surface-1', '--text', '--radius-md', '--space-4', '--type-scale', '--brand-red']
  const measure = `(() => {
    const channels = value => value.match(/[\\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
    const lum = value => { const [r, g, b] = channels(value); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
    const page = document.querySelector('#theme-page'), bar = document.querySelector('.brand-bar')
    const main = document.querySelector('#main') || page
    const controls = page ? [...page.querySelectorAll('button, input, select')].filter(el => el.getClientRects().length) : []
    return {
      shown: Boolean(page) && page.getClientRects().length > 0,
      h1: document.querySelectorAll('h1').length, h1text: document.querySelector('h1')?.textContent,
      inRail: Boolean(document.querySelector('.ds-rail #theme-page, .ds-rail #tok-accent, .ds-rail [data-action="theme-preset"], .ds-rail [data-action="theme-lucky"]')),
      overflow: document.documentElement.scrollWidth - innerWidth,
      small: controls.filter(el => !((el.closest('label.shell-motion') || el).getBoundingClientRect().height >= 43.5)).map(el => el.id || el.dataset.action),
      clipped: page ? [...page.querySelectorAll('*')].filter(el => el.children.length === 0 && el.getClientRects().length && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible').map(el => el.className || el.tagName) : [],
      outside: page ? [...page.querySelectorAll('button, input, select, output, code')].filter(el => { const r = el.getBoundingClientRect(); return el.getClientRects().length && (r.left < -1 || r.right > innerWidth + 1) }).map(el => el.id || el.dataset.action) : [],
      pressed: [...document.querySelectorAll('[data-action="theme-preset"][aria-pressed="true"]')].map(el => el.dataset.id),
      presets: document.querySelectorAll('[data-action="theme-preset"]').length,
      seedField: /seed/i.test(page?.textContent || '') || Boolean(page?.querySelector('[id*="seed"], [name*="seed"]')),
      edContrast: bar ? Math.round(ratio(getComputedStyle(bar.querySelector('.ed')).color, getComputedStyle(bar).backgroundColor) * 100) / 100 : null,
      spacing: [...document.querySelectorAll('.theme-actions button')].map(el => el.getBoundingClientRect()).map((r, i, all) => i ? Math.round(r.left - all[i - 1].right) : null),
      actionsMargin: page ? parseFloat(getComputedStyle(page.querySelector('.theme-actions')).marginBlockStart) : 0,
      dir: document.documentElement.dir, lang: document.documentElement.lang,
      noticeRole: document.querySelector('#theme-notice [role]')?.getAttribute('role') || null, notice: document.querySelector('#theme-notice')?.textContent.trim() || ''
    }
  })()`

  // 1. Unedited: nothing in the page has been changed; the Preferences item is in the rail, not an editor panel.
  await open(1024)
  assert.deepEqual(await inline(EDIT), EDIT.map(() => ''), 'unedited pages carry no theme tokens')
  assert.equal(await evaluate('document.documentElement.dataset.theme'), 'midnight', 'the default look is the approved Midnight')
  assert.equal(await evaluate('Boolean(document.querySelector(".ds-rail [data-action=\\"open-preferences\\"]"))'), true, 'the rail has a Preferences item')
  assert.equal(await evaluate('document.querySelector(".ds-rail [data-action=\\"open-preferences\\"]").getBoundingClientRect().height >= 43.5'), true)
  assert.equal((await evaluate(measure)).shown, false)

  // 2. The page opens in the main area with presets, tokens, Get lucky; none of it is in the rail.
  await click('.ds-rail [data-action="open-preferences"]'); await frame()
  let got = await evaluate(measure)
  assert.equal(got.shown, true); assert.equal(got.h1, 1); assert.equal(got.h1text, 'Preferences'); assert.equal(got.inRail, false)
  assert.equal(got.presets, 6); assert.equal(got.seedField, false)
  assert.equal(await evaluate('document.activeElement.id'), 'prefs-h', 'focus moves to the page heading')
  assert.equal(await evaluate('document.querySelector(".ds-rail [data-action=\\"open-preferences\\"]").getAttribute("aria-current")'), 'page')
  assert.ok(got.actionsMargin > 0, 'Get lucky, Undo and Reset have vertical spacing')

  // 3. A preset is saved per person and applied; the brand red stays above 4.5 to 1 on the bar.
  for (const id of ['plum', 'daylight', 'sandstone', 'forest', 'contrast', 'midnight']) {
    await click(`[data-action="theme-preset"][data-id="${id}"]`); await frame()
    got = await evaluate(measure)
    assert.deepEqual(got.pressed, [id]); assert.ok(got.edContrast >= 4.5, `${id}: Ed on the bar ${got.edContrast}`)
    assert.equal((await saved()).look.preset, id)
  }
  await click('[data-action="theme-preset"][data-id="plum"]'); await frame()
  const plum = await inline(EDIT)
  assert.equal(plum[0], '#d8a7ff'); assert.equal(plum[3], '#f1e9f8'); assert.equal(plum[4], '20.4px'); assert.equal(plum[5], '1.25rem')

  // 4. A token edit previews live, saves when it ends and passes; one that fails contrast is refused and not saved.
  await evaluate(`(() => { const el = document.getElementById('tok-accent'); el.value = '#ff77aa'; el.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  assert.equal((await inline(['--accent']))[0], '#ff77aa', 'live preview')
  assert.equal((await saved()).custom.accent, '#d8a7ff', 'not saved until the edit ends')
  await evaluate(`document.getElementById('tok-accent').dispatchEvent(new Event('change', { bubbles: true }))`); await frame()
  assert.equal((await saved()).custom.accent, '#ff77aa'); assert.equal((await saved()).look.preset, null)
  await drive('tok-radius', '1'); assert.equal((await saved()).look.radius, 4)
  await drive('tok-density', 'compact'); assert.equal((await saved()).look.density, 'compact')
  await drive('tok-scale', '1.1'); assert.equal((await saved()).look.scale, 1.1)
  const before = await saved()
  await evaluate(`(() => { const el = document.getElementById('tok-text'); el.value = '#3a2a55'; el.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  assert.match(await evaluate("document.querySelector('#theme-contrast').className"), /warn/, 'the warning shows while editing')
  await evaluate(`document.getElementById('tok-text').dispatchEvent(new Event('change', { bubbles: true }))`); await frame()
  got = await evaluate(measure)
  assert.deepEqual(await saved(), before, 'the failing theme was not saved')
  assert.equal(got.noticeRole, 'alert'); assert.match(got.notice, /not saved because it is hard to read: Text on background/)
  assert.equal((await inline(['--text']))[0], '#f1e9f8', 'the last saved theme is back on the page')
  assert.equal(await evaluate("document.getElementById('tok-text').value"), '#f1e9f8')

  // 5. Persistence across a reload, then Undo and Reset.
  await evaluate('window.__before = true'); await call('Page.reload'); await until(async () => (await evaluate('!window.__before && document.title === "ready"')) === true); await frame()
  assert.equal((await inline(['--accent']))[0], '#ff77aa', 'the saved theme is applied on load')
  await click('.ds-rail [data-action="open-preferences"]'); await frame()
  assert.equal(await evaluate("document.getElementById('tok-accent').value"), '#ff77aa')
  assert.equal(await evaluate("document.querySelector('[data-action=\"theme-undo\"]').disabled"), true, 'a new session has nothing to undo')
  await drive('tok-scale', '1.2'); assert.equal((await saved()).look.scale, 1.2)
  await click('[data-action="theme-undo"]'); await frame()
  assert.equal((await saved()).look.scale, 1.1)
  await click('[data-action="theme-lucky"]'); await frame()
  assert.equal(await evaluate("document.querySelector('#theme-contrast').className.includes('ok')"), true, 'Get lucky always passes')
  assert.match(await evaluate("document.querySelector('#theme-notice [role=status][aria-live=polite]')?.textContent || ''"), /random theme is applied and saved/, 'the new theme is announced politely')
  await click('[data-action="theme-reset"]'); await frame()
  assert.equal((await saved()).custom, false); assert.equal((await saved()).look, false)
  assert.deepEqual(await inline(EDIT), EDIT.map(() => ''), 'reset puts the page back as it was')
  assert.equal(await evaluate('document.documentElement.dataset.theme'), 'midnight', 'the default look is the approved Midnight')

  // 6. Leaving the page: navigation closes it.
  await click('.ds-rail [data-action="navigate"][data-route="more"]'); await frame()
  assert.equal((await evaluate(measure)).shown, false)

  // 7. en-US and es-US, ltr and rtl, 100% and 200% text, at 1024, 768, 390 and 320px: no overflow, 44px targets, nothing clipped.
  for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl']]) {
    for (const size of [1, 2]) {
      for (const width of [1024, 768, 390, 320]) {
        const where = `${language} ${dir} ${size * 100}% ${width}px`
        await open(width, { language, dir, size, seed: { custom: { accent: '#1d4ed8', bg: '#f3f6fb', panel: '#ffffff', text: '#16213a' }, look: { preset: 'daylight', radius: 12, density: 'comfortable', scale: 1 } } })
        if (width >= 768) await click('.ds-rail [data-action="open-preferences"]')
        else { await click('#header-menu summary'); await frame(); await click('#header-menu [data-action="open-preferences"]') }
        await frame()
        got = await evaluate(measure)
        assert.equal(got.shown, true, where); assert.equal(got.dir, dir, where); assert.equal(got.lang, language, where)
        assert.ok(got.overflow <= 1, `${where}: horizontal overflow ${got.overflow}`)
        assert.deepEqual(got.small, [], `${where}: 44px targets`)
        assert.deepEqual(got.clipped, [], `${where}: clipped text`)
        assert.deepEqual(got.outside, [], `${where}: controls inside the viewport`)
        assert.equal(got.h1, 1, where)
        if (language === 'es-US') assert.equal(got.h1text, 'Preferencias', where)
        assert.ok(got.edContrast === null || got.edContrast >= 4.5 || width < 768, `${where}: Ed ${got.edContrast}`)
        // A failing edit is refused here too, in the person's language.
        await evaluate(`(() => { const el = document.getElementById('tok-text'); el.value = '#d0dcf5'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) })()`); await frame()
        got = await evaluate(measure)
        assert.equal(got.noticeRole, 'alert', where)
        assert.match(got.notice, language === 'es-US' ? /no se guardó porque es difícil de leer/ : /not saved because it is hard to read/, where)
        assert.ok(got.overflow <= 1, `${where}: refusal does not overflow`)
      }
    }
  }
})
