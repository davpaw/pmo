import test from 'node:test'
import assert from 'node:assert/strict'
import { ARCHIVE_FILE, archiveFidelityProblems, isStub, stubProblems, toStub } from './archive-stub.js'
import { validatePlan } from './schema.js'

const SHA = 'a'.repeat(64)
const done = { id: '1.1.1', title: 'Done', summary: 's', status: 'complete', modules: ['gone'], evidence: ['missing/file.js'], completedAt: '2026-11-01', dependsOn: [] }
const open = { id: '1.1.2', title: 'Open', summary: 's', status: 'roadmap', modules: ['alpha'], dependsOn: ['1.1.1'], effort: { size: 'S' }, risk: { level: 'low', notes: 'n' }, value: { score: 3, why: 'w' }, acceptance: ['a'], onboarding: 'none' }
const planOf = (...steps) => ({ version: 1, workstreams: [{ id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E', summary: 's', steps }] }] })
const context = { moduleIds: ['alpha'], pathExists: () => false }

test('a stub keeps what the plan needs and nothing else', () => {
  const stub = toStub({ ...done, dependsOn: ['0.0.1'] }, 'archive/1.json', SHA)
  assert.deepEqual(Object.keys(stub), ['id', 'title', 'status', 'completedAt', 'dependsOn', 'archived'])
  assert.deepEqual(stub.archived, { file: 'archive/1.json', sha256: SHA })
  assert.equal(isStub(stub), true)
  assert.equal(isStub(done), false)
  assert.equal('dependsOn' in toStub(done, 'archive/1.json', SHA), false, 'an empty dependsOn is not carried')
  assert.deepEqual(stubProblems(stub), [])
})

test('a stub validates without its modules or evidence existing, which a complete step does not', () => {
  const stub = toStub(done, 'archive/1.json', SHA)
  assert.deepEqual(validatePlan(planOf(stub, open), context), [])
  const problems = validatePlan(planOf(done, open), context)
  assert.ok(problems.some((p) => /unknown module "gone"/.test(p)))
  assert.ok(problems.some((p) => /evidence path not found/.test(p)))
})

test('a step that never had a completion date archives with a stub that has none, and a bad date is still refused', () => {
  const { completedAt, ...undated } = done
  const stub = toStub(undated, 'archive/1.json', SHA)
  assert.equal('completedAt' in stub, false)
  assert.deepEqual(stubProblems(stub), [])
  assert.deepEqual(validatePlan(planOf(stub, open), context), [])
  assert.ok(stubProblems({ ...stub, completedAt: 'last spring' }).length > 0)
  assert.ok(stubProblems({ ...stub, completedAt: 20261101 }).length > 0)
})

test('a stub with a bad file, hash, status, date or extra field is refused', () => {
  const stub = toStub(done, 'archive/1.json', SHA)
  const bad = [
    { ...stub, archived: { file: '../plan.json', sha256: SHA } }, { ...stub, archived: { file: 'archive/../x.json', sha256: SHA } }, { ...stub, archived: { file: '/etc/passwd', sha256: SHA } },
    { ...stub, archived: { file: 'archive/1.json', sha256: 'XYZ' } }, { ...stub, archived: 'x' }, { ...stub, status: 'roadmap' }, { ...stub, completedAt: 'yesterday' }, { ...stub, summary: 'kept' },
    { ...stub, archived: { ...stub.archived, extra: 1 } },
  ]
  for (const item of bad) assert.ok(stubProblems(item).length > 0, JSON.stringify(item.archived) + item.status)
  assert.match(ARCHIVE_FILE.source, /archive/)
  assert.equal(ARCHIVE_FILE.test('archive/7.json'), true)
  assert.equal(ARCHIVE_FILE.test('data/7.json'), false)
})

test('the verifier hook is called once per stub and its problem is reported; open steps are still fully validated', () => {
  const stub = toStub(done, 'archive/1.json', SHA)
  const seen = []
  const problems = validatePlan(planOf(stub, open), { ...context, verifyArchive: (item) => { seen.push(item.id); return 'archive is edited' } })
  assert.deepEqual(seen, ['1.1.1'])
  assert.deepEqual(problems, ['step 1.1.1: archive is edited'])
  const brokenOpen = { ...open, acceptance: [] }
  assert.ok(validatePlan(planOf(stub, brokenOpen), context).some((p) => /acceptance/.test(p)))
  assert.ok(validatePlan(planOf(stub, { ...open, modules: ['nowhere'] }), context).some((p) => /unknown module/.test(p)))
})

test('archiving may not change a step: the archived record must equal the base step', () => {
  const stub = toStub(done, 'archive/1.json', SHA)
  const base = planOf(done, open)
  const head = planOf(stub, open)
  assert.deepEqual(archiveFidelityProblems(base, head, () => ({ ...done, evidenceCommit: 'abc' })), [], 'an archive may add evidenceCommit')
  assert.match(archiveFidelityProblems(base, head, () => ({ ...done, title: 'Rewritten' }))[0], /differs from the step on the base/)
  assert.match(archiveFidelityProblems(base, head, () => ({ ...done, evidence: [] }))[0], /differs/)
  assert.match(archiveFidelityProblems(base, head, () => null)[0], /could not be read/)
  assert.match(archiveFidelityProblems(planOf({ ...done, status: 'roadmap' }, open), head, () => done)[0], /only a complete step/)
  assert.deepEqual(archiveFidelityProblems(planOf(stub, open), head, () => null), [], 'already archived on the base')
})
