import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPlatformApi, createPlatformStorage, withAuthContext, credentialHash } from '@highered/platform-server'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { workflowDesignerModule, workflowReviewerModule } from './index.js'

const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: key => ({ value: values[key] ?? '' }), ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }])) } })
const page = s => renderAppHtml(s.getState(), s.meta)
const draft = s => s.getState().detail?.data?.draft
const at = '2026-12-04T15:00:00.000Z'

test('real platform journey uses author bindings, explicit diff adoption, independent shared inbox and verified activation', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'workflow-ui-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const people = { staff: { id: 'staff', roles: ['institution-admin'] }, reviewer: { id: 'reviewer', roles: ['registrar'] } }
  const authenticator = { authenticate(headers) {
    const actor = people[headers['x-test-identity']]
    return actor ? withAuthContext({ ...actor, kind: 'person' }, { kind: 'token', key: credentialHash('test', actor.id), issuedAt: at, expiresAt: null, stepUpAt: at }) : null
  } }
  const build = () => createPlatformApi({ storage: createPlatformStorage({ root: dir }), authenticator, now: () => at })
  let api = build()
  const calls = []
  const host = async who => {
    const s = createHost({ modules: [workflowDesignerModule, workflowReviewerModule], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
      const request = new URL(url)
      calls.push([who, options.method, request.pathname])
      const response = await api.handle({ method: options.method, path: request.pathname, query: Object.fromEntries(request.searchParams), headers: { ...options.headers, 'x-test-identity': who }, body: options.body ? JSON.parse(options.body) : null })
      return { status: response.status, json: async () => response.body }
    } } })
    await s.ready
    assert.equal(s.getState().identity.status, 'loaded')
    return s
  }
  const staff = await host('staff'), b = staff.meta.bindings
  await b.submit['api-wf-create'](staff, form({ title: '<script>Workflow</script>' }))
  assert.ok(draft(staff), JSON.stringify(staff.getState()))
  assert.match(page(staff), /&lt;script&gt;Workflow&lt;\/script&gt;/)
  const id = draft(staff).id
  await b.click['api-wf-select'](staff, { dataset: { id, node: 'prepare' } })
  await b.submit['api-wf-node'](staff, form({ label: 'Check documents', kind: 'task', owner: 'Records office', description: 'Review documents', elementId: '' }, { id: 'prepare' }))
  assert.equal(draft(staff).workspace.graph.nodes[1].label, 'Check documents')
  const before = structuredClone(draft(staff).workspace)
  await b.submit['api-wf-propose'](staff, form({ request: 'Rename finish to Closed' }))
  assert.deepEqual(draft(staff).workspace, before)
  assert.match(page(staff), /Proposed differences/)
  await b.click['api-wf-apply'](staff, { dataset: { id: draft(staff).pendingChange.id } })
  assert.equal(draft(staff).workspace.graph.nodes.at(-1).label, 'Closed')
  await b.submit['api-wf-simulate'](staff, form({ scenario: 'approve' }))
  assert.equal(draft(staff).simulation.effectsExecuted, 0)
  await b.click['api-wf-submit'](staff)
  assert.equal(draft(staff).status, 'in_review')
  const reviewId = draft(staff).review.id
  api = build()
  const reviewer = await host('reviewer'), r = reviewer.meta.bindings
  assert.match(page(reviewer), /Workflow configuration review/)
  await r.click['api-workflow-detail'](reviewer, { dataset: { id: reviewId } })
  const review = reviewer.getState().detail.data.review
  assert.match(page(reviewer), /does not activate/)
  assert.match(page(reviewer), /Check documents/)
  assert.doesNotMatch(page(reviewer), /data-action="api-wf-activate"/)
  await r.submit['api-workflow-decision'](reviewer, form({ rationale: 'Read the paths and simulation.' }, { id: review.id, revision: String(review.revision), digest: review.digest }), { submitter: { value: 'approve' } })
  await b.click['api-wf-open'](staff, { dataset: { id } })
  assert.equal(draft(staff).status, 'approved')
  await b.click['api-wf-activate'](staff)
  assert.equal(draft(staff).status, 'active')
  assert.equal(draft(staff).activeVersions.length, 1)
  api = build()
  await b.click['api-wf-open'](staff, { dataset: { id } })
  assert.equal(draft(staff).status, 'active')
  const html = page(staff)
  assert.doesNotMatch(html, /undefined|\[object Object\]|NaN/)
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1])
  assert.equal(new Set(ids).size, ids.length, 'all labels and controls have unique ids')
  for (const [, tag] of html.matchAll(/<(\w+)[^>]*data-action="api-wf-/g)) assert.equal(tag, 'button')
  for (const [, attributes] of html.matchAll(/<(?:input|select|textarea)\b([^>]*)>/g)) {
    const control = /\bid="([^"]+)"/.exec(attributes)?.[1]
    if (control?.startsWith('wf-api')) assert.ok(html.includes(`<label for="${control}">`), control)
  }
  assert.ok(calls.some(([, method, path]) => method === 'PUT' && path.endsWith(id)))
})
