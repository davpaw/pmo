import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { checkHousing, initialAcceptance, respond, saveHousing, skipHousing, tasksView } from './acceptance-model.js'
import { HOUSING_MESSAGES } from './housing-copy.js'
import { DEMO_AVAILABLE_ROOMS, DEMO_RESIDENCES, assignmentOf, bandOf, residencesFromRead, residencesOf } from './housing-model.js'

// Step 8.27.25: the dorm selection screen. Residences and availability come from the dorms reads.

const NOW = '2026-12-08T14:00:00Z'
const clock = () => new Date(NOW)
const GOOD = { sleep: 'early', guests: 'rarely', cleanliness: '4', smokes: 'no', needsAccessibleRoom: false, accessibleRoomConsent: false, ranks: ['oak-hall', 'elm-house'] }
const NOW_MS = Date.parse(NOW)
const accepted = () => respond(initialAcceptance(NOW), { decision: 'accept' }, NOW_MS).acceptance
const demo = () => { const store = createHost({ modules: [studentModule], clock }); store.navigate('housing'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('availability is a band: under 5 is Limited, none is Waitlist, and no count leaves the model', () => {
  assert.equal(bandOf(12), 'available'); assert.equal(bandOf(5), 'available')
  assert.equal(bandOf(4), 'limited'); assert.equal(bandOf(1), 'limited')
  assert.equal(bandOf(0), 'waitlist'); assert.equal(bandOf(undefined), 'waitlist')
  const rows = residencesFromRead({ byBuilding: [{ name: 'Oak Hall', kind: 'first-year', open: 3, accessibleReserve: 2 }, { name: '', open: 1 }, { name: 'Oak Hall', open: 9 }] })
  assert.deepEqual(rows, [{ id: 'oak-hall', name: 'Oak Hall', kind: 'first-year', band: 'limited' }], 'a blank row and a duplicate are dropped; no count or reserve field survives')
})

test('the demo screen lists residences from the fixture read, with bands and no counts or accessible reserve', () => {
  const out = page(demo())
  for (const residence of DEMO_RESIDENCES) assert.match(out, new RegExp(`data-residence="${residence.id}" data-band="${residence.band}"`))
  assert.doesNotMatch(out, /\b12 (open|beds|rooms)|accessible reserve|reserved/i)
  assert.deepEqual(residencesOf({}), DEMO_RESIDENCES)
  assert.equal(DEMO_AVAILABLE_ROOMS.byBuilding.length, DEMO_RESIDENCES.length)
})

test('ranking allows up to three residences from the read, each once, and nothing outside it', () => {
  const four = [...DEMO_RESIDENCES.map((r) => r.id), 'oak-hall']
  assert.equal(checkHousing({ ...GOOD, ranks: ['oak-hall', 'oak-hall'] }).ranks ? true : checkHousing({ ...GOOD, ranks: ['oak-hall', 'oak-hall'] }).rank2 ? true : false, true, 'a duplicate is refused')
  assert.ok(Object.keys(checkHousing({ ...GOOD, ranks: ['nowhere-hall'] })).length > 0, 'an unknown residence is refused')
  assert.deepEqual(checkHousing({ ...GOOD, ranks: DEMO_RESIDENCES.slice(0, 3).map((r) => r.id) }), {})
  assert.ok(Object.keys(checkHousing({ ...GOOD, ranks: four.slice(0, 4) })).length > 0, 'a fourth rank is refused')
  const read = [{ id: 'pine-court', name: 'Pine Court', kind: 'upper', band: 'available' }]
  assert.deepEqual(checkHousing({ ...GOOD, ranks: ['pine-court'] }, read), {})
  assert.ok(Object.keys(checkHousing({ ...GOOD, ranks: ['oak-hall'] }, read)).length > 0, 'the list comes from the read, not a literal')
})

test('saving is a request, not an assignment; skipping leaves the task open for later', () => {
  const saved = saveHousing(accepted(), GOOD, NOW_MS)
  assert.equal(saved.ok, true)
  assert.deepEqual(saved.acceptance.housing.request.ranks, ['oak-hall', 'elm-house'])
  assert.equal(tasksView(saved.acceptance, NOW_MS).find((t) => t.id === 'housing').status, 'completed')
  const skipped = skipHousing(accepted(), NOW_MS)
  assert.equal(skipped.ok, true)
  assert.equal(tasksView(skipped.acceptance, NOW_MS).find((t) => t.id === 'housing').status, 'open')
})

test('the assigned and unassigned states show only the student\'s own room', () => {
  assert.deepEqual(assignmentOf({}), { found: false }, 'the demo has no assignment')
  const resources = (read) => ({ resources: { 'highered.housing.assignment': { status: 'loaded', data: { data: read } } } })
  assert.deepEqual(assignmentOf(resources({ found: false })), { found: false })
  const mine = assignmentOf(resources({ found: true, building: 'Oak Hall', floor: 2, roomId: '214', roommates: 1, ra: 'R. Lee', otherStudent: 'Jo Roe' }))
  assert.equal(mine.found, true); assert.equal(mine.roomId, '214'); assert.equal(mine.roommates, 1)
  assert.doesNotMatch(JSON.stringify(mine), /Jo Roe/, 'no other student is carried')
})

test('English and Spanish housing catalogs have the same keys and placeholders, and Spanish renders without English', () => {
  const en = HOUSING_MESSAGES['en-US'], es = HOUSING_MESSAGES['es-US']
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  const holes = (text) => [...String(text).matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort().join()
  for (const key of Object.keys(en)) assert.equal(holes(es[key]), holes(en[key]), key)
  const store = demo(); store.setPreferences({ language: 'es-US', locale: 'es-US' })
  const out = page(store)
  assert.match(out, /data-dorms/)
  assert.doesNotMatch(out, />Available<|>Waitlist<|Dorm selection/)
})

test('the assistant answers where I am assigned from the reads and opens the screen for preferences, never filling a ranking', async () => {
  const store = createHost({ modules: [studentModule], clock })
  await store.ready
  store.ask('Where am I assigned?')
  const answer = store.getState().answer
  assert.match(JSON.stringify(answer), /not assigned|assigned/i)
  store.ask('set my dorm preferences')
  const next = store.getState().answer
  assert.equal(next.action?.route ?? next.actions?.[0]?.route, 'housing')
  assert.doesNotMatch(JSON.stringify(store.getState().acceptance?.housing ?? {}), /ranks":\["/, 'the assistant ranked nothing')
})
