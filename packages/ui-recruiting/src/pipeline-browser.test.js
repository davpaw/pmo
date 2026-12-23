import test from 'node:test'
import assert from 'node:assert/strict'
import { PAGE_CHECKS, chrome, runInChrome } from './browser-harness.js'

// Step 8.22.7: the Pipeline in real Chrome, in two languages, both directions, at 200% text.
const probe = async () => {
  /* PAGE_CHECKS */
  try {
    const { recruitingModule, enrollmentManagerModule, talentLeadModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    store.navigate('pipeline'); await frame()
    const want_ = { 'en-US': ['Pipeline', 'Funnel', 'Can be contacted', 'Audience by Email', 'Start Email campaign', 'Approval needed'], 'es-US': ['Embudo', 'Embudo', 'Se puede contactar', 'Audiencia por Correo electrónico', 'Iniciar Correo electrónico', 'Necesita aprobación'] }
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 2], ['es-US', 'rtl', 2], ['en-US', 'rtl', 2]]) {
      store.setPreferences({ language, locale: language, dir, textSize }); await frame()
      const label = `${language}/${dir}/${textSize}`
      const screen = document.querySelector('[data-pipeline]')
      check(screen, `${label}: the screen is missing`)
      for (const phrase of want_[language]) check(screen.textContent.includes(phrase), `${label}: missing "${phrase}"`)
      check(document.documentElement.dir === dir, `${label}: the page direction is ${document.documentElement.dir}`)
      const rail = document.querySelector('.ds-rail')?.textContent || ''
      for (const name of language === 'en-US' ? ['Pipeline', 'Campaigns', 'Targets', 'Cohorts'] : ['Embudo', 'Campañas', 'Destinatarios', 'Cohortes']) check(rail.includes(name), `${label}: the rail does not show "${name}"`)
      check(screen.querySelectorAll('[data-stage]').length === 3, `${label}: the funnel has no stages`)
      oneHeading(label); named(label); fits(label)
    }
    // Start a campaign, pressed in the page, opens the campaign form for that kind and channel.
    store.setPreferences({ language: 'en-US', locale: 'en-US', dir: 'ltr', textSize: 1 }); await frame()
    document.querySelector('[data-audience="sms"] [data-action="start-campaign"]').click(); await frame()
    check(store.getState().route === 'campaigns', 'the button did not open the campaigns page')
    const wizard = () => document.querySelector('[data-campaign-wizard] [data-form-wizard]')
    wizard().querySelector('[data-wizard-input]').value = 'Fall visit'; wizard().querySelector('[data-action=recruiting-wz-next]').click(); await frame()
    check(wizard().querySelector('[data-action=recruiting-wz-pick][data-value=sms]').getAttribute('aria-pressed') === 'true', 'the channel was not carried into the form')
    check(document.querySelector('[data-campaign-draft="sms"]'), 'the form does not say where it started')
    result({ ok: true, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}
const source = probe.toString().replace('/* PAGE_CHECKS */', PAGE_CHECKS)

test('the Pipeline fits at 320px and 1024px in both languages and directions at 200% text, and Start a campaign works, in a real browser', { skip: !chrome, timeout: 120000 }, async (t) => {
  const results = await runInChrome(t, { path: '/pipeline-probe', probe: { toString: () => source } })
  for (const result of results) { assert.equal(result.error, undefined, result.error); assert.equal(result.ok, true) }
})
