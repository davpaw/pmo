import test from 'node:test'
import assert from 'node:assert/strict'
import { PAGE_CHECKS, chrome, runInChrome } from './browser-harness.js'

// Step 8.2.29: the package, campaign and target wizards in real Chrome, in two languages, both directions, at 200% text and at 320px:
// every step and Review fit, every control is named and at least 44px, focus moves to the question, and a full run ends in the
// same package, campaign and saved setting the old forms made.
const probe = async () => {
  /* PAGE_CHECKS */
  try {
    const { recruitingModule, enrollmentManagerModule, talentLeadModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    const store = createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
    await store.ready
    mountHost({ root: document.querySelector('#app'), store })
    store.setRole('recruiter'); store.navigate('campaigns'); await frame()
    store.previewCohort({ domain: 'recruiting', prompt: 'show international prospects from website source', fields: 'id, territory, source, stage' })
    store.publishCohort({ name: 'Intl website cohort' }); await frame()
    const cohortId = store.getState().publishedCohorts[0].id
    let label = ''
    const root = (form) => document.querySelector(`[data-form-wizard="${form}"]`)
    const look = (form, where) => {
      const el = root(form)
      check(el, `${label}/${where}: the wizard ${form} is missing`)
      fits(`${label}/${where}`); named(`${label}/${where}`)
      if (form.startsWith('target:')) oneHeading(`${label}/${where}`) // the Targets page has its h1; the Campaigns page starts at h2, as it did
      check(el.querySelector('[role=progressbar]') && el.querySelector('.ds-wizard__title'), `${label}/${where}: no progress or no question`)
      for (const control of el.querySelectorAll('button, input, textarea')) { const box = control.getBoundingClientRect(); check(box.height >= 43.5, `${label}/${where}: a control is ${Math.round(box.height)}px high: ${control.outerHTML.slice(0, 70)}`) }
    }
    const press = async (form, selector, where) => { const el = root(form)?.querySelector(selector); check(el, `${label}/${where}: no ${selector}`); el.click(); await frame(); await frame() }
    const type = async (form, value, where) => { const el = root(form)?.querySelector('[data-wizard-input]'); check(el, `${label}/${where}: no field`); el.value = value; await frame() }
    const pick = (form, value, where) => press(form, `[data-action=recruiting-wz-pick][data-value="${value}"]`, where)
    const step = (form) => root(form)?.dataset.wizardStep
    const moved = (form, want, where) => check(step(form) === want, `${label}/${where}: on ${step(form)}, wanted ${want}`)
    const focused = (form, where) => check(document.activeElement?.classList.contains('ds-wizard__title'), `${label}/${where}: focus is on ${document.activeElement?.tagName}.${document.activeElement?.className}, not the question`)

    const packageWalk = async (submit) => {
      const form = 'package'
      look(form, 'package/cohort'); moved(form, 'cohort', 'package')
      await press(form, '[data-action=recruiting-wz-next]', 'package/cohort-required'); moved(form, 'cohort', 'package required')
      check(root(form).querySelector('.ds-wizard__error').textContent.trim(), `${label}: Next passed the required cohort in silence`)
      await pick(form, cohortId, 'package/cohort'); await press(form, '[data-action=recruiting-wz-next]', 'package/cohort'); focused(form, 'package'); look(form, 'package/channels'); moved(form, 'channels', 'package')
      await pick(form, 'email', 'package/channels'); await pick(form, 'sms', 'package/channels'); await press(form, '[data-action=recruiting-wz-next]', 'package/channels')
      look(form, 'package/sections'); moved(form, 'sections', 'package')
      await press(form, '[data-action=recruiting-wz-help]', 'package/help'); look(form, 'package/help'); check(root(form).querySelector('[role=status]'), `${label}: Help me choose shows nothing`)
      check(!root(form).querySelector('[aria-pressed=true]'), `${label}: Help me choose chose something`)
      await pick(form, 'welcome', 'package/sections'); await pick(form, 'unsubscribe-notice', 'package/sections'); await press(form, '[data-action=recruiting-wz-next]', 'package/sections')
      look(form, 'package/media'); moved(form, 'media-email', 'package')
      await pick(form, 'campus-photo', 'package/media'); await press(form, '[data-action=recruiting-wz-next]', 'package/media')
      look(form, 'package/media-sms'); moved(form, 'media-sms', 'package'); await press(form, '[data-action=recruiting-wz-skip]', 'package/media-sms')
      moved(form, 'review', 'package'); look(form, 'package/review')
      check(root(form).querySelectorAll('[data-action=recruiting-wz-edit]').length === 5, `${label}: Review has no Edit link for each answer`)
      if (!submit) { await press(form, '[data-action=recruiting-wz-later]', 'package/cancel'); moved(form, 'cohort', 'package cancel'); return }
      const before = store.getState().packages.length
      await press(form, '[data-action=recruiting-wz-submit]', 'package/submit')
      check(store.getState().packages.length === before + 1 && store.getState().submittedPackages.length === 0, `${label}: Submit did not freeze exactly one package, or sent it for review`)
      moved(form, 'cohort', 'package after submit')
    }
    const campaignWalk = async (submit) => {
      const form = 'campaign:international'
      store.selectTarget('international'); await frame()
      look(form, 'campaign/name'); moved(form, 'name', 'campaign')
      await type(form, 'Fall visit', 'campaign/name'); await press(form, '[data-action=recruiting-wz-next]', 'campaign/name'); focused(form, 'campaign'); look(form, 'campaign/channel')
      await press(form, '[data-action=recruiting-wz-next]', 'campaign/channel'); look(form, 'campaign/subject')
      await type(form, 'Visit us this fall', 'campaign/subject'); await press(form, '[data-action=recruiting-wz-next]', 'campaign/subject'); look(form, 'campaign/body')
      await type(form, 'Come and see the campus.', 'campaign/body'); await press(form, '[data-action=recruiting-wz-next]', 'campaign/body')
      moved(form, 'review', 'campaign'); look(form, 'campaign/review')
      await press(form, '[data-action=recruiting-wz-back]', 'campaign/back'); moved(form, 'body', 'campaign back'); check(root(form).querySelector('textarea').value === 'Come and see the campus.', `${label}: Back lost the typed message`)
      await press(form, '[data-action=recruiting-wz-next]', 'campaign/body2')
      if (!submit) { await press(form, '[data-action=recruiting-wz-later]', 'campaign/cancel'); moved(form, 'name', 'campaign cancel'); return }
      const before = store.getState().campaigns.length
      await press(form, '[data-action=recruiting-wz-submit]', 'campaign/submit')
      const made = store.getState().campaigns[0]
      check(store.getState().campaigns.length === before + 1 && made.name === 'Fall visit' && made.subject === 'Visit us this fall' && made.body === 'Come and see the campus.' && made.sentAt === null, `${label}: Submit did not create the campaign that was typed, unsent`)
    }
    const targetWalk = async (submit) => {
      const form = 'target:student'
      store.navigate('targets'); store.selectTarget('student'); await frame()
      look(form, 'target/label'); moved(form, 'label', 'target')
      for (let n = 0; n < 12 && step(form) !== 'review'; n++) { look(form, `target/${step(form)}`); await press(form, '[data-action=recruiting-wz-next]', `target/${step(form)}`) }
      moved(form, 'review', 'target'); look(form, 'target/review')
      await press(form, '[data-action=recruiting-wz-preview]', 'target/check'); await frame()
      check(document.querySelector('[data-target-impact] table'), `${label}: Check the audience shows no table`); moved(form, 'review', 'target check'); look(form, 'target/after-check')
      if (!submit) { await press(form, '[data-action=recruiting-wz-later]', 'target/cancel'); moved(form, 'label', 'target cancel'); return }
      const before = JSON.stringify(store.getState().targetKinds.find((kind) => kind.id === 'student'))
      await press(form, '[data-action=recruiting-wz-submit]', 'target/save')
      check(JSON.stringify(store.getState().targetKinds.find((kind) => kind.id === 'student')) === before, `${label}: saving unchanged answers changed the kind`)
    }
    let first = true
    for (const [language, dir, textSize] of [['en-US', 'ltr', 1], ['es-US', 'ltr', 2], ['es-US', 'rtl', 2], ['en-US', 'rtl', 2]]) {
      store.setPreferences({ language, locale: language, dir, textSize }); await frame()
      label = `${language}/${dir}/${textSize}`
      store.navigate('campaigns'); await frame()
      await packageWalk(first)
      await campaignWalk(first)
      await targetWalk(first)
      check(document.documentElement.dir === dir, `${label}: the page direction is ${document.documentElement.dir}`)
      first = false
    }
    result({ ok: true, width: innerWidth })
  } catch (error) { result({ error: error.stack }) }
}
const source = probe.toString().replace('/* PAGE_CHECKS */', PAGE_CHECKS)

test('the package, campaign and target wizards fit at 320px and 1024px in both languages and directions at 200% text, and finish as the old forms did, in a real browser', { skip: !chrome, timeout: 240000 }, async (t) => {
  const results = await runInChrome(t, { path: '/wizards-probe', probe: { toString: () => source } })
  for (const result of results) { assert.equal(result.error, undefined, result.error); assert.equal(result.ok, true) }
})
