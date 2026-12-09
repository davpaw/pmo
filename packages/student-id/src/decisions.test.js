import test from 'node:test'
import assert from 'node:assert/strict'
import { createIdDecisionOwner } from './decisions.js'
import { eventsFromCredentials } from './service.js'

test('ID owner needs a published credential, actual evidence, ordered stages, accepted photo and real sync', () => {
  let tables = {}
  const owner = createIdDecisionOwner({ createStore: () => ({ execute: (call, decide) => {
    const answer = decide({ tables, ...call, at: '2026-11-06T12:00:00.000Z' })
    if (!answer.result?.ok) throw Object.assign(new Error('refused'), { code: 'REFUSED' })
    tables = { ...tables, ...answer.tables }; return answer
  } }) })
  const run = (to, evidenceRef = 'production:1') => owner.actionHandlers['highered.identity.card-advance']({ payload: { to, evidenceRef }, subject: 'S1', actor: { id: 'office' } })
  assert.throws(() => run('printing'), { code: 'CREDENTIAL_NOT_LOADED' })
  tables.credentials = [{ studentId: 'S1', status: 'replacement-pending', photoStatus: 'accepted' }]
  assert.throws(() => run('printing', '  '), { code: 'CARD_EVIDENCE_REQUIRED' })
  assert.throws(() => run('activated'), { code: 'REFUSED' })
  assert.equal(run('printing').kind, 'card-advance')
  assert.throws(() => run('printing'), { code: 'REFUSED' })
  run('ready-for-pickup')
  assert.throws(() => run('activated'), { code: 'REFUSED' })
  const intake = (photoStatus, accessSystems) => owner.actionHandlers['highered.identity.record-intake']({ payload: { photoStatus, accessSystems, evidenceRef: 'sync:1' }, subject: 'S1', actor: { id: 'office' } })
  assert.throws(() => intake('accepted', [{ system: 'housing', sync: 'ok' }, { system: 'housing', sync: 'ok' }]), { code: 'CARD_EVIDENCE_INVALID' })
  assert.equal(intake('rejected', [{ system: 'housing', sync: 'ok' }, { system: 'dining', sync: 'ok' }]).kind, undefined)
  assert.throws(() => run('activated'), { code: 'REFUSED' })
  intake('accepted', [{ system: 'housing', sync: 'ok' }, { system: 'dining', sync: 'pending' }])
  assert.throws(() => run('activated'), { code: 'REFUSED' })
  intake('accepted', [{ system: 'housing', sync: 'ok' }, { system: 'dining', sync: 'ok' }])
  run('activated')
  assert.equal(tables.credentials[0].status, 'active')
  assert.deepEqual(eventsFromCredentials(tables.credentials).map(({ kind }) => kind), ['printed', 'ready', 'activated'])
})
test('a student starts a first card once from an accepted offer; it begins at awaiting-photo and the student cannot activate it', () => {
  let tables = {}
  const owner = createIdDecisionOwner({ createStore: () => ({ execute: (call, decide) => {
    const answer = decide({ tables, ...call, at: '2026-11-06T12:00:00.000Z' })
    if (answer.errors) throw Object.assign(new Error('refused'), { code: 'REFUSED' })
    tables = { ...tables, ...answer.tables }; return answer.result
  } }) })
  const first = (payload, subject = 'S1') => owner.actionHandlers['highered.identity.first-card']({ payload, subject, actor: { id: subject } })
  const good = { photoRef: 'photos/S1/2026.jpg', acceptedOfferRef: 'offer-1' }
  assert.throws(() => first({ ...good, photoRef: 'https://example.test/me.jpg' }), { code: 'FIRST_CARD_INVALID' })
  assert.throws(() => first({ ...good, photoRef: 'data:image/png;base64,AAAA' }), { code: 'FIRST_CARD_INVALID' })
  assert.throws(() => first({ ...good, photoRef: '' }), { code: 'FIRST_CARD_INVALID' })
  assert.throws(() => first({ photoRef: good.photoRef }), { code: 'FIRST_CARD_INVALID' })
  assert.equal(tables.credentials, undefined)
  const done = first(good)
  assert.equal(done.stage, 'awaiting-photo')
  assert.equal(done.evidenceRef, 'student-id-request:S1:2026-11-06T12:00:00.000Z')
  assert.equal(tables.credentials[0].status, 'photo-pending')
  assert.throws(() => first(good), { code: 'FIRST_CARD_EXISTS' })
  first(good, 'S2')
  assert.equal(tables.credentials.length, 2)
  // the student's own unit never advances or activates a card; that stays with the ID office's decision unit
  assert.throws(() => owner.actionHandlers['highered.identity.card-advance']({ payload: { to: 'activated', evidenceRef: 'x:1' }, subject: 'S1', actor: { id: 'S1' } }), { code: 'REFUSED' })
})
