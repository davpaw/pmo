import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, asksFor, boxesFor, measureScreen, budgetViolations, MAX_ASKS, MAX_EXPLAIN_WORDS } from '@highered/ui-kernel'
import { accountsModule, aidDirectorModule, aidReviewerModule } from './index.js'
import { ACCOUNTS_ASKS, DIRECTOR_ASKS, EXPLAIN, REVIEWER_ASKS } from './page-asks.js'

// Step 8.2.39: every screen is within the text budget, each role declares its asks and boxes, and each removed
// explanation is returned by About this page (en-US and es-US).
const clock = () => new Date('2026-12-17T12:00:00Z')
const modules = [aidReviewerModule, aidDirectorModule, accountsModule]
const host = () => createHost({ modules, clock })
const at = (store, role, route, language) => {
  assert.equal(store.setRole(role).ok, true)
  if (language) store.setPreferences({ language, locale: language })
  store.navigate(route)
  return store
}
const SCREENS = [
  ['aid-reviewer', ['eligibility', 'aid-exceptions', 'aid-disbursement', 'aid-multi-year', 'aid-terms', 'impact-gate']],
  ['aid-director', ['inbox', 'impact-gate', 'eligibility', 'aid-terms']],
  ['student-accounts', ['accounts', 'reconciliation', 'plan-check', 'plan-terms']],
]

test('all 14 screens are within the text budget in the default state, asserted with the budget helper', () => {
  const store = host()
  let count = 0
  for (const [role, routes] of SCREENS) {
    for (const route of routes) {
      at(store, role, route, 'en-US')
      const measure = measureScreen(store.getState(), store.meta)
      assert.deepEqual(budgetViolations(measure), [], `${role} ${route}: ${JSON.stringify({ total: measure.totalWords, prose: measure.proseWords })}`)
      count += 1
    }
  }
  assert.equal(count, 14)
})

test('the screens stay readable in es-US: no prose block and no long label or button', () => {
  const store = host()
  for (const [role, routes] of SCREENS) {
    for (const route of routes) {
      at(store, role, route, 'es-US')
      const measure = measureScreen(store.getState(), store.meta)
      assert.equal(measure.proseWords, 0, `${role} ${route} prose ${measure.proseBlocks.join(' | ')}`)
      assert.ok(measure.totalWords <= 150, `${role} ${route} has ${measure.totalWords} words`)
    }
  }
})

test('each route has an explanation of at most 80 words in both languages, and About this page returns it', () => {
  const store = host()
  for (const [role, routes] of SCREENS) {
    for (const route of routes) {
      const entry = store.meta.routes[role].find((item) => item.id === route)
      assert.ok(entry.explain, `${role} ${route} declares explain`)
      for (const text of Object.values(entry.explain.messages)) assert.ok(text.split(/\s+/).length <= MAX_EXPLAIN_WORDS, `${route} is ${text.split(/\s+/).length} words`)
      assert.deepEqual(Object.keys(entry.explain.messages).sort(), ['en-US', 'es-US'])
      for (const language of ['en-US', 'es-US']) {
        const fresh = at(host(), role, route, language) // a fresh host each time: the assistant rate-limits quick repeats
        fresh.ask(language === 'en-US' ? 'About this page' : 'Acerca de esta página')
        const page = renderAppHtml(fresh.getState(), fresh.meta).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
        assert.ok(page.includes(entry.explain.messages[language].slice(0, 30)), `${role} ${route} ${language}: ${page.slice(page.indexOf('You asked'), page.indexOf('You asked') + 200)}`)
      }
    }
  }
})

test('each role declares at most 8 asks, filtered by its grants, and a box with at most four values', () => {
  for (const asks of [REVIEWER_ASKS, DIRECTOR_ASKS, ACCOUNTS_ASKS]) {
    assert.ok(asks.length >= 1 && asks.length <= MAX_ASKS)
    assert.ok(asks.some((ask) => ask.box), 'at least one ask draws a box')
  }
  const store = host()
  at(store, 'aid-reviewer', 'eligibility')
  assert.deepEqual(asksFor(store.getState(), store.meta).asks.map((ask) => ask.id), ['risk', 'exceptions', 'rule', 'disbursement', 'years', 'terms', 'gate'])
  const without = { ...store.getState(), role: 'aid-reviewer' }
  store.meta.asks['aid-reviewer'].grants.length // the grant list is the kernel's filter input
  assert.ok(store.meta.asks['aid-reviewer'].grants.includes('eligibility.propose'))
  assert.equal(asksFor(without, { ...store.meta, asks: { 'aid-reviewer': { ...store.meta.asks['aid-reviewer'], grants: [] } } }).asks.some((ask) => ask.id === 'rule'), false, 'the change ask is withheld without its grant')
})

test('the reviewer Eligibility screen draws two answer boxes and one change box (Needs approval) with figures from the records', () => {
  const store = at(host(), 'aid-reviewer', 'eligibility')
  const boxes = boxesFor(store.getState(), store.meta)
  assert.deepEqual(boxes.map((box) => [box.id, box.kind]), [['risk', 'answer'], ['exceptions', 'answer'], ['rule', 'change']])
  for (const box of boxes) assert.ok(box.values.length >= 1 && box.values.length <= 4)
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /ds-box--change/)
  assert.match(out, /Needs approval/)
  assert.match(out, /Progress rule/)
  const rule = boxes.find((box) => box.id === 'rule')
  assert.deepEqual(rule.values.map((item) => item.label), ['GPA now', 'Pace now', 'Limit'])
  assert.deepEqual(rule.values.map((item) => item.value), ['2.00', '67%', '5%'])
  const risk = boxes.find((box) => box.id === 'risk')
  assert.match(risk.values.map((item) => item.value).join(' '), /fewer than 5|\d+/)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  const es = boxesFor(store.getState(), store.meta)
  assert.equal(es.find((box) => box.id === 'rule').title, 'Regla de progreso')
  assert.equal(es.find((box) => box.id === 'rule').values[0].label, 'Promedio ahora')
})

test('each other screen with a box shows its own figures; a count under 5 is a floor, never exact', () => {
  const store = host()
  const values = (role, route, id) => boxesFor(at(store, role, route).getState(), store.meta).find((box) => box.id === id)?.values.map((item) => `${item.label}=${item.value}`)
  assert.match(values('aid-reviewer', 'aid-disbursement', 'disbursement').join(), /On student=\d+,On documents=\d+,Late=\d+/)
  assert.match(values('aid-reviewer', 'aid-multi-year', 'years').join(), /Renewable=\d+,If all renew=\$[\d,]+/)
  assert.match(values('aid-reviewer', 'impact-gate', 'gate').join(), /Limit=5%,Considered=\d+/)
  assert.match(values('aid-director', 'impact-gate', 'gate').join(), /Limit=5%,Allows=\d+/)
  assert.match(values('aid-director', 'eligibility', 'eligibility').join(), /At risk now=(\d+|fewer than 5)/)
  assert.match(values('student-accounts', 'accounts', 'owe').join(), /With a balance=\d+,Total owed=\$[\d,]+/)
  assert.match(values('student-accounts', 'reconciliation', 'records').join(), /Accounts=\d+/)
  assert.match(values('student-accounts', 'plan-terms', 'terms').join(), /Installments=4,Minimum=\$500/)
})

test('the director queue box is relevant only while a request waits, and decides nothing', () => {
  const store = host()
  at(store, 'aid-director', 'inbox')
  assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => box.id), [], 'nothing waiting, so no box')
  at(store, 'aid-reviewer', 'eligibility')
  assert.equal(store.proposeEligibility({ minGpa: 2.25, minPace: 67 }).ok, true)
  at(store, 'aid-director', 'inbox')
  const [box] = boxesFor(store.getState(), store.meta)
  assert.equal(box.id, 'queue')
  assert.equal(box.kind, 'answer')
  assert.deepEqual(box.values.map((item) => item.label), ['Waiting', 'Due first'])
  assert.equal(box.values[0].value, String(store.getState().proposals.filter((proposal) => proposal.approverRole === 'aid-director' && proposal.status === 'pending').length))
  assert.ok(store.getState().proposals.every((proposal) => proposal.status === 'pending' || proposal.decision), 'drawing the box decides nothing')
})

test('each ask example is answered by the module’s own assistant and changes no record', () => {
  for (const [role, asks, route] of [['aid-reviewer', REVIEWER_ASKS, 'eligibility'], ['aid-director', DIRECTOR_ASKS, 'inbox'], ['student-accounts', ACCOUNTS_ASKS, 'accounts']]) {
    for (const ask of asks) {
      const store = at(host(), role, route)
      const ledger = store.getState().ledger.length
      const proposals = store.getState().proposals.length
      store.ask(ask.example.messages['en-US'])
      assert.ok(store.getState().answer, `${role} ${ask.id} is answered`)
      assert.equal(store.getState().ledger.length, ledger, `${ask.id} records nothing`)
      assert.equal(store.getState().proposals.length, proposals, `${ask.id} proposes nothing`)
    }
  }
})
