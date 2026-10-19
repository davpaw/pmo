import assert from 'node:assert/strict'
import test from 'node:test'
import { createRecruitingReadHandlers, createRecruitingService } from './index.js'
import {
  DEFAULT_TARGET_KINDS, POOLS, addTargetKind, applyKindChange, approvalFor, buildAudience, checkDraft, pipelineFor, removeTargetKind, validateTargetKind, validateTargetKinds,
} from './targets.js'

const service = createRecruitingService()
const kindOf = (id) => DEFAULT_TARGET_KINDS.find((kind) => kind.id === id)

test('the built-in kinds are valid and cover students, international, medical, staff and professors', () => {
  assert.deepEqual(validateTargetKinds(DEFAULT_TARGET_KINDS), [])
  assert.deepEqual(DEFAULT_TARGET_KINDS.map((kind) => kind.id), ['student', 'international', 'medical', 'staff', 'professor'])
  assert.ok(Object.isFrozen(DEFAULT_TARGET_KINDS[0]) && Object.isFrozen(DEFAULT_TARGET_KINDS[0].filter))
})

test('each kind reaches its own people, with no duplicates and only people who agreed to the channel', () => {
  const tables = service.tables
  const international = buildAudience(kindOf('international'), tables)
  assert.ok(international.size > 0)
  const byId = new Map(tables.prospects.map((row) => [row.id, row]))
  assert.ok(international.ids.every((id) => byId.get(id).territory === 'International' && !byId.get(id).duplicateOf && byId.get(id).consent.email))
  const student = buildAudience(kindOf('student'), tables, 'sms')
  assert.ok(student.ids.every((id) => byId.get(id).territory !== 'International' && byId.get(id).consent.sms))
  assert.equal(student.matched, student.size + student.excludedDuplicates + student.excludedNoConsent)
  const medical = buildAudience(kindOf('medical'), tables)
  assert.ok(medical.size > 0 && medical.ids.every((id) => /Health|Nutrition|Exercise|Biochem|Microbiology/.test(byId.get(id).intendedMajor)))
  const faculty = buildAudience(kindOf('professor'), tables)
  const staff = buildAudience(kindOf('staff'), tables)
  const candidates = new Map(tables.candidates.map((row) => [row.id, row]))
  assert.ok(faculty.size > 0 && faculty.ids.every((id) => candidates.get(id).track === 'faculty'))
  assert.ok(staff.size > 0 && staff.ids.every((id) => candidates.get(id).track === 'staff' && candidates.get(id).consent.email))
  assert.ok(!staff.ids.some((id) => faculty.ids.includes(id)))
})

test('a channel a kind does not allow is refused', () => {
  assert.equal(buildAudience(kindOf('international'), service.tables, 'sms').code, 'CHANNEL_NOT_ALLOWED')
  assert.equal(buildAudience(kindOf('professor'), service.tables, 'sms').ok, false)
})

test('the pipeline counts unique people by the stages of the kind\'s pool', () => {
  const funnel = pipelineFor(kindOf('professor'), service.tables)
  assert.deepEqual(funnel.stages.map((stage) => stage.id), POOLS.candidates.stages.map((stage) => stage.id))
  assert.equal(funnel.total, funnel.stages.reduce((sum, stage) => sum + stage.count, 0))
  assert.deepEqual(pipelineFor(kindOf('student'), service.tables).stages.map((stage) => stage.id), ['inquiry', 'engaged', 'applied'])
})

test('the approval limit is configurable, and zero means every campaign needs approval', () => {
  const student = kindOf('student')
  assert.equal(approvalFor(student, 199).required, false)
  assert.equal(approvalFor(student, 200).required, true)
  assert.equal(approvalFor(student, 200).approverRole, 'enrollment-manager')
  const raised = applyKindChange(DEFAULT_TARGET_KINDS, 'student', { autoSendBelow: 400 })
  assert.equal(raised.ok, true)
  assert.equal(approvalFor(raised.kinds.find((kind) => kind.id === 'student'), 399).required, false)
  const always = applyKindChange(DEFAULT_TARGET_KINDS, 'student', { autoSendBelow: 0 })
  assert.equal(approvalFor(always.kinds.find((kind) => kind.id === 'student'), 1).required, true)
  assert.equal(approvalFor(kindOf('medical'), 1).required, true)
  assert.equal(DEFAULT_TARGET_KINDS.find((kind) => kind.id === 'student').autoSendBelow, 200, 'the built-in list is never mutated')
})

test('floors cannot be configured away', () => {
  assert.equal(applyKindChange(DEFAULT_TARGET_KINDS, 'student', { autoSendBelow: 501 }).errors[0].code, 'AUTOSEND_INVALID')
  assert.equal(applyKindChange(DEFAULT_TARGET_KINDS, 'international', { autoSendBelow: 101 }).ok, false)
  assert.equal(applyKindChange(DEFAULT_TARGET_KINDS, 'staff', { autoSendBelow: 1 }).ok, false, 'workforce outreach always needs approval')
  assert.equal(applyKindChange(DEFAULT_TARGET_KINDS, 'professor', { channels: ['email', 'sms'] }).errors[0].code, 'CHANNELS_INVALID')
  assert.equal(applyKindChange(DEFAULT_TARGET_KINDS, 'student', { channels: [] }).ok, false)
  for (const field of ['pool', 'limits', 'forbidden', 'privacy', 'approverRole', 'id']) {
    assert.equal(applyKindChange(DEFAULT_TARGET_KINDS, 'student', { [field]: field === 'pool' ? 'candidates' : null }).errors[0].code, 'FIELD_LOCKED', field)
  }
  assert.equal(applyKindChange(DEFAULT_TARGET_KINDS, 'student', { filter: { track: 'staff' } }).errors[0].code, 'FILTER_UNKNOWN')
  assert.equal(applyKindChange(DEFAULT_TARGET_KINDS, 'nobody', {}).errors[0].code, 'NOT_FOUND')
})

test('an audience filter can be changed, and a custom kind starts strict', () => {
  const changed = applyKindChange(DEFAULT_TARGET_KINDS, 'student', { filter: { excludeTerritory: ['International'], territory: 'Ohio' } })
  assert.equal(changed.ok, true)
  const ohio = buildAudience(changed.kinds.find((kind) => kind.id === 'student'), service.tables)
  const byId = new Map(service.tables.prospects.map((row) => [row.id, row]))
  assert.ok(ohio.ids.every((id) => byId.get(id).territory === 'Ohio'))

  const added = addTargetKind(DEFAULT_TARGET_KINDS, { label: 'Graduate students', pool: 'prospects', filter: { majorAny: ['Public Policy'] } })
  assert.equal(added.ok, true)
  const graduate = added.kinds.at(-1)
  assert.equal(graduate.id, 'graduate-students')
  assert.equal(graduate.autoSendBelow, 0)
  assert.equal(graduate.preset, false)
  assert.equal(buildAudience(graduate, service.tables).approval.required, true)
  assert.equal(addTargetKind(added.kinds, { label: 'Graduate students', pool: 'prospects' }).errors[0].code, 'ID_DUPLICATE')
  assert.equal(addTargetKind(DEFAULT_TARGET_KINDS, { label: '', pool: 'prospects' }).ok, false)
  assert.equal(addTargetKind(DEFAULT_TARGET_KINDS, { label: 'X people', pool: 'nowhere' }).errors[0].code, 'POOL_UNKNOWN')
  assert.equal(addTargetKind(DEFAULT_TARGET_KINDS, { label: 'Adjunct', pool: 'candidates', channels: ['sms'] }).ok, false)
  assert.equal(addTargetKind(DEFAULT_TARGET_KINDS, { label: 'Adjunct', pool: 'candidates', autoSendBelow: 5 }).ok, false)

  assert.equal(removeTargetKind(added.kinds, 'graduate-students').ok, true)
  assert.equal(removeTargetKind(added.kinds, 'student').errors[0].code, 'PRESET')
  assert.ok(validateTargetKind({ ...graduate, approverRole: 'someone' }).some((item) => item.code === 'APPROVER_INVALID'))
})

test('drafts are checked against the pool floors and the kind\'s own rules', () => {
  assert.equal(checkDraft(kindOf('student'), { subject: 'Visit us', body: 'Join us on campus this fall.' }).ok, true)
  assert.equal(checkDraft(kindOf('student'), { subject: '', body: '' }).problems.length, 2)
  assert.equal(checkDraft(kindOf('student'), { subject: 'Apply', body: 'We guarantee admission to every applicant.' }).problems[0].id, 'guaranteed-outcome')
  assert.equal(checkDraft(kindOf('international'), { subject: 'Apply', body: 'Your visa is approved if you apply.' }).problems[0].id, 'visa-promise')
  assert.equal(checkDraft(kindOf('medical'), { subject: 'Nursing', body: 'Because of your condition, join us.' }).problems[0].id, 'health-detail')
  assert.equal(checkDraft(kindOf('professor'), { subject: 'Role', body: 'We want a young, energetic colleague.' }).problems[0].id, 'protected-trait')
  assert.equal(checkDraft(kindOf('staff'), { subject: 'Role', body: 'We guarantee a job after the interview.' }).problems[0].id, 'guaranteed-outcome')
  assert.equal(checkDraft(kindOf('staff'), { subject: 'Role', body: 'x'.repeat(2001) }).problems[0].id, 'body-too-long')
})

test('cohort reads accept a target kind and return counts only', () => {
  const handlers = createRecruitingReadHandlers(service)
  const run = handlers['highered.recruiting.cohort'].run
  const reply = run({ query: { targetKind: 'medical' } })
  assert.equal(reply.found, true)
  assert.equal(reply.approval.required, true)
  assert.ok(!('ids' in reply) && !('prospectIds' in reply))
  assert.equal(reply.pipeline.length, 3)
  assert.equal(run({ query: { targetKind: 'international' } }).approval.required, false, 'a small international campaign is under the limit')
  assert.equal(run({ query: { targetKind: 'professor' } }).pipeline.length, 5)
  assert.equal(run({ query: { targetKind: 'nobody' } }).found, false)
  assert.equal(run({ query: { targetKind: 'international', channel: 'sms' } }).found, false)
})
