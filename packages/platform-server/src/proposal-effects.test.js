import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { CAMPUS_POLICIES } from '../../../src/contracts/campus-policies.js'
import { EFFECT_KINDS, PROPOSAL_EFFECTS, WRITE_BACK, approvalNotice, proposalEffect } from './proposal-effects.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

// The PMO catalog says which modules are in the beta; it is read as data, not imported.
const catalog = JSON.parse(fs.readFileSync(new URL('../../pmo/data/catalog.generated.json', import.meta.url), 'utf8'))
const betaModules = new Set(catalog.modules.filter((module) => module.tags.includes('beta')).map((module) => module.id))
const betaProposals = catalog.capabilities.filter((unit) => betaModules.has(unit.module) && unit.effect === 'propose').map((unit) => unit.id)
const outsideBeta = catalog.capabilities.find((unit) => !betaModules.has(unit.module) && unit.effect === 'propose').id

test('every beta propose unit says what approving it does, and nothing else is listed', () => {
  assert.deepEqual(Object.keys(PROPOSAL_EFFECTS).sort(), [...betaProposals].sort())
  assert.equal(betaProposals.length, 38)
})

test('each entry is a record or an outbox, an outbox names who carries it out where, and write-back is decided per unit', () => {
  for (const [id, entry] of Object.entries(PROPOSAL_EFFECTS)) {
    assert.ok(EFFECT_KINDS.includes(entry.kind), id)
    assert.ok(WRITE_BACK.includes(entry.writeBack), id)
    if (entry.kind === 'outbox') {
      for (const field of ['recipient', 'system', 'target']) assert.ok(entry[field]?.length > 3, `${id} ${field}`)
    } else {
      assert.equal(entry.writeBack, 'none', `${id}: a recorded decision has nothing to write back`)
      assert.ok(entry.note?.length > 10 && !('recipient' in entry), id)
    }
  }
  const kinds = Object.values(PROPOSAL_EFFECTS).map((entry) => entry.kind)
  assert.equal(kinds.filter((kind) => kind === 'record').length, 18)
  assert.equal(kinds.filter((kind) => kind === 'outbox').length, 20)
})

test('the wording says what is recorded and what is not done, and never claims a change that approval does not make', () => {
  const claimsDone = /\b(has|have|had) been\b|\b(updated|changed|dropped|added|paid|processed|applied|completed|issued|cancelled|enrolled|registered)\b|\bimmediately\b|\binstantly\b/i
  for (const id of Object.keys(PROPOSAL_EFFECTS)) {
    const { notice, kind, recipient } = proposalEffect(id)
    assert.doesNotMatch(notice, claimsDone, `${id}: ${notice}`)
    assert.match(notice, /^Approving records this decision/, id)
    if (kind === 'outbox') {
      assert.ok(notice.includes(recipient), id)
      assert.match(notice, /to carry out in/, id)
      assert.match(notice, /It does not change .+ by itself\.$/, id)
    } else {
      assert.match(notice, /Nothing is sent to another system\.$/, id)
      assert.equal(recipient, undefined, id)
    }
  }
})

test('the notice is built from the table alone, so the table and the wording cannot disagree', () => {
  assert.equal(proposalEffect('highered.registration.registration-change').notice,
    "Approving records this decision and sends it to the registrar to carry out in the student information system. It does not change the student's schedule by itself.")
  assert.equal(approvalNotice({ kind: 'record', note: 'X is saved here.' }), 'Approving records this decision in HigherEd. X is saved here. Nothing is sent to another system.')
  assert.equal(proposalEffect(outsideBeta), null, 'a unit outside the beta shows no effect text')
  assert.equal(proposalEffect('not-a-unit'), null)
  assert.ok(Object.isFrozen(PROPOSAL_EFFECTS) && Object.isFrozen(proposalEffect('highered.reports.report-build')))
})

const academic = () => createHarness({ seedPolicies: [TEST_POLICIES[0], ...ACADEMIC_POLICIES] })

test('a proposal returns what approving it does, to the person who made it and in the list the approver sees', async () => {
  const h = academic()
  const made = await h.call('student-1', 'POST', '/v1/registration/registration-change', { body: { summary: 'Swap my section.' } })
  assert.equal(made.status, 202, JSON.stringify(made.body))
  const id = made.body.proposal.id
  const detail = (await h.call('student-1', 'GET', `/v1/platform/proposals/${id}`)).body.proposal
  assert.equal(detail.effects.length, 1)
  assert.deepEqual(detail.effects[0], proposalEffect('highered.registration.registration-change'))
  assert.match(detail.effects[0].notice, /sends it to the registrar/)
  assert.equal(detail.effects[0].recipient, 'the registrar')
  for (const who of ['student-1', 'admin-1']) {
    const entry = (await h.call(who, 'GET', '/v1/platform/proposals')).body.proposals.find((item) => item.id === id)
    assert.ok(entry, `${who} sees the proposal in the list`)
    assert.deepEqual(entry.effects, detail.effects, who)
  }
})

test('a recorded unit says so, and a proposal from outside the beta carries no effect text', async () => {
  const h = academic()
  const plan = await h.call('student-1', 'POST', '/v1/registration/schedule-plan', { body: { summary: 'Draft my fall schedule.' } })
  assert.equal(plan.status, 202, JSON.stringify(plan.body))
  const detail = (await h.call('student-1', 'GET', `/v1/platform/proposals/${plan.body.proposal.id}`)).body.proposal
  assert.equal(detail.effects[0].kind, 'record')
  assert.match(detail.effects[0].notice, /Nothing is sent to another system\.$/)
})

test('a proposal for a module outside the beta carries an empty list of effects, not a guess', async () => {
  const h = createHarness({ seedPolicies: [TEST_POLICIES[0], ...CAMPUS_POLICIES] })
  const made = await h.call('student-1', 'POST', '/v1/dining/plan-change', { body: { summary: 'Move to a smaller plan.' } })
  assert.equal(made.status, 202, JSON.stringify(made.body))
  const detail = (await h.call('student-1', 'GET', `/v1/platform/proposals/${made.body.proposal.id}`)).body.proposal
  assert.deepEqual(detail.effects, [])
})
