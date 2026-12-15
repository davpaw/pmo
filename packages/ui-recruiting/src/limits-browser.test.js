import test from 'node:test'
import assert from 'node:assert/strict'
import { PAGE_CHECKS, chrome, runInChrome } from './browser-harness.js'

// Step 8.22.4: the approval-limits screen in real Chrome, in two languages, both directions, at 200% text.
const probe = async () => {
  /* PAGE_CHECKS */
  try {
    const { recruitingModule, enrollmentManagerModule, talentLeadModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    store.setRole('recruiter')
    check(store.createCampaign('student', { name: 'Open house', channel: 'email', subject: 'Visit us', body: 'Come and see the campus and meet the team.' }).ok, 'campaign not created')
    store.setRole('enrollment-manager'); store.navigate('targets')
    check(store.requestLimit('student', 150).ok, 'limit not lowered')
    store.previewLimit('student', 400)
    check(store.requestLimit('student', 300).needsConfirmation, 'the raise did not ask')
    await frame()
    const want_ = { 'en-US': ['Targets: approval limits', 'people reached per campaign', 'The most allowed for this kind is 500', 'Raise the limit for Student?', 'Save limit'], 'es-US': ['Destinatarios: límites de aprobación', 'personas alcanzadas por campaña', 'El máximo permitido para este tipo es 500', '¿Aumentar el límite de Student?', 'Guardar límite'] }
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 2], ['es-US', 'rtl', 2], ['en-US', 'rtl', 2]]) {
      store.setPreferences({ language, locale: language, dir, textSize }); await frame()
      const label = `${language}/${dir}/${textSize}`
      const screen = document.querySelector('[data-approval-limits]')
      check(screen, `${label}: the screen is missing`)
      for (const phrase of want_[language]) check(screen.textContent.includes(phrase), `${label}: missing "${phrase}"`)
      check(document.documentElement.dir === dir, `${label}: the page direction is ${document.documentElement.dir}`)
      const input = screen.querySelector('input[name="autoSendBelow"]')
      check(input && input.getBoundingClientRect().width > 40 && input.getBoundingClientRect().right <= want + 1 && input.getBoundingClientRect().left >= -1, `${label}: the limit field is not usable`)
      check(screen.querySelectorAll('[data-kind]').length === 5, `${label}: the table is missing kinds`)
      oneHeading(label); named(label); fits(label)
    }
    result({ ok: true, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}
const source = probe.toString().replace('/* PAGE_CHECKS */', PAGE_CHECKS)

test('the approval-limits screen fits at 320px and 1024px in both languages and directions at 200% text, in a real browser', { skip: !chrome, timeout: 120000 }, async (t) => {
  const results = await runInChrome(t, { path: '/limits-probe', probe: { toString: () => source } })
  for (const result of results) { assert.equal(result.error, undefined, result.error); assert.equal(result.ok, true) }
})
