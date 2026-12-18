import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

test('AI-first prototype page: ask, role pills, boxes, UAT ids, Get lucky and widths in real Chrome', { skip: !chrome, timeout: 90000 }, async t => {
  const profile = mkdtempSync(join(tmpdir(), 'ai-first-'))
  let child, socket, server
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server?.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  const until = async fn => { for (let n = 0; n < 400; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error('Page did not settle') }
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value
  const size = (width, height = 900) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })

  server = await createServer({ configFile: false, root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'silent', server: { host: '127.0.0.1', port: 0 } })
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  await size(1280)
  await call('Page.navigate', { url: `${origin}/ai-first.html` })
  await until(() => evaluate('Boolean(document.querySelector("[data-cid=ask]"))'))

  // Desktop: rail is visible, header holds branding only, the prototype says so.
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#rail")).position'), 'sticky')
  assert.equal(await evaluate('document.querySelector("header").querySelectorAll("button, select, input, a").length - document.querySelectorAll("header .menu-btn").length'), 0)
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".menu-btn")).display'), 'none')
  assert.match(await evaluate('document.querySelector("header .badge").textContent'), /Prototype/)
  // The wordmark reads "HigherEd" as one name, with the Ed in the brand red token.
  assert.equal(await evaluate('document.querySelector("header .wordmark").textContent'), 'HigherEd')
  assert.equal(await evaluate('getComputedStyle(document.querySelector("header .wordmark .ed")).color === "rgb(" + parseInt(getComputedStyle(document.documentElement).getPropertyValue("--brand-red").slice(1,3),16) + ", " + parseInt(getComputedStyle(document.documentElement).getPropertyValue("--brand-red").slice(3,5),16) + ", " + parseInt(getComputedStyle(document.documentElement).getPropertyValue("--brand-red").slice(5,7),16) + ")"'), true)
  // The top bar spans the viewport, is sticky, and the rail starts below it.
  assert.equal(await evaluate('document.querySelector("header").getBoundingClientRect().width === document.documentElement.clientWidth && document.querySelector("header").getBoundingClientRect().left === 0'), true)
  assert.equal(await evaluate('getComputedStyle(document.querySelector("header")).position'), 'sticky')
  assert.equal(await evaluate('document.querySelector("#rail").getBoundingClientRect().top >= document.querySelector("header").getBoundingClientRect().bottom - 0.5'), true)
  assert.equal(await evaluate('document.querySelector("#main").getBoundingClientRect().top >= document.querySelector("header").getBoundingClientRect().bottom - 0.5'), true)
  await evaluate('window.scrollTo(0, 400)')
  assert.equal(await evaluate('document.querySelector("header").getBoundingClientRect().top'), 0, 'the bar stays visible while the page scrolls')
  assert.equal(await evaluate('document.querySelector("#rail").getBoundingClientRect().top >= document.querySelector("header").getBoundingClientRect().bottom - 0.5'), true, 'the rail stays under the bar')
  await evaluate('window.scrollTo(0, 0)')
  assert.equal(await evaluate('Boolean(document.querySelector("#scenario"))'), true)
  assert.equal(await evaluate('document.querySelector("header").contains(document.querySelector("#scenario"))'), false)

  // What can I do? answers with the student's pills; switching the scenario changes them.
  const pillsText = () => evaluate('[...document.querySelectorAll("[data-cid=ask-reply] .pill")].map(p => p.textContent)')
  await evaluate('document.querySelector("[data-cid=ask-pills] .pill.lead").click()')
  const student = await pillsText()
  assert.ok(student.includes('Show my schedule'))
  await evaluate('(() => { const s = document.querySelector("#scenario"); s.value = "advisor-default"; s.dispatchEvent(new Event("change", { bubbles: true })) })()')
  await evaluate('document.querySelector("[data-cid=ask-pills] .pill.lead").click()')
  const advisor = await pillsText()
  assert.ok(advisor.includes('Review overrides'))
  assert.deepEqual(advisor.filter(p => student.includes(p)), [])

  // No prose on the page: every text node outside the page AI answer is a short label (8 words at most).
  const longest = `(() => { const out = []; const w = document.createTreeWalker(document.querySelector('#app'), NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement.closest('.ai-text')) continue; const c = n.textContent.trim().split(/\\s+/).filter(Boolean).length; if (c > 8) out.push(n.textContent.trim()) } return out })()`
  assert.deepEqual(await evaluate(longest), [])
  // The page AI explains on request and the answer can be dismissed.
  await evaluate('[...document.querySelectorAll("[data-cid=ask-pills] .pill")].find(p => p.textContent === "About this page").click()')
  assert.match(await evaluate('document.querySelector(".ai-text").textContent'), /advisor/)
  assert.deepEqual(await evaluate(longest), [])
  await evaluate('document.querySelector("[data-action=dismiss]").click()')
  assert.equal(await evaluate('Boolean(document.querySelector(".ai-text"))'), false)
  await evaluate('document.querySelector(".box [data-action=explain]").click()')
  assert.ok((await evaluate('document.querySelector(".ai-text").textContent')).length > 40)
  await evaluate('document.querySelector("[data-action=dismiss]").click()')

  // Typing works; a tapped pill pins its box first.
  await evaluate('(() => { const i = document.querySelector("#ask-input"); i.value = "who is at risk"; i.closest("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })) })()')
  assert.equal(await evaluate('document.querySelector(".box").dataset.cid'), 'box-at-risk')
  assert.equal(await evaluate('document.querySelector(".box .actions .link:last-of-type").textContent'), 'This should be different')
  assert.equal(await evaluate('document.querySelectorAll("[data-cid=box-overrides]").length'), 1, 'a relevant change box is shown')

  // UAT mode shows each container id at the bottom right (the top bar has one too).
  assert.equal(await evaluate('document.querySelectorAll(".cid").length'), 0)
  await evaluate('document.querySelector("[data-action=uat]").click()')
  assert.ok(await evaluate('document.querySelectorAll(".cid").length') > 8)
  assert.equal(await evaluate('document.querySelector("header > .cid").textContent'), 'header')
  assert.equal(await evaluate('(() => { const box = document.querySelector("[data-cid=box-at-risk]"); const b = box.querySelector(":scope > .cid").getBoundingClientRect(), r = box.getBoundingClientRect(); return b.right <= r.right && b.bottom <= r.bottom && r.right - b.right < 40 && r.bottom - b.bottom < 40 })()'), true)

  // Get lucky applies a theme that passes contrast; undo and reset restore Midnight.
  assert.equal(await evaluate('document.querySelector("#rail").querySelectorAll("[data-theme-token], #lang, #dir").length'), 0, 'personal choices are not in the rail')
  await evaluate('document.querySelector("#rail [data-action=prefs]").click()')
  assert.equal(await evaluate('document.querySelector("#rail [data-action=prefs]").getAttribute("aria-current")'), 'page')
  for (let i = 0; i < 25; i++) {
    await evaluate('document.querySelector("[data-action=lucky]").click()')
    assert.equal(await evaluate('window.__aiFirst.state.themeState.check.ok'), true)
  }
  await evaluate('document.querySelector("[data-action=reset-theme]").click()')
  assert.equal(await evaluate('window.__aiFirst.state.themeState.preset'), 'midnight')
  // A failing edit shows a warning.
  await evaluate('(() => { const i = document.querySelector("#tok-text"); i.value = "#101830"; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })) })()')
  assert.equal(await evaluate('document.querySelector("#contrast-box").classList.contains("warn")'), true)

  // Language and direction (on the Preferences page).
  await evaluate('(() => { const l = document.querySelector("#lang"); l.value = "es"; l.dispatchEvent(new Event("change", { bubbles: true })); const d = document.querySelector("#dir"); d.value = "rtl"; d.dispatchEvent(new Event("change", { bubbles: true })) })()')
  assert.equal(await evaluate('document.documentElement.dir + document.documentElement.lang'), 'rtles-US')
  await evaluate('document.querySelector("#rail [data-action=home]").click()')
  assert.equal(await evaluate('document.querySelector(".pill.lead").textContent'), '¿Qué puedo hacer?')

  // Wizard: reach it from Home, step through to Review and submit.
  await evaluate('document.querySelector("#rail [data-action=home]").click()')
  await evaluate('(() => { const s = document.querySelector("#scenario"); s.value = "student-default"; s.dispatchEvent(new Event("change", { bubbles: true })) })()')
  await evaluate('document.querySelector("[data-cid=box-housing] [data-action=run]").click()')
  assert.match(await evaluate('document.querySelector("[data-cid=wizard-progress]").textContent'), /Paso 1 de 10/)
  await evaluate('(() => { const l = document.querySelector("#rail [data-action=prefs]"); l.click(); const x = document.querySelector("#lang"); x.value = "en"; x.dispatchEvent(new Event("change", { bubbles: true })); const d = document.querySelector("#dir"); d.value = "ltr"; d.dispatchEvent(new Event("change", { bubbles: true })); document.querySelector("#rail [data-action=home]").click(); document.querySelector("[data-cid=box-housing] [data-action=run]").click() })()')
  assert.equal(await evaluate('document.activeElement.id'), 'wz-h')
  assert.match(await evaluate('document.querySelector("[data-cid=wizard-progress]").textContent'), /Step 1 of 10/)
  assert.equal(await evaluate('Boolean(document.querySelector("[data-cid=wizard-note]"))'), true)
  const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`)
  await click('[data-action=wz-next]')
  assert.equal(await evaluate('document.querySelector("#wz-err").textContent'), 'Choose an answer to continue')
  for (const pick of ['early', 'never', '3', 'no']) { await click(`[data-action=wz-pick][data-value="${pick}"]`); await click('[data-action=wz-next]') }
  assert.match(await evaluate('document.querySelector("[data-cid=wizard-progress]").textContent'), /Step 5 of 10/)
  assert.equal(await evaluate('Boolean(document.querySelector("[data-cid=wizard-note]"))'), false, 'the request note shows on the first step only')
  await click('[data-action=wz-skip]')
  await click('[data-action=wz-next]')
  await click('[data-action=wz-pick]'); await click('[data-action=wz-next]')
  await click('[data-action=wz-pick][data-value="Forbes Hall"]'); await click('[data-action=wz-next]')
  await click('[data-action=wz-skip]'); await click('[data-action=wz-skip]')
  assert.equal(await evaluate('Boolean(document.querySelector("[data-cid=wizard-review]"))'), true)
  assert.equal(await evaluate('document.querySelectorAll("[data-cid=wizard-review] [data-action=wz-edit]").length'), 9)
  await click('[data-action=wz-submit]')
  assert.equal(await evaluate('document.querySelector("#wz-h").textContent'), 'Request sent')
  await click('[data-action=wz-done]')
  assert.match(await evaluate('document.querySelector("[data-cid=box-housing] .status").textContent'), /Housing request sent/)

  // Phone: hamburger shows, rail is a drawer, no horizontal overflow at 320px (also at 200% text).
  await size(320, 700)
  assert.equal(await evaluate('document.querySelector("header").getBoundingClientRect().width === document.documentElement.clientWidth'), true)
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".menu-btn")).display'), 'block')
  assert.equal(await evaluate('document.documentElement.scrollWidth <= 320'), true)
  assert.ok(await evaluate('document.querySelectorAll(".cell:not(.phone-hide)").length') <= 3)
  await evaluate('document.documentElement.style.fontSize = "200%"')
  assert.equal(await evaluate('document.documentElement.scrollWidth <= 320'), true)
  await evaluate('document.documentElement.style.fontSize = ""')
  await evaluate('document.querySelector(".menu-btn").click()')
  assert.equal(await evaluate('document.querySelector("#rail").classList.contains("open")'), true)

  // 44px targets on desktop controls.
  await size(1280)
  assert.equal(await evaluate('[...document.querySelectorAll("button, select")].filter(e => e.offsetParent && !e.classList.contains("cid") && e.getBoundingClientRect().height < 43.5).length'), 0)
})
