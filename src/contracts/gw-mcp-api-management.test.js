import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  API_LIFECYCLE_STATES, API_LIFECYCLE_TRANSITIONS, API_MANAGEMENT_RULES, GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT, GW_MCP_RESPONSIBILITIES,
  GW_MCP_TRACKING_RULE, INVOKABLE_STATES, LTI_SCOPES, LTI_WORKFLOWS, LTI_WORKFLOW_IDS, PLATFORM_CONSUMER_ID,
  checkRegistryConformance, checkRegistryExport, validateApiRecord, validateConsumer, validateUsageRecord,
} from './gw-mcp-api-management.js'

const clone = () => structuredClone(GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT)
const NOW = '2026-11-06T12:00:00Z'
const check = (registryExport) => checkRegistryExport(registryExport, { now: NOW })
const api = (registryExport, id) => registryExport.apis.find((item) => item.id === id)

test('the sample export conforms, and the contract lists exactly the LTI workflows HigherEd needs', () => {
  const report = check(GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT)
  assert.deepEqual(report, { ok: true, errors: [], missing: [], extra: [] })
  assert.deepEqual([...LTI_WORKFLOW_IDS], ['lti.nrps.members.list', 'lti.ags.lineitems.list', 'lti.ags.lineitems.read', 'lti.ags.lineitems.create', 'lti.ags.scores.post'])
  for (const workflow of LTI_WORKFLOWS) {
    assert.ok(['GET', 'POST'].includes(workflow.method), workflow.id) // GW MCP registry allows only these
    assert.ok(Object.values(LTI_SCOPES).includes(workflow.scope), workflow.id)
    assert.equal(workflow.failureMode, 'send-nothing')
    assert.equal(workflow.writes, workflow.method === 'POST')
    assert.equal(workflow.idempotencyKey, workflow.writes) // every write needs an idempotency key
  }
  assert.equal(LTI_WORKFLOWS.find((workflow) => workflow.id === 'lti.nrps.members.list').paging.maxPages, 20)
})

test('the lifecycle only moves forward by review, can roll back to approved, and only approved or deprecated can be invoked', () => {
  assert.deepEqual([...API_LIFECYCLE_STATES], ['draft', 'in-review', 'approved', 'deprecated', 'retired'])
  assert.deepEqual([...INVOKABLE_STATES], ['approved', 'deprecated'])
  assert.deepEqual(API_LIFECYCLE_TRANSITIONS.retired, [])
  assert.ok(API_LIFECYCLE_TRANSITIONS.deprecated.includes('approved'))
  assert.equal(API_LIFECYCLE_TRANSITIONS.draft.includes('approved'), false) // no approval without review
  for (const targets of Object.values(API_LIFECYCLE_TRANSITIONS)) for (const target of targets) assert.ok(API_LIFECYCLE_STATES.includes(target))
  assert.equal(API_MANAGEMENT_RULES.approvalsRequired, 2)
})

test('a workflow that is missing, only a draft or retired, or in review is reported missing', () => {
  const absent = clone(); absent.apis = absent.apis.filter((item) => item.id !== 'lti.ags.scores.post')
  assert.deepEqual(check(absent).missing.filter((item) => /scores\.post is not registered/.test(item)).length, 1)
  for (const lifecycle of ['draft', 'in-review', 'retired']) {
    const changed = clone(); api(changed, 'lti.nrps.members.list').lifecycle = lifecycle
    assert.ok(check(changed).missing.some((item) => /lti\.nrps\.members\.list is not registered as an approved version/.test(item)), lifecycle)
  }
})

test('approval needs two different people and not the author, and a deprecated version needs notice and a future sunset', () => {
  const one = clone(); api(one, 'lti.ags.scores.post').approvals = [{ by: 'reviewer-b', at: NOW }]
  assert.ok(check(one).errors.some((item) => /needs 2 different approvers/.test(item)))
  const same = clone(); api(same, 'lti.ags.scores.post').approvals = [{ by: 'reviewer-b', at: NOW }, { by: 'reviewer-b', at: NOW }]
  assert.ok(check(same).errors.some((item) => /needs 2 different approvers/.test(item)))
  const self = clone(); api(self, 'lti.ags.scores.post').author = 'reviewer-b'
  assert.ok(check(self).errors.some((item) => /author cannot be one of the approvers/.test(item)))
  const deprecated = clone(); Object.assign(api(deprecated, 'lti.nrps.members.list'), { lifecycle: 'deprecated', deprecation: { noticeAt: '2026-10-01T00:00:00Z', sunsetAt: '2027-01-01T00:00:00Z' } })
  assert.equal(check(deprecated).ok, true) // a deprecated version before its sunset still counts as live
  assert.ok(API_MANAGEMENT_RULES.deprecationHeaders.includes('Sunset'))
  deprecated.apis[0].deprecation.sunsetAt = '2026-11-01T00:00:00Z'
  assert.ok(check(deprecated).errors.some((item) => /sunset date has passed/.test(item)))
  delete deprecated.apis[0].deprecation.noticeAt
  assert.ok(check(deprecated).errors.some((item) => /date notice was sent/.test(item)))
})

test('write workflows need an idempotency rule and separate gateway and LMS acceptance, and paged reads a bounded page count', () => {
  const noKey = clone(); delete api(noKey, 'lti.ags.scores.post').idempotency
  assert.ok(check(noKey).missing.some((item) => /scores\.post needs an idempotency key rule/.test(item)))
  const blurred = clone(); delete api(blurred, 'lti.ags.scores.post').acceptedMeans
  assert.ok(check(blurred).missing.some((item) => /acceptance by GW MCP separately/.test(item)))
  const unbounded = clone(); api(unbounded, 'lti.nrps.members.list').paging.maxPages = 500
  assert.ok(check(unbounded).missing.some((item) => /bounded paging/.test(item)))
  const retried = clone(); api(retried, 'lti.ags.scores.post').failureMode = 'retry'
  assert.ok(check(retried).missing.some((item) => /failure mode send-nothing/.test(item)))
  const wrongMethod = clone(); api(wrongMethod, 'lti.ags.scores.post').endpoint.method = 'GET'
  assert.ok(check(wrongMethod).errors.some((item) => /downstream method must be POST/.test(item)))
})

test('a workflow that needs a wider or different scope, or a surprise lti workflow, is reported extra', () => {
  const wide = clone(); api(wide, 'lti.ags.lineitems.list').scopes.push(LTI_SCOPES.lineitem)
  assert.ok(check(wide).extra.some((item) => /requires scope .*lineitem, which the contract does not list/.test(item)))
  const unknown = clone(); unknown.apis.push({ ...structuredClone(api(unknown, 'lti.nrps.members.list')), id: 'lti.nrps.members.delete' })
  assert.ok(check(unknown).extra.some((item) => /lti\.nrps\.members\.delete is an LTI workflow the contract does not list/.test(item)))
  const none = clone(); api(none, 'lti.nrps.members.list').scopes = ['https://example.invalid/other']
  assert.ok(check(none).missing.some((item) => /does not require scope/.test(item)))
})

test('the platform consumer is granted exactly the contract’s workflows and scopes, with an active credential', () => {
  assert.equal(PLATFORM_CONSUMER_ID, 'highered-platform')
  const absent = clone(); absent.consumers = []
  assert.ok(check(absent).missing.some((item) => /consumer highered-platform is not registered/.test(item)))
  const fewer = clone(); fewer.consumers[0].grants = fewer.consumers[0].grants.filter((grant) => grant.workflowId !== 'lti.ags.scores.post')
  assert.ok(check(fewer).missing.some((item) => /not granted lti\.ags\.scores\.post/.test(item)))
  const more = clone(); more.consumers[0].grants.push({ workflowId: 'grades.admin-all', scopes: ['grades.read'] })
  assert.ok(check(more).extra.some((item) => /granted grades\.admin-all/.test(item)))
  const broader = clone(); broader.consumers[0].grants[0].scopes.push(LTI_SCOPES.lineitem)
  assert.ok(check(broader).extra.some((item) => /beyond the contract/.test(item)))
  const revoked = clone(); revoked.consumers[0].credentials[0].status = 'revoked'
  assert.ok(check(revoked).missing.some((item) => /no active credential/.test(item)))
  const retiredGrant = clone(); api(retiredGrant, 'lti.nrps.members.list').lifecycle = 'retired'
  assert.ok(check(retiredGrant).errors.some((item) => /retired and cannot be invoked/.test(item)))
})

test('credentials are references or hashes, never values', () => {
  const base = clone().consumers[0]
  assert.deepEqual(validateConsumer(base), [])
  for (const field of ['secret', 'clientSecret', 'privateKey', 'token', 'password']) {
    const held = structuredClone(base); held.credentials[0][field] = 'abc'
    assert.ok(validateConsumer(held).some((item) => /holds a value/.test(item)), field)
  }
  const bare = structuredClone(base); bare.credentials[0].ref = 'plain-text-value'
  assert.ok(validateConsumer(bare).some((item) => /vault:\/\/ reference or a sha256: hash/.test(item)))
  const hashed = structuredClone(base); delete hashed.credentials[0].ref; hashed.credentials[0].hash = `sha256:${'a'.repeat(64)}`
  assert.deepEqual(validateConsumer(hashed), [])
  const noLimits = structuredClone(base); delete noLimits.quota
  assert.ok(validateConsumer(noLimits).some((item) => /rate limit per minute and a quota per day/.test(item)))
  const noContact = structuredClone(base); delete noContact.contact
  assert.ok(validateConsumer(noContact).some((item) => /contact for change notices/.test(item)))
})

test('egress is a named https host list: no addresses, wildcards or plain http', () => {
  const record = structuredClone(api(clone(), 'lti.nrps.members.list'))
  assert.deepEqual(validateApiRecord(record, { now: NOW }), [])
  for (const rule of [{ scheme: 'https', host: '10.0.0.5' }, { scheme: 'https', host: '*.example.edu' }, { scheme: 'http', host: 'lms.example.edu' }, { scheme: 'https', host: 'localhost' }]) {
    assert.ok(validateApiRecord({ ...record, egress: [rule] }, { now: NOW }).some((item) => /named https host/.test(item)), JSON.stringify(rule))
  }
  assert.ok(validateApiRecord({ ...record, egress: [] }, { now: NOW }).some((item) => /egress allowlist is required/.test(item)))
})

test('usage records carry who, what and how it went, and never a body, header or token', () => {
  const [good] = GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT.usageSample
  assert.deepEqual(validateUsageRecord(good), [])
  for (const field of ['body', 'requestBody', 'responseBody', 'payload', 'headers', 'authorization', 'token', 'parameters', 'query']) {
    assert.ok(validateUsageRecord({ ...good, [field]: 'x' }).some((item) => new RegExp(`carries ${field}`).test(item)), field)
  }
  assert.ok(validateUsageRecord({ ...good, studentName: 'x' }).some((item) => /unlisted field studentName/.test(item)))
  assert.ok(validateUsageRecord({ ...good, outcome: 'maybe' }).some((item) => /unknown outcome/.test(item)))
  const leaky = clone(); leaky.usageSample = [{ ...good, body: '{}' }]
  assert.ok(check(leaky).errors.some((item) => /carries body/.test(item)))
})

test('a duplicate version, a malformed export and an unreadable shape are reported', () => {
  const twice = clone(); twice.apis.push(structuredClone(twice.apis[0]))
  assert.ok(check(twice).errors.some((item) => /duplicate API version/.test(item)))
  assert.equal(check({}).ok, false)
  assert.ok(check({}).errors.some((item) => /apis and consumers lists/.test(item)))
  assert.equal(check(null).ok, false)
  const badVersion = clone(); api(badVersion, 'lti.nrps.members.list').version = 'v1'
  assert.ok(check(badVersion).errors.some((item) => /version must be x\.y\.z/.test(item)))
})

test('the contract says who holds what and how GW MCP work is tracked', () => {
  assert.ok(GW_MCP_RESPONSIBILITIES.gwMcpNeverHolds.some((item) => /tool private key/.test(item)))
  assert.ok(GW_MCP_RESPONSIBILITIES.gwMcpNeverHolds.some((item) => /consent decision/.test(item)))
  assert.ok(GW_MCP_RESPONSIBILITIES.highered.some((item) => /holds the LTI tool private key/.test(item)))
  assert.match(GW_MCP_TRACKING_RULE.rule, /merged GW MCP pull request/)
  assert.match(GW_MCP_TRACKING_RULE.rule, /does not change the GW MCP repository/)
  assert.deepEqual([...GW_MCP_TRACKING_RULE.steps], ['3.8.2', '3.8.3', '3.8.4', '3.8.5', '3.8.6'])
  assert.deepEqual([...GW_MCP_TRACKING_RULE.completedBy], ['merged-gw-mcp-pull-request', 'conformance-pass'])
})

test('no secret, key or personal value appears anywhere in the contract or its sample export', () => {
  const serialized = JSON.stringify(GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT)
  assert.doesNotMatch(serialized, /BEGIN [A-Z ]*PRIVATE KEY|Bearer |client_secret/)
  assert.match(serialized, /northstar\.example\.edu|lms\.example\.edu/)
})

const lifecycleExport = () => {
  const record = structuredClone(GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT.apis[0])
  return { apis: [{ ...record, id: 'school.grades', lifecycle: 'draft', approvals: [] }] }
}
const lifecycleCheck = (value) => checkRegistryConformance(value, { profile: 'lifecycle', now: NOW })

test('explicit lifecycle profile accepts non-LTI records without consumers; full remains the default', () => {
  const registry = lifecycleExport()
  assert.deepEqual(lifecycleCheck(registry), { profile: 'lifecycle', ok: true, errors: [], missing: [], extra: [] })
  const full = checkRegistryConformance({ ...registry, consumers: [] }, { now: NOW })
  assert.equal(full.profile, 'full')
  assert.equal(full.ok, false)
  assert.equal(full.missing.length, 6)
  assert.equal(checkRegistryConformance(registry, { profile: 'typo' }).ok, false)
})

test('lifecycle rejects empty exports, malformed records, metadata, approvals and duplicate versions', () => {
  for (const value of [null, {}, { apis: [] }, { apis: [null] }, { apis: [false] }, { apis: [[]] }]) assert.equal(lifecycleCheck(value).ok, false)
  for (const change of [
    { version: 'latest' }, { lifecycle: 'live' }, { owner: {} }, { author: '' },
    { changelog: [] }, { changelog: [null] }, { approvals: {} },
    { approvals: [{ by: '', at: NOW }] }, { approvals: [{ by: 'b', at: 'yesterday' }] },
    { lifecycle: 'approved', approvals: [{ by: 'b', at: NOW }] },
    { lifecycle: 'approved', approvals: [{ by: 'b', at: NOW }, { by: 'b', at: NOW }] },
    { author: 'b', lifecycle: 'approved', approvals: [{ by: 'b', at: NOW }, { by: 'c', at: NOW }] },
  ]) {
    const registry = lifecycleExport(); Object.assign(registry.apis[0], change)
    assert.equal(lifecycleCheck(registry).ok, false, JSON.stringify(change))
  }
  const duplicate = lifecycleExport(); duplicate.apis.push(structuredClone(duplicate.apis[0]))
  assert.match(lifecycleCheck(duplicate).errors.join('\n'), /duplicate API version/)
})

test('lifecycle approves independent reviews and rejects expired or unordered deprecation dates', () => {
  const registry = { apis: [structuredClone(GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT.apis[0])] }
  assert.equal(lifecycleCheck(registry).ok, true)
  registry.apis[0].lifecycle = 'deprecated'
  registry.apis[0].deprecation = { noticeAt: NOW, sunsetAt: '2027-01-01T00:00:00Z' }
  assert.equal(lifecycleCheck(registry).ok, true)
  for (const dates of [
    { noticeAt: NOW, sunsetAt: NOW },
    { noticeAt: '2026-11-01T00:00:00Z', sunsetAt: '2026-11-02T00:00:00Z' },
    { noticeAt: 'bad', sunsetAt: '2027-01-01T00:00:00Z' },
    { noticeAt: '2028-01-01T00:00:00Z', sunsetAt: '2027-01-01T00:00:00Z' },
  ]) {
    registry.apis[0].deprecation = dates
    assert.equal(lifecycleCheck(registry).ok, false)
  }
})

test('CLI requires explicit lifecycle selection and a file, labels every profile, and retains full failures', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'gw-conformance-'))
  try {
    const file = path.join(dir, 'registry.json')
    writeFileSync(file, JSON.stringify({ ...lifecycleExport(), consumers: [] }))
    const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../../scripts/validate-gw-mcp-api-management.mjs', import.meta.url)), ...args], { encoding: 'utf8' })
    const partial = run('--profile', 'lifecycle', file)
    assert.equal(partial.status, 0, partial.stderr)
    assert.match(partial.stdout, /ok \[profile=lifecycle\]/)
    const full = run(file)
    assert.equal(full.status, 1)
    assert.match(full.stdout, /FAIL \[profile=full\]/)
    assert.match(full.stdout, /6 missing/)
    for (const args of [['--profile', 'lifecycle'], ['--profile', 'unknown', file], ['--profile'], ['--profile', 'full', '--profile', 'lifecycle', file]]) assert.equal(run(...args).status, 2)
    writeFileSync(file, '{bad')
    assert.equal(run('--profile', 'lifecycle', file).status, 2)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
