import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { courseDescription, toHtml } from './index.js'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const word = 'longword'.repeat(30)
const source = `# Reading\n\n${word} [Visit](https://example.org)\n\n![<img src=x onerror=alert(1)>](https://tracker.example/pixel)\n\n| Heading one | Heading two | Heading three | Heading four |\n| --- | --- | --- | --- |\n| ${word} | ${word} | ${word} | ${word} |\n\n\`\`\`\n${word}\n\`\`\``
const page = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${read('../../shared-personalization/src/tokens.css')}\n${read('./course-description.css')}\nbody{margin:0}</style></head><body><h1>Catalog</h1><h2>Course</h2>${toHtml(courseDescription({ content: source, format: 'markdown', language: 'es-US', tableLabel: 'Tabla del curso' }))}</body></html>`

test('real Chrome: narrow, RTL and 200% text keep safe semantic reading and keyboard access', { skip: !chrome, timeout: 120000 }, async t => {
  const profile = mkdtempSync(join(tmpdir(), 'course-description-'))
  writeFileSync(join(profile, 'page.html'), page)
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 600; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(entry => entry.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map(), requests = []
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } if (data.method === 'Network.requestWillBeSent') requests.push(data.params.request.url) })
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error('Chrome did not answer ' + method)) }, 30000); pending.set(id, value => { clearTimeout(timer); resolve(value) }); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result?.value
  await call('Network.enable')
  await call('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] })
  for (const width of [320, 390]) for (const direction of ['ltr', 'rtl']) for (const scale of [1, 2]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: true })
    await call('Page.navigate', { url: pathToFileURL(join(profile, 'page.html')).href })
    await until(async () => (await evaluate('document.readyState')) === 'complete' && await evaluate('Boolean(document.querySelector(".ds-course-description"))'))
    await evaluate(`document.documentElement.dir=${JSON.stringify(direction)}; document.documentElement.style.fontSize=${JSON.stringify(`${scale * 100}%`)}`)
    const result = await evaluate(`(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth, h1: document.querySelectorAll('h1').length, h3: document.querySelectorAll('.ds-course-description h3').length, lang: document.querySelector('.ds-course-description').lang, images: document.querySelectorAll('img,svg,script').length, headers: [...document.querySelectorAll('th')].every(x => x.scope === 'col'), table: document.querySelector('.ds-course-description__table').getAttribute('aria-label') }))()`)
    assert.deepEqual(result, { width, viewport: width, h1: 1, h3: 1, lang: 'es-US', images: 0, headers: true, table: 'Tabla del curso' }, `${width}px ${direction} x${scale}`)
    await evaluate('document.querySelector("a").focus()')
    assert.equal(await evaluate('document.activeElement.tagName'), 'A')
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    assert.equal(await evaluate('document.activeElement.className'), 'ds-course-description__table')
  }
  assert.deepEqual(requests.filter(url => /^https?:/.test(url)), [])
})