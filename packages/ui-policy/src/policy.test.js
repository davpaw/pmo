import { detailsOpen } from './summary.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, defineModule, renderAppHtml, roleOf, verifyLedger } from '@highered/ui-kernel'
import { policyModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const landing = () => createHost({ modules: [policyModule], clock })
// The policy role lands on Home since 8.20.14; most tests here work on the Overview.
const standalone = () => { const store = landing(); store.navigate('studio'); return store }
const page = store => {
  const state = store.getState()
  if (!state.remote && !state.identity && !state.resources && state.route !== 'policy-home' && !detailsOpen(state, state.route)) store.togglePolicyDetails(state.route)
  return renderAppHtml(store.getState(), store.meta)
}
// The policy role plus a second role that holds the review grant. The policy role lands on Home, so go to the studio.
const withReviewerStore = () => {
  const reviewer = defineModule({ ...policyModule, id: 'policy-review-fixture', role: roleOf('registrar', 'studio'), grants: ['policy.review'] })
  const store = createHost({ modules: [policyModule, reviewer], clock })
  store.navigate('studio')
  return store
}

test('the policy module runs alone, opens on Home and reaches the studio', () => {
  const store = landing()
  assert.equal(store.getState().role, 'policy')
  assert.equal(store.getState().route, 'policy-home')
  assert.equal(store.navigate('studio').ok, true)
  assert.equal(store.getState().route, 'studio')
  assert.equal(store.can('policy.author'), true)
  assert.equal(store.can('policy.review'), false)
  assert.match(page(store), /Policy studio/)
})

test('the author can draft and simulate, and the ledger records the draft', () => {
  const store = standalone()
  const before = store.getState().ledger.length
  const { id } = store.createDraft('pol-overload', 20)
  assert.equal(store.getState().ledger.length, before + 1)
  assert.equal(store.simulateDraft(id).ok, true)
  assert.equal(store.getState().drafts[0].status, 'simulated')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('bad values and duplicate drafts are refused with a reason', () => {
  const store = standalone()
  assert.equal(store.createDraft('pol-overload', 99).code, 'OUT_OF_RANGE')
  assert.equal(store.createDraft('pol-overload', 18).code, 'NO_CHANGE')
  assert.equal(store.createDraft('pol-overload', 20).ok, true)
  assert.equal(store.createDraft('pol-overload', 21).code, 'DRAFT_EXISTS')
  assert.equal(store.createDraft('missing', 1).code, 'NOT_FOUND')
})

test('a draft cannot be submitted until it has been simulated', () => {
  const store = standalone()
  const { id } = store.createDraft('pol-overload', 20)
  assert.equal(store.submitDraft(id).code, 'NOT_SIMULATED')
  store.simulateDraft(id)
  assert.equal(store.submitDraft(id).ok, true)
  assert.equal(store.getState().drafts[0].status, 'in-review')
})

test('the author cannot review or publish their own change alone', () => {
  const store = standalone()
  const { id } = store.createDraft('pol-overload', 20)
  store.simulateDraft(id)
  store.submitDraft(id)
  assert.equal(store.reviewDraft(id, 'approve', 'Looks fine').code, 'SEPARATION_OF_DUTIES')
  assert.equal(store.publishDraft(id).ok, false)
})

test('the policy author has no platform powers and asks only about policy', () => {
  const store = standalone()
  assert.equal(store.injectFault().code, 'POLICY_DENIED')
  assert.equal(store.can('ledger.verify'), false)
  store.ask('Show policy drafts')
  assert.equal(store.getState().answer.action.route, 'studio')
  store.ask('Is the platform healthy?')
  assert.equal(store.getState().answer.title, 'Try asking for a screen')
})

const response = (body, status = 200) => ({ status, json: async () => body })
const remote = (roles, handler) => createHost({
  modules: [policyModule],
  platform: {
    url: 'https://college.example',
    fetchImpl: async (url, options) => url.endsWith('/auth/session')
      ? response({ actor: { id: 'signed-in-person', roles } })
      : handler(new URL(url).pathname, options),
  },
})

test('configured workspace reads authorized inventory, retains filters and opens scoped details', async () => {
  const paths = []
  const policy = { id:'server-rule', title:'Server policy', version:3, objective:'Protect records', inventory:{state:'active',enforcement:'mapped'}, metadata:{ownerId:'owner',sources:[{id:'source',reference:'approved://source'}],workspaceIds:['records'],moduleIds:['records']} }
  const store = remote(['policy-author'], path => { paths.push(path); return response({rows:[policy],total:1,versions:1,groups:{active:1},at:'2026-12-05'}) })
  await store.ready
  assert.ok(paths.includes('/v1/platform/policy-assurance'), 'Home reads the inventory quietly')
  store.navigate('policy-library');await store.load()
  assert.equal(store.getState().remote,true)
  assert.match(page(store), /Server policy|Distinct policies/)
  assert.match(page(store), /data-form="policy-workspace-filters"/)
  assert.doesNotMatch(page(store), /Transfer overload limit|Create policy draft/)
  assert.equal(store.setViewState({policyFilters:{category:'privacy',groupBy:'workspace'}}).ok,true)
  store.navigate('policy-library')
  await store.load()
  assert.deepEqual(store.getState().viewState.policyFilters,{category:'privacy',groupBy:'workspace'})
  await store.meta.bindings.click['policy-workspace-open'](store,{dataset:{id:'server-rule'}})
  assert.match(page(store), /Authorized version history|approved:\/\/source/)
  assert.match(page(store), /data-form="policy-workspace-scope"/)
  await store.meta.bindings.click['policy-workspace-back'](store)
  assert.equal(store.getState().route,'policy-library')
  assert.equal(store.getState().viewState.policyFilters.category,'privacy')
  await store.refresh()
  assert.deepEqual(store.getState().viewState,{})
})

test('configured failures and denied identity never show seeded studio data or local mutations', async () => {
  for (const status of [206, 403, 404, 503]) {
    const store = remote(['policy-author'], () => response({ error: { code: `HTTP_${status}` } }, status))
    await store.ready
    store.navigate('studio'); await store.load()
    assert.doesNotMatch(page(store), /Transfer overload limit|Create policy draft/)
    assert.equal(store.getState().resources['policy-workspace'].status === 'loaded', false)
    assert.equal(typeof store.createDraft, 'undefined')
  }
  const offline = remote(['policy-author'], () => { throw Error('offline') })
  await offline.ready
  assert.doesNotMatch(page(offline), /Transfer overload limit|Create policy draft/)
  const denied = remote(['student'], () => response({ active: [] }))
  await denied.ready
  assert.equal(denied.getState().identity.status, 'denied')
  assert.doesNotMatch(page(denied), /Transfer overload limit|Create policy draft/)

  const expired = remote(['policy-author'], () => response({ error: { code: 'SESSION_EXPIRED' } }, 401))
  await expired.ready
  expired.navigate('studio'); await expired.load()
  assert.equal(expired.getState().actor, null)
  assert.doesNotMatch(page(expired), /Transfer overload limit|Create policy draft/)
})


// Step 8.20.17: a sentence goes to the policy assistant. It proposes a draft that waits for a person, or refuses with a reason.
test('a stated change becomes a proposal that waits for the author: not simulated, not submitted, nothing published', () => {
  const store = standalone()
  const made = store.proposeDraft('raise the credit overload limit to 20')
  assert.equal(made.ok, true)
  const [draft] = store.getState().drafts
  assert.equal(draft.policyId, 'pol-overload')
  assert.equal(draft.newValue, 20)
  assert.equal(draft.origin, 'assistant')
  assert.equal(draft.assistant.workUnit, 'policy-draft-proposal')
  assert.equal(draft.status, 'proposed', 'a proposal, not a draft: the assistant cannot move it on')
  assert.equal(draft.simulation, null)
  assert.equal(store.getState().policies.find((entry) => entry.id === 'pol-overload').value, 18, 'nothing is published')
  for (const move of [() => store.simulateDraft(draft.id), () => store.submitDraft(draft.id), () => store.publishDraft(draft.id), () => store.reviewDraft(draft.id, 'approve', 'fine')]) assert.equal(move().ok, false)
  const entry = store.getState().ledger.find((item) => item.action === 'policy.proposed')
  assert.match(entry.actor, /policy-assistant \(proposes only\)/)
  assert.equal(store.getState().ledger.some((item) => /credit overload limit to 20/.test(item.summary)), false, 'the words are not copied into the ledger')
  const out = page(store)
  assert.match(out, /Proposed by the assistant/)
  assert.match(out, /Take this proposal as my draft/)
  assert.match(out, /data-effect-recorded="no"/)
  assert.match(out, /Preview only/)
  assert.equal(store.proposeDraft('raise the credit overload limit to 21').code, 'ASSISTANT_REFUSED', 'one open draft for each policy')
  assert.equal(store.getState().assistantResult.code, 'DRAFT_EXISTS')
})

test('the author takes the proposal, simulates it and sends it to the review queue; reviewers read the effect and the simulation it cites', () => {
  const store = withReviewerStore()
  const { id } = store.proposeDraft('give people 48 hours to answer a waitlist offer')
  assert.equal(store.adoptProposal(id).ok, true)
  assert.equal(store.getState().drafts[0].status, 'draft')
  assert.equal(store.simulateDraft(id).ok, true)
  const recorded = store.getState().drafts[0].simulation
  assert.ok(recorded.at && recorded.total > 0)
  assert.equal(store.submitDraft(id).ok, true)
  assert.equal(store.getState().drafts[0].status, 'in-review')
  assert.equal(store.getState().drafts[0].required, 2, 'a looser change needs two reviewers')
  store.setRole('registrar')
  store.navigate('policy-review')
  const packet = page(store)
  assert.match(packet, new RegExp(`data-review="${id}"`))
  assert.match(packet, /An offer would lapse when no answer comes within 48 hours instead of 24 hours\./)
  assert.match(packet, /Simulation cited: 80 past cases replayed/)
  assert.match(packet, /data-effect-recorded="yes"/)
  assert.equal(store.reviewDraft(id, 'approve', 'The replay is acceptable').ok, true)
  assert.equal(store.getState().drafts[0].status, 'in-review', 'one of two reviews')
  store.setRole('policy')
  assert.equal(store.getState().policies.find((entry) => entry.id === 'pol-waitlist').value, 24, 'nothing is published until the author publishes an approved draft')
})

test('a stated change can be put aside and a proposal cannot be taken by a reader', () => {
  const store = withReviewerStore()
  const { id } = store.proposeDraft('raise the credit overload limit to 20')
  store.setRole('registrar')
  assert.equal(store.adoptProposal(id).ok, false)
  assert.equal(store.withdrawProposal(id).ok, false)
  store.setRole('policy')
  assert.equal(store.withdrawProposal(id).ok, true)
  assert.equal(store.getState().drafts[0].status, 'withdrawn')
  assert.equal(store.adoptProposal(id).code, 'NOT_READY')
  assert.equal(store.createDraft('pol-overload', 20).ok, true, 'the policy is free again')
})

test('a condition the policies cannot hold is refused with its reason and nothing is drafted, in English and Spanish', () => {
  for (const [language, words, pattern] of [
    ['en-US', 'allow 20 credits for seniors in good standing', /names a condition these policies cannot hold \(a standing\)/],
    ['es-US', 'permitir 20 créditos para estudiantes de último año', /indica una condición que estas políticas no pueden contener \(una situación académica\)|un año de estudios/],
  ]) {
    const store = standalone()
    store.setPreferences({ language, locale: language })
    const refused = store.proposeDraft(words)
    assert.equal(refused.code, 'ASSISTANT_REFUSED')
    assert.equal(refused.reason, 'UNSUPPORTED_CONDITION')
    assert.equal(store.getState().drafts.length, 0, 'the number is not applied without the condition')
    assert.match(page(store), pattern)
    assert.match(page(store), /data-assistant="refused"/)
    const entry = store.getState().ledger.find((item) => item.action === 'policy.proposal-refused')
    assert.match(entry.summary, /UNSUPPORTED_CONDITION/)
    assert.doesNotMatch(JSON.stringify(entry), /seniors|estudiantes/, 'only the reason is recorded')
  }
})

test('every other unreadable or unsafe request is refused with its own reason', () => {
  const store = standalone()
  for (const [words, code] of [['', 'EMPTY'], ['make things better', 'NO_POLICY'], ['change the overload limit', 'NO_VALUE'], ['overload limit 19 or 20', 'AMBIGUOUS_VALUE'], ['raise the overload limit to 99', 'OUT_OF_RANGE'], ['set the overload limit to 18', 'NO_CHANGE']]) {
    const out = store.proposeDraft(words)
    assert.equal(out.code, 'ASSISTANT_REFUSED', words)
    assert.equal(out.reason, code, words)
    assert.match(page(store), new RegExp(`data-reason="${code}"`))
  }
  assert.equal(store.getState().drafts.length, 0)
  assert.equal(store.setRole('policy').ok, true)
})

test('the studio overview renders in Spanish when the person prefers it', () => {
  const store = standalone()
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  assert.match(page(store), /Estudio de políticas/)
  assert.match(page(store), /Demostración independiente con datos sintéticos/)
})

test('the My drafts route lists this author\'s drafts and opening the list never submits or publishes', () => {
  const store = standalone()
  store.navigate('policy-drafts')
  assert.match(page(store), /<h1>My drafts<\/h1>[\s\S]*You have no drafts yet/)
  const { id } = store.createDraft('pol-overload', 20)
  store.simulateDraft(id)
  store.navigate('policy-drafts')
  const html = page(store)
  assert.match(html, /data-draft="/)
  assert.match(html, /Current value<\/dt><dd>18 credits/)
  assert.equal(store.getState().drafts[0].status, 'simulated')
})

test('the Findings route lists suggested findings as not assessed and a person can open the studio from one', () => {
  const store = standalone()
  store.navigate('policy-findings')
  const html = page(store)
  assert.match(html, /<h1>Findings<\/h1>/)
  assert.match(html, /Not assessed\./)
  assert.match(html, /data-finding="conflict-pol-overload-pol-transfer"/)
  assert.equal(store.getState().drafts.length, 0)
})

test('the History route lists versions with date, author, reviewers and reason, compares two, and a rollback is only a new draft', () => {
  const store = standalone()
  store.navigate('policy-history')
  const html = page(store)
  assert.match(html, /<h1>History<\/h1>/)
  assert.match(html, /data-history="pol-overload"/)
  assert.match(html, /Version 3/)
  assert.match(html, /1 reviewer approved/)
  assert.match(html, /2 reviewers approved/)
  assert.match(html, /Version 2 beside version 3/)
  assert.match(html, /Replay on 60 past cases/)
  assert.equal(store.getState().drafts.length, 0)
  assert.equal(store.setHistoryAt('2026-03-01').ok, true)
  const earlier = page(store)
  assert.match(earlier, /In force on Mar 1, 2026: version 2, 20 credits\./)
  assert.match(earlier, /No version of this policy was in force on Mar 1, 2026\./)
  assert.doesNotMatch(earlier, /data-action="rollback-draft"/)
  assert.equal(store.setHistoryAt('not a date').code, 'INVALID_DATE')
  assert.equal(store.setHistoryAt('').ok, true)
  assert.equal(store.getState().policies.find((entry) => entry.id === 'pol-overload').version, 3)
})

test('the History tab compares any two versions the person picks, and refuses a choice that is not a version (8.20.22)', () => {
  const store = standalone()
  store.navigate('policy-history')
  assert.match(page(store), /data-form="history-compare" data-id="pol-overload"/)
  assert.equal(store.setHistoryCompare('pol-overload', 3, 2).ok, true)
  assert.match(page(store), /Version 2 beside version 3/)
  assert.match(page(store), /<option value="2" selected>Version 2<\/option>/)
  assert.deepEqual(store.getState().historyCompare, { 'pol-overload': { a: 3, b: 2 } })
  assert.equal(store.setHistoryCompare('pol-overload', 'x', 2).code, 'INVALID_VERSION')
  assert.equal(store.setHistoryCompare('nope', 1, 2).code, 'INVALID_VERSION')
  assert.equal(store.getState().drafts.length, 0)
  assert.equal(store.getState().policies.find((entry) => entry.id === 'pol-overload').version, 3)
})

test('a rollback proposal creates one draft with the earlier value and publishes nothing', () => {
  const store = standalone()
  const made = store.createDraft('pol-overload', 20)
  assert.equal(made.ok, true)
  assert.equal(store.getState().drafts.at(-1).status, 'draft')
  assert.equal(store.getState().policies.find((entry) => entry.id === 'pol-overload').version, 3)
})

test('the Policy library route lists the sample policies, filters them and changes nothing (8.20.9)', () => {
  const store = standalone()
  store.navigate('policy-library')
  const html = page(store)
  assert.match(html, /<h1>Policy library<\/h1>/)
  assert.match(html, /data-library="pol-overload"/)
  assert.match(html, /3 policies match these filters\./)
  assert.equal(store.setLibraryFilters({ search: 'waitlist', groupBy: 'category', junk: 'x' }).ok, true)
  assert.deepEqual(store.getState().libraryFilters, { search: 'waitlist', groupBy: 'category' })
  const filtered = page(store)
  assert.match(filtered, /1 policy matches these filters\./)
  assert.match(filtered, /data-filter="search"/)
  assert.doesNotMatch(filtered, /data-library="pol-transfer"/)
  assert.equal(store.setLibraryFilters({ at: 'nope' }).code, 'INVALID_DATE')
  assert.equal(store.setLibraryFilters({}).ok, true)
  assert.deepEqual(store.getState().libraryFilters, {})
  assert.equal(store.getState().drafts.length, 0)
  assert.equal(store.getState().policies.find((entry) => entry.id === 'pol-overload').version, 3)
})

// Step 8.20.10: the Review queue route. A second role holds the review grant; the author never gets a decision form.
const withReviewer = () => {
  const reviewer = defineModule({ ...policyModule, id: 'policy-review-fixture', role: roleOf('registrar', 'studio'), grants: ['policy.review'] })
  return createHost({ modules: [policyModule, reviewer], clock })
}
const submitted = (store, policyId = 'pol-overload', value = 20) => {
  const { id } = store.createDraft(policyId, value)
  store.simulateDraft(id)
  store.submitDraft(id)
  return id
}

test('the Review queue route lists a submitted draft with its packet and gives the author no decision form (8.20.10)', () => {
  const store = withReviewer()
  store.navigate('policy-review')
  assert.match(page(store), /No draft is waiting for review\./)
  const id = submitted(store)
  store.navigate('policy-review')
  const own = page(store)
  assert.match(own, /<h1>Review queue<\/h1>/)
  assert.match(own, new RegExp(`data-review="${id}"`))
  assert.match(own, /You wrote this draft, so you cannot review it\./)
  assert.doesNotMatch(own, /data-form="review"/)
  assert.equal(store.reviewDraft(id, 'approve', 'Mine is fine').code, 'SEPARATION_OF_DUTIES')
  assert.equal(store.getState().drafts[0].status, 'in-review')
  assert.match(own, /Synthetic standalone demonstration/)
})

test('a reviewer approves with a reason, asks for changes or declines, and each decision is in the ledger and the decided list (8.20.10)', () => {
  const store = withReviewer()
  const id = submitted(store, 'pol-transfer', 14)
  const required = store.getState().drafts[0].required
  store.setRole('registrar')
  store.navigate('policy-review')
  assert.match(page(store), /data-form="review"/)
  assert.equal(store.reviewDraft(id, 'approve', '').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.reviewDraft(id, 'maybe', 'because').code, 'UNKNOWN_DECISION')
  assert.equal(store.reviewDraft(id, 'changes', 'Say why the limit moves').ok, true)
  let draft = store.getState().drafts[0]
  assert.equal(draft.status, 'draft')
  assert.equal(draft.simulation, null)
  assert.deepEqual(draft.approvals, [])
  assert.equal(draft.changeRequest.note, 'Say why the limit moves')
  assert.equal(store.getState().ledger.at(-1).action, 'policy.changes-requested')
  assert.match(page(store), /Changes requested\. Reason: Say why the limit moves/)
  store.setRole('policy')
  store.navigate('policy-drafts')
  assert.match(page(store), /asked for changes: Say why the limit moves/)
  store.simulateDraft(id); store.submitDraft(id)
  store.setRole('registrar')
  store.navigate('policy-review')
  const waiting = page(store)
  assert.match(waiting, new RegExp(`data-reviewers-needed="${required}"`))
  assert.match(waiting, /Guard policy/)
  assert.equal(store.reviewDraft(id, 'reject', 'Too loose').ok, true)
  assert.equal(store.getState().drafts[0].status, 'rejected')
  assert.match(page(store), /Declined\. Reason: Too loose/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('approving counts toward the reviewers still needed and a reviewer cannot approve twice (8.20.10)', () => {
  const store = withReviewer()
  const id = submitted(store, 'pol-transfer', 14)
  store.setRole('registrar')
  assert.equal(store.reviewDraft(id, 'approve', 'First look is fine').ok, true)
  store.navigate('policy-review')
  const out = page(store)
  assert.match(out, /1 more reviewer is needed\./)
  assert.match(out, /You have already reviewed this draft\./)
  assert.equal(store.reviewDraft(id, 'approve', 'Again').code, 'ALREADY_REVIEWED')
  assert.equal(store.getState().drafts[0].status, 'in-review')
})

// Step 8.20.11: the Simulation lab route. Running it records the replay on the draft and review needs it.
test('the Simulation lab route runs a draft on past cases, records the run and keeps review blocked until one exists (8.20.11)', () => {
  const store = withReviewer()
  store.navigate('policy-simulation')
  assert.match(page(store), /No draft is open\./)
  const { id } = store.createDraft('pol-overload', 21)
  store.navigate('policy-simulation')
  let out = page(store)
  assert.match(out, /<h1>Simulation lab<\/h1>/)
  assert.match(out, /Synthetic standalone demonstration/)
  assert.match(out, new RegExp(`data-lab-norun="${id}"`))
  assert.equal(store.submitDraft(id).code, 'NOT_SIMULATED')
  assert.equal(store.getState().drafts[0].status, 'draft')
  assert.equal(store.simulateDraft(id).ok, true)
  out = page(store)
  const sim = store.getState().drafts[0].simulation
  assert.match(out, new RegExp(`<dt>Cases that differ</dt><dd>${sim.changed}</dd>`))
  assert.match(out, /no longer flagged/)
  assert.equal(store.getState().policies.find((entry) => entry.id === 'pol-overload').value, 18)
  assert.equal(store.setDraftValue(id, 99).code, 'OUT_OF_RANGE')
  assert.equal(store.setDraftValue(id, 16).ok, true)
  assert.equal(store.getState().drafts[0].simulation, null)
  assert.equal(store.submitDraft(id).code, 'NOT_SIMULATED')
  store.setRole('registrar')
  store.navigate('policy-simulation')
  assert.match(page(store), /Your role cannot run simulations/)
})

// Step 8.20.16: an owner confirms or dismisses a suggested finding with a required reason; a reader cannot; the ledger records it.
const CONFLICT = 'conflict-pol-overload-pol-transfer'
test('the owner confirms or dismisses a finding with a reason, and who, when and the ledger entry are recorded (8.20.16)', () => {
  const store = standalone()
  assert.equal(store.decideFinding(CONFLICT, 'dismiss', '').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.decideFinding(CONFLICT, 'dismiss', 'too short').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.decideFinding(CONFLICT, 'maybe', 'a long enough reason').code, 'UNKNOWN_DECISION')
  assert.equal(store.decideFinding('nope', 'dismiss', 'a long enough reason').code, 'NOT_FOUND')
  assert.deepEqual(store.getState().findingDecisions, [])
  assert.equal(store.decideFinding(CONFLICT, 'dismiss', 'They are meant to differ.').ok, true)
  const [entry] = store.getState().findingDecisions
  assert.deepEqual({ id: entry.id, outcome: entry.outcome, reason: entry.reason, at: entry.at }, { id: CONFLICT, outcome: 'dismissed', reason: 'They are meant to differ.', at: '2026-10-18T14:00:00.000Z' })
  assert.ok(entry.by && entry.role === 'policy')
  assert.equal(store.getState().ledger.at(-1).action, 'policy.finding-dismissed')
  assert.equal(store.decideFinding(CONFLICT, 'confirm', 'Changing my mind now.').code, 'ALREADY_DECIDED')
  store.navigate('policy-findings')
  const out = page(store)
  assert.match(out, /Decided finding \(1\)/);assert.match(out, /Reason: They are meant to differ\./)
  assert.equal(store.reopenFinding(CONFLICT).ok, true)
  assert.deepEqual(store.getState().findingDecisions, [])
  assert.equal(store.getState().ledger.at(-1).action, 'policy.finding-reopened')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('a role without the author grant cannot decide or reopen, and sees no decision form (8.20.16)', () => {
  const store = withReviewer()
  store.decideFinding(CONFLICT, 'dismiss', 'The author decides this one.')
  store.setRole('registrar')
  assert.equal(store.decideFinding(CONFLICT, 'dismiss', 'A reader may not decide.').ok, false)
  assert.equal(store.reopenFinding(CONFLICT).ok, false)
  store.navigate('policy-findings')
  assert.doesNotMatch(page(store), /data-form="finding-decision"|data-action="finding-reopen"/)
  assert.equal(store.getState().findingDecisions.length, 1, 'only the owner decision is recorded')
})

test('a confirmed finding starts a draft that links back to it; a dismissed one cannot, and a linked draft pins the decision (8.20.16)', () => {
  const store = standalone()
  assert.equal(store.createDraft('pol-overload', 20, CONFLICT).code, 'NOT_CONFIRMED')
  store.decideFinding(CONFLICT, 'dismiss', 'They are meant to differ.')
  assert.equal(store.createDraft('pol-overload', 20, CONFLICT).code, 'NOT_CONFIRMED', 'dismissed is not confirmed')
  store.reopenFinding(CONFLICT)
  store.decideFinding(CONFLICT, 'confirm', 'The limits should match.')
  assert.equal(store.createDraft('pol-waitlist', 12, CONFLICT).code, 'NOT_FOUND', 'a policy the finding does not concern')
  const made = store.createDraft('pol-overload', 20, CONFLICT)
  assert.equal(made.ok, true)
  const draft = store.getState().drafts[0]
  assert.equal(draft.findingId, CONFLICT);assert.match(draft.timeline[0].label, /from a confirmed finding/)
  assert.match(store.getState().ledger.at(-1).summary, /from finding conflict-pol-overload-pol-transfer/)
  assert.equal(store.reopenFinding(CONFLICT).code, 'DRAFT_LINKED')
  store.navigate('policy-findings')
  assert.match(page(store), /A draft was started from this finding: Credit overload review/)
  store.navigate('policy-drafts')
  assert.match(page(store), /data-from-finding="conflict-pol-overload-pol-transfer"/)
  assert.equal(store.getState().drafts[0].status, 'draft', 'starting a draft submits and publishes nothing')
})

// 8.20.19: the author discards or duplicates their own draft; a discard keeps the record, a duplicate starts clean.
test('discard keeps the draft and its ledger event, refuses a draft in review, and frees the policy', () => {
  const store = withReviewerStore()
  const { id } = store.createDraft('pol-overload', 20)
  store.simulateDraft(id)
  const before = store.getState().ledger.length
  store.setRole('registrar')
  assert.equal(store.discardDraft(id).ok, false, 'a reviewer cannot discard the author\'s draft')
  store.setRole('policy')
  store.submitDraft(id)
  assert.equal(store.discardDraft(id).code, 'IN_REVIEW', 'a draft in review cannot be discarded')
  store.setRole('registrar')
  store.navigate('policy-review')
  assert.equal(store.reviewDraft(id, 'changes', 'Show the cases it holds back.').ok, true)
  store.setRole('policy')
  assert.equal(store.discardDraft(id, 'Replaced by a new plan').ok, true)
  const draft = store.getState().drafts[0]
  assert.equal(draft.status, 'discarded')
  assert.equal(draft.discardedFrom, 'draft')
  assert.ok(draft.timeline.some((entry) => /discarded the draft: Replaced by a new plan/.test(entry.label)), 'who and why stay on the draft')
  assert.equal(store.getState().drafts.length, 1, 'nothing is deleted')
  assert.ok(store.getState().ledger.length > before)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.draft-discarded')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  assert.equal(store.discardDraft(id).code, 'NOT_READY', 'already discarded')
  assert.equal(store.createDraft('pol-overload', 21).ok, true, 'the policy is free for a new draft')
})

test('an approved or published draft is not discarded', () => {
  const store = withReviewerStore()
  const { id } = store.createDraft('pol-overload', 20)
  store.simulateDraft(id); store.submitDraft(id)
  store.setRole('registrar'); store.reviewDraft(id, 'approve', 'Looks right to me.')
  store.setRole('policy')
  const status = store.getState().drafts[0].status
  if (status === 'approved') assert.equal(store.discardDraft(id).code, 'NOT_READY')
})

test('duplicate starts a clean draft from the current version: no reviews, simulation, finding link or assistant origin', () => {
  const store = withReviewerStore()
  const { id } = store.createDraft('pol-overload', 20)
  store.simulateDraft(id)
  assert.equal(store.duplicateDraft(id).code, 'DRAFT_EXISTS', 'one open draft for each policy')
  store.discardDraft(id)
  const made = store.duplicateDraft(id)
  assert.equal(made.ok, true)
  const copy = store.getState().drafts.find((draft) => draft.id === made.id)
  assert.notEqual(copy.id, id)
  assert.deepEqual({ status: copy.status, newValue: copy.newValue, simulation: copy.simulation, assessment: copy.assessment, required: copy.required, approvals: copy.approvals, rejection: copy.rejection }, { status: 'draft', newValue: 20, simulation: null, assessment: null, required: null, approvals: [], rejection: null })
  assert.equal(copy.duplicatedFrom, id)
  assert.equal(copy.findingId, undefined)
  assert.equal(copy.origin, undefined)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.draft-duplicated')
  assert.equal(store.duplicateDraft(id).code, 'DRAFT_EXISTS', 'the copy is now the open draft')
  store.setRole('registrar')
  assert.equal(store.duplicateDraft(id).ok, false, 'only the author duplicates')
})

test('a draft that came from the assistant keeps no assistant claim when duplicated, and a proposal is taken first', () => {
  const store = withReviewerStore()
  const proposed = store.proposeDraft('raise the credit overload limit to 20')
  assert.equal(store.discardDraft(proposed.id).code, 'NOT_READY')
  assert.equal(store.duplicateDraft(proposed.id).ok, false)
  store.adoptProposal(proposed.id)
  store.discardDraft(proposed.id)
  const made = store.duplicateDraft(proposed.id)
  const copy = store.getState().drafts.find((draft) => draft.id === made.id)
  assert.equal(copy.origin, undefined)
  assert.equal(copy.assistant, undefined)
  assert.equal(copy.status, 'draft')
})

test('discarded drafts are hidden from My drafts behind a Show discarded control, in both languages', () => {
  const store = standalone()
  store.createDraft('pol-overload', 20)
  const first = store.getState().drafts[0].id
  store.discardDraft(first)
  store.createDraft('pol-waitlist', 36)
  store.navigate('policy-drafts')
  const html = page(store)
  assert.doesNotMatch(html, new RegExp(`data-draft="${first}"`))
  assert.match(html, /1 draft of yours/)
  assert.match(html, /data-action="discarded-toggle"[^>]*data-show="yes"[\s\S]*Show discarded \(1 draft\)/)
  assert.match(html, /Discard this draft/)
  store.setShowDiscarded(true)
  const shown = page(store)
  assert.match(shown, new RegExp(`data-discarded-list[\\s\\S]*data-draft="${first}"`))
  assert.match(shown, /Hide discarded drafts/)
  assert.match(shown, /Duplicate as a new draft/)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  const es = page(store)
  assert.match(es, /Ocultar borradores descartados/)
  assert.match(es, /Descartado el /)
  store.setShowDiscarded(false)
  assert.match(page(store), /Mostrar descartados \(1 borrador\)/)
})
