import test from 'node:test'
import assert from 'node:assert/strict'
import { PAGE_CHECKS, chrome, runInChrome } from './browser-harness.js'

// Step 8.22.3: the Decisions screen in real Chrome, in two languages, both directions, at 200% text.
const probe = async () => {
  /* PAGE_CHECKS */
  try {
    const { recruitingModule, enrollmentManagerModule, talentLeadModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    store.setRole('enrollment-manager'); store.navigate('inbox'); await frame()
    store.selectProposal('prop-sample-campaign'); await frame()
    const want_ = { 'en-US': ['Decisions', 'Fall deadline reminder', 'Approve request', 'Reject request', 'Message preview'], 'es-US': ['Decisiones', 'Fall deadline reminder', 'Aprobar solicitud', 'Rechazar solicitud', 'Vista previa del mensaje'] }
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 2], ['es-US', 'rtl', 2], ['en-US', 'rtl', 2]]) {
      store.setPreferences({ language, locale: language, dir, textSize }); await frame()
      const label = `${language}/${dir}/${textSize}`
      const screen = document.querySelector('[data-campaign-decisions]')
      check(screen, `${label}: the screen is missing`)
      for (const phrase of want_[language]) check(screen.textContent.includes(phrase), `${label}: missing "${phrase}"`)
      check(document.documentElement.dir === dir, `${label}: the page direction is ${document.documentElement.dir}`)
      check(screen.querySelector('textarea[name="reason"][required]'), `${label}: the reason is not required`)
      oneHeading(label); named(label); fits(label)
    }
    result({ ok: true, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}
const source = probe.toString().replace('/* PAGE_CHECKS */', PAGE_CHECKS)

test('the Decisions screen fits at 320px and 1024px in both languages and directions at 200% text, in a real browser', { skip: !chrome, timeout: 120000 }, async (t) => {
  const results = await runInChrome(t, { path: '/approver-probe', probe: { toString: () => source } })
  for (const result of results) { assert.equal(result.error, undefined, result.error); assert.equal(result.ok, true) }
})
