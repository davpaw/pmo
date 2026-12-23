import test from 'node:test'
import assert from 'node:assert/strict'
import { boxesFor, budgetViolations, createHost, measureScreen, renderAppHtml } from '@highered/ui-kernel'
import { policyModule } from './index.js'

for (const language of ['en-US', 'es-US']) {
  test('Policy summaries, authorized transfer limit and read-only disclosure in ' + language, () => {
    const host = createHost({ modules: [policyModule], preferences: { language, locale: language } })
    const state = host.getState()
    const box = boxesFor(state, host.meta)[0]
    assert.equal(box.values[0].value, new Intl.NumberFormat(language).format(state.policies.find(rule => rule.id === 'pol-transfer').value))
    assert.deepEqual(boxesFor({ ...state, actor: {} }, host.meta), [])
    const read = policyModule.platform.routes['policy-home'][0].id
    assert.deepEqual(boxesFor({ ...state, resources: { [read]: { status: 'denied' } } }, host.meta), [])
    for (const route of policyModule.routes) {
      host.navigate(route.id)
      assert.deepEqual(budgetViolations(measureScreen(host.getState(), host.meta)), [], route.id)
      if (route.id === 'policy-home') continue
      const before = host.getState()
      assert.match(renderAppHtml(before, host.meta), /aria-expanded="false"/)
      host.togglePolicyDetails(route.id)
      assert.match(renderAppHtml(host.getState(), host.meta), /data-source="synthetic"/)
      assert.deepEqual(host.getState().drafts, before.drafts)
      assert.deepEqual(host.getState().ledger, before.ledger)
    }
  })
}
