import test from 'node:test'
import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(path => { try { accessSync(path); return true } catch { return false } })

// Step 8.78.1: the Work Floor in real Chrome against the real demo page: click through a read and a change, and hold the layout at
// 320px and 390px, left to right and right to left, at 100% and 200% text.
test('the Work Floor runs a read and a change end to end and holds its layout', { skip: !chrome, timeout: 300000 }, async t => {
  const profile = mkdtempSync(join(tmpdir(), 'work-floor-'))
  const server = await createServer({ root: join(import.meta.dirname, '..'), configFile: join(import.meta.dirname, '../vite.config.js'), server: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' })
  await server.listen()
  const base = `http://127.0.0.1:${server.httpServer.address().port}`
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await stopped } await server.close(); rmSync(profile, { recursive: true, force: true }) })
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async (fn, label = 'condition') => { for (let n = 0; n < 1600; n++) { const value = await fn(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)) } throw Error(`Timed out: ${label}; page says: ${await evaluate('location.href + " | " + document.body.innerText.slice(0, 200)').catch(error => String(error))}`) }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } }, 'chrome')
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(entry => entry.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const pending = new Map()
  socket.addEventListener('message', event => { const data = JSON.parse(event.data), resolve = pending.get(data.id); if (resolve) { pending.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise(resolve => { const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => { const out = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (out.exceptionDetails) throw Error(out.exceptionDetails.exception?.description || 'evaluate failed'); return out.result?.value }
  const showWorkspace = async id => { if (!await evaluate(`Boolean(document.querySelector('[data-district="${id}"]'))`)) await click('[data-floor-action="toggle-all"]') }
  const click = selector => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true })()`)

  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await call('Page.navigate', { url: `${base}/demo.html#floor` })
  await until(() => evaluate('Boolean(document.querySelector("[data-floor]"))'), 'the floor renders')

  // A read: answers from fixtures.
  await click('[data-floor-action="district"][data-district="academics"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-unit"))'), 'units')
  await click('.floor-unit--read [data-floor-action="run"]:not(.floor-chip)')
  await until(() => evaluate('Boolean(document.querySelector(".floor-answer"))'), 'a read answers')
  assert.match(await evaluate('document.querySelector(".floor-answer").textContent'), /credits|advisor/i)

  // A change: policy, wait for the person, approve, sealed.
  await click('[data-floor-action="district"][data-district="registration"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-unit--change"))'), 'change units')
  await click('.floor-unit--change [data-floor-action="run"]:not(.floor-chip)')
  await until(() => evaluate('Boolean(document.querySelector("[data-floor-action=approve]"))'), 'waits for approval')
  await click('[data-floor-action="approve"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-audit"))'), 'sealed in the audit log')
  assert.match(await evaluate('document.querySelector(".floor-audit").textContent'), /intact/)

  // A proposed surface: open the waitlist skeleton, try its first step (a real proposal), approve, see it sealed inside the skeleton.
  await click('[data-floor-action="district"][data-district="registration"]')
  await until(() => evaluate('Boolean(document.querySelector("[data-floor-action=skeleton-open][data-skeleton=waitlist]"))'), 'the proposed surfaces')
  await click('[data-floor-action="skeleton-open"][data-skeleton="waitlist"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton .floor-coverage"))'), 'the skeleton opens')
  assert.match(await evaluate('document.querySelector(".floor-coverage-summary").textContent'), /capabilities registered/)
  await click('.floor-skeleton [data-floor-action="skeleton-step"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton [data-floor-action=approve]"))'), 'the step waits for approval inside the skeleton')
  await click('.floor-skeleton [data-floor-action="approve"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton .floor-audit"))'), 'the step is sealed')

  // Add or drop: the impacts are shown first, and the final step is a real proposal that is approved and sealed.
  await click('[data-floor-action="district"][data-district="registration"]')
  await until(() => evaluate('Boolean(document.querySelector("[data-floor-action=skeleton-open][data-skeleton=add-drop]"))'), 'the add/drop skeleton is listed')
  await click('[data-floor-action="skeleton-open"][data-skeleton="add-drop"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton .floor-coverage"))'), 'the add/drop skeleton opens')
  assert.match(await evaluate('document.querySelector(".floor-skeleton").textContent'), /withdrawal[\s\S]*progress[\s\S]*aid/i)
  await click('.floor-skeleton [data-floor-action="skeleton-step"][data-step="4"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton [data-floor-action=approve]"))'), 'the drop waits for approval')
  await click('.floor-skeleton [data-floor-action="approve"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton .floor-audit"))'), 'the drop is sealed')

  // Run after a skeleton was open: a card's Run closes the skeleton and shows its answer.
  await click('[data-floor-action="district"][data-district="registration"]')
  await click('[data-floor-action="skeleton-open"][data-skeleton="waitlist"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton"))'), 'a skeleton is open before running a card')
  await click('.floor-unit--read [data-floor-action="run"]:not(.floor-chip)')
  await until(() => evaluate('Boolean(document.querySelector(".floor-unit .floor-answer")) && !document.querySelector(".floor-skeleton")'), 'Run on a card shows its answer and closes the skeleton')

  // An institution skeleton: Accreditation names the standards the platform lacks, and its last step is a real proposal.
  await showWorkspace('programs')
  await click('[data-floor-action="district"][data-district="programs"]')
  await until(() => evaluate('Boolean(document.querySelector("[data-floor-action=skeleton-open][data-skeleton=accreditation]"))'), 'the Accreditation skeleton is listed')
  await click('[data-floor-action="skeleton-open"][data-skeleton="accreditation"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton .floor-coverage"))'), 'the Accreditation skeleton opens')
  assert.match(await evaluate('document.querySelector(".floor-skeleton").textContent'), /accreditation standards/i)
  await click('.floor-skeleton [data-floor-action="skeleton-step"][data-step="3"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton [data-floor-action=approve]"))'), 'the program review waits for approval')
  await click('.floor-skeleton [data-floor-action="approve"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton .floor-audit"))'), 'the program review is sealed')
  for (const [district, id] of [['people', 'org-chart'], ['reports', 'faculty-workload']]) {
    await showWorkspace(district)
    await click(`[data-floor-action="district"][data-district="${district}"]`)
    await until(() => evaluate(`Boolean(document.querySelector("[data-floor-action=skeleton-open][data-skeleton=${id}]"))`), `${id} is listed`)
    await click(`[data-floor-action="skeleton-open"][data-skeleton="${id}"]`)
    await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton .floor-coverage"))'), `${id} opens`)
  }

  // Org chart: the step answers the chair question (no map), the chair's name opens an About card, Escape closes it and returns focus.
  await showWorkspace('people')
  await click('[data-floor-action="district"][data-district="people"]')
  await until(() => evaluate('Boolean(document.querySelector("[data-floor-action=skeleton-open][data-skeleton=org-chart]"))'), 'Org chart is listed')
  await click('[data-floor-action="skeleton-open"][data-skeleton="org-chart"]')
  await click('.floor-skeleton [data-floor-action="skeleton-step"][data-step="0"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton .floor-run .floor-answer"))'), 'the Org chart step answers')
  assert.match(await evaluate('document.querySelector(".floor-skeleton .floor-run .floor-answer").textContent'), /Whitfield[\s\S]*Chair of Biology[\s\S]*Alvarez/)
  assert.equal(await evaluate('Boolean(document.querySelector(".floor-skeleton .floor-run .floor-map"))'), false, 'no campus map for a chair question')
  await click('.floor-skeleton .floor-run .floor-answer [data-person="whitfield"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-about"))'), 'the About card opens')
  assert.match(await evaluate('document.querySelector(".floor-about").textContent'), /Chair of Biology[\s\S]*biology-chair@example\.edu/)
  assert.equal(await evaluate('document.activeElement && document.activeElement.id'), 'floor-about-title', 'focus moves to the card')
  await evaluate('document.querySelector("[data-floor]").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))')
  await until(() => evaluate('!document.querySelector(".floor-about")'), 'Escape closes the card')
  assert.equal(await evaluate('document.activeElement && document.activeElement.dataset.person'), 'whitfield', 'focus returns to the link')
  await click('.floor-skeleton .floor-run .floor-answer [data-person="whitfield"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-about"))'), 'the About card opens again for the layout checks')

  // A campus-life skeleton that waits on a decision: Student Health names step 8.77.12.
  await click('[data-floor-action="district"][data-district="student-health"]')
  await until(() => evaluate('Boolean(document.querySelector("[data-floor-action=skeleton-open][data-skeleton=student-health]"))'), 'the Student Health skeleton is listed')
  await click('[data-floor-action="skeleton-open"][data-skeleton="student-health"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-skeleton .floor-coverage"))'), 'the Student Health skeleton opens')
  assert.match(await evaluate('document.querySelector(".floor-skeleton").textContent'), /8\.77\.12/)

  // A where-is question: a map with directions, in the right place.
  await evaluate(`(() => { const input = document.querySelector('#floor-ask'); input.value = 'Where is Schenley Hall?'; input.form.requestSubmit() })()`)
  await until(() => evaluate('Boolean(document.querySelector(".floor-where .floor-map svg"))'), 'a where-is question shows a map')
  assert.match(await evaluate('document.querySelector(".floor-where").textContent'), /Schenley Hall/)
  assert.ok(await evaluate('document.querySelectorAll(".floor-where .floor-directions li").length') > 0, 'directions are listed')

  // Roles: badges are Atlas roles in families. The Provost sees no money workspace; a role with no workspaces says so; every family open still fits.
  assert.equal(await evaluate('document.querySelectorAll("[data-floor-action=family]").length'), 6, 'six role families')
  await click('[data-floor-action="family"][data-family="institution"]')
  await until(() => evaluate('!document.querySelector("#family-institution").hidden'), 'the Institution family opens')
  await click('[data-floor-action="role"][data-role="provost"]')
  await until(() => evaluate('document.querySelector("[data-role=provost]").getAttribute("aria-pressed") === "true"'), 'the Provost badge is chosen')
  if (await evaluate('/only/i.test(document.querySelector("[data-floor-action=toggle-all]").textContent)')) await click('[data-floor-action="toggle-all"]')
  assert.equal(await evaluate('Boolean(document.querySelector("[data-district=finances]"))'), false, 'the Provost has no finance workspace tile')
  assert.equal(await evaluate('Boolean(document.querySelector("[data-district=programs]"))'), true, 'the Provost has the programs workspace')
  await click('[data-floor-action="role"][data-role="auditor"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-norules"))'), 'a role with no workspaces says so')
  for (const id of ['learners', 'academic', 'front-door', 'money', 'services-campus']) await evaluate(`(() => { const b = document.querySelector('[data-floor-action=family][data-family=${id}]'); if (b.getAttribute('aria-expanded') !== 'true') b.click() })()`)

  // Layout (with the skeleton and the map open).
  const metrics = `(() => { const f = document.querySelector('[data-floor]'); const r = f.getBoundingClientRect(); const small = [...f.querySelectorAll('button, input, summary')].filter(el => el.offsetParent !== null).filter(el => el.getBoundingClientRect().height < 43.5).map(el => (el.textContent || el.id).trim().slice(0, 24)); return { overflow: document.documentElement.scrollWidth - innerWidth, floorRight: Math.round(r.right), floorLeft: Math.round(r.left), width: innerWidth, small } })()`
  for (const width of [320, 390, 1280]) for (const dir of ['ltr', 'rtl']) for (const scale of [1, 2]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 })
    await evaluate(`document.documentElement.dir = ${JSON.stringify(dir)}; document.documentElement.style.fontSize = '${scale * 100}%'`)
    await new Promise(resolve => setTimeout(resolve, 150))
    const got = await evaluate(metrics), label = `${width}px ${dir} x${scale}`
    assert.ok(got.floorLeft >= -1 && got.floorRight <= got.width + 1, `${label}: the floor leaves the screen (${got.floorLeft}..${got.floorRight})`)
    if (scale === 1) assert.deepEqual(got.small.filter(name => !/sr-only/.test(name)), [], `${label}: targets under 44px`)
  }
  await click('[data-floor-action="role"][data-role="admin"]')
  await showWorkspace('operations')
  await click('[data-floor-action="district"][data-district="operations"]')
  await click('[data-floor-action="skeleton-open"][data-skeleton="service-callers"]')
  await until(() => evaluate('Boolean(document.querySelector(".floor-service summary"))'), 'the fixture service is selectable')
  await click('.floor-service summary')
  assert.match(await evaluate('document.querySelector(".floor-service[open]").textContent'), /No fields returned/)
  for (const direction of ['ltr', 'rtl']) {
    await call('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true })
    await evaluate(`document.documentElement.dir = '${direction}'; document.documentElement.style.fontSize = '200%'`)
    assert.ok(await evaluate('document.querySelector(".floor-skeleton").scrollWidth <= document.querySelector(".floor-skeleton").clientWidth + 1'), direction)
  }

})
