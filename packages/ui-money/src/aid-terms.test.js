import test from 'node:test'
import { EXPLAIN } from './page-asks.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { accountsModule, aidDirectorModule, aidReviewerModule } from './index.js'
import { renderAidTerms } from './views.js'
import { AID_TERMS_MESSAGES } from './aid-terms-copy.js'

const EN = { platform: { mode: 'live' }, preferences: { language: 'en-US', locale: 'en-US', timeZone: 'UTC' } }
const ES = { platform: { mode: 'live' }, preferences: { language: 'es-US', locale: 'es-US', timeZone: 'UTC' } }
const unset = { timeframe: null, requirements: [], renewalTerms: {} }
const set = {
  timeframe: { maxAttemptedCredits: 180 },
  requirements: [{ id: 'major-credits', label: 'Major credits', source: { kind: 'counter', metric: 'earned', counterId: 'major' }, operator: 'gte', value: 30 }],
  renewalTerms: { Scholarship: { minGpa: 3, minPace: 80 }, Grant: { minPace: 75 } },
}
const provenance = {
  timeframe: { source: 'Satisfactory Academic Progress Policy 2026', effectiveFrom: '2026-08-24' },
  requirements: { 'major-credits': { source: 'Degree audit memo 12', effectiveFrom: '2026-08-24' } },
  renewalTerms: { Scholarship: { source: 'Scholarship terms', effectiveFrom: '2027-01-05' } },
}
const draw = (state, terms, provenance) => toHtml(renderAidTerms(state, { terms, provenance }))

test('each term shows its value, or an explicit not-set state with the consequence and where it is changed', () => {
  const out = draw(EN, unset, {})
  assert.equal((out.match(/data-term-value="unset"/g) || []).length, 3)
  assert.match(out, /No maximum timeframe is measured/)
  assert.match(out, /Only GPA and completion rate apply/)
  assert.match(out, /Every award uses the institution rule/)
  // 8.2.39: where the terms are set moved to the page explanation.
  assert.equal((out.match(/data-term-where/g) || []).length, 0)
  assert.match(EXPLAIN.aidTerms.messages['en-US'], /set in the institution policy data/)
  assert.ok(!/<form|<input|<textarea|<select/.test(out), 'read only')
  assert.ok((out.match(/<button/g) || []).length === (out.match(/data-action="navigate"/g) || []).length, 'the only buttons open another screen')
})

test('values carry the source and effective date only when the server supplies them, and say so when it does not', () => {
  const withData = draw(EN, set, provenance)
  assert.match(withData, /Aid stops after 180 credits attempted/)
  assert.match(withData, /Source: Satisfactory Academic Progress Policy 2026/)
  assert.match(withData, /In effect from Aug 24, 2026/)
  assert.match(withData, /Major credits: at least 30/)
  assert.match(withData, /<th scope="row">Scholarship<\/th><td>3\.00<\/td><td>80 percent<\/td>/)
  assert.match(withData, /<th scope="row">Grant<\/th><td>Institution rule<\/td><td>75 percent<\/td>/)
  assert.match(withData, /In effect from Jan 5, 2027/)
  const bare = draw(EN, set, {})
  assert.match(bare, /Source document: not supplied/)
  assert.match(bare, /Effective date: not supplied/)
  assert.ok(!/In effect from/.test(bare), 'no date is invented')
  assert.match(toHtml(renderAidTerms(EN, { terms: set })), /not supplied/, 'the policy data carries no provenance of its own')
})

test('counters and credits attempted have plain help, and skipped-not-failed sits at the head of the requirements', () => {
  const out = draw(EN, unset, {})
  // 8.2.39: the plain help left the screen; the page explanation returns it, in both languages.
  assert.match(EXPLAIN.aidTerms.messages['en-US'], /Credits attempted include withdrawn, failed and repeated courses/)
  assert.match(EXPLAIN.aidTerms.messages['en-US'], /skipped, never counted as failed/)
  assert.match(EXPLAIN.aidTerms.messages['es-US'], /nunca cuenta como incumplido/)
})

test('the screen is whole translated messages: same keys, Spanish text, locale formats, escaped records', () => {
  assert.deepEqual(Object.keys(AID_TERMS_MESSAGES['es-US']).sort(), Object.keys(AID_TERMS_MESSAGES['en-US']).sort())
  const es = draw(ES, set, provenance)
  assert.match(es, /Plazo máximo y condiciones de renovación/)
  assert.match(es, /La ayuda termina después de 180 créditos intentados/)
  assert.match(es, /En vigor desde 24 ago 2026/)
  assert.ok(!/Aid stops|Source:/.test(es))
  assert.match(draw(ES, unset, {}), /Sin definir/)
  const hostile = draw(EN, { ...set, renewalTerms: { '<img src=x onerror=alert(1)>': { minPace: 50 } } }, {})
  assert.ok(!/<img/.test(hostile))
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(readFileSync(new URL('./aid-terms-copy.js', import.meta.url), 'utf8').replace(/&#/g, '')), 'no hex colours')
})

test('the screen renders for the director in the host and states no student count it does not have', () => {
  const store = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock: () => new Date('2026-12-15T12:00:00Z') })
  assert.equal(store.setRole('aid-director').ok, true)
  store.navigate('aid-terms')
  const html = renderAppHtml(store.getState(), store.meta)
  assert.match(html, /Timeframe and renewal/)
  assert.doesNotMatch(html, /students each term affects/, '8.2.39: no student count is stated or promised')
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  assert.match(renderAppHtml(store.getState(), store.meta), /Plazo máximo/)
})
