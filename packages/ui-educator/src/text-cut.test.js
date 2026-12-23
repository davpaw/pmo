import test from 'node:test'
import assert from 'node:assert/strict'
import { boxesFor, budgetViolations, createHost, measureScreen, renderAppHtml } from '@highered/ui-kernel'
import { educatorModule } from './index.js'

for (const language of ['en-US', 'es-US']) {
  test('Educator budgets, class totals and privacy disclosure in ' + language, () => {
    const host = createHost({ modules: [educatorModule], preferences: { language, locale: language } })
    for (const route of educatorModule.routes) {
      host.navigate(route.id)
      assert.deepEqual(budgetViolations(measureScreen(host.getState(), host.meta)), [], route.id)
    }
    host.navigate('classes')
    const state = host.getState()
    const count = new Intl.NumberFormat(language)
    const box = boxesFor(state, host.meta)[0]
    assert.deepEqual(box.values.map(item => item.value), [
      count.format(state.classes.length), count.format(state.classes.reduce((sum, item) => sum + item.size, 0)),
    ])
    const read = educatorModule.platform.routes.classes[0].id
    assert.deepEqual(boxesFor({ ...state, resources: { [read]: { status: 'denied' } } }, host.meta), [])
    assert.deepEqual(boxesFor({ ...state, actor: {} }, host.meta), [])
    assert.match(renderAppHtml(state, host.meta), /FERPA/)
    host.togglePrivacyDetails()
    assert.match(renderAppHtml(host.getState(), host.meta), /data-control="retention"/)
  })
}
