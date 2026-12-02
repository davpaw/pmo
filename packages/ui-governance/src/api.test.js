import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { createGovernanceApi, governanceResources } from './api.js'
const response = (body, status = 200) => ({ status, json: async () => body })
const policy = { id: 'threshold', title: 'Threshold', version: 3, conditions: [{ source: { path: 'request.amount' }, operator: 'gte', value: 100 }], authority: 'institution', objective: 'Review large requests' }
const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: key => ({ value: values[key] ?? '' }) } })
const rig = (domain, handler) => createHost({ modules: [{ id: 'governance', role: { id: 'studio', label: 'Studio', landing: 'home' }, routes: [{ id: 'home', label: 'Studio' }], platform: { roles: ['allowed'], domain, routes: { home: Object.values(governanceResources) } } }], platform: { url: 'https://college.example', fetchImpl: async (url, options) => url.endsWith('session') ? response({ actor: { id: 'person', roles: ['allowed'] } }) : handler(new URL(url).pathname, options) } })
test('policy drafts carry server version and guard fields; uncertain repeats never submit twice', async () => {
  const domain = createGovernanceApi({ author: true }); const writes = []
  const store = rig(domain, (path, options) => {
    if (options.method === 'POST') { writes.push(JSON.parse(options.body)); throw Error('lost response') }
    return response(path.endsWith('/policies') ? { active: [policy] } : { drafts: [] })
  })
  await store.ready
  const input = form({ effectiveFrom: '2030-01-01', changeNote: 'Raise review threshold', 'condition-0': '125.5' }, { id: policy.id, version: '3' })
  await domain.bindings.submit['api-policy-draft'](store, input)
  await domain.bindings.submit['api-policy-draft'](store, input)
  assert.equal(writes.length, 1)
  assert.equal(writes[0].policy.version, 3)
  assert.equal(writes[0].policy.conditions[0].value, 125.5)
  assert.equal(writes[0].policy.objective, policy.objective)
  input.dataset.version = '2'
  assert.equal(domain.bindings.submit['api-policy-draft'](store, input).code, 'STALE_POLICY')
  assert.match(renderAppHtml(store.getState(), store.meta), /Nothing is confirmed/)
})
test('capability isolation and server refusal preserve draft state', async () => {
  const domain = createGovernanceApi({ reviewer: true })
  assert.equal(domain.allows('/v1/platform/policies/drafts/draft-1/publish', 'POST'), false)
  let writes = 0
  const store = rig(domain, (path, options) => {
    if (options.method === 'POST') { writes++; return response({ error: { code: 'SEPARATION_OF_DUTIES' } }, 403) }
    return response({ drafts: [{ id: 'draft-1', status: 'in-review', author: { id: 'person' } }] })
  })
  await store.ready
  const result = await domain.submit(store, '/v1/platform/policies/drafts/draft-1/review', { decision: 'approve', rationale: 'Reviewed' })
  assert.equal(result.status, 403)
  assert.equal(writes, 1)
  assert.equal(store.getState().resources['policy-drafts'].data.drafts[0].status, 'in-review')
  assert.match(renderAppHtml(store.getState(), store.meta), /SEPARATION_OF_DUTIES/)
})
test('dictionary repeats across rebuilt forms keep one id and drafts never claim application', async () => {
  const domain = createGovernanceApi({ dictionary: true }); const writes = []
  const store = rig(domain, (path, options) => {
    if (options.method === 'POST') { writes.push(JSON.parse(options.body)); return response({ draft: { id: 'd1', applied: false } }, 201) }
    return response({ data: { version: 1, entities: [{ id: '<script>', title: '<script>' }] } })
  })
  await store.ready
  const values = { id: 'x_test_extra', target: 'person', name: 'x_test_note', description: 'Note definition', type: 'string', classification: 'sensitive', personalData: 'true', authority: 'College', retention: 'P7Y' }
  for (let n = 0; n < 2; n++) await domain.bindings.submit['api-dictionary-draft'](store, form(values, { version: '1' }))
  assert.equal(writes.length, 1)
  assert.equal(writes[0].expectedVersion, 1)
  assert.equal(writes[0].definition.attributes[0].personalData, true)
  assert.equal(writes[0].definition.attributes[0].cardinality, 'optional')
  const markup = renderAppHtml(store.getState(), store.meta)
  assert.doesNotMatch(markup, /<script>/)
  assert.match(markup, /does not apply a schema/)
  assert.equal(domain.bindings.submit['api-dictionary-draft'](store, form(values, { version: '0' })).code, 'STALE_DICTIONARY')
})

test('guided institution, descendant and extension definitions satisfy the shared dictionary contract', async () => {
  const { validateDictionary } = await import('../../../src/contracts/data-dictionary.js')
  const domain = createGovernanceApi({ dictionary: true }); const writes = []
  const store = rig(domain, (path, options) => {
    if (options.method === 'POST') { writes.push(JSON.parse(options.body)); return response({ draft: { applied: false } }, 201) }
    return response({ data: { version: 1, entities: [] } })
  })
  await store.ready
  const attr = { name: 'person_id', type: 'string', cardinality: 'one', description: 'Identity key', classification: 'identity', personalData: true, authority: 'College', retention: 'P7Y' }
  const parent = { id: 'person', kind: 'delivered', module: 'people', workspace: 'people', title: 'Person', description: 'Person definition', status: 'approved', version: 1, owner: 'registrar', source: 'college', supply: 'import', holdsPersonalData: true, changesOverTime: true, businessKeys: ['person_id'], attributes: [attr] }
  for (const kind of ['entity', 'descendant', 'extension']) {
    const values = { kind, id: `x_test_${kind}`, target: 'person', name: 'x_test_note', description: 'Note definition', type: 'string', classification: 'sensitive', personalData: 'true', authority: 'College', retention: 'P7Y', title: 'College definition', descriptionText: 'A college definition', module: 'people', workspace: 'people', owner: 'registrar', source: 'college', supply: 'authored', protection: 'mask', unmaskedFor: 'registrar, registrar' }
    await domain.bindings.submit['api-dictionary-draft'](store, form(values, { version: '1' }))
    const body = writes.at(-1)
    assert.deepEqual((body.definition.attributes[0]).protection, { kind: 'mask', mask: { rule: 'full', unmaskedFor: ['registrar'] } })
    const document = { version: 1, namespace: 'x_test_', types: [], extensions: kind === 'extension' ? [body.definition] : [], entities: [parent, ...(kind === 'extension' ? [] : [body.definition])] }
    const validation = validateDictionary(document)
    assert.equal(validation.ok, true, JSON.stringify(validation))
  }
  // An unprotected sensitive value is refused once it would apply to an approved entity, and encryption names a key reference.
  await domain.bindings.submit['api-dictionary-draft'](store, form({ kind: 'extension', id: 'x_test_bare', target: 'person', name: 'x_test_bare', description: 'Bare note', type: 'string', classification: 'sensitive', personalData: 'true', authority: 'College', retention: 'P7Y', protection: 'none' }, { version: '1' }))
  const bare = writes.at(-1).definition
  assert.equal(bare.attributes[0].protection, undefined)
  assert.ok(validateDictionary({ version: 1, namespace: 'x_test_', types: [], extensions: [bare], entities: [parent] }).errors.some((item) => item.code === 'unprotected'))
  await domain.bindings.submit['api-dictionary-draft'](store, form({ kind: 'extension', id: 'x_test_sealed', target: 'person', name: 'x_test_sealed', description: 'Sealed note', type: 'string', classification: 'restricted', personalData: 'true', authority: 'College', retention: 'P7Y', protection: 'encrypt', keyRef: 'vault://test/column-keys/people' }, { version: '1' }))
  assert.deepEqual(writes.at(-1).definition.attributes[0].protection, { kind: 'encrypt', algorithm: 'AES-256-GCM', keyRef: 'vault://test/column-keys/people', mask: { rule: 'full', unmaskedFor: [] } })
})
