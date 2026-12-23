import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import { DEFAULT_DINING_RULE, paceCells, applyDiningRuleChange, createDiningReadHandlers, createDiningService, maskSmallDining } from './index.js'

const service = createDiningService()
const [account] = service.tables.diningAccounts

test('a student sees their balance and where they stand against the term', () => {
  const balance = service.balanceFor(account.studentId)
  assert.ok(['on-pace', 'running-low', 'underused', 'not-applicable'].includes(balance.pace))
  assert.equal(typeof balance.termProgressPct, 'number')
  assert.equal(service.balanceFor('S0'), null)
})

test('a tighter tolerance flags at least as many accounts', () => {
  assert.ok(service.runningLowCount({ paceTolerancePct: 5 }) >= service.runningLowCount({ paceTolerancePct: 40 }))
})

test('the pace summary is counts with small groups as a floor and no student id', () => {
  const pace = service.pace()
  assert.doesNotMatch(JSON.stringify(pace), /S1\d{6}/)
  assert.equal(maskSmallDining(2), 'fewer than 5')
  assert.equal(maskSmallDining(0), 0)
})

test('the tolerance stays between five and forty whole percent', () => {
  assert.equal(applyDiningRuleChange(DEFAULT_DINING_RULE, { paceTolerancePct: 4 }).ok, false)
  assert.equal(applyDiningRuleChange(DEFAULT_DINING_RULE, { paceTolerancePct: 41 }).ok, false)
  assert.equal(applyDiningRuleChange(DEFAULT_DINING_RULE, { paceTolerancePct: 7.5 }).ok, false)
  assert.equal(applyDiningRuleChange(DEFAULT_DINING_RULE, { paceTolerancePct: 20 }).rule.paceTolerancePct, 20)
})

test('the read handler answers for the subject only', () => {
  const handlers = createDiningReadHandlers(service)
  assert.equal(handlers['highered.dining.meal-plan-balance']({ subject: account.studentId }).found, true)
  assert.equal(handlers['highered.dining.meal-plan-balance']({ subject: 'S0' }).found, false)
})

const MENU = 'highered.dining.menu'
const dataset = defaultDataset()
const day = dataset.meta.asOf.slice(0, 10)
const SOURCE = { provider: 'Campus Dining', source_record_id: 'm-1', received_at: `${day}T06:00:00.000Z`, source_url: 'https://dining.example.edu/feed/m-1' }
const menu = (overrides = {}) => ({
  menu_id: 'M1', location_id: 'L1', service_date: day, meal_period: 'lunch', service_start: `${day}T11:00:00.000Z`, service_end: `${day}T14:00:00.000Z`,
  items: [{ item_id: 'I1', name: 'Veggie wrap', status: 'available', price: 7.5, currency: 'USD', dietary_tags: ['vegetarian'], allergens: ['wheat'], ingredients_url: 'https://dining.example.edu/i1' }],
  last_updated_at: `${day}T07:00:00.000Z`, source: SOURCE, ...overrides,
})
const menuHandler = (diningMenus, diningLocations) => createDiningReadHandlers(createDiningService({ ...dataset, tables: { ...dataset.tables, diningMenus, ...(diningLocations ? { diningLocations } : {}) } }))[MENU]

test('with no menu data the handler says so and invents nothing', () => {
  const answer = createDiningReadHandlers(service)[MENU]({ query: {} })
  assert.equal(answer.found, false)
  assert.match(answer.message, /not recorded/)
  assert.deepEqual(Object.keys(answer).sort(), ['found', 'message'])
})

test('today\\u2019s menus come back by start time with item status, price and labels, and say the labels are informational', () => {
  const run = menuHandler([
    menu({ menu_id: 'M2', meal_period: 'dinner', service_start: `${day}T17:00:00.000Z`, service_end: `${day}T20:00:00.000Z` }),
    menu(),
    menu({ menu_id: 'M3', service_date: '2000-01-01' }),
  ], [{ location_id: 'L1', name: 'Market Hall' }])
  const answer = run({ query: {} })
  assert.equal(answer.found, true)
  assert.deepEqual(answer.menus.map((item) => item.menuId), ['M1', 'M2'])
  assert.equal(answer.menus[0].location, 'Market Hall')
  assert.deepEqual(answer.menus[0].items[0], { id: 'I1', name: 'Veggie wrap', description: null, status: 'available', price: 7.5, currency: 'USD', dietaryTags: ['vegetarian'], allergens: ['wheat'], allergensKnown: true })
  assert.match(answer.notice, /for information only/)
  assert.equal(JSON.stringify(answer).includes('source_url'), false)
  assert.equal(JSON.stringify(answer).includes('ingredients'), false, 'no link out and no source record')
})

test('a day, a meal or a place narrows the answer; a malformed one is ignored; nothing published says so', () => {
  const run = menuHandler([menu(), menu({ menu_id: 'M2', meal_period: 'dinner', location_id: 'L2' }), menu({ menu_id: 'M4', service_date: '2026-12-25' })])
  assert.deepEqual(run({ query: { meal: 'dinner' } }).menus.map((item) => item.menuId), ['M2'])
  assert.deepEqual(run({ query: { location: 'L1' } }).menus.map((item) => item.menuId), ['M1'])
  assert.deepEqual(run({ query: { date: '2026-12-25' } }).menus.map((item) => item.menuId), ['M4'])
  assert.deepEqual(run({ query: { meal: 'elevenses', date: 'tomorrow; DROP' } }).menus.map((item) => item.menuId), ['M1', 'M2'])
  const none = run({ query: { date: '2001-01-01' } })
  assert.equal(none.found, false)
  assert.match(none.message, /No menu is published/)
})

test('a record the import contract rejects is left out, not shown half-formed', () => {
  const run = menuHandler([menu({ menu_id: '' }), { ...menu({ menu_id: 'M5' }), extra: 'unsupported' }, menu({ menu_id: 'M6', items: [] }), menu({ menu_id: 'M7', meal_period: 'snack' }), menu()])
  assert.deepEqual(run({ query: {} }).menus.map((item) => item.menuId), ['M1'])
})

test('reading menus changes nothing', () => {
  const rows = [menu()]
  const before = JSON.stringify(rows)
  const answer = menuHandler(rows)({ query: {} })
  answer.menus[0].items[0].allergens.push('forged')
  answer.menus.length = 0
  assert.equal(JSON.stringify(rows), before)
})

const itemOf = (id, over) => ({ item_id: id, name: id, status: 'available', ...over })
const mixed = () => menu({ items: [
  itemOf('Pasta', { allergens: ['wheat', 'egg'], dietary_tags: ['vegetarian'] }),
  itemOf('Rice bowl', { allergens: [], dietary_tags: ['vegetarian', 'vegan'] }),
  itemOf('Special', { dietary_tags: ['vegetarian'] }),
] })

test('an item with no allergen list is marked unknown, not free of allergens', () => {
  const answer = menuHandler([mixed()])({ query: {} })
  assert.deepEqual(answer.menus[0].items.map((item) => item.allergensKnown), [true, true, false])
})

test('a menu is narrowed by the allergens to avoid; a provider that said nothing is kept and marked unknown', () => {
  const answer = menuHandler([mixed()])({ query: { avoid: ['Wheat'] } })
  assert.deepEqual(answer.menus[0].items.map((item) => [item.id, item.allergenFit]), [['Rice bowl', 'avoids'], ['Special', 'unknown']])
  assert.match(answer.notice, /ask the dining location/)
})

test('a dietary need keeps only items that carry every tag, and no filter changes nothing', () => {
  const run = menuHandler([mixed()])
  assert.deepEqual(run({ query: { diet: ['vegan'] } }).menus[0].items.map((item) => item.id), ['Rice bowl'])
  assert.deepEqual(run({ query: { diet: ['vegan', 'vegetarian'], avoid: ['egg'] } }).menus[0].items.map((item) => item.id), ['Rice bowl'])
  assert.equal(run({ query: {} }).menus[0].items.length, 3)
  assert.equal(run({ query: { avoid: 'wheat' } }).menus[0].items.length, 3)
  assert.equal(run({ query: { avoid: [] } }).menus[0].items[0].allergenFit, undefined)
})

// Step 8.14.30: pace by plan type and over the term, counts only, every small cell masked.
const withSnapshots = (rows) => createDiningService(defaultDataset(), { snapshots: rows })
const snap = (date, termProgress, plan, remaining, count) => Array.from({ length: count }, (_, i) => ({ date, termProgress, studentId: `S${i}`, planId: plan, swipesRemaining: remaining }))

test('pace by plan type lists every plan, counts only, with no student id', () => {
  const rows = service.paceByPlan()
  assert.deepEqual(rows.map((row) => row.planId), service.planCatalog().map((plan) => plan.id))
  assert.doesNotMatch(JSON.stringify(rows), /S1\d{6}/)
  const total = rows.reduce((sum, row) => sum + (row.accounts.count ?? 0), 0)
  assert.ok(total <= service.pace().accounts)
})

test('a group under five is masked in every cell, and one hidden number hides a second so it cannot be worked out', () => {
  assert.deepEqual(paceCells({ accounts: 3, runningLow: 1, underused: 0, onPace: 2 }), { accounts: { below: 5 }, runningLow: { below: 5 }, underused: { below: 5 }, onPace: { below: 5 } })
  const row = paceCells({ accounts: 100, runningLow: 3, underused: 20, onPace: 77 })
  assert.deepEqual(row.runningLow, { below: 5 })
  assert.deepEqual(row.underused, { withheld: true })
  assert.deepEqual(row.onPace, { count: 77 })
  const two = paceCells({ accounts: 100, runningLow: 3, underused: 2, onPace: 95 })
  assert.deepEqual([two.runningLow, two.underused, two.onPace], [{ below: 5 }, { below: 5 }, { count: 95 }])
  assert.deepEqual(paceCells({ accounts: 0, runningLow: 0, underused: 0, onPace: 0 }).accounts, { count: 0 })
  for (const planRow of service.paceByPlan()) for (const key of ['accounts', 'runningLow', 'underused', 'onPace']) assert.ok(!(planRow[key].count > 0 && planRow[key].count < 5))
})

test('with no recorded history the trend is unavailable, not zero', () => {
  assert.deepEqual(service.paceTrend(), { available: false, reason: 'no-history', points: [] })
  assert.equal(withSnapshots(snap('2026-09-10', 0.2, 'block-120', 100, 6)).paceTrend().reason, 'too-few')
})

test('recorded snapshots give dated counts, oldest first, masked, following the tolerance and naming no one', () => {
  const rows = [...snap('2026-10-10', 0.5, 'block-120', 30, 8), ...snap('2026-10-10', 0.5, 'block-120', 60, 12), ...snap('2026-09-10', 0.25, 'block-120', 90, 20), ...snap('2026-09-10', 0.25, 'block-120', 0, 2), { date: 'bad', termProgress: 0.5, studentId: 'S9', planId: 'block-120', swipesRemaining: 1 }]
  const trend = withSnapshots(rows).paceTrend()
  assert.equal(trend.available, true)
  assert.deepEqual(trend.points.map((point) => point.date), ['2026-09-10', '2026-10-10'])
  assert.deepEqual(trend.points[0].accounts, { count: 22 })
  assert.deepEqual(trend.points[0].runningLow, { below: 5 })
  assert.deepEqual(trend.points[1].runningLow, { count: 8 })
  assert.doesNotMatch(JSON.stringify(trend), /"S\d+"/)
  assert.ok(withSnapshots(rows).paceTrend({ paceTolerancePct: 40 }).points[1].runningLow.count !== 8)
})
