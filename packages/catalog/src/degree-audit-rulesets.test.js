import test from 'node:test'
import assert from 'node:assert/strict'
import { createAcademicPlan } from './program-requirements.js'
import { createAuditRuleTemplate } from './tiered-audit.js'
import {
  createDegreeAuditRuleset,
  createDegreeAuditRulesetRevision,
  createBrowserDegreeAuditArchiveStore,
  exportDegreeAuditRulesetArchive,
  lockDegreeAuditRuleset,
  recoverDegreeAuditRulesetArchive,
  runHistoricalDegreeAudit,
} from './degree-audit-rulesets.js'

const draft = () => createDegreeAuditRuleset({
  id: 'northstar-undergrad', title: 'Northstar undergraduate audit', institutionId: 'northstar', catalogReleaseId: 'fall-2026',
  catalogReleaseSnapshot: { id: 'fall-2026', title: 'Fall 2026 Catalog', effectiveFrom: '2026-08-01', publishedAt: '2026-07-01T00:00:00Z', status: 'published', courses: [{ id: 'BIO-101', creditType: 'science' }] },
  academicPlans: [createAcademicPlan({ id: 'bio', title: 'Biology', type: 'major', programId: 'BIO', catalogReleaseId: 'fall-2026', requirements: [{ id: 'bio', label: 'Biology', type: 'course', courseIds: ['BIO-101'] }] })],
  ruleTemplates: [createAuditRuleTemplate({ id: 'institution-gpa', title: 'Institution GPA', tier: 'institution', scope: { kind: 'institution' }, rules: [{ type: 'metric_minimum', metricId: 'gpa', value: 2 }] })],
  metadata: { approvedBy: 'curriculum-committee-2026', policyReference: 'UG-2026' },
})

test('rulesets lock as immutable snapshots, export, recover, and support historical audit', () => {
  const locked = lockDegreeAuditRuleset(draft(), { at: '2026-08-01T00:00:00Z' })
  assert.deepEqual(locked.errors, [])
  assert.equal(locked.ruleset.state, 'locked')
  assert.equal(Object.isFrozen(locked.ruleset), true)
  const exported = exportDegreeAuditRulesetArchive(locked.ruleset, { exportedAt: '2026-08-02T00:00:00Z' })
  const recovered = recoverDegreeAuditRulesetArchive(exported.archive)
  assert.deepEqual(recovered.errors, [])
  const historical = runHistoricalDegreeAudit({ archive: exported.archive, attempts: [{ courseId: 'BIO-101', credits: 3, grade: 'B', status: 'completed' }] })
  assert.equal(historical.rulesetMetadata.integrityHash, locked.ruleset.integrityHash)
  assert.equal(historical.catalogReleaseMetadata.id, 'fall-2026')
  assert.equal(historical.audit.satisfied, true)
})

test('ruleset changes occur through a later draft version and tampered exports are rejected', () => {
  const locked = lockDegreeAuditRuleset(draft()).ruleset
  const revision = createDegreeAuditRulesetRevision(locked, { changes: { title: 'Northstar undergraduate audit revised' } })
  assert.equal(revision.ruleset.version, 2)
  assert.equal(revision.ruleset.state, 'draft')
  const archive = exportDegreeAuditRulesetArchive(locked).archive
  archive.ruleset.metadata.policyReference = 'tampered'
  assert.deepEqual(recoverDegreeAuditRulesetArchive(archive).errors, ['archive integrity verification failed'])
  assert.deepEqual(createDegreeAuditRulesetRevision(draft()).errors, ['only a locked ruleset may be revised'])
})

test('archive storage recovers an exact version and refuses a conflicting replacement', () => {
  const values = new Map()
  const storage = { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value) }
  const locked = lockDegreeAuditRuleset(draft()).ruleset
  const archive = exportDegreeAuditRulesetArchive(locked).archive
  const store = createBrowserDegreeAuditArchiveStore(storage)
  assert.deepEqual(store.save(archive).errors, [])
  assert.equal(store.get('northstar-undergrad', 1).ruleset.integrityHash, locked.integrityHash)
  const conflicting = structuredClone(archive)
  conflicting.integrityHash = 'fnv1a-conflict'
  assert.deepEqual(store.save(conflicting).errors, ['archive integrity verification failed'])
  assert.equal(store.listMetadata()[0].catalogReleaseId, 'fall-2026')
})
