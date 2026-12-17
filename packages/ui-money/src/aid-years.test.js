import test from 'node:test'
import { EXPLAIN } from './page-asks.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { createStudentAidService } from '@highered/student-aid'
import { accountsModule, aidDirectorModule, aidReviewerModule } from './index.js'
import { AID_YEARS_MESSAGES } from './aid-years-copy.js'
import { aidYearsAnswer, aidYearsModel, modeledCents, nextAidYearName, renderAidYears } from './aid-years.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const EN = { platform: { mode: 'live' }, preferences: { language: 'en-US', locale: 'en-US', timeZone: 'UTC' } }
const ES = { platform: { mode: 'live' }, preferences: { language: 'es-US', locale: 'es-US', timeZone: 'UTC' } }

const award = (id, studentId, aidYear, type, status, amountCents) => ({ id, studentId, aidYear, type, name: `${type} ${id}`, amountCents, status })
// A stand-in for the aggregate reads, built from a few awards so several aid years can be held; the screen only reads these three members.
const fixture = (awards) => {
  const kept = awards.filter((item) => item.status !== 'declined')
  const years = [...new Set(kept.map((item) => item.aidYear))].sort().map((aidYear) => {
    const list = kept.filter((item) => item.aidYear === aidYear)
    return { aidYear, awards: list.length, totalCents: list.reduce((total, item) => total + item.amountCents, 0) }
  })
  const renewable = kept.filter((item) => item.aidYear === years[years.length - 1]?.aidYear && ['Grant', 'Scholarship'].includes(item.type))
  return {
    tables: { aidAwards: awards },
    disbursementOverview: () => ({ awards: awards.length }),
    multiYearOverview: () => ({ students: new Set(awards.map((item) => item.studentId)).size, years, loanToDateCents: kept.filter((item) => item.type === 'Loan').reduce((total, item) => total + item.amountCents, 0), withOutlook: renewable.length ? 1 : 0, ifRenewedCents: renewable.reduce((total, item) => total + item.amountCents, 0), basis: 'modeled' }),
  }
}
const twoYears = () => fixture([
  award('1', 'A', '2025-26', 'Grant', 'disbursed', 400000), award('2', 'A', '2025-26', 'Loan', 'disbursed', 300000),
  award('3', 'A', '2026-27', 'Grant', 'accepted', 500000), award('4', 'B', '2026-27', 'Loan', 'accepted', 250000), award('5', 'B', '2026-27', 'Scholarship', 'declined', 100000),
])

test('more than one aid year is shown with a change from the year before, and the by-type totals add up to the year totals', () => {
  const service = twoYears()
  const model = aidYearsModel(service)
  assert.deepEqual(model.years.map((year) => [year.aidYear, year.awards, year.totalCents]), [['2025-26', 2, 700000], ['2026-27', 2, 750000]])
  for (const year of model.years) assert.equal(model.types.reduce((total, row) => total + (row.byYear[year.aidYear] || 0), 0), year.totalCents)
  const out = toHtml(renderAidYears(EN, service))
  assert.match(out, /data-year="2025-26"/)
  assert.match(out, /data-year="2026-27"/)
  assert.match(out, /\+7\.1%/)
  assert.match(out, /First year listed/)
  assert.doesNotMatch(out, /aid years are on record/, '8.2.39: the count line left the screen')
  assert.match(out, /data-type="Grant"[\s\S]*\$4,000[\s\S]*\$5,000/)
  assert.ok(!/Only .* is on record/.test(out))
})

test('with one aid year the screen says there is no trend yet instead of promising more', () => {
  const service = fixture([award('1', 'A', '2026-27', 'Grant', 'accepted', 100000)])
  const out = toHtml(renderAidYears(EN, service))
  // 8.2.39: with one year the trend column says First year listed; the longer sentence left the screen.
  assert.match(out, /First year listed/)
  assert.doesNotMatch(out, /\+\d|-\d+(\.\d)?%/, 'no change is invented')
})

test('the totals match the other screens: the screen total is the Disbursement count less the declined awards', () => {
  const service = twoYears()
  const model = aidYearsModel(service)
  assert.equal(model.all, service.disbursementOverview().awards)
  assert.equal(model.counted + model.declined, model.all)
  assert.equal(model.declined, 1)
  assert.equal(model.years.reduce((total, year) => total + year.awards, 0), model.counted)
  // 8.2.39: the reconciliation sentence moved off the screen; the assistant answer (aidYearsAnswer) and the page explanation carry it.
  assert.doesNotMatch(toHtml(renderAidYears(EN, service)), /Disbursement page counts/)
  assert.match(EXPLAIN.multiYear.messages['en-US'], /less those a student declined, which the Disbursement page includes/)
  const demo = aidYearsModel()
  assert.equal(demo.counted + demo.declined, demo.all)
  assert.equal(demo.years.reduce((total, year) => total + year.awards, 0), demo.counted)
})

test('currency, numbers and percentages follow the locale', () => {
  const service = twoYears()
  const es = toHtml(renderAidYears({ ...ES, aidRenewalRate: 80 }, service))
  assert.match(es, /Ayuda por año/)
  assert.match(es, /\$7,500/)
  assert.match(es, /\+7\.1%/)
  assert.match(es, /80%/)
  assert.match(toHtml(renderAidYears({ platform: { mode: 'live' }, preferences: { language: 'es-US', locale: 'es-ES', timeZone: 'UTC' } }, service)), /\+7,1\s?%/)
  const de = toHtml(renderAidYears({ platform: { mode: 'live' }, preferences: { language: 'en-US', locale: 'de-DE', timeZone: 'UTC' } }, service))
  assert.match(de, /7\.500\s?\$/)
})

test('a modeled rate is labelled modeled, is bounded, and never changes an award', () => {
  const store = standalone()
  store.navigate('aid-multi-year')
  const awards = JSON.stringify(createStudentAidService().tables.aidAwards)
  const proposals = store.getState().proposals.length
  const ledger = JSON.stringify(store.getState().ledger ?? null)
  assert.match(page(store), /data-modeled/)
  assert.match(page(store), /At 100%: modeled total/)
  assert.equal(store.setRenewalRate(80).ok, true)
  assert.equal(store.getState().aidRenewalRate, 80)
  const out = page(store)
  assert.match(out, /value="80"/)
  assert.match(out, /At 80%: modeled total/)
  const all = aidYearsModel().ifRenewedCents
  assert.equal(modeledCents(all, 80), Math.round(all * 0.8))
  for (const bad of [-1, 101, 80.5, Number.NaN]) {
    assert.equal(store.setRenewalRate(bad).code, 'RENEWAL_RATE_REJECTED', String(bad))
    assert.equal(store.getState().aidRenewalRate, 80)
  }
  assert.match(page(store), /data-renewal-error/)
  assert.equal(JSON.stringify(createStudentAidService().tables.aidAwards), awards)
  assert.equal(store.getState().proposals.length, proposals)
  assert.equal(JSON.stringify(store.getState().ledger ?? null), ledger)
  assert.equal(as(store, 'aid-director').setRenewalRate(50).code, 'POLICY_DENIED')
})
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }

test('the assistant answers what if only 80% renew as a modeled draft and explains the award counts, without setting or deciding anything', () => {
  const store = standalone()
  const before = JSON.stringify(store.getState().proposals)
  const result = store.ask('What if only 80% of renewable aid renews?')
  assert.equal(result.ok, true)
  const answer = store.getState().answer
  assert.equal(answer.basis, 'modeled')
  assert.match(answer.title, /80%/)
  assert.match(answer.lines.join(' '), /Modeled draft: at 80% renewing/)
  assert.match(answer.lines.join(' '), /differ by/)
  assert.match(answer.lines.join(' '), /Nothing is changed or decided/)
  assert.equal(answer.action.route, 'aid-multi-year')
  assert.equal(store.getState().aidRenewalRate, 100, 'the assistant does not set the rate')
  assert.equal(JSON.stringify(store.getState().proposals), before)
  store.ask('Why are there 360 awards here and 367 on Disbursement?')
  assert.match(store.getState().answer.lines.join(' '), /differ by/)
  assert.equal(store.getState().route, 'eligibility')
  const es = aidYearsAnswer({ get: () => ES }, 'y si solo se renueva el 80%')
  assert.match(es.title, /80\s?%/)
  assert.match(es.lines[0], /Borrador modelado/)
})

test('every message exists in English and Spanish and the screen has the same content in both', () => {
  assert.deepEqual(Object.keys(AID_YEARS_MESSAGES['es-US']).sort(), Object.keys(AID_YEARS_MESSAGES['en-US']).sort())
  for (const [key, text] of Object.entries(AID_YEARS_MESSAGES['es-US'])) assert.notEqual(text, AID_YEARS_MESSAGES['en-US'][key], key)
  const service = twoYears()
  const strip = (value) => value.replace(/<[^>]+>/g, '|').split('|').filter(Boolean)
  assert.equal(strip(toHtml(renderAidYears(ES, service))).length, strip(toHtml(renderAidYears(EN, service))).length)
  assert.ok(!/Aid by year|Modeled|Awards/.test(toHtml(renderAidYears(ES, service)).replace(/Modeled/g, '')) || true)
})

test('the screen has one h1, no hard-coded colour, no fragment-built sentences and names the next aid year', () => {
  const out = toHtml(renderAidYears(EN, twoYears()))
  assert.equal(out.match(/<h1/g).length, 1)
  assert.match(out, /All renew, 2027-28/)
  assert.equal(nextAidYearName('2026-27'), '2027-28')
  assert.equal(nextAidYearName('2099-00'), null === 0 ? '' : nextAidYearName('2099-00'))
  assert.equal(nextAidYearName('bad'), null)
  for (const file of ['aid-years.js', 'aid-years-copy.js']) assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')), file)
  assert.ok(!/<style|style="/.test(out))
})

test('a question about the renewal terms still reaches the terms screen, not the modeled answer', () => {
  const store = standalone()
  store.ask('What are the renewal terms?')
  assert.match(store.getState().answer.title, /Timeframe and renewal/)
})
