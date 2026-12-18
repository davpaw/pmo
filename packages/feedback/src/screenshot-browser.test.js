import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })
const probe = async () => {
  try {
    const { captureScreenshot, sanitizedScreenshotTree } = await import('/screenshot.js')
    const { startAnnotation } = await import('/overlay.js')
    const privateNode = document.querySelector('[data-private]')
    Object.defineProperty(privateNode, 'childNodes', { get() { throw Error('Private subtree was read') } })
    const serialized = new XMLSerializer().serializeToString(sanitizedScreenshotTree(document))
    if (serialized.includes('CANARY') || serialized.includes('field-value') || serialized.includes('secret.example')) throw Error('Private data entered screenshot serialization')
    const image = await captureScreenshot({ doc: document, rect: { x: 0, y: 0, width: 200, height: 100 } })
    if (image.width !== 200 || image.height !== 100) throw Error('Crop dimensions differ')
    const bitmap = new Image(); bitmap.src = 'data:image/png;base64,' + image.data; await bitmap.decode()
    const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 100
    const ctx = canvas.getContext('2d'); ctx.drawImage(bitmap, 0, 0)
    const publicPixel = [...ctx.getImageData(25, 25, 1, 1).data]
    const privatePixel = [...ctx.getImageData(125, 25, 1, 1).data]
    if (publicPixel[2] < 200 || publicPixel[0] > 20) throw Error('Public area was not rendered: ' + publicPixel)
    if (privatePixel[0] > 200 && privatePixel[1] < 20) throw Error('Private red background was captured')
    document.body.style.height = '2000px'
    window.scrollTo(0, 300)
    const scrolled = await captureScreenshot({ doc: document, rect: { x: 220, y: 0, width: 50, height: 50 } })
    bitmap.src = 'data:image/png;base64,' + scrolled.data; await bitmap.decode()
    ctx.clearRect(0, 0, 200, 100); ctx.drawImage(bitmap, 0, 0)
    const fixedPixel = [...ctx.getImageData(25, 25, 1, 1).data]
    if (fixedPixel[1] < 100 || fixedPixel[0] > 20) throw Error('Fixed element moved during scrolled capture: ' + fixedPixel)
    window.scrollTo(0, 0)
    privateNode.removeAttribute('data-private')
    let asked = 0
    const declined = await captureScreenshot({ doc: document, confirm: () => { asked++; return false } })
    if (declined !== null || asked !== 1) throw Error('Unmarked page bypassed confirmation')
    privateNode.setAttribute('data-private', '')
    let sent
    const opener = document.createElement('button'); opener.id = 'opener'; document.body.append(opener); opener.focus()
    const annotation = startAnnotation({ doc: document, environment: 'demo', send: async note => { sent = note; return { ok: true, key: 'TEST-1' } } })
    const shadow = document.getElementById('highered-feedback').shadowRoot
    if (shadow.activeElement?.textContent !== 'Whole screen') throw Error('Focus did not move into the overlay on open: ' + shadow.activeElement?.textContent)
    ;[...shadow.querySelectorAll('button')].find(button => button.textContent === 'Whole screen').click()
    shadow.querySelector('textarea').value = 'Move the button'
    shadow.querySelector('#screenshot').checked = true
    shadow.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }))
    for (let n = 0; n < 100 && !sent; n++) await new Promise(resolve => setTimeout(resolve, 20))
    if (!sent?.screenshot?.data || sent.screenshot.mimeType !== 'image/png') throw Error('Composer did not send screenshot')
    annotation.close()
    if (document.activeElement?.id !== 'opener') throw Error('Focus did not return to the previous element on close')
    document.querySelector('#result').textContent = JSON.stringify({ ok: true, publicPixel, privatePixel, confirmed: asked })
  } catch (error) { document.querySelector('#result').textContent = JSON.stringify({ error: error.stack }) }
}

test('browser crops screenshots, excludes private subtrees, confirms unmarked pages and sends from composer', { skip: !chrome, timeout: 30000 }, async t => {
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0]
    if (['/screenshot.js', '/overlay.js'].includes(path)) { res.setHeader('Content-Type', 'text/javascript'); res.end(readFileSync(new URL('.' + path, import.meta.url))); return }
    res.setHeader('Content-Type', 'text/html')
    res.end('<!doctype html><style>html,body{margin:0;background:white}#public,#private{position:absolute;top:0;width:100px;height:100px}#public{left:0;background:blue}#private{left:100px;background:red}#result{position:absolute;top:400px}</style><div style="position:fixed;top:0;left:220px;width:50px;height:50px;background:green"></div><div id="public">Public</div><div id="private" data-private><h2>CANARY diagnosis</h2></div><input value="field-value"><div style="background-image:url(https://secret.example/asset)"></div><pre id="result">PENDING</pre><script type="module">(' + probe.toString() + ')()</script>')
  })
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  const profile = mkdtempSync(join(tmpdir(), 'feedback-browser-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = once(child, 'exit'); child.kill(); await stopped } server.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async fn => { for (let n = 0; n < 300; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Browser probe timed out') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` })
  const result = JSON.parse(await until(async () => { const value = await call('Runtime.evaluate', { expression: 'document.querySelector("#result")?.textContent', returnByValue: true }); const text = value.result?.value; return text && text !== 'PENDING' ? text : null }))
  assert.equal(result.error, undefined, result.error)
  assert.equal(result.ok, true)
})
