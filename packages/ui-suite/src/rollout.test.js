import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { scenarioSnapshot } from '@highered/ui-scheduler'
import { suiteModules } from './suite.js'
import { rolloutFixture, until } from './rollout-fixture.test-support.mjs'

const modulesByRole = new Map(suiteModules.map(module => [module.role.id, module]))
const page = store => renderAppHtml(store.getState(), store.meta)
const response = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const form = (values, dataset = {}) => {
  const fields = Object.entries(values).map(([name, value]) => ({ name, value }))
  return { dataset, elements: Object.assign(Object.fromEntries(fields.map(field => [field.name, field])), { namedItem: name => fields.find(field => field.name === name), [Symbol.iterator]: () => fields[Symbol.iterator]() }) }
}
const reason = 'Independent review of the current rollout fixture and policy.'
const binding = (store, key, values, dataset = {}, operation) => store.meta.bindings.submit[key](store, form(values, dataset), { submitter: { value: operation } })
const confirmed = (result, status = 202) => {
  assert.equal(result?.status, status, JSON.stringify(result?.body?.error || { code: result?.code, status: result?.status }))
  if (result.body.proposal) assert.notEqual(result.body.proposal.status, 'executed', 'A request or approval is not execution.')
  return result.body.proposal || result.body
}
test('the recorded rollout matrix names every composed role exactly once', () => {
  const document = readFileSync(new URL('../../../docs/plans/PILOT-NEXT-DEVELOPMENT-STEPS.md', import.meta.url), 'utf8').split('### All-role suite rollout gate')[1]
  const roles = document.split('\n').flatMap(line => /^\| `([^`]+)` \|/.exec(line)?.slice(1) || [])
  assert.deepEqual(roles, suiteModules.map(module => module.role.id))
})
async function asRole(fixture, role) {
  const module = modulesByRole.get(role), identity = module.platform.roles[0]
  const store = createHost({ modules: suiteModules, platform: { url: fixture.url, development: true, devToken: fixture.tokens[identity], fetchImpl: fixture.transport(identity) } })
  await store.ready
  if (store.getState().role !== role) {
    assert.equal(store.setRole(role).ok, true)
    await until(() => (module.platform.routes[store.getState().route] || []).every(resource => store.getState().resources[resource.id]?.status && store.getState().resources[resource.id].status !== 'loading'), `${role}: selected composed resources`)
  }
  return store
}

test('all 34 standalone roles retain an explicitly labelled local demonstration without a URL', () => {
  assert.equal(suiteModules.length, 34)
  for (const module of suiteModules) {
    const store = createHost({ modules: [module], platform: { url: '' } })
    assert.equal(store.meta.mode, 'demo', module.role.id)
    assert.match(page(store), /Prototype\.|Fixture data, no network|Nothing here changes a real record/, module.role.id)
  }
})

test('all 34 standalone and composed roles keep configured failures distinct from demonstration state', async t => {
  for (const module of suiteModules) await t.test(module.role.id, async () => {
    for (const modules of [[module], suiteModules]) {
      const fetchImpl = async address => new URL(address).pathname.endsWith('/auth/session')
        ? response({ actor: { id: `failed-${module.role.id}`, roles: [module.platform.roles[0]] } })
        : response({ error: { code: 'FIXTURE_UNAVAILABLE' } }, 503)
      const store = createHost({ modules, platform: { url: 'https://rollout.example', fetchImpl } })
      await store.ready
      if (store.getState().role !== module.role.id) { store.setRole(module.role.id); await store.load() }
      assert.equal(store.meta.mode, 'platform')
      assert.equal(store.getState().remote, true)
      assert.equal(store.getState().applications, undefined)
      assert.equal(store.getState().grants, undefined)
      assert.ok(Object.values(store.getState().resources).every(read => read.status === 'failed'))
      assert.doesNotMatch(page(store), /Fixture data, no network|Reset demo|Alex Rivera|S1000001/)
    }
  })
})

test('all 34 composed roles read the real server as their own verified mapped identity', { timeout: 120000 }, async t => {
  let fixture, index = 0
  for (const module of suiteModules) {
  if (index++ % 12 === 0) { fixture = await rolloutFixture(t); await fixture.seed() }
  await t.test(module.role.id, async () => {
    const role = module.role.id, identity = module.platform.roles[0], start = fixture.trace.length
    const store = await asRole(fixture, role), state = store.getState()
    assert.equal(state.identity.status, 'loaded')
    assert.equal(state.actor.id, fixture.identities[identity].id)
    assert.deepEqual(state.actor.roles, [identity])
    assert.equal(state.role, role)
    assert.equal(state.remote, true)
    const reads = module.platform.routes[state.route]
    assert.ok(reads.length, `${role}: a real resource must be declared`)
    let successful = 0
    for (const resource of reads) {
      const observed = fixture.trace.slice(start).find(call => call.identity === identity && call.path === resource.path.split('?')[0])
      assert.ok(observed, `${role}: real HTTP read ${resource.path}`)
      if (role === 'admissions' && resource.path === '/v1/enrollment/offer') {
        assert.equal(observed.status, 403, 'An admissions reader does not inherit the director enrollment permission.')
        assert.equal(state.resources[resource.id].status, 'denied')
      } else { assert.equal(observed.status, 200, `${role}: successful authorized read ${resource.path}`); successful++ }
      assert.ok(['loaded', 'no-result', 'not-loaded', 'partial', 'denied', 'failed'].includes(state.resources[resource.id]?.status), `${role}: explicit read state for ${resource.id}`)
    }
    assert.ok(successful > 0, `${role}: at least one successful API-backed read`)
    assert.doesNotMatch(page(store), /Fixture data, no network|Reset demo|Alex Rivera/)
    for (const denied of suiteModules.filter(candidate => !candidate.platform.roles.includes(identity))) {
      assert.equal(store.setRole(denied.role.id).ok, false, `${role} must not gain ${denied.role.id} by switching views`)
    }
    if (module.platform.readOnly) assert.equal((await store.change('/v1/platform/proposals/forbidden/approve', { rationale: 'Must remain read only.' })).code, 'READ_ONLY')
  })
  }
})

test('all 34 composed roles have a real applicable proposal journey or explicit read-only boundary', { timeout: 180000 }, async t => {
  // Explicit server fixture mode exercises the same modeled program/scheduler inputs as their owner tests.
  // The separate no-demonstration test above proves these are never substituted for missing college inputs.
  let fixture
  const subject = 'rollout-student', made = new Map()
  const prepare = async (identity, domainAction, payload = {}, extra = {}) => confirmed(await fixture.call(identity, 'POST', `/v1/${domainAction}`, { goal: `Rollout ${domainAction}`, rationale: reason, payload, ...extra }))
  const approveFixture = async (proposal, role) => {
    let current = proposal
    for (const task of proposal.decision?.requiredApprovals || []) {
      if (current.status === 'approved') break
      current = confirmed(await fixture.call(task.role, 'POST', `/v1/platform/proposals/${proposal.id}/approve`, { rationale: reason }), 200)
    }
    assert.equal(current.status, 'approved')
    const result = await fixture.call(role, 'POST', `/v1/platform/proposals/${proposal.id}/execute`, { baseRevision: current.revision })
    assert.equal(result.status, 200, JSON.stringify(result.body.error || {}))
    return result.body
  }
  const change = async (store, action, payload = {}, extra = {}) => confirmed(await store.change(`/v1/${action}`, { goal: `Rollout ${action}`, rationale: reason, payload, ...extra }))
  const applicationFixture = async () => {
    if (!made.has('application')) made.set('application', await prepare('student', 'admissions/application-submit', { expectedRevision: 'absent', term: 'F26', intendedMajor: 'CS', evidenceRef: 'rollout-application-evidence' }))
    if (!made.has('submitted-application')) { await approveFixture(made.get('application'), 'admissions-director'); made.set('submitted-application', true) }
    return (await fixture.call('student', 'GET', '/v1/admissions/application-status')).body.data
  }
  const accessRequest = async () => {
    if (made.has('access-request')) return made.get('access-request')
    const store = await asRole(fixture, 'department-admin')
    await binding(store, 'services-lookup', { subject: fixture.identities.advisor.id, accessReason: reason })
    const proposal = confirmed(await binding(store, 'services-request', { role: 'advisor', scope: 'Science', action: 'remove', rationale: reason }, { operation: 'people.role-request' }))
    made.set('access-request', proposal)
    return proposal
  }
  const reportRequest = async () => {
    if (made.has('report')) return made.get('report')
    const store = await asRole(fixture, 'institutional-research')
    confirmed(await binding(store, 'reports-design', { question: 'Show housing occupancy by building.' }), 200)
    const saved = await store.meta.bindings.click['reports-save'](store)
    confirmed(saved, 201)
    const report = saved.body.report
    const proposal = confirmed(await binding(store, 'reports-request', { rationale: reason }, { id: report.id, version: String(report.version) }, 'report-build'))
    made.set('report', proposal)
    return proposal
  }
  const ask = async (store, text, expectedPath) => {
    await store.ask(text)
    assert.equal(store.getState().suggestion?.path, expectedPath)
    return confirmed(await store.submitSuggestion())
  }
  const review = async (store, proposal, key) => {
    const module = modulesByRole.get(store.getState().role)
    const candidates = Object.entries(module.platform.routes).flatMap(([route, resources]) => resources.filter(resource => resource.path === '/v1/platform/inbox').map(resource => ({ route, resource })))
    const target = candidates.find(item => /(?:^|-)inbox$/.test(item.resource.id)) || candidates[0]
    assert.ok(target, `${module.role.id}: decision inbox route`)
    if (store.getState().route !== target.route) store.navigate(target.route)
    await store.load()
    const current = store.getState().resources[target.resource.id].data.queue.find(item => item.id === proposal.id)
    assert.ok(current, `${module.role.id}: the server assigned this request to its inbox`)
    assert.ok(page(store).includes(current.id), 'The current request is rendered by its owning domain.')
    return confirmed(await binding(store, key, { rationale: reason }, { id: current.id, revision: current.revision, resource: target.resource.id }, 'approve'), 200)
  }
  const programRequests = async () => {
    if (made.has('program-options')) return made.get('program-options')
    const lead = await asRole(fixture, 'curriculum-lead')
    const revisions = lead.getState().resources['programs-map'].data.data.revisions
    const proposals = []
    for (const revision of revisions) proposals.push(confirmed(await binding(lead, 'programs-propose', { reference: revision.id, rationale: reason }, { kind: 'requirement-change' })))
    made.set('program-options', proposals)
    return proposals
  }
  const cases = {
    student: async store => { made.set('student-override', await ask(store, 'Request a prerequisite override', '/v1/registration/override-request')) },
    advisor: async store => review(store, made.get('student-override'), 'api-decision'),
    policy: async store => {
      const candidate = { id: 'rollout-review-limit', title: 'Rollout review threshold', kind: 'approval_threshold', effectiveFrom: '2035-01-01', conditions: [{ source: { path: 'request.amount' }, operator: 'gte', value: 50000 }], effect: 'require_approval', approverRole: 'registrar', explanation: 'Review large amounts', authority: 'institution', objective: 'Independent review of high amounts' }
      const draft = confirmed(await store.change('/v1/platform/policies/drafts', { policy: candidate, changeNote: reason }), 201).draft
      assert.equal(draft.status, 'draft')
      confirmed(await store.change(`/v1/platform/policies/drafts/${draft.id}/simulate`, {}), 200)
      const submitted = confirmed(await store.change(`/v1/platform/policies/drafts/${draft.id}/submit`, {}), 200)
      assert.equal(submitted.draft.status, 'in_review')
    },
    registrar: async store => review(store, await prepare('catalog-manager', 'catalog/source-review', { courseId: 'CS101', field: 'title' }), 'api-decision'),
    auditor: async store => { assert.equal((await store.change('/v1/platform/proposals/forbidden/approve', { rationale: reason })).code, 'READ_ONLY') },
    admin: async store => ask(store, 'Report a broken projector', '/v1/operations/work-order'),
    executive: async store => {
      store.navigate('report-subscriptions'); await store.load()
      confirmed(await binding(store, 'executive-subscription', { reportId: 'owner-supplied-rollout-report', operation: 'subscribe', channel: 'inbox', rationale: reason }))
    },
    applicant: async store => {
      made.set('application', await change(store, 'admissions/application-submit', { expectedRevision: 'absent', term: 'F26', intendedMajor: 'CS', evidenceRef: 'rollout-application-evidence' }))
    },
    admissions: async store => {
      const application = await applicationFixture()
      const proposal = await change(store, 'admissions/decision', { applicationId: application.applicationId, expectedRevision: application.revision, decision: 'admit' }, { subject, accessReason: reason })
      // Establish admitted status for the following aid fixture through the real independent workflow.
      await approveFixture(proposal, 'admissions-director')
    },
    aid: async store => {
      const award = (await fixture.call('student', 'GET', '/v1/student-aid/aid-summary')).body.data
      made.set('aid-release', await change(store, 'student-aid/package-release', { expectedRevision: award.revision, aidYear: '2026-27', decision: 'release', evidenceRef: 'rollout-award-review' }, { subject, accessReason: reason }))
    },
    recruiter: async store => {
      store.navigate('campaigns'); await store.load()
      made.set('campaign', confirmed(await binding(store, 'recruiting-campaign', { targetKind: 'student', summary: 'Review consented student outreach for the rollout.' })))
      made.set('workforce', confirmed(await binding(store, 'recruiting-campaign', { targetKind: 'staff', summary: 'Review consented workforce outreach for the rollout.' })))
    },
    'enrollment-manager': async store => review(store, made.get('campaign'), 'recruiting-decision'),
    'talent-lead': async store => review(store, made.get('workforce') || await prepare('recruiter', 'recruiting/campaign', { targetKind: 'staff' }), 'recruiting-decision'),
    'curriculum-lead': async () => { assert.ok((await programRequests()).length) },
    'curriculum-committee': async store => {
      const proposal = (await programRequests()).find(item => item.decision.requiredApprovals.some(task => task.role === 'curriculum-committee'))
      assert.ok(proposal, 'The fixture includes a committee-scoped program revision.')
      return review(store, proposal, 'programs-decision')
    },
    dean: async store => review(store, await prepare('curriculum-lead', 'programs/program-review', { majorName: 'Data Science' }), 'programs-decision'),
    'catalog-manager': async store => confirmed(await binding(store, 'catalog-api-source-review', { courseId: 'CS101', field: 'title', summary: reason })),
    scheduler: async store => {
      const data = store.getState().resources['scheduler-scenario'].data.data
      const snapshot = scenarioSnapshot(data)
      const proposals = async () => {
        const response = await fixture.call('scheduler', 'GET', '/v1/platform/proposals')
        assert.equal(response.status, 200)
        return response.body.proposals.map(item => item.id).sort()
      }
      const before = await proposals()
      await binding(store, 'scheduler-propose', { rationale: reason }, { snapshot })
      assert.equal(store.getState().viewState.schedulerSend.snapshot, snapshot)
      assert.deepEqual(await proposals(), before, 'Staging a scenario must not submit a proposal.')
      confirmed(await binding(store, 'scheduler-confirm', {}, { snapshot }))
    },
    'aid-reviewer': async store => {
      await review(store, await prepare('student', 'student-aid/aid-appeal'), 'money-decision')
      store.navigate('eligibility'); await store.load()
      made.set('rule-simulation', confirmed(await binding(store, 'money-rule', { minGpa: '2', minPace: '0.67', rationale: reason })))
    },
    'aid-director': async store => review(store, made.get('rule-simulation'), 'money-decision'),
    'student-accounts': async store => review(store, await prepare('student', 'finances/payment-plan', { installments: 4 }), 'money-decision'),
    'support-coach': async store => {
      assert.equal((await fixture.call('student', 'PUT', '/v1/platform/consent', { scopes: ['support-referral'] })).status, 200)
      return review(store, await prepare('student', 'support/referral'), 'services-decision')
    },
    'id-office': async store => review(store, await prepare('student', 'identity/replacement'), 'services-decision'),
    'department-admin': async () => accessRequest(),
    'access-admin': async store => {const request=await accessRequest();const denied=await store.change(`/v1/platform/proposals/${request.id}/approve`,{rationale:reason});assert.ok([403,404].includes(denied.status),'Access administration does not impersonate the institution-admin approver.');await binding(store,'services-lookup',{subject:fixture.identities['department-admin'].id,accessReason:reason});return confirmed(await binding(store,'services-request',{scope:'Science',rationale:reason},{operation:'people.access-review'}))},
    'housing-coordinator': async store => review(store, await prepare('student', 'housing/visitor-registration'), 'campus-decision'),
    'dining-manager': async store => review(store, await prepare('student', 'dining/plan-change'), 'campus-decision'),
    'parking-manager': async store => review(store, await prepare('student', 'parking/permit-request'), 'campus-decision'),
    'safety-responder': async store => review(store, await prepare('student', 'safety/escort-request'), 'campus-decision'),
    'events-moderator': async store => { made.set('announcement', confirmed(await binding(store, 'campus-announcement', { summary: 'Review a public rollout event announcement.' }))) },
    'student-affairs': async store => review(store, made.get('announcement') || await prepare('events-moderator', 'campus-life/campus-message', { summary: 'Review a public rollout announcement.' }), 'campus-decision'),
    'institutional-research': async () => reportRequest(),
    'data-steward': async store => review(store, await reportRequest(), 'reports-decision'),
    educator: async store => {
      store.navigate('gradebook'); await store.load()
      const own = store.getState().resources['educator-classes'].data.data.classes
      assert.ok(own.length > 0 && own.every(item => !/chem/i.test(item.id)), 'The server returns only the classes this instructor teaches.')
      const classId = own[0].id
      assert.equal((await store.meta.bindings.click['select-class'](store, { dataset: { id: classId } })).ok, true)
      await store.load()
      const roster = (await fixture.call('educator', 'GET', `/v1/records/class-roster?classId=${classId}`)).body.data.roster
      const entered = new Map([['grade', 'B+'], ['comment', 'Good work']])
      const priorFormData = globalThis.FormData
      globalThis.FormData = class { get(name) { return entered.get(name) ?? null } getAll(name) { return [].concat(entered.get(name) ?? []) } }
      try {
        const saved = await store.meta.bindings.submit['grade-entry'](store, { dataset: { id: classId, student: roster[0].id } }, {})
        assert.equal(saved?.status, 200, JSON.stringify(saved))
        // The rest of the roster is graded in one confirmed batch, which keeps the matrix under the per-IP rate limit.
        const rest = roster.slice(1).map(student => ({ studentId: student.id, grade: 'B', confirmed: true }))
        if (rest.length) assert.equal((await fixture.call('educator', 'PUT', `/v1/platform/educator/grades/${classId}`, { entries: rest })).status, 200)
        await store.load()
        assert.match(page(store), /B\+/, 'The saved grade is read back from the server.')
        const filed = confirmed(await store.meta.bindings.click['finalize-class'](store, { dataset: { id: classId } }))
        assert.equal(filed.status, 'awaiting_approval')
        await store.load()
        const locked = await store.meta.bindings.submit['grade-entry'](store, { dataset: { id: classId, student: roster[0].id } }, {})
        assert.equal(locked?.status, 409, 'A class waiting for the registrar refuses a grade.')
        assert.equal(locked.body?.error?.code, 'CLASS_LOCKED')
      } finally { globalThis.FormData = priorFormData }
      const other = await store.change('/v1/records/grade-finalization', { rationale: reason, payload: { classId: 'chem-101-p1' } })
      assert.equal(other.status, 403, "Another instructor's class cannot be finalized.")
    },
  }
  assert.deepEqual(Object.keys(cases), suiteModules.map(module => module.role.id), 'A composed role cannot be added without its proposal acceptance journey.')
  let index = 0
  for (const [role, run] of Object.entries(cases)) {
  // Independent colleges keep this wide matrix below the unchanged per-IP rate limit.
  if (index++ % 6 === 0) { fixture = await rolloutFixture(t, { demonstration: true }); await fixture.seed(); made.clear() }
  await t.test(role, async () => {
    const store = await asRole(fixture, role)
    await run(store)
    assert.equal(store.getState().remote, true)
    assert.equal(store.getState().grants, undefined)
    assert.doesNotMatch(page(store), /Fixture data, no network|Reset demo/)
  })
  }
})
