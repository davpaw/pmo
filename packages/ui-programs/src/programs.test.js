import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { toHtml } from '@highered/shared-ui'
import { renderProgramReviews } from './review-view.js'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { operationsModule } from '@highered/ui-operations'
import { committeeModule, curriculumLeadModule, deanModule, programsData } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [curriculumLeadModule, committeeModule, deanModule]
const standalone = () => createHost({ modules, clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }

const SMALL = 'CR-100'
const LARGE = 'CR-102'
const APPROVED = 'CR-103'

test('the programs module runs alone and opens on the revisions', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'curriculum-lead')
  assert.equal(store.getState().route, 'revisions')
  assert.match(page(store), /Revisions/)
  assert.equal(store.getState().reviewRules.deanFrom, 10)
})

test('every screen renders for every role and every revision', () => {
  const store = standalone()
  for (const [role, routes] of Object.entries(store.meta.routes)) {
    as(store, role)
    for (const revision of programsData().revisions()) {
      store.selectRevision(revision.id)
      for (const route of routes) {
        store.navigate(route.id)
        assert.ok(!/undefined|\[object Object\]|NaN/.test(page(store)), `${role}/${route.id}/${revision.id}`)
      }
    }
  }
})

test('impact shows counts, the catalog release and a modeled label, and never a student', () => {
  const store = standalone()
  store.selectRevision(LARGE)
  store.navigate('impact')
  const html = page(store)
  assert.match(html, /Modeled/)
  assert.match(html, /v2026\.08\.30/)
  assert.match(html, /fewer than 5/, 'a count under five is a band')
  assert.doesNotMatch(html, /\bS-\d|studentId/)
})

test('a change below the dean’s point goes to the committee, and the committee decides it', () => {
  const store = standalone()
  const sent = store.requestReview(SMALL)
  assert.equal(sent.ok, true)
  assert.equal(sent.approval.approverRole, 'curriculum-committee')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Fine').code, 'POLICY_DENIED', 'the lead cannot approve their own request')
  assert.equal(as(store, 'dean').decide(sent.proposalId, 'approve', 'Not mine').code, 'POLICY_DENIED', 'the dean is not the reviewer below the point')
  assert.match(page(as(store, 'curriculum-committee')), /Emergency Medicine/)
  assert.equal(store.decide(sent.proposalId, 'approve', 'Few students, clear benefit').ok, true)
  assert.match(page(as(store, 'curriculum-lead').navigate('revisions') && store), /Approved/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('a change at or above the dean’s point goes to the dean, not the committee', () => {
  const store = standalone()
  const sent = store.requestReview(LARGE)
  assert.equal(sent.ok, true)
  assert.equal(sent.approval.approverRole, 'dean')
  assert.equal(as(store, 'curriculum-committee').decide(sent.proposalId, 'approve', 'Looks fine').code, 'POLICY_DENIED')
  assert.equal(as(store, 'dean').decide(sent.proposalId, 'reject', 'Needs a longer lead time').ok, true)
  as(store, 'curriculum-lead').selectRevision(LARGE)
  assert.match(page(store.navigate('impact') && store), /declined/i)
})

test('an approver’s card shows counts only, with the release and the reason for the route', () => {
  const store = standalone()
  const sent = store.requestReview(LARGE)
  const proposal = store.getState().proposals.find((item) => item.id === sent.proposalId)
  assert.equal(proposal.approverRole, 'dean')
  assert.equal(proposal.impact['would newly need it'], '11')
  assert.equal(proposal.impact['already passed it'], 'fewer than 5')
  assert.ok(proposal.citations.some((item) => item.includes('v2026.08.30')))
  assert.ok(proposal.rationale.some((item) => /dean/.test(item)))
})

test('a revision already approved, or already waiting, is not sent again', () => {
  const store = standalone()
  assert.equal(store.requestReview(APPROVED).code, 'REVISION_CLOSED')
  assert.equal(store.requestReview(SMALL).ok, true)
  assert.equal(store.requestReview(SMALL).code, 'ALREADY_REQUESTED')
  assert.equal(store.requestReview('CR-0').code, 'NOT_FOUND')
})

test('only the dean moves the escalation point, within its ceiling, and each change is recorded', () => {
  const store = standalone()
  assert.equal(store.setDeanFrom(5).code, 'POLICY_DENIED', 'the lead cannot')
  assert.equal(as(store, 'curriculum-committee').setDeanFrom(1000).code, 'POLICY_DENIED', 'the committee cannot widen its own reach')
  as(store, 'dean')
  for (const bad of [101, -1, 2.5, Number.NaN]) assert.equal(store.setDeanFrom(bad).code, 'RULE_REJECTED', String(bad))
  assert.equal(store.getState().reviewRules.deanFrom, 10)
  const before = store.getState().ledger.length
  assert.equal(store.setDeanFrom(10).changed, false)
  assert.equal(store.getState().ledger.length, before, 'no change, no record')
  assert.equal(store.setDeanFrom(0).ok, true)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.review_rule_changed')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('the new point applies to new requests, and one already sent keeps its reviewer', () => {
  const store = standalone()
  const early = store.requestReview(SMALL)
  assert.equal(early.approval.approverRole, 'curriculum-committee')
  as(store, 'dean').setDeanFrom(0)
  as(store, 'curriculum-lead')
  const later = store.requestReview('CR-101')
  assert.equal(later.approval.approverRole, 'dean')
  assert.equal(store.getState().proposals.find((item) => item.id === early.proposalId).approverRole, 'curriculum-committee')
  as(store, 'dean').setDeanFrom(100)
  as(store, 'curriculum-lead')
  assert.equal(store.requestReview('CR-104').approval.approverRole, 'curriculum-committee')
})

test('the rule screen shows a form only to the dean', () => {
  const store = standalone()
  for (const role of ['curriculum-lead', 'curriculum-committee']) {
    assert.doesNotMatch(page(as(store, role).navigate('rules') && store), /data-form="rules-configure"/, role)
  }
  assert.match(page(as(store, 'dean').navigate('rules') && store), /data-form="rules-configure"/)
})

test('changes are paused while the audit record is unverified, and nothing is lost', () => {
  const store = createHost({ modules: [...modules, operationsModule], clock })
  assert.equal(as(store, 'admin').injectFault().ok, true)
  as(store, 'curriculum-lead')
  assert.equal(store.requestReview(SMALL).code, 'LEDGER_INTEGRITY')
  assert.equal(as(store, 'dean').setDeanFrom(3).code, 'LEDGER_INTEGRITY')
  assert.equal(store.getState().reviewRules.deanFrom, 10)
  assert.match(page(as(store, 'curriculum-lead').navigate('impact') && store), /Changes are paused/)
})

test('an unknown id is refused, not guessed', () => {
  const store = standalone()
  assert.equal(store.selectRevision('nope').code, 'NOT_FOUND')
})

test('the package writes nothing to the page directly and holds no colour values', () => {
  for (const name of readdirSync(new URL('.', import.meta.url)).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js'))) {
    const src = readFileSync(new URL(name, import.meta.url), 'utf8')
    assert.ok(!/\.innerHTML\s*=/.test(src), `${name} writes innerHTML`)
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(src.replace(/\/\/.*$/gm, '')), `${name} holds a colour value`)
  }
})

 test('program review reports unavailable data without invented counts or inactive controls', () => {
  const rendered = toHtml(renderProgramReviews())
  assert.match(rendered, /<h1>Review outcomes/)
  assert.match(rendered, /Program review data is not available/)
  assert.doesNotMatch(rendered, /<button|<form|<dd>\d+|Open review record/)
})
