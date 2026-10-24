import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'

/** The twelve entities the beta added (step 7.2.2) go through the same staged, validated, published flow as the original ten. */
const NEW_ENTITIES = ['role_assignments', 'compliance_obligations', 'holds', 'advising_relationships', 'transcript_requests', 'release_consents', 'id_credentials', 'payment_plans', 'refunds', 'aid_verifications', 'sap_reviews', 'compliance_attestations']
const stage = (h, entity, rows) => h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity, rows } })
const publish = (h, id, extra = {}) => h.call('steward-1', 'POST', `/v1/platform/imports/${id}/publish`, { body: { rationale: 'Counts match the file.', ...extra } })
const load = async (h, entity, rows) => {
  const staged = await stage(h, entity, rows)
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  const done = await publish(h, staged.body.import.id)
  assert.equal(done.status, 200, `${entity}: ${JSON.stringify(done.body)}`)
}
const loadBase = async (h) => {
  await load(h, 'terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
  await load(h, 'programs', [{ program_code: 'CS', title: 'Computer Science' }])
  await load(h, 'staff', [{ staff_id: 'E1', name: 'Rosa Registrar', email: 'rosa@college.edu', role: 'registrar' }, { staff_id: 'E2', name: 'Sam Advisor', email: 'sam@college.edu', role: 'advisor' }])
  await load(h, 'students', [{ student_id: 'S1', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }])
}
const discard = async (h, id) => assert.equal((await h.call('admin-1', 'POST', `/v1/platform/imports/${id}/discard`, { body: { rationale: 'Corrected file follows.' } })).status, 200)
// Stage a file and throw it away again, so its keys are not left waiting for the next one.
const reject = async (h, entity, rows) => {
  const staged = (await stage(h, entity, rows)).body.import
  await discard(h, staged.id)
  return staged
}
// A refused publish leaves the file staged; a corrected one replaces it only after it is discarded.
const refusedPublish = async (h, entity, rows) => {
  const staged = (await stage(h, entity, rows)).body.import
  const refused = await publish(h, staged.id)
  await discard(h, staged.id)
  return refused
}

test('all twelve new entities are listed with a template, a key, a wave within the existing four and their references', async () => {
  const h = createHarness()
  const listing = (await h.call('admin-1', 'GET', '/v1/platform/imports/entities')).body.entities
  assert.equal(listing.length, 22)
  for (const name of NEW_ENTITIES) {
    const entity = listing.find((item) => item.entity === name)
    assert.ok(entity, name)
    assert.ok(entity.wave >= 2 && entity.wave <= 4, name)
    assert.ok(entity.key.length > 0 && entity.columns.length >= 3, name)
  }
  assert.deepEqual(listing.find((item) => item.entity === 'holds').references.map((ref) => ref.entity), ['students'])
  assert.deepEqual(listing.find((item) => item.entity === 'advising_relationships').references.map((ref) => [ref.column, ref.entity, ref.targetColumn]), [['student_id', 'students', 'student_id'], ['advisor_id', 'staff', 'staff_id']])
})

test('a row can only refer to what is already published: holds before students, and a student nobody loaded, are both refused', async () => {
  const h = createHarness()
  const tooEarly = await refusedPublish(h, 'holds', [{ student_id: 'S1', hold_code: 'ADV', hold_type: 'advising', status: 'active' }])
  assert.equal(tooEarly.body.error.code, 'WAVE_ORDER')
  await loadBase(h)
  const refused = await refusedPublish(h, 'holds', [{ student_id: 'S1', hold_code: 'ADV', hold_type: 'advising', status: 'active' }, { student_id: 'GHOST', hold_code: 'X', hold_type: 'advising', status: 'active' }])
  assert.equal(refused.body.error.code, 'REFERENCES_UNRESOLVED')
  assert.deepEqual(refused.body.error.details.unresolved, { student_id: 1 })
})

test('an advisor must be a published member of staff, and an obligation owner may be left blank but not be a stranger', async () => {
  const h = createHarness()
  await loadBase(h)
  assert.equal((await refusedPublish(h, 'advising_relationships', [{ student_id: 'S1', advisor_id: 'NOBODY', kind: 'primary', status: 'active' }])).body.error.code, 'REFERENCES_UNRESOLVED')
  await load(h, 'advising_relationships', [{ student_id: 'S1', advisor_id: 'E2', kind: 'primary', status: 'active' }])
  await load(h, 'compliance_obligations', [{ obligation_id: 'OB-1', name: 'FERPA training', regulation: 'FERPA', due_date: '2026-12-01', status: 'pending' }])
  assert.equal((await refusedPublish(h, 'compliance_obligations', [{ obligation_id: 'OB-2', name: 'Safety training', owner_id: 'GHOST', due_date: '2026-12-01', status: 'pending' }])).body.error.code, 'REFERENCES_UNRESOLVED')
  await load(h, 'compliance_obligations', [{ obligation_id: 'OB-2', name: 'Safety training', owner_id: 'E1', due_date: '2026-12-01', status: 'pending' }])
  await load(h, 'compliance_attestations', [{ obligation_id: 'OB-2', staff_id: 'E2', status: 'complete', completed_date: '2026-10-01' }])
  assert.equal((await refusedPublish(h, 'compliance_attestations', [{ obligation_id: 'OB-9', staff_id: 'E2', status: 'complete' }])).body.error.code, 'REFERENCES_UNRESOLVED')
})

test('bad rows are rejected by column and code, never by value, and only the good rows are loaded', async () => {
  const h = createHarness()
  await loadBase(h)
  const cases = [
    ['refunds', { refund_id: 'R1', student_id: 'S1', amount: 10, status: 'lost-in-the-post', requested_date: '2026-09-01' }, 'status', 'bad_value'],
    ['refunds', { refund_id: 'R2', student_id: 'S1', amount: -5, status: 'sent', requested_date: '2026-09-01' }, 'amount', 'out_of_range'],
    ['refunds', { refund_id: 'R3', student_id: 'S1', amount: 5, status: 'sent', requested_date: '1st of Sept' }, 'requested_date', 'bad_date'],
    ['refunds', { refund_id: 'R4', student_id: 'S1', amount: 5, status: 'sent', method: 'cash-in-an-envelope', requested_date: '2026-09-01' }, 'method', 'bad_value'],
    ['holds', { student_id: 'S1', hold_code: 'H', hold_type: 'x', blocks_registration: 'maybe', status: 'active' }, 'blocks_registration', 'bad_value'],
    ['holds', { student_id: 'S1', hold_code: 'H', hold_type: 'x', status: 'frozen' }, 'status', 'bad_value'],
    ['role_assignments', { staff_id: 'E1', role: 'registrar', scope: 'University', status: 'sort-of' }, 'status', 'bad_value'],
    ['payment_plans', { student_id: 'S1', term_code: 'F26', installments: 0, status: 'active' }, 'installments', 'out_of_range'],
    ['advising_relationships', { student_id: 'S1', advisor_id: 'E2', kind: 'sometimes', status: 'active' }, 'kind', 'bad_value'],
    ['release_consents', { consent_id: 'C1', student_id: 'S1', recipient: 'Parent', scope: 'Grades', expires_date: '' }, 'expires_date', 'required'],
  ]
  for (const [entity, row, column, code] of cases) {
    const result = await reject(h, entity, [row])
    assert.equal(result.summary.accepted, 0, `${entity}.${column}`)
    assert.deepEqual(result.rejected[0].errors, [{ column, code }], `${entity}.${column}`)
    assert.equal(JSON.stringify(result).includes('lost-in-the-post'), false, 'the offending value is never echoed')
  }
  const mixed = await stage(h, 'refunds', [{ refund_id: 'R1', student_id: 'S1', amount: 10, status: 'sent', requested_date: '2026-09-01' }, { refund_id: 'R2', student_id: 'S1', amount: -5, status: 'sent', requested_date: '2026-09-01' }])
  assert.deepEqual([mixed.body.import.summary.accepted, mixed.body.import.summary.rejected], [1, 1])
  const refused = await publish(h, mixed.body.import.id)
  assert.equal(refused.body.error.code, 'REJECTS_NOT_ACKNOWLEDGED', 'rejected rows must be acknowledged before publishing')
  assert.equal((await publish(h, mixed.body.import.id, { acknowledgeRejected: true })).status, 200)
})

test('the same record twice in one load, or loaded again later, is one record: the second publish updates it', async () => {
  const h = createHarness()
  await loadBase(h)
  const twice = await reject(h, 'holds', [{ student_id: 'S1', hold_code: 'ADV', hold_type: 'advising', status: 'active' }, { student_id: 'S1', hold_code: 'ADV', hold_type: 'advising', status: 'released' }])
  assert.deepEqual(twice.rejected.map((item) => item.errors[0].code), ['duplicate_key'])
  await load(h, 'holds', [{ student_id: 'S1', hold_code: 'ADV', hold_type: 'advising', status: 'active' }])
  const later = await stage(h, 'holds', [{ student_id: 'S1', hold_code: 'ADV', hold_type: 'advising', status: 'released' }])
  const done = await publish(h, later.body.import.id)
  assert.equal(done.body.import.decision.updated, 1)
  assert.equal(done.body.import.decision.created, 0)
})

test('the reconciliation lists the new entities with their counts, so a steward can see what was loaded', async () => {
  const h = createHarness()
  await loadBase(h)
  await load(h, 'holds', [{ student_id: 'S1', hold_code: 'ADV', hold_type: 'advising', status: 'active' }])
  const rows = (await h.call('admin-1', 'GET', '/v1/platform/imports/reconciliation')).body.entities
  assert.equal(rows.length, 22)
  assert.equal(rows.find((item) => item.entity === 'holds').publishedRows, 1)
  assert.equal(rows.find((item) => item.entity === 'refunds').publishedRows, 0)
})
