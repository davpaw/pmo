import test from 'node:test'
import assert from 'node:assert/strict'
import { DISBURSEMENT_LEAD_DAYS, createStudentAidReadHandlers, createStudentAidService, validateLoanReduction } from './index.js'
import { defaultDataset } from '@highered/synthetic-data'

const service = createStudentAidService()
const withAward = (status) => service.tables.aidAwards.find((award) => award.status === status)

test('a summary separates what was received from what is pending', () => {
  const offered = withAward('offered')
  const summary = service.summary(offered.studentId)
  assert.ok(summary.pending.some((item) => item.kind === 'award-decision'))
  const received = summary.awards.filter((award) => ['accepted', 'disbursed'].includes(award.status)).reduce((total, award) => total + award.amountCents, 0)
  assert.equal(summary.receivedCents, received)
  assert.equal(service.summary('S-none'), null)
})

test('an accepted award is delayed while verification is open and ready once it is not', () => {
  const pending = service.tables.aidVerifications.find((item) => item.status === 'pending')
  const accepted = service.tables.aidAwards.find((award) => award.studentId === pending.studentId && award.status === 'accepted')
  if (accepted) {
    const row = service.disbursement(pending.studentId).awards.find((award) => award.id === accepted.id)
    assert.equal(row.state, 'delayed')
  }
  const clear = service.tables.aidAwards.find((award) => award.status === 'accepted' && !service.verificationsFor(award.studentId).length)
  assert.equal(service.disbursement(clear.studentId).awards.find((award) => award.id === clear.id).state, 'ready')
  assert.equal(service.disbursement(withAward('disbursed').studentId).awards.some((award) => award.state === 'disbursed'), true)
})

test('a loan can only be reduced to a smaller whole amount', () => {
  const loan = service.tables.aidAwards.find((award) => award.type === 'Loan')
  const grant = service.tables.aidAwards.find((award) => award.type === 'Grant')
  assert.deepEqual(validateLoanReduction(loan, loan.amountCents - 100), [])
  assert.equal(validateLoanReduction(loan, loan.amountCents).length, 1)
  assert.equal(validateLoanReduction(loan, Number.NaN).length, 1)
  assert.equal(validateLoanReduction(loan, 12.5).length, 1)
  assert.equal(validateLoanReduction(grant, 100).length, 1)
})

test('the backlog is counts only', () => {
  const backlog = service.backlog()
  assert.ok(backlog.verificationsPending > 0)
  assert.equal(JSON.stringify(backlog).includes('S1000'), false)
})

test('platform handlers cover the two read units and report a missing person', () => {
  const handlers = createStudentAidReadHandlers(service)
  assert.deepEqual(Object.keys(handlers).sort(), ['highered.student-aid.aid-summary', 'highered.student-aid.disbursement'])
  const id = service.tables.students[0].id
  for (const handler of Object.values(handlers)) {
    assert.equal(handler({ subject: id }).found, true)
    assert.equal(handler({ subject: 'S-none' }).found, false)
  }
})

/* ------------------------------------------------ disbursement dates and multi-year planning */

const fixture = (awards, { verifications = [], ledger = [] } = {}) => {
  const base = defaultDataset()
  return createStudentAidService({ ...base, meta: { ...base.meta, asOf: '2026-10-19T00:00:00Z' }, tables: { ...base.tables, students: [{ id: 'A' }, { id: 'B' }], aidAwards: awards, aidVerifications: verifications, accountLedger: ledger } })
}
const award = (id, type, status, amountCents, extra = {}) => ({ id, studentId: 'A', aidYear: '2026-27', type, name: `${type} ${id}`, amountCents, status, ...extra })

test('a paid award shows the day the aid posted; a ready one is scheduled before the next term starts', () => {
  const aid = fixture([award('1', 'Grant', 'disbursed', 100000), award('2', 'Loan', 'accepted', 200000)], {
    ledger: [{ id: 'L1', studentId: 'A', kind: 'aid', postedAt: '2026-08-25T00:00:00.000Z', amountCents: 50000 }],
  })
  const [paid, ready] = aid.disbursement('A').awards
  assert.deepEqual([paid.state, paid.expectedOn, paid.dateBasis, paid.late], ['disbursed', '2026-08-25', 'posted', false])
  assert.deepEqual([ready.state, ready.expectedOn, ready.dateBasis, ready.late], ['ready', '2027-01-01', 'scheduled', false])
  assert.equal(DISBURSEMENT_LEAD_DAYS, 10)
  assert.equal(fixture([award('2', 'Loan', 'accepted', 1)]).disbursement('A').awards[0].expectedOn, '2027-01-01')
})

test('a lead time can be changed, and a year with no term left shows the last scheduled date as late', () => {
  const early = fixture([award('1', 'Loan', 'accepted', 100)])
  assert.equal(early.disbursement('A').awards[0].expectedOn, '2027-01-01')
  const base = defaultDataset()
  const tight = createStudentAidService({ ...base, meta: { ...base.meta, asOf: '2027-03-01T00:00:00Z' }, tables: { ...base.tables, students: [{ id: 'A' }], aidAwards: [award('1', 'Loan', 'accepted', 100)], aidVerifications: [], accountLedger: [] } }, { leadDays: 5 })
  const [row] = tight.disbursement('A').awards
  assert.deepEqual([row.expectedOn, row.late, row.dateBasis], ['2027-01-06', true, 'scheduled'])
})

test('an award waiting on the student or on documents has no date, and says what it waits for', () => {
  const aid = fixture([award('1', 'Loan', 'offered', 100), award('2', 'Grant', 'accepted', 100), award('3', 'Grant', 'declined', 100), award('4', 'Loan', 'unknown', 100)], {
    verifications: [{ studentId: 'A', aidYear: '2026-27', documents: ['Tax transcript'], status: 'pending', requestedAt: '2026-10-01T00:00:00Z' }],
  })
  const rows = aid.disbursement('A').awards
  assert.deepEqual(rows.map((item) => [item.state, item.expectedOn, item.dateBasis]), [
    ['not-accepted', null, 'after-decision'], ['delayed', null, 'after-documents'], ['declined', null, 'none'], ['unknown', null, 'none'],
  ])
})

test('a date the college published wins, and a paid award with no ledger entry says it is not recorded', () => {
  const aid = fixture([award('1', 'Grant', 'accepted', 100, { disbursesOn: '2026-11-02' }), award('2', 'Grant', 'accepted', 100, { disbursesOn: '2026-10-01' }), award('3', 'Grant', 'disbursed', 100)])
  const rows = aid.disbursement('A').awards
  assert.deepEqual(rows.map((item) => [item.expectedOn, item.dateBasis, item.late]), [['2026-11-02', 'published', false], ['2026-10-01', 'published', true], [null, 'not-recorded', false]])
})

test('multi-year planning groups aid by year, totals the loans and models only renewable awards one year ahead', () => {
  const aid = fixture([
    award('1', 'Loan', 'disbursed', 350000, { aidYear: '2025-26' }), award('2', 'Scholarship', 'disbursed', 500000, { aidYear: '2025-26' }),
    award('3', 'Loan', 'accepted', 450000), award('4', 'Scholarship', 'accepted', 500000), award('5', 'Grant', 'declined', 200000), award('6', 'Work-Study', 'offered', 250000),
  ])
  const plan = aid.multiYear('A')
  assert.deepEqual(plan.years.map((year) => [year.aidYear, year.totalCents]), [['2025-26', 850000], ['2026-27', 1200000]])
  assert.equal(plan.years[1].byKind.Grant, undefined)
  assert.equal(plan.loanToDateCents, 800000)
  assert.equal(plan.outlook.length, 1)
  assert.deepEqual([plan.outlook[0].aidYear, plan.outlook[0].basis, plan.outlook[0].ifRenewedCents], ['2027-28', 'modeled', 500000])
  assert.match(plan.outlook[0].condition, /renewal terms/)
  assert.equal(fixture([award('1', 'Loan', 'accepted', 100)]).multiYear('A').outlook.length, 0)
  assert.equal(aid.multiYear('S-none'), null)
  assert.deepEqual(fixture([]).multiYear('B').years, [])
})
