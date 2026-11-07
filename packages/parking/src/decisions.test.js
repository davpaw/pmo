import test from 'node:test'
import assert from 'node:assert/strict'
import { createParkingDecisionOwner } from './decisions.js'

test('parking owner requires a real citation/payment receipt and rejects bad amounts, wrong subjects and duplicate receipts', () => {
  let tables = {}
  const owner = createParkingDecisionOwner({ createStore: () => ({ execute: (call, decide) => {
    const answer = decide({ tables, ...call, at: '2026-11-06T12:00:00.000Z' })
    if (!answer.result?.ok) throw Object.assign(new Error('refused'), { code: 'REFUSED' })
    tables = { ...tables, ...answer.tables }; return answer
  } }) })
  const run = (key, payload, subject = 'S1') => owner.actionHandlers[`highered.parking.${key}`]({ payload, subject, actor: { id: 'office' } })
  assert.throws(() => run('fine-payment', { citationId: 'P1' }), { code: 'CITATION_NOT_LOADED' })
  assert.equal(run('record-intake', { id: 'P1', violation: 'no-permit', issuedAt: '2026-11-01', evidenceRef: 'citation:1' }).kind, undefined)
  assert.throws(() => run('fine-payment', { citationId: 'P1', receiptRef: 'receipt:1', amountCents: 1000 }, 'S2'), { code: 'CITATION_NOT_LOADED' })
  assert.throws(() => run('fine-payment', { citationId: 'P1', amountCents: 1000 }), { code: 'PAYMENT_RECEIPT_REQUIRED' })
  for (const amountCents of [0, -1, 1.5, 999999]) assert.throws(() => run('fine-payment', { citationId: 'P1', amountCents, receiptRef: 'receipt:1' }), { code: 'REFUSED' })
  assert.equal(run('fine-payment', { citationId: 'P1', amountCents: 1000, receiptRef: 'receipt:1' }).kind, 'fine-paid')
  assert.equal(tables.parkingCitations[0].payments[0].receiptRef, 'receipt:1')
  assert.throws(() => run('fine-payment', { citationId: 'P1', amountCents: 1000, receiptRef: 'receipt:1' }), { code: 'PAYMENT_ALREADY_RECORDED' })
})