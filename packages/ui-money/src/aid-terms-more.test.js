import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { accountsModule, aidDirectorModule, aidReviewerModule, AID_TERMS, renderAidTerms } from './index.js'
import { NEAR_LIMIT_PERCENT, TERMS_REQUEST_REASON_MAX, cleanTermsRequest, studentsNearLimit, termsAnswer } from './aid-terms-more.js'
import { eligibilityData } from './data.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const prefs = (language) => ({ language, locale: language, timeZone: 'UTC' })
const state = (language, role = 'aid-reviewer', extra = {}) => ({ platform: { mode: 'live' }, role, preferences: prefs(language), termsRequests: [], ...extra })
const rule = AID_TERMS.rule
const unset = { rule, timeframe: null, requirements: [], renewalTerms: {} }
const set = { rule, timeframe: { maxAttemptedCredits: 60 }, requirements: [{ id: 'major-credits', label: 'Major credits', source: { kind: 'counter', metric: 'earned', counterId: 'major' }, operator: 'gte', value: 30 }], renewalTerms: { Scholarship: { minGpa: 3, minPace: 80 } } }
const draw = (s, terms) => toHtml(renderAidTerms(s, { terms }))
// 8.2.39: the plain-words rule left the screen (budget); the assistant answer and the page explanation carry it.
const plain = (s, terms) => termsAnswer({ get: () => s }, terms).lines.join(' ')

test('when nothing is set the screen says the effect in plain words and what is still measured', () => {
  const out = plain(state('en-US'), unset)
  assert.match(out, /There is no limit on credits attempted, so nobody is stopped/)
  assert.match(out, /measured on a GPA of at least 2\.00 and a completion rate of at least 67 percent/)
  assert.match(out, /Every award renews under the same GPA and completion rate/)
  assert.match(draw(state('en-US'), unset), /No timeframe is set, so none are close/)
})

test('when set, the rules are written in plain words with examples from the values held', () => {
  const out = plain(state('en-US'), set)
  assert.match(out, /Aid also stops after 60 credits attempted\. For example, a student who has attempted 60 credits is within the limit and one who has attempted 61 is over it/)
  assert.match(out, /1 further requirement is also measured: Major credits/)
  assert.match(out, /For example, Scholarship renews only while the student keeps a GPA of at least 3\.00 and completes at least 80 percent/)
  const es = plain(state('es-US'), set)
  assert.match(es, /La ayuda también termina después de 60 créditos intentados/)
  assert.match(es, /Por ejemplo, Scholarship se renueva solo mientras/)
  assert.ok(!/Aid also stops|For example/.test(es))
})

test('students close to the limit are counted from the eligibility records and a small count is a floor', () => {
  const service = eligibilityData()
  const attempted = service.tables.students.map((student) => service.eligibilityFor(student.id).standing.attempted)
  const limit = Math.max(...attempted)
  const count = studentsNearLimit(limit)
  assert.equal(count, attempted.filter((value) => value >= limit * NEAR_LIMIT_PERCENT / 100).length)
  const out = draw(state('en-US'), { ...unset, timeframe: { maxAttemptedCredits: limit } })
  assert.match(out, count < 5 ? /Fewer than 5 students at 90% or more of the limit/ : /students at 90% or more of the limit/)
  const none = draw(state('en-US'), { ...unset, timeframe: { maxAttemptedCredits: 1000 } })
  assert.match(none, /No student at 90% or more of the limit/)
})

test('the screen names who changes the terms, per role', () => {
  assert.match(draw(state('en-US'), unset), /Only the aid director decides changes/)
  assert.match(draw(state('en-US', 'aid-director'), unset), /Reviewers write to you to ask for changes/)
  assert.match(draw(state('es-US'), unset), /Solo el director de ayuda decide los cambios/)
})

test('a drafted request is sent only after the person confirms it, and it changes no term', () => {
  const store = standalone()
  store.navigate('aid-terms')
  const terms = JSON.stringify(AID_TERMS)
  assert.equal(store.sendTermsRequest().code, 'TERMS_REQUEST_NOT_CONFIRMED', 'nothing to send before a draft')
  assert.equal(store.draftTermsRequest({ topic: 'timeframe', reason: 'Our <b>limit</b> is too tight' }).ok, true)
  assert.equal(store.getState().termsRequests.length, 0, 'a draft sends nothing')
  assert.match(page(store), /Draft request to the aid director/)
  assert.match(page(store), /Our &lt;b&gt;limit&lt;\/b&gt; is too tight/)
  assert.equal(store.sendTermsRequest().code, 'TERMS_REQUEST_NOT_CONFIRMED', 'not sent without the confirmation step')
  assert.equal(store.getState().termsRequests.length, 0)
  assert.equal(store.askSendTermsRequest().ok, true)
  assert.match(page(store), /Send this request to the aid director\? No term changes\./)
  assert.equal(store.cancelTermsRequest().ok, true)
  assert.equal(store.sendTermsRequest().code, 'TERMS_REQUEST_NOT_CONFIRMED', 'a cancelled confirmation does not send')
  store.askSendTermsRequest()
  const proposals = store.getState().proposals.length
  assert.equal(store.sendTermsRequest().ok, true)
  const [sent] = store.getState().termsRequests
  assert.deepEqual([sent.topic, sent.reason], ['timeframe', 'Our <b>limit</b> is too tight'])
  assert.match(page(store), /Request sent to the aid director\. No term was changed\./)
  assert.equal(JSON.stringify(AID_TERMS), terms)
  assert.equal(store.getState().proposals.length, proposals, 'no proposal, rule or award is created')
  assert.ok(store.getState().audit?.some?.((entry) => /terms_request_sent/.test(JSON.stringify(entry))) ?? JSON.stringify(store.getState()).includes('eligibility.terms_request_sent'), 'the send is recorded')
  store.setRole('aid-director')
  store.navigate('aid-terms')
  assert.match(page(store), /Requests from reviewers[\s\S]*Our &lt;b&gt;limit&lt;\/b&gt; is too tight/)
  assert.ok(!/data-form="terms-request"/.test(page(store)), 'the director has no draft form')
  assert.equal(store.draftTermsRequest({ topic: 'timeframe', reason: '' }).code, 'POLICY_DENIED')
})

test('a request with an unknown topic or an over-long reason is refused', () => {
  const store = standalone()
  assert.equal(cleanTermsRequest({ topic: 'gpa', reason: '' }), null)
  assert.equal(cleanTermsRequest({ topic: 'renewal', reason: 'x'.repeat(TERMS_REQUEST_REASON_MAX + 1) }), null)
  assert.equal(store.draftTermsRequest({ topic: 'gpa', reason: '' }).code, 'TERMS_REQUEST_REJECTED')
  store.navigate('aid-terms')
  assert.match(page(store), /data-request-error/)
  assert.equal(store.getState().termsRequestDraft, null)
})

test('the assistant explains the terms in plain words and opens the screen; it drafts and sends nothing', () => {
  const store = standalone()
  store.ask('What is the maximum timeframe for a student?')
  const answer = store.getState().answer
  assert.match(answer.title, /Timeframe and renewal terms/)
  assert.match(answer.lines.join(' '), /There is no limit on credits attempted/)
  assert.match(answer.lines.join(' '), /Only the aid director decides changes/)
  assert.equal(answer.action.route, 'aid-terms')
  assert.equal(store.getState().termsRequests.length, 0)
  assert.equal(store.getState().termsRequestDraft, null)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  store.ask('¿Cuál es el plazo máximo?')
  assert.match(store.getState().answer.lines.join(' '), /No hay límite de créditos intentados/)
})

test('the new copy is escaped, tokenised and the role-visible pieces render without errors', () => {
  const store = standalone()
  store.navigate('aid-terms')
  const out = page(store)
  assert.ok(!/undefined|\[object Object\]|NaN/.test(out))
  assert.equal(out.match(/<h1/g).length, 1)
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(readFileSync(new URL('./aid-terms-more.js', import.meta.url), 'utf8')))
})
