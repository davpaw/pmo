import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { getPersona } from '@highered/demo-state/personas'
import { DEMO_LOGINS, JOURNEYS } from './provost-journeys.js'
import { runJourneys, sessionRoles, signIn } from './provost-run.js'
import { renderLeaveBehind, renderPresenterGuide } from './provost-render.js'
import { startDemoServer } from './live-server.js'
import { FILES, figuresFromRun } from '../scripts/provost-pack.mjs'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const read = (file) => readFileSync(file, 'utf8')
const committedFigures = () => JSON.parse(read(FILES.figures))

test('there are three provost journeys and every step can be said, shown, checked and recovered', () => {
  assert.deepEqual(JOURNEYS.map((j) => j.id), ['program-health', 'enrollment-and-approval', 'schedule-capacity'])
  const ids = new Set()
  for (const journey of JOURNEYS) {
    assert.ok(journey.title && journey.promise)
    assert.ok(journey.steps.length >= 3, `${journey.id} needs at least three steps`)
    const stepIds = new Set()
    for (const step of journey.steps) {
      assert.ok(!stepIds.has(step.id), `${journey.id}: duplicate step ${step.id}`)
      stepIds.add(step.id)
      assert.ok(DEMO_LOGINS[step.actor], `${step.id}: ${step.actor} is not a demo sign-in`)
      assert.ok(step.say.length > 20 && step.recovery.length > 20, `${step.id}: needs words to say and a recovery`)
      assert.equal(typeof step.request, 'function')
      assert.equal(typeof step.check, 'function')
      assert.ok(!(step.screen && step.ask), `${step.id}: show a screen or ask, not both`)
    }
    ids.add(journey.id)
  }
  assert.equal(ids.size, 3)
})

test('the provost is the executive role the seed names, and every screen a step shows exists in the suite', () => {
  assert.equal(DEMO_LOGINS.exec.role, 'executive')
  assert.deepEqual([...getPersona('provost').canonicalRoles], ['executive'])
  const atlas = JSON.parse(read(`${ROOT}src/contracts/module-atlas.generated.json`))
  const screens = new Set(atlas.cells.flatMap((cell) => cell.pilotPages.map((page) => page.href)))
  for (const journey of JOURNEYS) {
    for (const step of journey.steps) if (step.screen) assert.ok(screens.has(step.screen), `${step.id}: ${step.screen} is not a suite screen`)
  }
})

test('a failing step stops its journey and skips the rest instead of guessing', async () => {
  const failing = async () => ({ login: 'x', call: async () => ({ status: 500, body: {} }) })
  const run = await runJourneys('http://unused', { sign: failing })
  for (const journey of run.journeys) {
    assert.equal(journey.ok, false)
    assert.equal(journey.steps[0].ok, false)
    assert.ok(journey.steps.slice(1).every((s) => s.skipped), `${journey.id}: later steps must be skipped`)
  }
})

test('the guide lists every step with its words, screen and recovery, and the leave-behind escapes what it shows', () => {
  const figures = committedFigures()
  const guide = renderPresenterGuide(figures)
  for (const journey of JOURNEYS) {
    assert.ok(guide.includes(journey.title))
    for (const step of journey.steps) {
      assert.ok(guide.includes(step.say), `${step.id}: the words are missing`)
      assert.ok(guide.includes(step.recovery), `${step.id}: the recovery is missing`)
      if (step.screen) assert.ok(guide.includes(step.screen), `${step.id}: the screen is missing`)
    }
  }
  const hostile = structuredClone(figures)
  hostile.journeys['program-health']['enrollment-trend'].terms[0].term = '<img src=x onerror=alert(1)>'
  hostile.journeys['program-health']['degree-progress'].major = '"><script>alert(1)</script>'
  const page = renderLeaveBehind(hostile)
  assert.ok(!page.includes('<img src=x'))
  assert.ok(!page.includes('<script>alert'))
  assert.ok(page.includes('&lt;img src=x'))
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(read(FILES.leaveBehind).replace(/&#\d+;/g, '')), 'the leave-behind uses no literal colours (G-011)')
})

test('the committed guide and leave-behind match the committed figures', () => {
  const figures = committedFigures()
  assert.equal(read(FILES.guide), renderPresenterGuide(figures), 'PRESENTER-GUIDE.md is out of date: npm run provost:build --workspace @highered/suite-showcase')
  assert.equal(read(FILES.leaveBehind), renderLeaveBehind(figures), 'provost-leave-behind.html is out of date: npm run provost:build --workspace @highered/suite-showcase')
})

test('against a live demo server every journey passes, the sign-ins act in the roles named, and the leave-behind shows the live figures', { timeout: 120000 }, async () => {
  const server = await startDemoServer()
  try {
    const author = await signIn(server.base, 'admin'), reviewer = await signIn(server.base, 'reviewer-1')
    const policy = JSON.parse(read(`${ROOT}packages/platform-server/src/access-policy.test-fixture.json`))
    const made = await author.call('/v1/platform/access-policy/drafts', {method:'POST',body:{policy,changeNote:'Explicit synthetic provost showcase journey test policy.'}})
    assert.equal(made.status, 201, JSON.stringify(made.body));const {draft} = made.body
    assert.equal((await reviewer.call(`/v1/platform/access-policy/drafts/${draft.id}/review`, {method:'POST',body:{expectedRevision:draft.revision,rationale:'Independently reviewed the synthetic provost journey policy.'}})).status, 200)
    assert.equal((await author.call(`/v1/platform/access-policy/drafts/${draft.id}/publish`, {method:'POST',body:{expectedRevision:draft.revision}})).status, 200)
    const run = await runJourneys(server.base)
    const failures = run.journeys.flatMap((j) => j.steps.filter((s) => !s.ok).map((s) => `${j.id}/${s.id}: ${s.failures.join('; ')}`))
    assert.deepEqual(failures, [])
    assert.deepEqual(figuresFromRun(run).journeys, committedFigures().journeys, 'the live figures differ from the leave-behind: npm run provost:build --workspace @highered/suite-showcase')
    const roles = await sessionRoles(server.base)
    for (const [login, who] of Object.entries(DEMO_LOGINS)) assert.ok(roles[login].includes(who.role), `${login} should act as ${who.role}, the server says ${roles[login]}`)
  } finally { await server.stop() }
})
