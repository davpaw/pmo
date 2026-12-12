import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { committeeModule, curriculumLeadModule, deanModule } from './index.js'

/**
 * Steps 4.8.19 and 4.8.20: in the connected shell the committee and dean screens draws committee review from the platform reads (a fake server here),
 * sends its actions as proposals as the signed-in session, and shows a refusal in words with the draft kept.
 */
const response = (body, status = 200) => ({ status, json: async () => body })
const caseRead = {
  found: true, id: 'case-1', docketId: 'd1', stage: 'scoring', subject: { type: 'item' }, role: 'member', eligible: true,
  panel: [{ personId: 'signed-in-person', role: 'member', recused: false }], artifacts: [], preparer: false,
  docket: { id: 'd1', title: 'Fall committee', scope: {}, rubric: { id: 'r', version: 1, criteria: [{ id: 'fit', label: 'Fit to the rubric', weight: 1, scale: { min: 1, max: 5 } }] }, outcomes: ['yes', 'no'], quorum: { required: 1, eligible: 1 }, artifactsToModel: false },
  myScoreSheet: null, scoreSheets: [], hiddenScoreSheets: 0, discussion: [], votes: { counts: { yes: 0, no: 0 }, mine: null }, decision: null,
}
const rig = (MODULE, ROLE, answerWrite) => {
  const seen = []
  const store = createHost({ modules: [MODULE], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const address = new URL(url)
    if (address.pathname.endsWith('/auth/session')) return response({ actor: { id: 'signed-in-person', roles: [ROLE] } })
    seen.push({ path: address.pathname, search: address.search, method: options.method ?? 'GET', body: options.body ? JSON.parse(options.body) : null })
    if (options.method === 'POST') return answerWrite()
    if (address.pathname === '/v1/review/dockets') return response({ data: { found: true, dockets: [{ id: 'd1', title: 'Fall committee', scope: {}, total: 2, byStage: { scoring: 2 } }] } })
    if (address.pathname === '/v1/review/case') return response({ data: address.searchParams.get('caseId') === 'case-1' ? caseRead : { found: false } })
    if (address.pathname.startsWith('/v1/review/')) return response({ data: { found: false } })
    return response({ data: { found: true, rows: [] }, rows: [], total: 0, versions: 0, groups: {}, at: '2026-12-12' })
  } } })
  return { store, seen }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 30))
const page = (store) => renderAppHtml(store.getState(), store.meta)
const ui = { focusAfter() {} }
const form = (dataset, fields) => ({ dataset, elements: Object.entries(fields).map(([name, value]) => ({ name, value, type: 'text' })) })

for (const [name, MODULE, ROLE] of [['committee', committeeModule, 'curriculum-committee'], ['dean', deanModule, 'dean']]) {
  test(`${name} connected: the review section lists dockets, opens a case and shows the roll-up reads`, async () => {
    const { store, seen } = rig(MODULE, ROLE, () => response({}, 202))
    await store.ready; store.getState().route; await settle()
    assert.ok(seen.some((call) => call.path === '/v1/review/dockets'), 'the dockets read loads')
    assert.match(page(store), /data-committee-review/)
    assert.match(page(store), /Fall committee/)
    assert.doesNotMatch(page(store), /\/v1\/review\//, 'no generic card or path is drawn for the review reads')
    store.meta.bindings.click['review-open-case'](store, { dataset: { case: 'case-1' } }, ui); await settle()
    assert.ok(seen.some((call) => call.path === '/v1/review/case' && call.search === '?caseId=case-1'))
    assert.match(page(store), /Fit to the rubric/)
  })

  test(`${name} connected: a score is a proposal on the case from the session, and a refusal keeps the draft in words`, async () => {
    let refuse = false
    const { store, seen } = rig(MODULE, ROLE, () => (refuse ? response({ error: { code: 'NOT_ELIGIBLE' } }, 403) : response({ proposal: { id: 'p1', status: 'awaiting_approval' } }, 202)))
    await store.ready; store.getState().route; await settle()
    store.meta.bindings.click['review-open-case'](store, { dataset: { case: 'case-1' } }, ui); await settle()
    store.meta.bindings.submit['review-score'](store, form({ case: 'case-1' }, { 'score-fit': '4', comment: 'Strong' }), {}, ui); await settle()
    const sent = seen.filter((call) => call.method === 'POST')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].path, '/v1/review/score-sheet')
    assert.equal(sent[0].body.subject, 'case-1')
    assert.deepEqual(sent[0].body.payload.scores, { fit: 4 })
    assert.equal(JSON.stringify(sent[0].body).includes('signed-in-person'), false, 'no person is sent')
    assert.match(page(store), /data-review-sent/)
    refuse = true
    store.meta.bindings.submit['review-score'](store, form({ case: 'case-1' }, { 'score-fit': '3', comment: 'Draft words' }), {}, ui); await settle()
    assert.match(page(store), /You cannot do this on this case/, 'the refusal is shown as words in the review section')
    assert.match(page(store), /Draft words/)
  })

  test(`${name} connected: an expired session shows no review content`, async () => {
    const store = createHost({ modules: [MODULE], platform: { url: 'https://college.example', fetchImpl: async (url) => (new URL(url).pathname.endsWith('/auth/session') ? response({ actor: { id: 'signed-in-person', roles: [ROLE] } }) : response({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401)) } })
    await store.ready; store.getState().route; await settle()
    assert.doesNotMatch(page(store), /Fall committee/)
  })

}

test('the curriculum lead, who writes the change, gets no review reads in the connected shell', async () => {
  const seen = []
  const store = createHost({ modules: [curriculumLeadModule], platform: { url: 'https://college.example', fetchImpl: async (url) => { const path = new URL(url).pathname; seen.push(path); return response(path.endsWith('/auth/session') ? { actor: { id: 'signed-in-person', roles: ['curriculum-lead'] } } : { data: { found: true } }) } } })
  await store.ready; await settle()
  assert.equal(seen.some((path) => path.startsWith('/v1/review/')), false)
  assert.doesNotMatch(page(store), /data-committee-review/)
})
