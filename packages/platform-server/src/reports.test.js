import test from 'node:test'
import assert from 'node:assert/strict'
import { REPORTS_POLICIES } from '../../../src/contracts/reports-policies.js'
import { createReportsReadHandlers } from '../../reports/src/index.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const reports = () => createHarness({
  seedPolicies: [TEST_POLICIES[0], ...REPORTS_POLICIES],
  apiOptions: { factsProvider: () => ({ server: { report: { authorId: 'research-1' } } }), readHandlers: { ...createReportsReadHandlers() } },
})

const approve = (h, who, id) => h.call(who, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Reviewed.' } })
const refused = (response) => [403, 404].includes(response.status)
test('a metric and a dashboard are answered with counts only, and a student is turned away', async () => {
  const h = reports()
  const metric = await h.call('research-1', 'GET', '/v1/reports/metric', { query: { metric: 'enrollment.headcount', by: 'term' } })
  assert.equal(metric.status, 200)
  assert.equal(metric.body.data.found, true)
  assert.doesNotMatch(JSON.stringify(metric.body), /S1\d{6}|E0\d{4}/)
  assert.equal((await h.call('exec-1', 'GET', '/v1/reports/dashboard', { query: { name: 'housing' } })).status, 200)
  assert.ok(refused(await h.call('student-1', 'GET', '/v1/reports/metric', { query: { metric: 'enrollment.headcount' } })))
})

test('publishing a report goes to a data steward, and the author cannot approve it', async () => {
  const h = reports()
  const made = await h.call('research-1', 'POST', '/v1/reports/report-build', { body: { summary: 'Publish the weekly occupancy report.', reportId: 'RPT-0001', version: 1 } })
  assert.equal(made.status, 202)
  assert.ok(refused(await approve(h, 'research-1', made.body.proposal.id)))
  assert.ok(refused(await approve(h, 'exec-1', made.body.proposal.id)))
  assert.equal((await approve(h, 'steward-1', made.body.proposal.id)).body.proposal.status, 'approved')
})

test('an export needs a data steward too, and a subscription is the person’s own act', async () => {
  const h = reports()
  const exported = await h.call('exec-1', 'POST', '/v1/reports/report-export', { body: { summary: 'Export the occupancy report.', reportId: 'RPT-0001' } })
  assert.equal(exported.status, 202)
  assert.ok(refused(await approve(h, 'research-1', exported.body.proposal.id)))
  assert.equal((await approve(h, 'steward-1', exported.body.proposal.id)).body.proposal.status, 'approved')
  const subscribed = await h.call('exec-1', 'POST', '/v1/reports/report-subscription', { body: { summary: 'Email me this report weekly.', reportId: 'RPT-0001' } })
  assert.ok([200, 202].includes(subscribed.status))
})
