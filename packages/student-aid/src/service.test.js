import test from 'node:test'
import assert from 'node:assert/strict'
import { createStudentAidReadHandlers, createStudentAidService, validateLoanReduction } from './index.js'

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
