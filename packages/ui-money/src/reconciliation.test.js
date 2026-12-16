import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { RECONCILIATION_KINDS } from '@highered/finance-operations'
import { toHtml } from '@highered/shared-ui'
import { accountsModule, aidDirectorModule, aidReviewerModule, explainReconciliation, financeData, renderReconciliation } from './index.js'
import { MISMATCH_KINDS, RECONCILIATION_MESSAGES, REVIEW_KINDS } from './reconciliation-copy.js'

const clock = () => new Date('2026-12-15T12:00:00Z')
const host = () => { const store = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock }); assert.equal(store.setRole('student-accounts').ok, true); store.navigate('reconciliation'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const visible = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const figures = (counts = {}, awardsChecked = true) => ({
  asOf: '2026-12-10T09:30:00.000Z', accounts: 389, accountsWithExceptions: Object.values(counts).filter(Boolean).length, awardsChecked,
  ledger: { chargesCents: 588890000, aidCents: 51370000, paymentsCents: 399869800, otherCreditsCents: 0, balanceCents: 137650200 },
  byKind: Object.fromEntries(RECONCILIATION_KINDS.map((kind) => [kind, { accounts: counts[kind]?.[0] ?? 0, differenceCents: counts[kind]?.[1] ?? 0 }])),
})
const draw = (store, result) => toHtml(renderReconciliation(store.getState(), { result }))
const rowOf = (out, kind) => new RegExp(`<tr data-kind="${kind}"[^>]*>(.*?)</tr>`, 's').exec(out)?.[1]

test('each check shows its count, amount and meaning in separate elements, with no run-together text', () => {
  const store = host()
  const out = page(store)
  assert.equal((out.match(/<h1/g) || []).length, 1)
  for (const kind of RECONCILIATION_KINDS) {
    const row = rowOf(out, kind)
    assert.ok(row, kind)
    for (const part of ['data-check-label', 'data-check-count', 'data-check-amount', 'data-check-meaning', 'data-check-next']) assert.ok(row.includes(part), `${kind}: ${part}`)
  }
  assert.ok(!/accounts?\d|\d accounts, \$/.test(visible(out)), 'count and amount are not run together')
  assert.match(visible(out), /Aid disbursed but not on the account/)
  assert.match(out, /data-reconciliation/)
})

test('credit balances are listed apart from the mismatches, and the all-agree state is stated', () => {
  const store = host()
  const out = page(store)
  assert.match(out, /data-recon-agree/)
  assert.match(visible(out), /All records agree\./)
  const checks = out.slice(out.indexOf('data-recon-checks'), out.indexOf('data-recon-review'))
  assert.ok(!checks.includes('data-kind="credit-balance"'))
  assert.equal((checks.match(/<tr data-kind=/g) || []).length, MISMATCH_KINDS.length)
  assert.ok(out.slice(out.indexOf('data-recon-review')).includes('data-kind="credit-balance"'))
  assert.match(draw(store, figures({ 'credit-balance': [2, 5000] })), /data-recon-agree/, 'a credit alone is not a mismatch')
  assert.doesNotMatch(draw(store, figures({ 'plan-payments-differ': [1, 100] })), /data-recon-agree/)
  assert.match(draw(store, figures({}, false)), /data-recon-skipped/)
  assert.doesNotMatch(draw(store, figures({}, false)), /data-recon-agree/, 'skipped aid checks are not shown as agreeing')
})

test('a check with accounts leads to the reason-gated check, with a next step; a clear check does not', () => {
  const store = host()
  const out = draw(store, figures({ 'aid-disbursed-not-posted': [3, 123456] }))
  const row = rowOf(out, 'aid-disbursed-not-posted')
  assert.match(row, /data-route="plan-check"/)
  assert.match(row, /data-count-link="aid-disbursed-not-posted"/)
  assert.match(visible(row), /Ask financial aid to confirm the disbursement/)
  assert.match(visible(out), /You give a reason first\. This screen never names an account\./)
  assert.doesNotMatch(rowOf(out, 'plan-payments-differ'), /data-route/)
  assert.match(row, /data-check-count[^>]*>\s*3\s*</)
  assert.match(row, /data-check-amount[^>]*>\s*\$1,234\.56\s*</)
})

test('counts, currency and dates follow the locale', () => {
  const store = host()
  const result = figures({ 'aid-posted-above-award': [1234, 98765] })
  assert.match(visible(draw(store, result)), /As of Dec 10, 2026, 9:30 AM/)
  assert.match(draw(store, result), /data-check-count[^>]*>\s*1,234\s*</)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  const es = draw(store, result)
  assert.match(visible(es), /Al 10 dic 2026/)
  assert.match(visible(es), /Conciliación/)
  assert.match(visible(es), /Dónde no coinciden los registros/)
  store.setPreferences({ language: 'en-US', locale: 'de-DE' })
  assert.match(draw(store, result), /data-check-count[^>]*>\s*1\.234\s*</)
})

test('the as-of time is shown, checking again reads without changing a record, and the change since the last check is shown', () => {
  const store = host()
  assert.match(visible(page(store)), /As of Oct 18, 2026, 2:00 PM/)
  assert.match(visible(page(store)), /There is no earlier check to compare with/)
  assert.ok(!/data-check-change/.test(page(store)))
  const ledger = store.getState().ledger.length
  assert.equal(store.refreshReconciliation(figures({ 'aid-disbursed-not-posted': [2, 1000] })).ok, true)
  const latest = figures({ 'aid-disbursed-not-posted': [5, 4000], 'plan-payments-differ': [1, 50] })
  assert.equal(store.refreshReconciliation(latest).ok, true)
  const run = store.getState().reconciliationRun
  assert.equal(run.current.at, '2026-12-15T12:00:00.000Z')
  assert.equal(run.previous.byKind['aid-disbursed-not-posted'].accounts, 2)
  assert.equal(store.getState().ledger.length, ledger, 'checking again writes nothing')
  const out = visible(draw(store, latest))
  assert.match(out, /3 more accounts/)
  assert.match(out, /1 more account\b/)
  assert.match(out, /No change/)
  assert.match(out, /Compared with the check at Dec 15, 2026, 12:00 PM/)
  assert.match(out, /Checked again at Dec 15, 2026, 12:00 PM/)
  assert.match(visible(draw(store, figures({ 'aid-disbursed-not-posted': [1, 4000] }))), /1 fewer account\b/)
  const other = createHost({ modules: [aidReviewerModule, aidDirectorModule, accountsModule], clock })
  assert.equal(other.refreshReconciliation().code, 'POLICY_DENIED')
})

test('the first check again is compared with the figures shown before it', () => {
  const store = host()
  store.refreshReconciliation(figures({ 'credit-balance': [1, 100] }))
  assert.equal(store.getState().reconciliationRun.previous.at, null)
  assert.match(visible(draw(store, figures({ 'credit-balance': [1, 100] }))), /Compared with the figures shown before you checked again/)
})

test('the assistant explains each mismatch, drafts a note for the right office, and changes nothing', () => {
  const store = host()
  const ledger = store.getState().ledger.length
  assert.equal(store.ask('why do the records disagree').ok, true)
  assert.match(store.getState().answer.lines[0], /All records agree/)
  assert.equal(store.getState().answer.action.route, 'reconciliation')
  const ctx = { can: () => true, get: () => store.getState(), nowIso: () => '2026-12-15T12:00:00.000Z' }
  const out = explainReconciliation(ctx, 'explain why the records disagree', figures({ 'aid-disbursed-not-posted': [3, 123456], 'plan-payments-differ': [1, 500] })).patch.answer
  assert.match(out.lines[0], /Aid disbursed but not on the account: 3 accounts, \$1,234\.56\. Likely cause: The aid posting may be waiting/)
  assert.match(out.lines[1], /Draft note to the financial aid office: Please confirm the disbursement for 3 accounts, \$1,234\.56 in total/)
  assert.match(out.lines[3], /Draft note to the student accounts office/)
  assert.match(out.lines.at(-1), /Nothing was sent and the ledger was not changed/)
  assert.ok(out.lines.every((line) => !/[<>&]/.test(line)))
  assert.equal(explainReconciliation({ ...ctx, can: () => false }, 'why do the records disagree', figures()), null)
  assert.equal(explainReconciliation(ctx, 'how many accounts owe', figures()), null)
  assert.equal(store.getState().ledger.length, ledger)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  const es = explainReconciliation(ctx, 'por qué no coinciden los registros', figures({ 'credit-balance': [2, 5000] })).patch.answer
  assert.match(es.lines[0], /Cuenta con saldo a favor: 2 cuentas/)
  assert.match(es.lines[1], /Borrador de nota para la oficina de cuentas estudiantiles/)
})

test('every check has copy in both languages, and the catalogs have the same keys', () => {
  assert.deepEqual([...MISMATCH_KINDS, ...REVIEW_KINDS].sort(), [...RECONCILIATION_KINDS].sort())
  assert.deepEqual(Object.keys(RECONCILIATION_MESSAGES['es-US']).sort(), Object.keys(RECONCILIATION_MESSAGES['en-US']).sort())
  for (const kind of RECONCILIATION_KINDS) for (const part of ['label', 'meaning', 'cause', 'next', 'office', 'draft']) assert.ok(RECONCILIATION_MESSAGES['en-US'][`kind.${kind}.${part}`], `${kind}.${part}`)
  for (const [key, text] of Object.entries(RECONCILIATION_MESSAGES['es-US'])) assert.notEqual(text, RECONCILIATION_MESSAGES['en-US'][key], `${key} is translated`)
  assert.ok(financeData().reconciliation().asOf)
})
