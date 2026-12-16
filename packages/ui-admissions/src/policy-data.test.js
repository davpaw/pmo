import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { seedApplications, reviewTrace, suggestDecision } from '@highered/ui-lifecycle'
import { createAdmissionsModule } from './index.js'

test('custom GPA changes the suggestion and trace at the boundary, while missing files and seats keep priority', () => {
  const app = seedApplications().find((item) => item.id === 'app-lena')
  assert.equal(suggestDecision(app, 1).decision, 'admit')
  assert.equal(suggestDecision(app, 1, { minGpa: 3.3 }).decision, 'deny')
  assert.equal(suggestDecision(app, 1, { minGpa: app.gpa }).decision, 'admit')
  assert.equal(reviewTrace(app, 1, { minGpa: 3.3 })[1].outcome, 'needs-review')
  assert.equal(suggestDecision(app, 0, { minGpa: 3 }).decision, 'waitlist')
  assert.equal(suggestDecision({ ...app, file: {} }, 0, { minGpa: 4 }).decision, 'request-info')
})

test('configured admissions host renders its own minimum and keeps the reason and human decision controls', () => {
  const store = createHost({ modules: [createAdmissionsModule({ criteria: { minGpa: 3.8 } })] })
  store.selectApplication('app-lena')
  const page = renderAppHtml(store.getState(), store.meta)
  assert.match(page, /Grade average<small>3\.2 \(minimum 3\.8\)<\/small>/)
  assert.match(page, /Review for not admitting/)
  assert.match(page, /name="reason"/)
  assert.equal(store.getState().applications.find((app) => app.id === 'app-lena').decision, null)
})

test('standalone Admissions bundles only its own validated rules from the setup JSON file', async (t) => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { default: config } = await import('../vite.config.js')
  const root = mkdtempSync(join(tmpdir(), 'admissions-policy-'))
  const previous = process.env.HIGHERED_INSTITUTION_POLICY_FILE
  t.after(() => { if (previous === undefined) delete process.env.HIGHERED_INSTITUTION_POLICY_FILE; else process.env.HIGHERED_INSTITUTION_POLICY_FILE = previous; rmSync(root, { recursive: true, force: true }) })
  process.env.HIGHERED_INSTITUTION_POLICY_FILE = join(root, 'rules.json')
  writeFileSync(process.env.HIGHERED_INSTITUTION_POLICY_FILE, JSON.stringify({ admissions: { minGpa: 3.7 }, sap: { minGpa: 2.8 }, conduct: { riskTerms: ['hazing'] } }))
  assert.deepEqual(config({ mode: 'test' }).define, { 'import.meta.env.HIGHERED_ADMISSIONS_CRITERIA': '{"minGpa":3.7}' })
  writeFileSync(process.env.HIGHERED_INSTITUTION_POLICY_FILE, '{"admissions":{"minGpa":5}}')
  assert.throws(() => config({ mode: 'test' }))
})
