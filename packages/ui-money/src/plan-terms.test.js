import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { DEFAULT_PLAN_TERMS } from '@highered/finance-operations'
import { accountsModule, aidDirectorModule, aidReviewerModule, financeData } from './index.js'
import { PLAN_TERMS_MESSAGES } from './plan-terms-copy.js'
import { BAND_EDGES_CENTS, balanceBands, bandOf, planTermIssues, termsFromFields } from './plan-terms.js'

const clock = () => new Date('2026-12-15T12:00:00Z')
const host = () => { const store = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock }); assert.equal(store.setRole('student-accounts').ok, true); store.navigate('plan-terms'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const visible = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const typed = (store, maxInstallments, minBalance, reason = '') => store.draftPlanTerms({ maxInstallments, minBalance, reason })

test('the modeled effect updates before saving and is one sentence with placeholders', () => {
  const store = host()
  const { considered, text0 } = (() => { const out = visible(page(store)); return { considered: Number(/Of (\d+) accounts? without a plan/.exec(out)[1]), text0: out } })()
  assert.match(text0, /under the terms in force, against \d+ under the starting terms/)
  assert.ok(!/data-terms-delta/.test(page(store)), 'nothing is typed yet, so no preview')
  typed(store, '6', '2000')
  const direct = financeData().termsImpact(DEFAULT_PLAN_TERMS, { maxInstallments: 6, minBalanceCents: 200000 })
  assert.notEqual(direct.after, direct.before, 'the fixture shows a real change')
  const out = visible(page(store))
  assert.match(out, new RegExp(`Of ${considered} accounts without a plan, ${direct.after} could be offered a plan under the terms you typed, against ${direct.before} under the terms in force\\.`))
  assert.match(out, new RegExp(`${direct.before - direct.after} fewer accounts? could be offered a plan`))
  assert.match(page(store), /data-terms-effect="preview"/)
  assert.equal(store.getState().planTerms.maxInstallments, 4, 'typing saves nothing')
  assert.equal(store.getState().planTermsChanges.length, 0)
  typed(store, '4', '500')
  assert.match(visible(page(store)), /does not change who could be offered a plan/)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  assert.match(visible(page(store)), /podrían recibir una oferta de plan con las condiciones escritas, frente a \d+ con las condiciones vigentes/)
})

test('saving records who, when, and the old and new values, and shows them in the history', () => {
  const store = host()
  assert.match(visible(page(store)), /The terms have not been changed since the starting terms/)
  assert.match(visible(page(store)), /These are the starting terms\. Nobody has changed them yet\./)
  const ledger = store.getState().ledger.length
  assert.equal(store.setPlanTerms({ maxInstallments: 6, minBalanceCents: 20000 }, '  Smaller balances need help  ').changed, true)
  const [change] = store.getState().planTermsChanges
  assert.deepEqual(Object.keys(change).sort(), ['after', 'at', 'before', 'by', 'id', 'reason'])
  assert.match(change.by, /\(.+\)/)
  assert.equal(change.at, '2026-12-15T12:00:00.000Z')
  assert.deepEqual(change.before, { maxInstallments: 4, minBalanceCents: 50000 })
  assert.deepEqual(change.after, { maxInstallments: 6, minBalanceCents: 20000 })
  assert.equal(change.reason, 'Smaller balances need help')
  const entry = store.getState().ledger.at(-1)
  assert.equal(store.getState().ledger.length, ledger + 1)
  assert.equal(entry.action, 'policy.plan_terms_changed')
  assert.match(entry.summary, /from 4 installments over \$500 to 6 over \$200\. Reason: Smaller balances need help/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  store.navigate('plan-terms')
  const out = visible(page(store))
  assert.match(out, /installments from 4 to 6, smallest balance from \$500 to \$200/)
  assert.match(out, /Reason: Smaller balances need help/)
  assert.match(out, /Last changed by .+ on Dec 15, 2026, 12:00 PM/)
  assert.match(out, /Up to 6 installments, for balances of \$200 or more/)
  assert.equal(store.setPlanTerms({ maxInstallments: 3 }).changed, true)
  assert.equal(store.getState().planTermsChanges.length, 2)
  assert.equal(store.getState().planTermsChanges[0].after.maxInstallments, 3, 'newest first')
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  assert.match(visible(page(store)), /Historial de cambios/)
  assert.match(visible(page(store)), /el 15 dic 2026/)
})

test('values outside 2 to 10 installments, or above $5,000, are refused with a clear reason and nothing is saved', () => {
  const store = host()
  const ledger = store.getState().ledger.length
  for (const [fields, code, reason] of [
    [['11', '500'], 'installments', /Installments must be a whole number from 2 to 10\. Nothing was saved\./],
    [['1', '500'], 'installments', /from 2 to 10/],
    [['2.5', '500'], 'installments', /from 2 to 10/],
    [['', '500'], 'installments', /from 2 to 10/],
    [['4', '5001'], 'balance-over', /cannot be more than \$5,000\. Nothing was saved\./],
    [['4', '-1'], 'balance-invalid', /as a number of dollars, \$0 or more/],
    [['4', ''], 'balance-invalid', /as a number of dollars/],
  ]) {
    const result = store.setPlanTerms(termsFromFields({ maxInstallments: fields[0], minBalance: fields[1] }), 'why')
    assert.equal(result.code, 'PLAN_TERMS_REJECTED', JSON.stringify(fields))
    assert.deepEqual(store.getState().planTermsIssues.slice(0, 1), [code])
    const out = page(store)
    assert.match(out, new RegExp(`data-terms-issue="${code}"`))
    assert.match(visible(out), reason)
    assert.match(visible(out), /These values cannot be saved, so no effect is shown/)
  }
  assert.deepEqual(store.getState().planTerms, DEFAULT_PLAN_TERMS)
  assert.equal(store.getState().ledger.length, ledger)
  assert.equal(store.getState().planTermsChanges.length, 0)
  assert.match(page(store), /value="0"|value="4"/)
  assert.equal(store.setPlanTerms(termsFromFields({ maxInstallments: '10', minBalance: '5000' })).changed, true, 'the limits themselves are allowed')
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  store.setPlanTerms(termsFromFields({ maxInstallments: '11', minBalance: '5000' }))
  assert.match(visible(page(store)), /Las cuotas deben ser un número entero de 2 a 10\. No se guardó nada\./)
})

test('typed values that cannot be saved show the reason before saving', () => {
  const store = host()
  typed(store, '12', '600')
  assert.match(visible(page(store)), /from 2 to 10/)
  assert.match(page(store), /data-terms-effect="refused"/)
  typed(store, '5', '9000')
  assert.match(visible(page(store)), /cannot be more than \$5,000/)
})

test('it says that no other approver is needed, and only student accounts may draft or save', () => {
  const store = host()
  assert.match(visible(page(store)), /No other approver is needed/)
  const director = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock })
  assert.equal(director.draftPlanTerms({ maxInstallments: '6', minBalance: '1' }).code, 'POLICY_DENIED')
})

test('balances are grouped in bands that add up to the accounts considered, with the smallest balance marked', () => {
  const store = host()
  const bands = balanceBands(financeData())
  const considered = financeData().termsImpact(DEFAULT_PLAN_TERMS, DEFAULT_PLAN_TERMS).accountsConsidered
  assert.equal(bands.length, BAND_EDGES_CENTS.length)
  assert.equal(bands.reduce((sum, band) => sum + band.accounts, 0), considered)
  assert.equal(bandOf(bands, 50000), 3)
  assert.equal(bandOf(bands, 0), 0)
  assert.equal(bandOf(bands, 500000), 6)
  const out = page(store)
  assert.equal((out.match(/data-band-marked/g) || []).length, 1)
  assert.match(out, /data-band="50000" data-band-marked/)
  assert.equal((out.match(/<meter /g) || []).length, bands.length)
  assert.match(visible(out), /Under \$100/)
  assert.match(visible(out), /\$2,000 to \$4,999/)
  assert.match(visible(out), /\$5,000 or more/)
  typed(store, '4', '100')
  assert.match(page(store), /data-band="10000" data-band-marked/, 'the mark follows what is typed')
})

test('the assistant models a what-if in words, fills the fields, and saves nothing', () => {
  const store = host()
  const ledger = store.getState().ledger.length
  assert.equal(store.ask('what if the minimum were 250').ok, true)
  const answer = store.getState().answer
  assert.match(answer.lines[0], /a smallest balance of \$250, \d+ of \d+ accounts without a plan could be offered a plan, against \d+ under the terms in force\./)
  assert.match(answer.lines[1], /Nothing is saved until you review them/)
  assert.equal(answer.action.route, 'plan-terms')
  assert.deepEqual(store.getState().planTermsDraft, { maxInstallments: '4', minBalance: '250', reason: '' })
  assert.deepEqual(store.getState().planTerms, DEFAULT_PLAN_TERMS)
  assert.equal(store.getState().ledger.length, ledger, 'the assistant writes nothing')
  store.navigate('plan-terms')
  assert.match(page(store), /value="250"/)
  assert.match(visible(page(store)), /under the terms you typed/)
  store.ask('what if the plan had 12 installments')
  assert.match(store.getState().answer.lines[0], /These values cannot be saved: installments must be a whole number from 2 to 10/)
  assert.match(page(store), /data-terms-issue="installments"/)
  store.ask('change the installments')
  assert.equal(store.getState().answer.action.route, 'plan-terms', 'an ordinary question still opens the screen')
  assert.equal(store.getState().planTermsChanges.length, 0)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  store.ask('qué pasa si el mínimo fuera 300')
  assert.match(store.getState().answer.lines[0], /saldo mínimo de \$300/)
  assert.equal(store.getState().planTermsDraft.minBalance, '300')
})

test('the issue codes match the limits, and the catalog has the same keys in both languages', () => {
  assert.deepEqual(planTermIssues({ maxInstallments: 2, minBalanceCents: 0 }), [])
  assert.deepEqual(planTermIssues({ maxInstallments: 10, minBalanceCents: 500000 }), [])
  assert.deepEqual(planTermIssues({ maxInstallments: 11, minBalanceCents: 500001 }), ['installments', 'balance-over'])
  assert.deepEqual(Object.keys(PLAN_TERMS_MESSAGES['es-US']).sort(), Object.keys(PLAN_TERMS_MESSAGES['en-US']).sort())
  for (const [key, text] of Object.entries(PLAN_TERMS_MESSAGES['es-US'])) assert.notEqual(text, PLAN_TERMS_MESSAGES['en-US'][key], `${key} is translated`)
  const view = readFileSync(new URL('./views.js', import.meta.url), 'utf8')
  assert.ok(!/Between \$\{count\.min\}/.test(view), 'the old fragment sentence is gone')
})
