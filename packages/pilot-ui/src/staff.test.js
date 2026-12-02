import test from 'node:test'
import assert from 'node:assert/strict'
import { createPilotStore, interpret } from './store.js'
import { renderAppHtml } from './views.js'
import { THEME_IDS } from '@highered/shared-personalization'
import { ROLES, ROUTES } from './data.js'

const NOW = Date.parse('2026-10-18T14:00:00Z')
const makeStore = () => {
  let tick = 0
  return createPilotStore({ clock: () => new Date(NOW + (tick += 20_000)) })
}
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }
const render = (store) => renderAppHtml(store.getState())

/** Takes a looser overload change all the way to two approvals. */
const draftInReview = (store) => {
  as(store, 'policy')
  const { id } = store.createDraft('pol-overload', 20)
  assert.equal(store.simulateDraft(id).ok, true)
  assert.equal(store.submitDraft(id).ok, true)
  return id
}
const draftOf = (store, id) => store.getState().drafts.find((draft) => draft.id === id)

test('a looser policy change needs two reviewers, then the author can publish', () => {
  const store = makeStore()
  const id = draftInReview(store)
  assert.equal(draftOf(store, id).required, 2)

  as(store, 'registrar')
  assert.equal(store.reviewDraft(id, 'approve', 'Within norms').ok, true)
  assert.equal(draftOf(store, id).status, 'in-review')
  assert.equal(store.reviewDraft(id, 'approve', 'Again').code, 'ALREADY_REVIEWED')

  as(store, 'admin')
  assert.equal(store.reviewDraft(id, 'approve', 'Agreed').ok, true)
  assert.equal(draftOf(store, id).status, 'approved')

  as(store, 'policy')
  assert.equal(store.publishDraft(id).ok, true)
  const policy = store.getState().policies.find((entry) => entry.id === 'pol-overload')
  assert.equal(policy.value, 20)
  assert.equal(policy.version, 4)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.published')
})

test('the draft steps run in order and each role stays in its lane', () => {
  const store = as(makeStore(), 'policy')
  const { id } = store.createDraft('pol-overload', 20)
  assert.equal(store.submitDraft(id).code, 'NOT_SIMULATED')
  assert.equal(store.createDraft('pol-overload', 21).code, 'DRAFT_EXISTS')
  assert.equal(store.createDraft('pol-waitlist', 24).code, 'NO_CHANGE')
  assert.equal(store.createDraft('pol-waitlist', 500).code, 'OUT_OF_RANGE')
  store.simulateDraft(id)
  store.submitDraft(id)
  assert.equal(store.reviewDraft(id, 'approve', 'I wrote it').code, 'SEPARATION_OF_DUTIES', 'the author cannot review')
  assert.equal(store.publishDraft(id).code, 'NOT_READY')
  for (const role of ['student', 'advisor', 'auditor', 'executive']) {
    as(store, role)
    assert.equal(store.reviewDraft(id, 'approve', 'Looks fine').code, 'SEPARATION_OF_DUTIES', role)
    assert.equal(store.createDraft('pol-waitlist', 30).ok, false, role)
  }
})

test('a reviewer must give a reason, and a rejection stops the draft', () => {
  const store = makeStore()
  const id = draftInReview(store)
  as(store, 'registrar')
  assert.equal(store.reviewDraft(id, 'approve', ' ').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.reviewDraft(id, 'reject', 'Too loose').ok, true)
  assert.equal(draftOf(store, id).status, 'rejected')
  as(store, 'policy')
  assert.equal(store.publishDraft(id).code, 'NOT_READY')
})

test('changing the value after simulating forces a new simulation', () => {
  const store = as(makeStore(), 'policy')
  const { id } = store.createDraft('pol-overload', 20)
  store.simulateDraft(id)
  assert.equal(store.setDraftValue(id, 22).ok, true)
  assert.equal(draftOf(store, id).status, 'draft')
  assert.equal(store.submitDraft(id).code, 'NOT_SIMULATED')
})

test('a broken ledger pauses writes for everyone, and recovery restores them', () => {
  const store = makeStore()
  store.ask('Switch me to computer science and graduate by May 2029')
  assert.equal(store.getState().platform.mode, 'normal')

  as(store, 'admin')
  assert.equal(store.injectFault().ok, true)
  assert.equal(store.getState().platform.mode, 'degraded')
  assert.equal(store.getState().verification.ok, false)

  as(store, 'student')
  assert.equal(store.toggleConsent('ai-context:financial').code, 'LEDGER_INTEGRITY', 'turning on is paused')
  assert.equal(store.toggleConsent('records-release').ok, true, 'turning off still works')
  assert.equal(store.ask('Switch me to computer science and graduate by May 2029').ok, true)

  as(store, 'advisor')
  assert.equal(store.selectProposal('prop-seed-1').code, 'LEDGER_INTEGRITY')
  assert.equal(store.decide('prop-seed-1', 'approve', 'Fine').code, 'LEDGER_INTEGRITY')

  as(store, 'policy')
  assert.equal(store.createDraft('pol-overload', 20).code, 'LEDGER_INTEGRITY')

  as(store, 'admin')
  assert.equal(store.recover('').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.recover('Restored from the nightly backup').ok, true)
  assert.equal(store.getState().platform.mode, 'normal')
  assert.equal(store.getState().verification.ok, true)

  as(store, 'advisor')
  assert.equal(store.selectProposal('prop-seed-1').ok, true)
})

test('a failed integrity check by the auditor also pauses writes', () => {
  const store = makeStore()
  as(store, 'admin')
  store.injectFault()
  store.recover('Restore')
  as(store, 'auditor')
  assert.equal(store.verifyLedger().ok, true)
  assert.equal(store.getState().platform.mode, 'normal')
})

test('only the right roles can inject, recover, verify, preview or write', () => {
  const store = makeStore()
  for (const role of ['student', 'advisor', 'registrar', 'policy', 'executive']) {
    as(store, role)
    assert.equal(store.injectFault().code, 'POLICY_DENIED', role)
    assert.equal(store.verifyLedger().code, 'POLICY_DENIED', role)
  }
  as(store, 'admin')
  assert.equal(store.previewRetention().code, 'POLICY_DENIED')
  as(store, 'auditor')
  assert.equal(store.previewRetention().ok, true)
  for (const call of [() => store.createDraft('pol-overload', 20), () => store.decide('prop-seed-1', 'approve', 'Fine'), () => store.injectFault(), () => store.setScenario('aidPct', 40)]) {
    assert.equal(call().ok, false)
  }
  assert.equal(store.setAuditFilter('nonsense').code, 'UNKNOWN_FILTER')
  assert.equal(store.setAuditFilter('policy').ok, true)
})

test('the executive can send an intervention to the registrar, once', () => {
  const store = as(makeStore(), 'executive')
  assert.equal(store.setScenario('aidPct', 44).ok, true)
  assert.equal(store.getState().scenario.aidPct, 44)
  assert.equal(store.setScenario('aidPct', 9000).ok, true)
  assert.equal(store.getState().scenario.aidPct, 50, 'values are clamped')
  assert.equal(store.setScenario('bogus', 1).code, 'UNKNOWN_FIELD')

  const sent = store.proposeIntervention('int-bio')
  assert.equal(sent.ok, true)
  assert.equal(store.proposeIntervention('int-bio').code, 'ALREADY_PROPOSED')
  assert.equal(store.proposeIntervention('nope').code, 'NOT_FOUND')
  const proposal = store.getState().proposals.find((p) => p.interventionId === 'int-bio')
  assert.equal(proposal.approverRole, 'registrar')
  assert.equal(store.decide(proposal.id, 'approve', 'Self approve').code, 'POLICY_DENIED', 'requester cannot approve their own request')

  as(store, 'advisor')
  assert.equal(store.decide(proposal.id, 'approve', 'Not mine').code, 'POLICY_DENIED')
  assert.equal(store.selectProposal(proposal.id).code, 'POLICY_DENIED')

  as(store, 'registrar')
  assert.equal(store.selectProposal(proposal.id).ok, true)
  assert.equal(store.decide(proposal.id, 'approve', 'Rooms are available').ok, true)
  assert.equal(store.getState().proposals.find((p) => p.id === proposal.id).status, 'approved')
})

test('staff questions route to a screen the role can open', () => {
  assert.equal(interpret('show the ledger', 'auditor'), 'audit')
  assert.equal(interpret('is the platform healthy', 'admin'), 'ops')
  assert.equal(interpret('show policy drafts', 'policy'), 'studio')
  assert.equal(interpret('show the enrollment forecast', 'executive'), 'forecast')
  const store = as(makeStore(), 'auditor')
  store.ask('show the enrollment forecast')
  assert.match(store.getState().answer.title, /not part of your role/)
  store.ask('show the ledger')
  assert.equal(store.getState().answer.action.route, 'audit')
})

test('every role lands on a route it owns and every route renders', () => {
  const store = makeStore()
  assert.equal(Object.keys(ROLES).length, 10)
  for (const role of Object.keys(ROLES)) {
    as(store, role)
    assert.ok(ROUTES[role].some((item) => item.id === ROLES[role].landing), `${role} landing`)
    for (const item of ROUTES[role]) {
      assert.equal(store.navigate(item.id).ok, true, `${role}/${item.id}`)
      const html = render(store)
      assert.match(html, /<main/, `${role}/${item.id}`)
      assert.ok(!/undefined|\[object Object\]/.test(html), `${role}/${item.id} leaked a bad value`)
    }
  }
})

test('the role switcher lists every role, and the shared theme menu lists every theme', () => {
  const html = render(makeStore())
  assert.match(html, /<select id="role-select" data-change="role">/)
  assert.equal((html.match(/<option value="(student|advisor|registrar|policy|auditor|admin|executive|applicant|admissions|aid)"/g) || []).length, 10)
  assert.match(html, /<details class="theme-menu" id="theme-menu">/)
  assert.match(html, /<select id="theme-select" data-change="theme">/)
  assert.ok(html.indexOf('id="theme-menu"') < html.indexOf('</header>'), 'theme menu is in the header')
  assert.ok(!html.includes('theme-pick'), 'no pilot-owned theme picker remains')
  for (const id of THEME_IDS) assert.ok(html.includes(`<option value="${id}"`), id)
})

test('the studio shows progress steps, the reviewer rule, and the right actions per state', () => {
  const store = makeStore()
  const id = draftInReview(store)
  let html = render(store)
  assert.match(html, /aria-current="step"/)
  assert.match(html, /Policies in force/)
  assert.ok(html.includes(`draft-${id}`))
  as(store, 'registrar')
  store.navigate('studio')
  html = render(store)
  assert.match(html, /name="note"[^>]* required/)
})

test('the audit view withholds restricted details and labels the table', () => {
  const html = render(as(makeStore(), 'auditor'))
  assert.match(html, /<caption class="sr-only">Audit ledger/)
  assert.match(html, /Details withheld for your role/)
  assert.ok(!html.includes('Payload withheld'))
  assert.match(html, /data-action="verify-ledger"/)
  assert.match(html, /id="audit-filter"/)
})

test('operations shows service health and the fault controls; the banner appears for everyone when degraded', () => {
  const store = as(makeStore(), 'admin')
  let html = render(store)
  assert.match(html, /data-action="inject-fault"/)
  assert.ok(!html.includes('class="banner"'))
  store.injectFault()
  html = render(store)
  assert.match(html, /class="banner" role="alert"/)
  assert.match(html, /Open Operations/)
  assert.match(html, /id="recover-form"/)
  assert.match(html, /name="reason"[^>]* required/)
  html = render(as(store, 'student'))
  assert.match(html, /Changes are paused/)
  assert.ok(!html.includes('Open Operations'))
})

test('the forecast has labelled sliders and a recommendation that can be sent on', () => {
  const store = as(makeStore(), 'executive')
  store.setScenario('aidPct', 50)
  store.setScenario('outreach', 3)
  const html = render(store)
  assert.match(html, /id="sc-aid"[^>]*type="range"|type="range"[^>]*id="sc-aid"/)
  assert.match(html, /for="sc-aid"/)
  assert.match(html, /data-action="propose-intervention"/)
})

test('safeguard checks and dependents show on the draft card, and a failed check blocks submission', () => {
  const store = as(makeStore(), 'policy')
  const { id } = store.createDraft('pol-overload', 23)
  assert.equal(store.simulateDraft(id).ok, true)
  assert.equal(draftOf(store, id).assessment.blocking, true)
  assert.equal(store.submitDraft(id).code, 'INVARIANT_VIOLATION')
  assert.equal(draftOf(store, id).status, 'simulated')
  assert.match(render(store), /A safeguard check failed, so this change cannot be submitted/)
  assert.match(render(store), /data-check="guardrail" data-status="fail"/)

  assert.equal(store.setDraftValue(id, 20).ok, true)
  assert.equal(draftOf(store, id).assessment, null, 'editing the value clears the old report')
  store.simulateDraft(id)
  assert.equal(store.submitDraft(id).ok, true)
  as(store, 'registrar')
  store.navigate('studio')
  const html = render(store)
  assert.match(html, /Safeguard checks/)
  assert.match(html, /What depends on this rule/)
  assert.match(html, /Re-check 1 open case/)
  assert.match(html, /Institution policy\. Purpose:/)
})
