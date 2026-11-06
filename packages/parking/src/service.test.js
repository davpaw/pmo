import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_FINE_RULE, DEFAULT_PARKING_RULE, FINE_POSTING_EVENT, FINE_SCHEDULE, applyFineRuleChange, applyParkingRuleChange, createParkingPermitView, createParkingReadHandlers, fineBalance, gateDecision, lotAvailability, recordFinePayment } from './index.js'

const view = createParkingPermitView()
const [permit] = view.tables.parkingPermits

test('a student sees their permit with the lot it is for', () => {
  const rows = view.permitsFor(permit.studentId)
  assert.ok(rows.length > 0)
  assert.match(rows[0].lot, /\S/)
  assert.deepEqual(view.permitsFor('S0'), [])
})

test('a lower threshold calls at least as many lots crowded', () => {
  assert.ok(view.availability({ crowdedPct: 70 }).crowded >= view.availability({ crowdedPct: 100 }).crowded)
  const lots = [{ id: 'a', name: 'A', capacity: 100, permitType: 'x', occupancyPct: 90 }]
  assert.equal(lotAvailability(lots, { crowdedPct: 90 }).lots[0].crowded, true)
  assert.equal(lotAvailability(lots, { crowdedPct: 91 }).lots[0].crowded, false)
  assert.equal(lotAvailability(lots).lots[0].spacesLeft, 10)
})

test('the permit summary is counts only', () => {
  assert.doesNotMatch(JSON.stringify(view.permitSummary()), /S1\d{6}|PERMIT-/)
})

test('the crowded threshold stays between seventy and one hundred whole percent', () => {
  assert.equal(applyParkingRuleChange(DEFAULT_PARKING_RULE, { crowdedPct: 69 }).ok, false)
  assert.equal(applyParkingRuleChange(DEFAULT_PARKING_RULE, { crowdedPct: 101 }).ok, false)
  assert.equal(applyParkingRuleChange(DEFAULT_PARKING_RULE, { crowdedPct: 85.5 }).ok, false)
  assert.equal(applyParkingRuleChange(DEFAULT_PARKING_RULE, { crowdedPct: 80 }).rule.crowdedPct, 80)
})

test('read handlers answer for the subject and list lots to anyone', () => {
  const handlers = createParkingReadHandlers(view)
  assert.equal(handlers['highered.parking.permit']({ subject: permit.studentId }).found, true)
  assert.equal(handlers['highered.parking.permit']({ subject: 'S0' }).found, false)
  assert.ok(handlers['highered.parking.availability']({}).lots.length > 0)
})

const lots = [{ id: 'A', permitType: 'resident' }, { id: 'B', permitType: 'resident' }, { id: 'C', permitType: 'commuter' }]
const restrictions = [{ name: 'Homecoming', startsAt: '2026-10-23T12:00:00Z', endsAt: '2026-10-25T04:00:00Z', lotIds: ['B'] }]
const gate = (over) => gateDecision({ permit: { id: 'P1', lotId: 'A', status: 'active' }, lotId: 'A', at: '2026-10-20T12:00:00Z', ...over }, { lots, restrictions })

test('a permit opens its own lot and any lot of the same type, and the answer holds no person', () => {
  assert.deepEqual(gate(), { allowed: true, reason: 'ok' })
  assert.equal(gate({ lotId: 'B' }).allowed, true)
  assert.equal(gate({ lotId: 'C' }).reason, 'wrong-lot')
  assert.equal(gate({ lotId: 'Z' }).reason, 'unknown-lot')
  assert.equal(gate({ permit: null }).reason, 'no-permit')
  assert.equal(gate({ permit: { lotId: 'A', status: 'pending' } }).reason, 'not-active')
  assert.doesNotMatch(JSON.stringify(gate()), /P1|S1/)
})

test('a lot named by a restriction in force is closed, and opens again when it ends', () => {
  assert.deepEqual(gate({ lotId: 'B', at: '2026-10-24T00:00:00Z' }), { allowed: false, reason: 'restricted', restriction: 'Homecoming' })
  assert.equal(gate({ lotId: 'B', at: '2026-10-25T04:00:00Z' }).allowed, true)
  assert.equal(gate({ lotId: 'A', at: '2026-10-24T00:00:00Z' }).allowed, true)
})

test('the permit view checks a gate from its own permits, lots and restrictions', () => {
  const active = view.tables.parkingPermits.find((item) => item.status === 'active')
  assert.equal(view.gateCheck({ permitId: active.id, lotId: active.lotId, at: '2026-10-20T12:00:00Z' }).allowed, true)
  assert.equal(view.gateCheck({ permitId: 'PERMIT-0', lotId: active.lotId, at: '2026-10-20T12:00:00Z' }).reason, 'no-permit')
  assert.equal(view.gateCheck({ studentId: active.studentId, lotId: 'nowhere', at: '2026-10-20T12:00:00Z' }).reason, 'unknown-lot')
  const pending = view.tables.parkingPermits.find((item) => item.status === 'pending')
  assert.equal(view.gateCheck({ permitId: pending.id, lotId: pending.lotId, at: '2026-10-20T12:00:00Z' }).reason, 'not-active')
})

const citation = (over = {}) => ({ id: 'CIT-1', violation: 'wrong-lot', issuedAt: '2026-10-01T00:00:00Z', status: 'issued', payments: [], ...over })

test('a fine comes from the schedule and a late fee follows the grace period', () => {
  assert.deepEqual(fineBalance(citation(), '2026-10-15T00:00:00Z'), { fineCents: 4000, lateFeeCents: 0, paidCents: 0, balanceCents: 4000, late: false })
  assert.deepEqual(fineBalance(citation(), '2026-11-15T00:00:00Z'), { fineCents: 4000, lateFeeCents: 1000, paidCents: 0, balanceCents: 5000, late: true })
  assert.equal(fineBalance(citation({ status: 'waived' }), '2026-11-15T00:00:00Z').balanceCents, 0)
  assert.equal(fineBalance(citation({ violation: 'loud-music' }), '2026-10-15T00:00:00Z'), null)
  assert.ok(Object.values(FINE_SCHEDULE).every(Number.isInteger))
})

test('a payment reduces the balance, settles the citation and hands a posting to Finance', () => {
  const part = recordFinePayment(citation(), { amountCents: 1500, at: '2026-10-10T00:00:00Z', by: 'E1' })
  assert.equal(part.ok, true)
  assert.equal(part.balanceCents, 2500)
  assert.equal(part.citation.status, 'issued')
  assert.deepEqual(part.posting, { event: FINE_POSTING_EVENT, citationId: 'CIT-1', amountCents: 1500, at: '2026-10-10T00:00:00Z' })
  const rest = recordFinePayment(part.citation, { amountCents: 2500, at: '2026-10-11T00:00:00Z', by: 'E1' })
  assert.equal(rest.citation.status, 'paid')
  assert.equal(rest.citation.payments.length, 2)
  assert.equal(recordFinePayment(rest.citation, { amountCents: 1, at: '2026-10-12T00:00:00Z', by: 'E1' }).ok, false)
})

test('a payment is whole cents, not more than the balance, dated and taken by someone', () => {
  const pay = (over, row = citation()) => recordFinePayment(row, { amountCents: 1000, at: '2026-10-10T00:00:00Z', by: 'E1', ...over })
  assert.equal(pay({ amountCents: 0 }).ok, false)
  assert.equal(pay({ amountCents: 10.5 }).ok, false)
  assert.equal(pay({ amountCents: 4001 }).ok, false)
  assert.equal(pay({ by: '' }).ok, false)
  assert.equal(pay({ at: 'soon' }).ok, false)
  assert.equal(pay({}, citation({ status: 'waived' })).ok, false)
  assert.equal(pay({}, citation({ violation: 'loud-music' })).ok, false)
  assert.equal(pay({ amountCents: 5000, at: '2026-11-15T00:00:00Z' }).ok, true)
})

test('the late-fee rule stays inside its limits', () => {
  assert.equal(applyFineRuleChange(DEFAULT_FINE_RULE, { lateAfterDays: 3 }).ok, false)
  assert.equal(applyFineRuleChange(DEFAULT_FINE_RULE, { lateFeePct: 101 }).ok, false)
  assert.equal(applyFineRuleChange(DEFAULT_FINE_RULE, { lateFeePct: 0 }).rule.lateFeePct, 0)
})

const withTables = (extra, options) => createParkingPermitView({ meta: { id: view.dataset, asOf: view.asOf }, tables: { ...view.tables, ...extra } }, options)

test('the gate check answers a reason and never names a holder, and needs a lot', () => {
  const handlers = createParkingReadHandlers(view)
  assert.equal(handlers['highered.parking.gate-check']({ subject: permit.studentId, query: {} }).found, false)
  const answer = handlers['highered.parking.gate-check']({ subject: permit.studentId, query: { lot: 'NOPE' } })
  assert.equal(answer.found, true)
  assert.equal(answer.allowed, false)
  assert.equal(answer.reason, 'unknown-lot')
  const own = handlers['highered.parking.gate-check']({ subject: 'S0', query: { lot: permit.lotId, at: 'not a date' } })
  assert.equal(own.reason, 'no-permit')
  assert.equal(own.at, view.asOf, 'an unusable time falls back to the dataset date')
})

test('a student reads the balance on their own citations only, with the late fee from the rule in force', () => {
  const citations = [
    { id: 'CIT-A', studentId: 'S1', violation: 'wrong-lot', issuedAt: '2026-08-01T00:00:00Z', status: 'issued', payments: [{ amountCents: 1000, at: '2026-08-05T00:00:00Z', by: 'clerk' }] },
    { id: 'CIT-B', studentId: 'S2', violation: 'no-permit', issuedAt: '2026-08-01T00:00:00Z', status: 'issued', payments: [] },
    { id: 'CIT-C', studentId: 'S1', violation: 'unlisted', issuedAt: '2026-08-01T00:00:00Z', status: 'issued', payments: [] },
  ]
  assert.equal(createParkingReadHandlers(view)['highered.parking.fine-balance']({ subject: 'S1' }).found, false)
  const answer = createParkingReadHandlers(withTables({ parkingCitations: citations }))['highered.parking.fine-balance']({ subject: 'S1' })
  assert.equal(answer.found, true)
  assert.deepEqual(answer.citations.map((item) => item.id), ['CIT-A'], 'another student and an unlisted violation are left out')
  assert.equal(answer.citations[0].late, true)
  assert.equal(answer.owedCents, answer.citations[0].balanceCents)
  const lenient = createParkingReadHandlers(withTables({ parkingCitations: citations }, { fineRule: { lateAfterDays: 90, lateFeePct: 0 } }))['highered.parking.fine-balance']({ subject: 'S1' })
  assert.equal(lenient.citations[0].lateFeeCents, 0)
  assert.ok(lenient.owedCents < answer.owedCents)
  assert.equal(createParkingReadHandlers(withTables({ parkingCitations: citations }))['highered.parking.fine-balance']({ subject: 'S7' }).found, false)
})
