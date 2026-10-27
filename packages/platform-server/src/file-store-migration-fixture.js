import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createAuditSigner } from './audit-signer.js'
import { createHarness } from './test-harness.js'

/** A stopped copy with real proposal approval history and the platform's audit, event and policy data. */
export const fileMigrationFixture = async (t, { signed = false } = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-file-import-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const signer = signed ? createAuditSigner('test-migration-signing-key-'.repeat(2)) : null
  const h = createHarness({ dir: path.join(root, 'pilot'), apiOptions: { auditSigner: signer } })
  const response = await h.call('student-1', 'POST', '/v1/academics/academic-plan', { body: { goal: 'Change program', rationale: 'Review my plan', payload: { program: 'Computer Science' } } })
  assert.equal(response.status, 202)
  const id = response.body.proposal.id
  assert.equal((await h.call('advisor-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: { role: 'advisor', rationale: 'Advising review completed' } })).status, 200)
  h.api.state.put('student-1', 'highered-global-theme-v1', { value: 'system' })
  const sourceRoot = path.join(root, 'copy')
  fs.cpSync(h.dir, sourceRoot, { recursive: true })
  return { root, sourceRoot, signer, proposal: h.api.proposals.get(id) }
}
