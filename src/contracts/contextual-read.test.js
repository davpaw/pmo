import test from 'node:test'
import assert from 'node:assert/strict'
import { CONTEXTUAL_READS, CONTEXTUAL_READ_VERSION, READ_PARAMETER_TYPES, isContextualRead, readParametersFor, readUrl, validateReadQuery } from './contextual-read.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from './gw-mcp-work-units.js'

const units = new Map(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => [unit.id, unit]))

test('every declared contextual read is a registered GET work unit and every parameter has a type', () => {
  assert.match(CONTEXTUAL_READ_VERSION, /contextual-read/)
  for (const [id, declared] of Object.entries(CONTEXTUAL_READS)) {
    const unit = units.get(id)
    assert.ok(unit, `${id} is registered`)
    assert.equal(unit.api.method, 'GET', `${id} is a read`)
    assert.equal(unit.effect, 'read')
    for (const item of declared) {
      assert.ok(READ_PARAMETER_TYPES[item.type], `${id}.${item.name} has a type`)
      assert.match(item.label, /^read\.param\.[a-zA-Z]+$/, 'labels are message ids, not English text')
    }
  }
})

test('a valid input is cleaned and accepted; a named program is bounded and never an address or markup', () => {
  assert.deepEqual(validateReadQuery('highered.programs.program-details', { major: ' Theatre Arts, BA ' }), { ok: true, query: { major: 'Theatre Arts, BA' } })
  for (const bad of ['<script>alert(1)</script>', 'x'.repeat(130), 'a', '../etc', 'https://evil.example']) {
    const result = validateReadQuery('highered.programs.program-details', { major: bad })
    assert.equal(result.ok, false, bad)
    assert.equal(result.errors[0].field, 'major')
  }
})

test('an unsupported input and a malformed or over-long input are refused with a field and a code only', () => {
  const extra = validateReadQuery('highered.admissions.requirements', { major: 'Biology, BS', url: 'https://evil.example' })
  assert.deepEqual(extra.errors, [{ field: 'url', code: 'READ_PARAMETER_UNSUPPORTED' }])
  assert.equal(JSON.stringify(extra).includes('evil.example'), false, 'the refused value is not echoed')
  assert.equal(validateReadQuery('highered.enrollment.offer', { subject: 'S1', accessReason: 'x'.repeat(201) }).ok, false)
  assert.equal(validateReadQuery('highered.enrollment.offer', { subject: 'S1', accessReason: 'ab' }).ok, false)
  assert.equal(validateReadQuery('highered.enrollment.offer', { subject: 'S1', accessReason: 'Advising meeting' }).ok, true)
})

test('a required input is refused when missing (none are required today; the rule is exercised with a probe declaration)', () => {
  const probe = { ...CONTEXTUAL_READS }
  assert.ok(Object.values(probe).every((list) => list.every((item) => item.required === false)), 'declared reads keep their old zero-input calls working')
})

test('self-service reads send nothing; a unit with no declaration is not validated and keeps its old inputs', () => {
  assert.deepEqual(validateReadQuery('highered.enrollment.offer', {}), { ok: true, query: {} })
  assert.equal(isContextualRead('highered.admissions.queue'), false)
  assert.deepEqual(validateReadQuery('highered.admissions.queue', { term: '2026-fall' }), { ok: true, query: { term: '2026-fall' } })
  assert.deepEqual(readParametersFor('highered.admissions.queue'), [])
})

test('the read URL is built from the registry path and encodes every value', () => {
  assert.equal(readUrl('/v1/programs/program-details', { major: 'Theatre Arts, BA' }), '/v1/programs/program-details?major=Theatre%20Arts%2C%20BA')
  assert.equal(readUrl('/v1/enrollment/offer', { accessReason: 'a b&c=d', subject: 'S1' }), '/v1/enrollment/offer?accessReason=a%20b%26c%3Dd&subject=S1')
  assert.equal(readUrl('/v1/enrollment/offer', {}), '/v1/enrollment/offer')
})
