import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.20.15: below 768px the policy Home is the mobile shell with four cards, each opening an existing screen; the Overview stays reachable. Demonstration data only.
const probe = async () => {
  const check = (value, message) => { if (!value) throw Error(message) }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const result = value => { document.querySelector('#result').textContent = JSON.stringify(value) }
  try {
    localStorage.clear()
    const { policyModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const W = innerWidth
    let root
    const visible = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
    const widest = () => [...root.querySelectorAll('*')].filter(el => visible(el) && (el.getBoundingClientRect().right > W + 1 || el.getBoundingClientRect().left < -1)).slice(0, 3).map(el => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`).join(', ')
    const out = []
    const cases = [['en-US', 'ltr', 1], ['en-US', 'ltr', 2], ['en-US', 'rtl', 2], ['es-US', 'ltr', 1], ['es-US', 'rtl', 1], ['es-US', 'rtl', 2]]
    for (const [language, dir, textSize] of cases) {
      localStorage.clear(); sessionStorage.clear(); history.replaceState(null, '', location.pathname); document.documentElement.dir = dir
      const store = createHost({ modules: [policyModule], preferences: { language, locale: language, timeZone: 'America/New_York', textSize, dir } })
      await store.ready
      root = document.createElement('div'); root.id = 'app'; document.body.append(root)
      const mounted = mountHost({ root, store }); await frame()
      const label = `${language}/${dir}/x${textSize}/${W}px`
      const narrow = W < 768
      const cards = [...root.querySelectorAll('.mobile-card')]
      const ask = root.querySelector(narrow ? '.mobile-home form[data-form=ask]' : 'form[data-form=ask]')
      const h1 = [...root.querySelectorAll('h1')].filter(visible)
      check(h1.length === 1, `${label}: ${h1.length} h1 on Home`)
      check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow on Home ${document.documentElement.scrollWidth} (${widest()})`)
      check(narrow ? cards.length === 4 : cards.length === 0, `${label}: ${cards.length} cards`)
      if (narrow) {
        check(ask && visible(ask) && (ask.compareDocumentPosition(cards[0]) & Node.DOCUMENT_POSITION_FOLLOWING), `${label}: the AI section must come before the cards`)
        const text = cards.map(card => card.textContent).join(' ')
        const spanish = language === 'es-US'
        for (const word of spanish ? ['Hallazgos', 'Mis borradores', 'Revisiones', 'Simulaciones', 'Datos de demostración:'] : ['Findings', 'My drafts', 'Review queue', 'Simulation lab', 'Demonstration data:']) check(text.includes(word), `${label}: the card text lacks ${word}`)
        check(getComputedStyle(root).direction === dir, `${label}: direction was not applied`)
        const routes = cards.map(card => card.dataset.cardRoute)
        check(JSON.stringify(routes) === JSON.stringify(['policy-findings', 'policy-drafts', 'policy-review', 'policy-simulation']), `${label}: card routes ${routes}`)
        for (const card of cards) {
          const open = card.querySelector('button[data-action=navigate]'), box = open.getBoundingClientRect()
          check(visible(open) && box.width >= 44 && box.height >= 44, `${label}: ${card.dataset.cardId} open target ${box.width}x${box.height}`)
          const edge = card.getBoundingClientRect(); check(edge.right <= W + 1 && edge.left >= -1, `${label}: ${card.dataset.cardId} leaves the screen`)
        }
        for (const control of root.querySelectorAll('button, input:not([type=hidden]), select, textarea')) if (visible(control)) check(control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label'), `${label}: an unnamed control ${control.outerHTML.slice(0, 80)}`)
        for (const card of cards) {
          const id = card.dataset.cardRoute
          root.querySelector(`.mobile-card[data-card-route=${id}] button[data-action=navigate]`).click(); await frame()
          check(root.querySelector('h1') && !root.querySelector('.ds-mobile'), `${label}: ${id} did not open its screen`)
          check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow on ${id} ${document.documentElement.scrollWidth} (${widest()})`)
          check([...root.querySelectorAll('h1')].filter(visible).length === 1, `${label}: ${id} needs one h1`)
          store.navigate('policy-home'); await frame()
        }
      }
      store.navigate('studio'); await frame()
      document.querySelector('[data-action="policy-details"][aria-expanded="false"]')?.click()
      check(root.querySelector('[data-form=propose-draft]') && root.querySelector('[data-source=synthetic]'), `${label}: the Overview screen is not shown`)
      check(root.querySelector('form[data-form="ask"] input[name="utterance"]'), `${label}: the ask box is missing on the Overview`)
      check(document.documentElement.scrollWidth <= W + 1, `${label}: horizontal overflow on the Overview ${document.documentElement.scrollWidth} (${widest()})`)
      mounted.stop(); root.remove()
      out.push(label)
    }
    result({ ok: true, out })
  } catch (error) { result({ error: error.stack }) }
}

for (const width of [320, 390, 767]) test(`the policy mobile cards and the screens they open at ${width}px, in two languages, both directions and 200% text, in a real browser`, { skip: !chrome, timeout: 120000 }, async t => {
  const root = fileURLToPath(new URL('..', import.meta.url)), workspace = fileURLToPath(new URL('../../../', import.meta.url))
  const server = await createServer({ configFile: false, root, logLevel: 'silent', define: { 'import.meta.env.VITE_PLATFORM_API_URL': JSON.stringify(''), 'import.meta.env.VITE_PLATFORM_DEV_TOKEN': 'undefined' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [workspace] } }, plugins: [{ name: 'mobile-home-fixture', configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/mobile-home-probe') return next()
    res.setHeader('Content-Type', 'text/html')
    res.end(await vite.transformIndexHtml('/mobile-home-probe', '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><pre id="result" hidden>PENDING</pre><script type="module">(' + probe.toString() + ')()</script></html>'))
  }) } }] })
  const profile = mkdtempSync(join(tmpdir(), 'policy-mobile-home-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  await server.listen()
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 1200; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.httpServer.address().port}/mobile-home-probe` })
  const result = JSON.parse(await until(async () => { const text = await evaluate('document.querySelector("#result")?.textContent'); return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
  assert.equal(result.out.length, 6)
})
