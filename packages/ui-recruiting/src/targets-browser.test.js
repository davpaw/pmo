import test from 'node:test'
import assert from 'node:assert/strict'
import { PAGE_CHECKS, chrome, runInChrome } from './browser-harness.js'

// Step 8.22.8: the recruiter's Targets and Cohorts screens in real Chrome, in two languages, both directions, at 200% text.
const probe = async () => {
  /* PAGE_CHECKS */
  try {
    const { recruitingModule, enrollmentManagerModule, talentLeadModule, patchFromFields } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    const student = store.getState().targetKinds.find((kind) => kind.id === 'student')
    store.navigate('targets')
    check(store.previewTarget('student', { ...patchFromFields(student, { label: 'Student', summary: student.summary, 'channel-email': 'on', 'channel-sms': 'on', notices: 'Unsubscribe link', excludeTerritory: ['International'], source: 'Campus visit' }) }).ok, 'the audience was not checked')
    check(store.previewCohort({ domain: 'recruiting', prompt: 'show international prospects from website source', fields: ['id', 'territory', 'source', 'intendedMajor', 'stage'] }).ok, 'the cohort was not previewed')
    check(store.publishCohort({ name: 'International web', confirmed: true }).ok, 'the cohort was not published')
    check(store.previewCohort({ domain: 'recruiting', prompt: 'show western pa prospects from campus visit', fields: ['id', 'territory'] }).ok, 'the second cohort was not previewed')
    await frame()
    const want_ = {
      targets: { 'en-US': ['Student: kind settings', 'What should this kind of target be called?', 'Who these settings would reach', 'Add a target kind', 'Open Cohorts'], 'es-US': ['Student: ajustes del tipo', '¿Cómo se debe llamar este tipo de destinatario?', 'A quién llegarían estos ajustes', 'Agregar un tipo de destinatario', 'Abrir Cohortes'] },
      cohorts: { 'en-US': ['Describe a cohort', 'The filter, in plain words', 'Review, then publish', 'Published cohorts', 'International web'], 'es-US': ['Describir una cohorte', 'El filtro, en palabras claras', 'Revisar y publicar', 'Cohortes publicadas', 'International web'] },
    }
    for (const route of ['targets', 'cohorts']) {
      store.navigate(route)
      for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 2], ['es-US', 'rtl', 2], ['en-US', 'rtl', 2]]) {
        store.setPreferences({ language, locale: language, dir, textSize }); await frame()
        const label = `${route}/${language}/${dir}/${textSize}`
        const screen = document.querySelector(route === 'targets' ? '[data-targets]' : '[data-cohorts]')
        check(screen, `${label}: the screen is missing`)
        for (const phrase of want_[route][language]) check(screen.textContent.includes(phrase), `${label}: missing "${phrase}"`)
        check(document.documentElement.dir === dir, `${label}: the page direction is ${document.documentElement.dir}`)
        oneHeading(label); named(label); fits(label)
      }
    }
    result({ ok: true, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}
const source = probe.toString().replace('/* PAGE_CHECKS */', PAGE_CHECKS)

test('Targets and Cohorts fit at 320px and 1024px in both languages and directions at 200% text, in a real browser', { skip: !chrome, timeout: 150000 }, async (t) => {
  const results = await runInChrome(t, { path: '/targets-probe', probe: { toString: () => source } })
  for (const result of results) { assert.equal(result.error, undefined, result.error); assert.equal(result.ok, true) }
})
