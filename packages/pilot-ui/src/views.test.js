import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createPilotStore } from './store.js'
import { renderAppHtml } from './views.js'

const render = (store) => renderAppHtml(store.getState())
const PROGRAM = 'Switch me to computer science and graduate by May 2029'

test('student home leads with one next move and the question catalog', () => {
  const html = render(createPilotStore())
  assert.match(html, /Your next move/)
  assert.match(html, /Why this first\?/)
  assert.match(html, /What do I owe\?/)
  assert.match(html, /Needs Financial permission/)
})

test('the privacy view renders accessible switches for every scope', () => {
  const store = createPilotStore()
  store.navigate('trust')
  const html = render(store)
  assert.equal((html.match(/role="switch"/g) || []).length, 5)
  assert.match(html, /aria-checked="true"/)
  assert.match(html, /aria-checked="false"/)
  assert.match(html, /Who opened your record/)
  assert.match(html, /Health records are kept apart/)
})

test('a blocked answer renders as an alert with a permission action', () => {
  const store = createPilotStore()
  store.ask('What do I owe?')
  const html = render(store)
  assert.match(html, /role="alert"/)
  assert.match(html, /Needs your permission/)
  assert.match(html, /Turn on Financial and ask again/)
})

test('user text is escaped everywhere it is echoed', () => {
  const store = createPilotStore()
  store.ask('<img src=x onerror=alert(1)> what do I owe')
  const html = render(store)
  assert.ok(!html.includes('<img src=x'), 'raw tag must not appear')
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
})

test('advisor inbox shows the queue and requires a reason field to decide', () => {
  const store = createPilotStore()
  store.setRole('advisor')
  store.selectProposal('prop-seed-1')
  const html = render(store)
  assert.match(html, /Needs your decision/)
  assert.match(html, /If you approve/)
  assert.match(html, /<textarea id="reason" name="reason"[^>]* required>/)
  assert.match(html, /aria-current="true"/)
})

test('advisor sees a denial, not the plan, when the student withdrew consent', () => {
  const store = createPilotStore()
  store.ask(PROGRAM)
  const id = store.getState().proposals.find((p) => p.subjectIsYou).id
  store.toggleConsent('records-release')
  store.setRole('advisor')
  store.selectProposal(id)
  const html = render(store)
  assert.match(html, /Needs your permission/)
  assert.ok(!html.includes('Apply 18 completed credits'))
})

test('the drawer renders the policy trace with text outcomes, not colour alone', () => {
  const store = createPilotStore()
  store.ask(PROGRAM)
  const id = store.getState().proposals.find((p) => p.subjectIsYou).id
  store.openDrawer('proposal', id)
  const html = render(store)
  assert.match(html, /Policy trace/)
  assert.match(html, /Needs review/)
  assert.match(html, /Pass/)
})

test('every view renders for both roles without throwing', () => {
  const store = createPilotStore()
  for (const route of ['home', 'schedule', 'requests', 'trust']) {
    store.navigate(route)
    assert.ok(render(store).length > 0, route)
  }
  store.setRole('advisor')
  assert.ok(render(store).includes('Decisions'))
})

test('source uses the escaping html tag and no hard-coded colours in components', () => {
  const dir = fileURLToPath(new URL('.', import.meta.url))
  const css = readFileSync(`${dir}style.css`, 'utf8')
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(css), 'style.css must use tokens only')
  const views = readFileSync(`${dir}views.js`, 'utf8')
  assert.ok(!/innerHTML/.test(views))
  for (const name of ['views-staff.js', 'ui.js']) assert.ok(!/innerHTML/.test(readFileSync(`${dir}${name}`, 'utf8')), name)
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(views), 'views.js must use tokens only')
  const sources = readdirSync(dir).filter((name) => name.endsWith('.js') && !name.endsWith('.test.js'))
  assert.ok(sources.includes('views.js'))
})

test('the bill and degree progress agree with the numbers the assistant answers with', async () => {
  const { billBalance, progressTotals } = await import('./views-student.js')
  const { DEGREE_PROGRESS, FINANCE } = await import('./data.js')
  assert.equal(`$${billBalance().toLocaleString('en-US')}`, FINANCE.balance)
  const credits = DEGREE_PROGRESS.remaining.reduce((n, course) => n + course.credits, 0)
  assert.equal(progressTotals().left, credits)
  assert.match(`${DEGREE_PROGRESS.remaining.length} courses · ${credits} credits`, /^5 courses · 17 credits$/)
})

test('the student sees the Money and Degree progress pages with the assistant permission noted', () => {
  const store = createPilotStore()
  store.navigate('money')
  let html = render(store)
  assert.match(html, /What you owe/)
  assert.match(html, /\$1,240/)
  assert.match(html, /Assistant needs Financial permission/)
  assert.equal(store.toggleConsent('ai-context:financial').ok, true)
  assert.doesNotMatch(render(store), /Assistant needs Financial permission/)
  store.navigate('progress')
  html = render(store)
  assert.match(html, /82% complete/)
  assert.match(html, /data-group="Major core"/)
  assert.match(html, /BIO 330/)
})
