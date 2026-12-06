import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { WORKFLOW_STORAGE_KEY } from './decision-workflow.js'

// A disposable headless browser drives the real Vite page. No user profile, dependencies or fixed ports.
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((path) => path && existsSync(path))
const root = fileURLToPath(new URL('..', import.meta.url))

const connect = async (url) => {
  const socket = new WebSocket(url)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let next = 0
  const waiting = new Map()
  const listeners = new Set()
  socket.addEventListener('message', ({ data }) => {
    const response = JSON.parse(data)
    if (response.method) { for (const listener of listeners) listener(response); return }
    const held = waiting.get(response.id)
    if (!held) return
    waiting.delete(response.id); clearTimeout(held.timer)
    if (response.error) held.reject(new Error(response.error.message))
    else held.resolve(response.result)
  })
  return {
    socket,
    listen(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    send(method, params = {}, sessionId) {
      const id = ++next
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`Browser command timed out: ${method}`)) }, 15000)
        waiting.set(id, { resolve, reject, timer })
        socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
      })
    },
  }
}

const launch = async (t) => {
  const server = await createServer({ root, configFile: false, base: '/showcase/', logLevel: 'silent', server: { host: '127.0.0.1', port: 0, strictPort: false } })
  await server.listen()
  t.after(() => server.close())
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const profile = await mkdtemp(join(tmpdir(), 'highered-showcase-test-'))
  const child = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const exited = new Promise((resolve) => child.once('exit', resolve))
  t.after(async () => { child.kill(); await exited; await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) })
  const endpoint = await new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error(`Chrome did not start: ${output.slice(-1000)}`)), 15000)
    child.once('error', (error) => { clearTimeout(timer); reject(error) })
    child.once('exit', () => { clearTimeout(timer); reject(new Error(`Chrome exited: ${output.slice(-1000)}`)) })
    child.stderr.on('data', (data) => {
      output += data
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(output)
      if (match) { clearTimeout(timer); resolve(match[1]) }
    })
  })
  const connection = await connect(endpoint)
  t.after(() => connection.socket.close())
  return async (query = '', setup = '') => {
    const { targetId } = await connection.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await connection.send('Target.attachToTarget', { targetId, flatten: true })
    const send = (method, params) => connection.send(method, params, sessionId)
    const on = (method, handler) => connection.listen((event) => { if (event.sessionId === sessionId && event.method === method) handler(event.params) })
    const evaluate = async (expression) => {
      const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text)
      return response.result.value
    }
    const wait = async (expression) => {
      const until = Date.now() + 15000
      while (Date.now() < until) {
        if (await evaluate(expression)) return
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      throw new Error(`Page condition timed out: ${expression}`)
    }
    await send('Page.enable')
    if (setup) await send('Page.addScriptToEvaluateOnNewDocument', { source: setup })
    await send('Page.navigate', { url: `${origin}/showcase/${query}` })
    await wait("document.querySelector('.showcase-shell') && !document.querySelector('.service-card.is-loading')")
    return { send, evaluate, wait, on }
  }
}

const active = "document.querySelector('.role-switcher .is-active')?.getAttribute('href')"

test('real showcase navigation, keyboard skip and workflow storage recovery', { skip: chrome ? false : 'Chrome is not installed', timeout: 90000 }, async (t) => {
  const page = await launch(t)
  await t.test('query role supports links and browser back/forward; keyboard skip preserves role and URL', async () => {
    const p = await page('?role=academic-operations')
    assert.equal(await p.evaluate(active), '#academic-operations')
    const currentRole = () => p.evaluate(`Array.from(document.querySelectorAll('.role-switcher [aria-current]'), link => [link.getAttribute('href'), link.getAttribute('aria-current')])`)
    assert.deepEqual(await currentRole(), [['#academic-operations', 'page']])
    assert.equal(await p.evaluate(`(() => {
      const selected = getComputedStyle(document.querySelector('.role-switcher [aria-current]'))
      const other = getComputedStyle(document.querySelector('.role-switcher a:not([aria-current])'))
      return parseFloat(selected.borderInlineStartWidth) > parseFloat(other.borderInlineStartWidth)
    })()`), true, 'selection has a non-colour border cue')
    const url = await p.evaluate('location.href')
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    assert.equal(await p.evaluate("document.activeElement.matches('.skip-link')"), true)
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    assert.equal(await p.evaluate('document.activeElement.tagName'), 'MAIN')
    await p.evaluate("document.querySelector('[data-showcase-decision=\"1\"]').click()")
    assert.equal(await p.evaluate('document.activeElement.id'), 'app', 'the skip target survives content rerenders')
    assert.equal(await p.evaluate('location.href'), url)
    assert.equal(await p.evaluate(active), '#academic-operations')
    await p.evaluate("document.querySelector('.role-switcher a[href=\"#campus-operations\"]').click()")
    await p.wait(`${active} === '#campus-operations'`)
    assert.deepEqual(await currentRole(), [['#campus-operations', 'page']])
    const history = await p.send('Page.getNavigationHistory')
    await p.send('Page.navigateToHistoryEntry', { entryId: history.entries[history.currentIndex - 1].id })
    await p.wait(`${active} === '#academic-operations'`)
    await p.send('Page.navigateToHistoryEntry', { entryId: history.entries[history.currentIndex].id })
    await p.wait(`${active} === '#campus-operations'`)
  })
  await t.test('malformed per-role state renders a usable workflow', async () => {
    for (const state of [null, [], 7, { completedIds: {}, openIndex: {} }]) {
      const p = await page('', `sessionStorage.setItem(${JSON.stringify(WORKFLOW_STORAGE_KEY)}, ${JSON.stringify(JSON.stringify({ 'student-success': state }))})`)
      assert.equal(await p.evaluate("document.querySelector('[data-showcase-complete=\"0\"]').disabled"), false)
      await p.evaluate("document.querySelector('[data-showcase-complete=\"0\"]').click()")
      assert.equal(await p.evaluate("document.querySelector('[data-showcase-complete]').dataset.showcaseComplete"), '1')
    }
  })
  await t.test('denied sessionStorage access still renders and allows a temporary review', async () => {
    const p = await page('', `Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('Denied', 'SecurityError') } })`)
    await p.evaluate("document.querySelector('[data-showcase-complete=\"0\"]').click()")
    assert.equal(await p.evaluate("document.querySelector('[data-showcase-complete]').dataset.showcaseComplete"), '1')
    assert.match(await p.evaluate("document.querySelector('.showcase-toast').textContent"), /could not be saved/)
  })
  await t.test('blocked writes show memory-only status and review/reset remain usable', async () => {
    const p = await page('', `Storage.prototype.setItem = function () { throw new DOMException('Blocked', 'QuotaExceededError') }`)
    await p.evaluate("document.querySelector('[data-showcase-complete=\"0\"]').click()")
    assert.equal(await p.evaluate("document.querySelector('[data-showcase-complete]').dataset.showcaseComplete"), '1')
    assert.match(await p.evaluate("document.querySelector('.showcase-toast').textContent"), /could not be saved/)
    assert.match(await p.evaluate('document.querySelector("main").textContent'), /may be lost on reload/)
    await p.evaluate("document.querySelector('[data-showcase-reset]').click()")
    assert.equal(await p.evaluate("document.querySelector('[data-showcase-complete]').dataset.showcaseComplete"), '0')
    assert.match(await p.evaluate("document.querySelector('.showcase-toast').textContent"), /reset could not be saved/)
    await p.evaluate("document.querySelector('[data-showcase-complete=\"0\"]').click()")
    assert.equal(await p.evaluate("document.querySelector('[data-showcase-complete]').dataset.showcaseComplete"), '1')
  })

  await t.test('a tour closes cleanly, restores focus and does not outlive a role switch', async () => {
    const p = await page('')
    await p.wait("!!document.querySelector('[data-showcase-action=\"tour\"]')")
    await p.evaluate("document.querySelector('[data-showcase-action=\"tour\"]').focus()")
    await p.evaluate("document.querySelector('[data-showcase-action=\"tour\"]').click()")
    await p.wait("document.querySelectorAll('.auto-demo-layer').length === 1")
    assert.equal(await p.evaluate("document.querySelectorAll('.auto-demo-layer').length"), 1)
    assert.equal(await p.evaluate("document.activeElement.matches('[data-showcase-action=\"tour\"]')"), true)

    // Hold the next role's service packages so the tour deterministically starts while its cards are loading.
    const held = []
    let released = false
    p.on('Fetch.requestPaused', ({ requestId }) => {
      if (released) p.send('Fetch.continueRequest', { requestId }).catch(() => {})
      else held.push(requestId)
    })
    await p.send('Fetch.enable', { patterns: [{ urlPattern: '*/packages/*' }] })

    await p.evaluate("document.querySelector('.role-switcher a[href=\"#campus-operations\"]').click()")
    await p.wait("document.querySelectorAll('.auto-demo-layer').length === 0")
    assert.equal(await p.evaluate("document.activeElement.matches('.role-switcher a[href=\"#campus-operations\"]')"), true)
    await p.wait("!!document.querySelector('[data-showcase-action=\"tour\"]') && !!document.querySelector('.service-card.is-loading')")
    const until = Date.now() + 15000
    while (!held.length && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 20))
    assert.ok(held.length > 0, 'the campus service packages are held while loading')

    await p.evaluate("document.querySelector('[data-showcase-action=\"tour\"]').focus()")
    await p.evaluate("document.querySelector('[data-showcase-action=\"tour\"]').click()")
    await p.wait("!!document.querySelector('[data-auto-demo-close]')")

    released = true
    await Promise.all(held.splice(0).map((requestId) => p.send('Fetch.continueRequest', { requestId })))
    await p.wait("!document.querySelector('.service-card.is-loading')")
    await p.send('Fetch.disable')
    assert.equal(await p.evaluate("document.querySelectorAll('.auto-demo-layer').length"), 1, 'loading cards does not close the tour')
    assert.equal(await p.evaluate("document.activeElement.matches('[data-showcase-action=\"tour\"]')"), true, 'loading cards keeps the tour button focused')
    await p.evaluate("document.querySelector('[data-auto-demo-close]').click()")
    await p.wait("document.querySelectorAll('.auto-demo-layer').length === 0")
    assert.equal(await p.evaluate("document.activeElement.matches('[data-showcase-action=\"tour\"]')"), true)
  })
})
