import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderStudio, renderStudioBanner } from './views.js'
import { POLICIES, flaggedAt, proposalFromWords } from './policies.js'
import { POLICY_COPY, studioMessages } from './studio-copy.js'

// Step 8.20.5: the studio overview says what it is showing, who owns each policy, since when and what changed, in two languages.
const state = (preferences = {}, drafts = []) => ({ role: 'author', drafts, preferences, platform: { mode: 'live' }, policies: POLICIES.map((entry) => ({ id: entry.id, version: entry.version, value: entry.param.value })) })
const meta = { grants: { author: ['policy.author'], reviewer: ['policy.review'] } }
const page = (preferences, drafts, role = 'author') => toHtml(renderStudio({ ...state(preferences, drafts), role }, meta))

test('the banner says the data is synthetic and that nothing is published, in both languages', () => {
  assert.match(toHtml(renderStudioBanner(state())), /data-source="synthetic"[^>]*>Synthetic standalone demonstration; no server policy is published\./)
  assert.match(toHtml(renderStudioBanner(state({ language: 'es-US' }))), /Demostración independiente con datos sintéticos/)
})

test('every policy shows its owner, the date it took effect, recent changes and the replay at today\'s value', () => {
  const out = page()
  for (const owner of ['Provost office', 'Registrar', 'Enrollment office']) assert.match(out, new RegExp(`Owner: ${owner}`))
  assert.match(out, /Owner: Provost office\. In force since Aug 15, 2026\./)
  assert.match(out, /Aug 15, 2026: Policy author changed the value from 20 to 18 \(version 3\)\./)
  assert.match(out, /Sep 1, 2026: Policy author set the first value, 24 \(version 1\)\./)
  const overload = POLICIES[0]
  assert.match(out, new RegExp(`At the current limit, ${flaggedAt(overload, 18)} of 60 past load requests were held for review\\.`))
})

test('the guard badge is explained and the authority kinds have a plain gloss', () => {
  const out = page()
  assert.match(out, /Guard policy/)
  assert.match(out, /Every change needs two reviewers\./)
  assert.match(out, /Institution policy: applies across the whole institution/)
  assert.match(out, /Unit policy: applies to one department or office/)
})

test('Spanish shows the same screen with dates, numbers and plurals in Spanish', () => {
  const out = page({ language: 'es-US', locale: 'es-US' })
  assert.match(out, /Estudio de políticas/)
  assert.match(out, /Responsable: Registro académico\. Vigente/)
  assert.match(out, /Vigente desde 15 ago 2026\./)
  assert.match(out, /1 crédito|18 créditos/)
  assert.match(out, /Política de salvaguarda/)
  assert.match(out, /Iniciar un borrador/)
  assert.doesNotMatch(out, /Start a draft|Policies in force/)
})

test('the Spanish and English catalogs have the same keys, and no sample policy lacks wording in either language', () => {
  const ids = POLICIES.map((policy) => policy.id)
  for (const language of ['en', 'es']) assert.deepEqual(Object.keys(POLICY_COPY[language]).sort(), ids.slice().sort())
  for (const id of ids) {
    for (const field of ['replayTitle', 'now', 'after', 'preview', 'owner']) assert.ok(POLICY_COPY.en[id][field] && POLICY_COPY.es[id][field], `${id}.${field}`)
  }
  const en = studioMessages({}), es = studioMessages({ language: 'es-US' })
  for (const policy of POLICIES) for (const field of ['name', 'summary', 'objective', 'label']) assert.ok(es.policyText(policy)[field] && en.policyText(policy)[field])
  // Same message keys: ask for each in both languages; a missing Spanish key would fall back to English text.
  for (const key of ['banner', 'subAuthor', 'guardGloss', 'authority.unit', 'wordsHint', 'proposalNote', 'check.broken', 'needs']) {
    assert.notEqual(toHtml(es.m(key, { count: 2, words: 'x', top: 1 })), toHtml(en.m(key, { count: 2, words: 'x', top: 1 })), key)
  }
})

test('a draft proposed from words shows the words escaped, says only the value is applied and keeps the reviewer count', () => {
  const policy = POLICIES[1]
  const draft = { id: 'd1', policyId: policy.id, currentValue: 12, newValue: 20, status: 'simulated', approvals: [], required: 2, timeline: [], origin: 'words', statedChange: 'allow 20 <b>credits</b>', assessment: null, simulation: { total: 48, before: 5, after: 3, changed: 2, direction: 'looser' }, baseVersion: 2 }
  const out = page({}, [draft])
  assert.match(out, /data-origin="words"/)
  assert.match(out, /allow 20 &lt;b&gt;credits&lt;\/b&gt;/)
  assert.doesNotMatch(out, /<b>credits<\/b>/)
  assert.match(out, /Needs 2 reviewers\./)
  assert.match(out, /Only the value is applied/)
})

test('proposalFromWords finds the policy and the one number, and refuses anything else', () => {
  assert.deepEqual(proposalFromWords('allow 20 credits for seniors in good standing'), { policyId: 'pol-overload', value: 20, words: 'allow 20 credits for seniors in good standing' })
  assert.equal(proposalFromWords('accept 15 transfer credits without review').policyId, 'pol-transfer')
  assert.equal(proposalFromWords('give people 48 hours to answer a waitlist offer').value, 48)
  assert.equal(proposalFromWords('subir el límite de sobrecarga a 20').policyId, 'pol-overload')
  assert.equal(proposalFromWords('make it better'), null)
  assert.equal(proposalFromWords('change the overload limit'), null)
  assert.equal(proposalFromWords(''), null)
})
