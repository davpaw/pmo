import assert from 'node:assert/strict'
import { accessSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import test from 'node:test'
import { createReviewWorkspace } from '@highered/review-workspace'
import { toHtml } from '@highered/shared-ui'
import { exampleDocket } from '../../../src/contracts/review-workspace.js'
import { assistCase, caseModel, docketListModel, renderAssistant, renderCaseView, renderDocketList, renderReviewError, renderRollup, rollupModel } from './index.js'
import { rollupFrom } from '@highered/review-workspace'

/**
 * Step 4.8.10: the shared review screens in a real Chrome, in English and Spanish, left to right and right to left, at 200% text and at phone and
 * desktop widths, as a reviewer, the chair and a person with no access. Each page is measured for horizontal overflow, text clipped by a box,
 * elements outside the window, covered or unnamed controls, overlapping text and whether 200% text and the direction really applied. The CSS is
 * the kernel's, the patterns' and the tokens' own, so the layout classes are the ones the role screens use. Skipped where no Chrome is installed.
 */
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((path) => { try { accessSync(path); return true } catch { return false } })
const read = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8')
const CSS = [read('../../shared-personalization/src/tokens.css'), read('../../shared-ui/src/patterns.css'), read('../../ui-kernel/src/style.css')].join('\n')

const PEOPLE = { 'p-chair': 'Dra. María de los Ángeles Fernández-Villanueva', 'p-one': 'Reviewer with a Rather Long Family Name', 'p-two': 'Reviewer Two', 'p-adv': 'Adviser' }
const build = () => {
  let n = 0
  const ws = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z', newId: (kind) => `${kind}-${++n}` })
  const docket = exampleDocket(); docket.id = 'd-1'; docket.title = 'Incoming class 2027 fall: School of Arts and Sciences, Main campus, Interdisciplinary Studies'
  assert.ok(ws.openDocket({ ...docket, actorId: 'p-chair' }).ok)
  const add = (ref, artifacts = []) => { const made = ws.addCase({ docketId: 'd-1', subject: { type: 'applicant', ref, preparedBy: 'p-prep' }, artifacts, actorId: 'p-chair' }); assert.ok(made.ok); return made.caseId }
  const caseId = add('subject-1', [
    { label: 'Personal essay and supplemental statement', visibleTo: ['chair', 'member'], content: 'An essay about <robotics> and long internationalization considerations.' },
    { label: 'Recommendation letters', visibleTo: ['chair'], content: 'Letters' },
  ])
  for (let i = 0; i < 6; i += 1) add(`subject-${i + 2}`)
  const to = (id, stages) => { for (const s of stages) assert.ok(ws.advance(id, s, { actorId: 'p-chair', chairOverride: true }).ok, s) }
  to(caseId, ['assignment', 'scoring'])
  return { ws, caseId, to }
}

const scenarios = async () => {
  const { ws, caseId, to } = build()
  const out = []
  const prefs = (language) => ({ language, locale: language, timeZone: 'UTC' })
  const views = []
  // Scoring stage: a reviewer holds a score sheet; the chair sees the stage controls; a stranger is refused.
  views.push((language) => ['reviewer: docket list', 'reviewer', renderDocketList(docketListModel(ws, ['d-1']), prefs(language))])
  views.push((language) => ['reviewer: score sheet', 'reviewer', renderCaseView(caseModel(ws, caseId, 'p-one', { people: PEOPLE }), prefs(language))])
  views.push((language) => ['no access: case', 'none', renderCaseView(caseModel(ws, caseId, 'p-stranger', { people: PEOPLE }), prefs(language))])
  views.push((language) => ['no access: refusal', 'none', renderReviewError('NOT_ALLOWED', prefs(language))])
  views.push((language) => ['roll-up', 'chair', renderRollup(rollupModel(rollupFrom(ws, { docketIds: ['d-1'], authorities: [{}], path: [], viewerId: 'p-chair' })), prefs(language))])
  // Reveal and discussion: scores differ, posts are long, the chair holds the decision form and the assistant.
  for (const reviewer of ['p-chair', 'p-one', 'p-two']) assert.ok(ws.submitScore(caseId, { reviewerId: reviewer, scores: { preparation: reviewer === 'p-chair' ? 5 : 2, fit: 3 }, comment: 'A considered comment about this applicant’s preparation and the program fit, long enough to wrap onto several lines at large text.' }).ok)
  to(caseId, ['reveal', 'discussion'])
  assert.ok(ws.post(caseId, { authorId: 'p-one', text: 'I weighed the interdisciplinary coursework against the portfolio requirements, which is why I scored preparation below the chair.' }).ok)
  assert.ok(ws.castVote(caseId, { voterId: 'p-one', vote: 'approve' }).ok)
  views.push((language) => ['chair: discussion and decision form', 'chair', renderCaseView(caseModel(ws, caseId, 'p-chair', { people: PEOPLE }), prefs(language))])
  views.push((language) => ['reviewer: discussion and vote', 'reviewer', renderCaseView(caseModel(ws, caseId, 'p-one', { people: PEOPLE }), prefs(language))])
  const ids = Object.fromEntries(ws.getCase(caseId).artifacts.map((a) => [a.label, a.id]))
  const ask = async () => ({ claims: [{ text: 'The essay describes a robotics project and an interest in interdisciplinary design.', artifactId: ids['Personal essay and supplemental statement'] }] })
  const answers = {}
  for (const viewer of ['p-chair', 'p-one']) answers[viewer] = await assistCase({ workspace: ws, caseId, viewerId: viewer, ask, criteria: ws.getDocket('d-1').rubric.criteria, expected: ['Recommendation letters', 'Transcript'], allowRestricted: true })
  views.push((language) => ['chair: assistant', 'chair', renderAssistant(answers['p-chair'], prefs(language), { caseId })])
  views.push((language) => ['reviewer: assistant', 'reviewer', renderAssistant(answers['p-one'], prefs(language), { caseId })])
  for (const language of ['en-US', 'es-US']) for (const view of views) { const [name, viewer, markup] = view(language); out.push({ name, viewer, language, html: toHtml(markup) }) }
  return out
}

// Runs in the page. Returns a list of problems; empty means the page is sound.
const measure = (expected) => {
  const issues = []
  const root = document.documentElement
  const here = (el) => { const id = el.id ? `#${el.id}` : ''; const cls = typeof el.className === 'string' && el.className ? `.${el.className.split(/\s+/)[0]}` : ''; return `${el.tagName.toLowerCase()}${id}${cls}` }
  if (getComputedStyle(root).direction !== expected.dir) issues.push(`direction is ${getComputedStyle(root).direction}, expected ${expected.dir}`)
  if (Math.abs(parseFloat(getComputedStyle(root).fontSize) - 16 * expected.scale) > 0.5) issues.push(`text is ${getComputedStyle(root).fontSize}, expected ${16 * expected.scale}px`)
  if (root.scrollWidth > innerWidth + 1) issues.push(`horizontal overflow: ${root.scrollWidth}px in ${innerWidth}px`)
  const all = [...document.body.querySelectorAll('*')].filter((el) => { const box = el.getBoundingClientRect(); return box.width > 0 && box.height > 0 })
  for (const el of all) {
    const box = el.getBoundingClientRect(), style = getComputedStyle(el)
    if (box.left < -1 || box.right > innerWidth + 1) issues.push(`${here(el)} leaves the window (${Math.round(box.left)}..${Math.round(box.right)} of ${innerWidth})`)
    if (el.scrollWidth > el.clientWidth + 1 && style.display !== 'inline' && !['visible'].includes(style.overflowX)) issues.push(`${here(el)} clips its content`)
    if (style.textOverflow === 'ellipsis') issues.push(`${here(el)} truncates with an ellipsis`)
  }
  for (const control of document.body.querySelectorAll('button, input:not([type=hidden]), textarea, select, a[href]')) {
    const box = control.getBoundingClientRect()
    if (box.width === 0 || box.height === 0) { issues.push(`${here(control)} has no size`); continue }
    const named = control.labels?.length || control.textContent.trim() || control.getAttribute('aria-label') || control.getAttribute('aria-labelledby') || control.getAttribute('title')
    if (!named) issues.push(`${here(control)} has no name`)
    if (box.top >= 0 && box.top < innerHeight) {
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + Math.min(box.height / 2, innerHeight - box.top - 1))
      if (hit && hit !== control && !control.contains(hit) && !hit.contains(control)) issues.push(`${here(control)} is covered by ${here(hit)}`)
    }
  }
  // Text blocks must not overlap each other: compare leaf text elements that are not nested.
  const leaves = all.filter((el) => el.children.length === 0 && el.textContent.trim().length > 0 && !['option'].includes(el.tagName.toLowerCase()))
  for (let i = 0; i < leaves.length; i += 1) for (let j = i + 1; j < leaves.length; j += 1) {
    const a = leaves[i].getBoundingClientRect(), b = leaves[j].getBoundingClientRect()
    const width = Math.min(a.right, b.right) - Math.max(a.left, b.left), height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
    if (width > 3 && height > 3) issues.push(`${here(leaves[i])} overlaps ${here(leaves[j])}`)
  }
  return issues
}

test('the review screens hold up in real Chrome at 200% text, in English and Spanish, left to right and right to left, at phone and desktop widths', { skip: !chrome, timeout: 240000 }, async (t) => {
  const pages = await scenarios()
  assert.equal(pages.length, 18, 'nine views in two languages')
  const profile = mkdtempSync(join(tmpdir(), 'review-browser-'))
  let child, socket
  t.after(async () => { socket?.close(); if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise((resolve) => child.once('exit', resolve)); child.kill(); await stopped } rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) })
  child = spawn(chrome, [`--user-data-dir=${profile}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const until = async (fn) => { for (let n = 0; n < 600; n += 1) { const value = await fn(); if (value) return value; await new Promise((resolve) => setTimeout(resolve, 50)) } throw Error('Browser did not settle') }
  const port = await until(() => { try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } })
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(list.find((page) => page.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0; const waiting = new Map()
  socket.addEventListener('message', (event) => { const data = JSON.parse(event.data), resolve = waiting.get(data.id); if (resolve) { waiting.delete(data.id); resolve(data.result) } })
  const call = (method, params = {}) => new Promise((resolve) => { const id = ++sequence; waiting.set(id, resolve); socket.send(JSON.stringify({ id, method, params })) })
  const version = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).Browser
  const { frameTree } = await call('Page.getFrameTree')
  const problems = []
  let checked = 0
  for (const width of [360, 1024]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 })
    for (const dir of ['ltr', 'rtl']) for (const page of pages) {
      const document = `<!doctype html><html lang="${page.language ?? 'en-US'}" dir="${dir}" data-theme="daylight" data-text-size="2" style="--preference-text-scale:2"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${CSS}</style></head><body><main class="stack">${page.html}</main></body></html>`
      await call('Page.setDocumentContent', { frameId: frameTree.frame.id, html: document })
      const result = await call('Runtime.evaluate', { expression: `(${measure.toString()})(${JSON.stringify({ dir, scale: 2 })})`, returnByValue: true })
      assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails))
      for (const issue of result.result.value) problems.push(`${width}px ${dir} ${page.language ?? 'en-US'} "${page.name}": ${issue}`)
      checked += 1
    }
  }
  if (process.env.REVIEW_BROWSER_REPORT) writeFileSync(process.env.REVIEW_BROWSER_REPORT, JSON.stringify({ browser: version, checked, problems }, null, 2))
  assert.equal(checked, 72, `checked ${checked} pages in ${version}`)
  assert.deepEqual(problems, [], `${problems.length} layout problems in ${version}:\n${problems.slice(0, 30).join('\n')}`)
})
