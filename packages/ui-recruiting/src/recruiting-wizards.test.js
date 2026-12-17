import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { enrollmentManagerModule, patchFromFields, recruitingModule, talentLeadModule } from './index.js'
import { audienceOf } from './data.js'
import { LIST_FILTERS, lookupCatalog } from './catalog.js'
import { WIZARD_MESSAGES_RECRUITING } from './wizard-copy.js'
import { CAMPAIGN_MESSAGES } from './campaign-copy.js'
import { campaignInput, formWizardView, packageInput, startWizard, stepWizard, submitWizard, targetFields } from './recruiting-wizards.js'
import { wizardDriver } from './wizard-test-kit.js'

// Step 8.2.29: the package compose, target settings and campaign create forms as wizards. Each test runs the same choices through the
// wizard and through the old form's reader (kept here as the oracle) and compares what the same store action saved.
const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [recruitingModule, enrollmentManagerModule, talentLeadModule]
const host = (preferences) => { const store = createHost({ modules, clock, ...(preferences ? { preferences } : {}) }); store.setRole('recruiter'); return store }
const whole = (store) => renderAppHtml(store.getState(), store.meta)
const published = (store) => {
  store.previewCohort({ domain: 'recruiting', prompt: 'show international prospects from website source', fields: 'id, territory, source, stage' })
  return store.publishCohort({ name: 'Intl website cohort' }).cohort
}
// The cohort service is shared by every host, so a cohort is published once and then both hosts are built, to compare like with like.
const pair = () => { const cohort = published(host()); return { wizardStore: host(), oldStore: host(), cohort } }
const kindOf = (store, id = 'student') => store.getState().targetKinds.find((kind) => kind.id === id)

// The old forms' own readers, as they were in index.js and views.js before the wizards (FormData in, store input out).
const formData = (pairs) => { const data = new FormData(); for (const [name, value] of pairs) data.append(name, value); return data }
const oldPackage = (data) => { const channels = data.getAll('channel'); return { cohortId: data.get('cohort'), channels, sectionIds: data.getAll('section'), mediaByChannel: Object.fromEntries(channels.map((channel) => [channel, data.getAll(`media-${channel}`)])) } }
const oldCampaign = (data) => Object.fromEntries(data)
const oldTarget = (kind, data) => { const fields = Object.fromEntries(data); for (const key of LIST_FILTERS) fields[key] = data.getAll(key); return patchFromFields(kind, fields, 'settings') }
const snapshot = (store) => { const { wizards, flash, route, ...state } = store.getState(); return JSON.parse(JSON.stringify(state)) }

test('the package wizard asks the old form\'s questions one at a time and ends in the same frozen package', () => {
  const { wizardStore, oldStore, cohort } = pair()
  wizardStore.navigate('campaigns')
  const wizard = wizardDriver(wizardStore, 'package')
  assert.equal(wizard.step(), 'cohort')
  assert.match(wizard.html(), /Step 1 of 4/); assert.match(wizard.html(), /role="progressbar"/)
  assert.doesNotMatch(wizard.html(), /<select|type="checkbox"|<textarea/, 'short lists are option buttons')
  wizard.pick(cohort.id); wizard.next()
  assert.equal(wizard.step(), 'channels')
  wizard.pick('email'); wizard.pick('sms'); wizard.next()
  assert.equal(wizard.step(), 'sections')
  for (const id of ['welcome', 'deadlines', 'unsubscribe-notice']) wizard.pick(id)
  wizard.next()
  assert.equal(wizard.step(), 'media-email', 'media is asked once for each channel chosen')
  wizard.pick('campus-photo'); wizard.next()
  assert.equal(wizard.step(), 'media-sms')
  wizard.skip()
  assert.equal(wizard.step(), 'review')
  assert.match(wizard.html(), /Freeze package/); assert.equal((wizard.html().match(/data-action="recruiting-wz-edit"/g) ?? []).length, 5)
  assert.equal(wizardStore.getState().packages.length, 0, 'nothing is created before Submit')

  const old = oldPackage(formData([['cohort', cohort.id], ['channel', 'email'], ['channel', 'sms'], ['section', 'welcome'], ['section', 'deadlines'], ['section', 'unsubscribe-notice'], ['media-email', 'campus-photo']]))
  assert.deepEqual(packageInput({ cohort: cohort.id, channels: ['email', 'sms'], sections: ['welcome', 'deadlines', 'unsubscribe-notice'], 'media-email': ['campus-photo'] }), old, 'the wizard hands over what the form read')
  const made = wizard.submit(), oldMade = oldStore.composePackage(old)
  assert.equal(made.ok, true); assert.deepEqual(made, oldMade)
  assert.deepEqual(snapshot(wizardStore), snapshot(oldStore), 'the packages, the audit entries and every other saved field are the old form\'s')
  assert.equal(wizardStore.getState().wizards.package, undefined, 'a created package clears the wizard')
  assert.equal(wizard.step(), 'cohort')
})

test('a refused package keeps its answers on Review with the same problems the old form showed, and Edit fixes it', () => {
  const { wizardStore, oldStore, cohort } = pair()
  const wizard = wizardDriver(wizardStore, 'package')
  wizard.pick(cohort.id); wizard.next(); wizard.pick('email'); wizard.next(); wizard.pick('welcome'); wizard.next(); wizard.skip()
  assert.equal(wizard.step(), 'review')
  const refused = wizard.submit(), oldRefused = oldStore.composePackage(oldPackage(formData([['cohort', cohort.id], ['channel', 'email'], ['section', 'welcome']])))
  assert.equal(refused.ok, false); assert.deepEqual(refused, oldRefused)
  assert.deepEqual(wizardStore.getState().packageProblems, oldStore.getState().packageProblems)
  assert.deepEqual(wizardStore.getState().packageProblems.map((problem) => problem.code), ['SECTION_REQUIRED_MISSING'])
  assert.equal(wizard.step(), 'review', 'the answers are kept so the person can fix them')
  assert.match(wizard.html(), /Intl website cohort/)
  assert.match(whole(wizardStore), /data-package-problems/)
  wizard.edit('sections'); wizard.pick('unsubscribe-notice'); wizard.toReview()
  assert.equal(wizard.submit().ok, true)
  assert.equal(wizardStore.getState().packages.length, 1)
})

test('a required cohort cannot be passed with Next, and Submit with a gap goes back to Review with what is needed', () => {
  const store = host(); published(store)
  const wizard = wizardDriver(store, 'package')
  assert.equal(wizard.step(), 'cohort')
  assert.match(wizard.html(), /Required/)
  wizard.next()
  assert.equal(wizard.step(), 'cohort'); assert.match(wizard.html(), /Answer this question to continue\./)
  wizard.skip(); assert.equal(wizard.step(), 'cohort', 'a required question cannot be skipped')
  const result = wizard.submit()
  assert.equal(result.ok, false); assert.equal(wizard.step(), 'review')
  assert.match(wizard.html(), /Needed/); assert.match(wizard.html(), /Some required answers are missing/)
  assert.equal(store.getState().packages.length, 0); assert.deepEqual(store.getState().packageProblems, [], 'the domain was never asked')
  // With no published cohort there is nothing to choose, as in the old form, and Next still cannot pass.
  const steps = [{ id: 'cohort', kind: 'choice', required: true, label: 'Cohort', question: 'Which cohort?', emptyNote: 'No published cohort yet', options: [] }]
  assert.match(toHtml(formWizardView({ steps, snapshot: startWizard(steps), formKey: 'package' })), /No published cohort yet/)
  assert.equal(stepWizard(steps, startWizard(steps), { type: 'next' }).error, 'required')
})

test('the campaign wizard reads the same four fields and creates the same campaign, with the same approval', () => {
  const cases = [['international', 'email', { name: 'Fall visit', subject: 'Visit us', body: 'Come and see the campus.' }], ['student', 'sms', { name: 'Reminder', subject: 'Deadline', body: 'Applications close soon.' }]]
  for (const [kindId, channel, text] of cases) {
    const wizardStore = host(), oldStore = host()
    wizardStore.startCampaign(kindId, channel); oldStore.startCampaign(kindId, channel)
    const wizard = wizardDriver(wizardStore, `campaign:${kindId}`)
    assert.equal(wizard.step(), 'name')
    wizard.write('name', text.name)
    assert.equal(wizard.step(), 'channel'); assert.match(wizard.html(), new RegExp(`data-value="${channel}" aria-pressed="true"`), 'the channel the person started from is already chosen')
    wizard.next(); assert.equal(wizard.step(), 'subject')
    wizard.write('subject', text.subject)
    assert.equal(wizard.step(), 'body'); assert.match(wizard.html(), /<textarea/)
    wizard.write('body', text.body)
    assert.equal(wizard.step(), 'review')
    const old = oldCampaign(formData([['name', text.name], ['channel', channel], ['subject', text.subject], ['body', text.body]]))
    assert.deepEqual(campaignInput({ ...text, channel }), old)
    assert.equal(wizardStore.getState().campaigns.length, 0, 'nothing is created before Submit')
    const made = wizard.submit(), oldMade = oldStore.createCampaign(kindId, old)
    assert.equal(made.ok, true); assert.deepEqual(made, oldMade)
    assert.deepEqual(snapshot(wizardStore), snapshot(oldStore), `${kindId}: campaigns, proposals and audit entries are the old form's`)
    const required = audienceOf(kindOf(wizardStore, kindId), channel).approval.required
    assert.equal(Boolean(made.proposalId), required, 'a campaign that needs approval still goes to the approver and is not sent')
    assert.equal(wizardStore.getState().campaigns[0].sentAt, null)
  }
})

test('campaign validation is the old form\'s: required text, a name of spaces, rules for the message', () => {
  const store = host(), wizard = wizardDriver(store, 'campaign:student')
  wizard.next(); assert.equal(wizard.step(), 'name'); assert.match(wizard.html(), /Answer this question to continue\./)
  wizard.skip(); assert.equal(wizard.step(), 'name')
  wizard.write('name', '  '); assert.equal(wizard.step(), 'channel', 'spaces pass, as they passed the old required field')
  wizard.next(); wizard.write('subject', 'Hello'); wizard.write('body', 'We guarantee admission to everyone who replies.')
  const oldStore = host()
  const refused = wizard.submit(), oldRefused = oldStore.createCampaign('student', oldCampaign(formData([['name', '  '], ['channel', 'email'], ['subject', 'Hello'], ['body', 'We guarantee admission to everyone who replies.']])))
  assert.equal(refused.code, 'CAMPAIGN_INVALID'); assert.deepEqual(refused, oldRefused)
  wizard.edit('name'); wizard.write('name', 'Real name'); wizard.toReview()
  const rejected = wizard.submit()
  assert.equal(rejected.code, 'DRAFT_REJECTED'); assert.ok(store.getState().draftProblems.length > 0)
  assert.match(whole(store), /Change this before it can go/)
  assert.equal(wizard.step(), 'review', 'the answers stay for editing'); assert.match(wizard.html(), /We guarantee admission/)
  wizard.edit('body'); wizard.write('body', 'Applications close soon.'); wizard.toReview()
  assert.equal(wizard.submit().ok, true); assert.equal(store.getState().campaigns.length, 1)
  // The text fields keep the old form's limits.
  const limits = host(), limited = wizardDriver(limits, 'campaign:student')
  limited.write('name', 'x'.repeat(120))
  assert.equal(limits.getState().wizards['campaign:student'].answers.name.length, 80)
})

test('the target settings wizard saves what the old form saved and Check the audience previews what the old button previewed', () => {
  const wizardStore = host(), oldStore = host()
  const kind = kindOf(wizardStore), other = lookupCatalog().excludeTerritory.find((territory) => territory !== 'International')
  // Checkboxes are read in page order, which is the list's order, so the old form's answer is in that order too.
  const both = lookupCatalog().excludeTerritory.filter((territory) => territory === 'International' || territory === other)
  const wizard = wizardDriver(wizardStore, 'target:student')
  assert.equal(wizard.step(), 'label'); assert.match(wizard.html(), /value="Student"/, 'the saved settings are the starting answers')
  wizard.write('label', 'Student prospects')
  wizard.write('summary', 'People applying this year')
  assert.equal(wizard.step(), 'filter-territory'); wizard.next()
  assert.equal(wizard.step(), 'filter-excludeTerritory'); assert.match(wizard.html(), /data-value="International" aria-pressed="true"/)
  wizard.pick(other); wizard.next()
  wizard.next()
  assert.equal(wizard.step(), 'filter-source'); wizard.pick('Campus visit'); wizard.next()
  assert.equal(wizard.step(), 'channels'); assert.match(wizard.html(), /data-value="email" aria-pressed="true"[\s\S]*data-value="sms" aria-pressed="true"/); wizard.next()
  assert.equal(wizard.step(), 'notices'); assert.match(wizard.html(), /<textarea/)
  wizard.write('notices', 'Unsubscribe link\n\n Reply STOP ')
  assert.equal(wizard.step(), 'review'); assert.match(wizard.html(), /Check the audience/); assert.match(wizard.html(), /Save settings/)
  const data = formData([['label', 'Student prospects'], ['summary', 'People applying this year'], ...both.map((territory) => ['excludeTerritory', territory]), ['source', 'Campus visit'], ['channel-email', 'on'], ['channel-sms', 'on'], ['notices', 'Unsubscribe link\r\n\r\n Reply STOP ']])
  assert.deepEqual(patchFromFields(kind, targetFields(kind, { label: 'Student prospects', summary: 'People applying this year', 'filter-excludeTerritory': both, 'filter-source': 'Campus visit', channels: ['email', 'sms'], notices: 'Unsubscribe link\n\n Reply STOP ' }), 'settings'), oldTarget(kind, data))

  const previewed = wizard.preview(), oldPreview = oldStore.previewTarget('student', oldTarget(kind, data))
  assert.equal(previewed.ok, true); assert.deepEqual(previewed, oldPreview)
  assert.deepEqual(snapshot(wizardStore), snapshot(oldStore), 'Check the audience saves nothing, as before')
  assert.equal(wizard.step(), 'review', 'the answers stay after a check')
  assert.match(whole(wizardStore), /Who these settings would reach/)
  const saved = wizard.submit(), oldSaved = oldStore.configureTarget('student', oldTarget(kind, data))
  assert.equal(saved.ok, true); assert.deepEqual(saved, oldSaved)
  assert.deepEqual(snapshot(wizardStore), snapshot(oldStore))
  assert.deepEqual(kindOf(wizardStore).filter, { excludeTerritory: both, source: 'Campus visit' })
  assert.equal(wizardStore.getState().wizards['target:student'], undefined, 'a saved setting clears the wizard, so it starts again from what is saved')
})

test('a setting the rules refuse is explained as before and the answers stay for editing', () => {
  const store = host(), wizard = wizardDriver(store, 'target:student')
  wizard.edit('channels'); wizard.pick('email'); wizard.pick('sms'); wizard.toReview()
  const refused = wizard.submit()
  assert.equal(refused.ok, false); assert.equal(refused.code, 'TARGET_REJECTED')
  assert.match(whole(store), /Choose at least one channel this kind is allowed to use/)
  assert.equal(wizard.step(), 'review'); assert.match(wizard.html(), /None chosen/)
  wizard.edit('label'); wizard.write('label', ''); assert.equal(wizard.step(), 'label'); assert.match(wizard.html(), /Answer this question to continue\./, 'the name is required, as the old field was')
})

test('typed text is read when a button is pressed, kept when going Back, and cut at the old field\'s limit', () => {
  const store = host(), wizard = wizardDriver(store, 'target:student')
  wizard.type('label', 'Typed name'); wizard.next()
  assert.equal(wizard.step(), 'summary')
  wizard.back(); assert.match(wizard.html(), /value="Typed name"/)
  wizard.type('label', 'y'.repeat(90)); wizard.next(); wizard.back()
  assert.equal(store.getState().wizards['target:student'].answers.label.length, 60)
  wizard.type('label', '<b>x</b>"'); wizard.next(); wizard.back()
  assert.match(wizard.html(), /value="&lt;b&gt;x&lt;\/b&gt;&quot;"/, 'what is typed is escaped when it is shown again')
})

test('Help me choose explains the question and chooses nothing, and changes only the wizard', () => {
  const store = host(); published(store)
  const wizard = wizardDriver(store, 'package')
  wizard.html()
  const before = snapshot(store)
  wizard.help()
  const out = wizard.html()
  assert.match(out, /role="status"[\s\S]*A cohort is a group of people/)
  assert.match(out, /You decide, and nothing has been chosen for you\./)
  assert.doesNotMatch(out, /aria-pressed="true"/, 'nothing is chosen for the person')
  wizard.pick(store.getState().publishedCohorts[0].id); wizard.next(); wizard.help()
  assert.match(wizard.html(), /Each channel gets its own version/)
  wizard.helpClose(); assert.doesNotMatch(wizard.html(), /role="status"/)
  assert.deepEqual(snapshot(store), before, 'nothing but the wizard\'s own state moved')
  assert.equal(store.getState().packages.length, 0)
})

test('Cancel discards the answers, Back and Edit move without losing them, and nothing is sent', () => {
  const store = host(), cohort = published(store), wizard = wizardDriver(store, 'package')
  wizard.pick(cohort.id); wizard.next(); wizard.pick('email'); wizard.back()
  assert.equal(wizard.step(), 'cohort'); assert.match(wizard.html(), /aria-pressed="true"/)
  wizard.next(); assert.match(wizard.html(), /data-value="email" aria-pressed="true"/)
  assert.match(wizard.html(), /data-action="recruiting-wz-later">Cancel</)
  wizard.later()
  assert.equal(store.getState().wizards.package, undefined); assert.equal(wizard.step(), 'cohort'); assert.doesNotMatch(wizard.html(), /aria-pressed="true"/)
  assert.equal(store.getState().packages.length, 0); assert.equal(store.getState().deliveries.length, 0)
})

test('the wizard adds no authority: an approver cannot compose or create through it, and a package is never sent', () => {
  const store = host(), cohort = published(store), wizard = wizardDriver(store, 'package')
  wizard.pick(cohort.id); wizard.next(); wizard.pick('email'); wizard.next(); wizard.pick('welcome'); wizard.pick('unsubscribe-notice'); wizard.next(); wizard.skip()
  store.setRole('enrollment-manager')
  assert.deepEqual(store.getState().wizards, {}, 'a role change clears the wizards')
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /data-form-wizard/)
  const approver = wizardDriver(store, 'package'); approver.pick(cohort.id)
  const denied = approver.submit()
  assert.equal(denied.ok, false); assert.equal(store.getState().packages.length, 0)
  const campaign = wizardDriver(store, 'campaign:student')
  campaign.write('name', 'Name'); campaign.next(); campaign.write('subject', 'Subject'); campaign.write('body', 'Body')
  assert.equal(campaign.submit().code, 'POLICY_DENIED'); assert.equal(store.getState().campaigns.length, 0)
  store.setRole('recruiter')
  const made = wizardDriver(store, 'package'); made.pick(cohort.id); made.next(); made.pick('email'); made.next(); made.pick('welcome'); made.pick('unsubscribe-notice'); made.next(); made.skip()
  assert.equal(made.submit().ok, true)
  assert.equal(store.getState().deliveries.length, 0, 'a frozen package is not sent'); assert.equal(store.getState().submittedPackages.length, 0, 'and it is not even submitted for review')
  assert.equal(store.getState().packages[0].version, 1)
  assert.equal(store.formWizard('nope:1', { type: 'next' }).code, 'NOT_FOUND'); assert.equal(store.formWizard('campaign:gone', { type: 'next' }).code, 'NOT_FOUND')
  assert.equal(store.readFormWizard('target:gone').code, 'NOT_FOUND')
})

test('Spanish shows every question, option hint and Review word in Spanish with none of the English', () => {
  const store = host({ language: 'es-US', locale: 'es-US' }); store.startCampaign('student', 'sms')
  const wizard = wizardDriver(store, 'campaign:student')
  const first = wizard.html()
  assert.match(first, /Paso 1 de 5/); assert.match(first, /¿Cómo se llama esta campaña\?/); assert.match(first, /Campaña nueva de Student/); assert.match(first, /Cancelar/); assert.match(first, /Obligatorio/)
  wizard.help(); assert.match(wizard.html(), /Usted decide y no se ha elegido nada por usted/)
  wizard.write('name', 'Visita'); assert.match(wizard.html(), /Mensaje de texto/)
  wizard.next(); wizard.write('subject', 'Hola'); wizard.write('body', 'Texto')
  const review = wizard.html()
  assert.match(review, /Revise sus respuestas/); assert.match(review, /Enviar para aprobación|Crear campaña/); assert.match(review, /Editar/)
  assert.doesNotMatch(review + first, /Step \d|Review your|Submit|Cancel<|Name<|Send for approval|Create campaign|Required/)
  const target = wizardDriver(store, 'target:student'); target.edit('filter-excludeTerritory')
  assert.match(target.html(), /¿A qué valores de Territorios excluidos debe llegar\?/); assert.match(target.html(), /Elija los que quiera/)
  const pack = wizardDriver(store, 'package'); pack.help()
  assert.match(pack.html(), /Una cohorte es un grupo de personas/)
})

test('both catalogues have the same wizard messages, with the same placeholders, and they are merged into the campaign catalogue', () => {
  const en = WIZARD_MESSAGES_RECRUITING['en-US'], es = WIZARD_MESSAGES_RECRUITING['es-US']
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  const holes = (text) => [...text.matchAll(/\{(\w+)/g)].map((match) => match[1]).sort().join()
  for (const id of Object.keys(en)) { assert.equal(holes(es[id]), holes(en[id]), id); assert.equal(CAMPAIGN_MESSAGES['en-US'][id], en[id]); assert.equal(CAMPAIGN_MESSAGES['es-US'][id], es[id]) }
})

test('the state machine alone: answers are cleaned to the options, Skip needs an optional step, Submit needs Review', () => {
  const steps = [
    { id: 'a', kind: 'multi', required: false, options: [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }, { value: 'z', label: 'Z' }] },
    { id: 'b', kind: 'choice', required: true, options: [{ value: '1', label: 'One' }] },
    { id: 'c', kind: 'text', required: false, maxlength: 3, label: 'C' },
  ]
  const picked = stepWizard(steps, stepWizard(steps, stepWizard(steps, startWizard(steps), { type: 'pick', value: 'z' }), { type: 'pick', value: 'x' }), { type: 'pick', value: 'nope' })
  assert.deepEqual(picked.answers.a, ['x', 'z'], 'options keep the page order, unknown values drop')
  assert.equal(stepWizard(steps, { ...startWizard(steps), step: 'b' }, { type: 'pick', value: 'nope' }).answers.b, undefined)
  assert.equal(stepWizard(steps, { ...startWizard(steps), step: 'c' }, { type: 'next', field: { id: 'c', value: 'abcdef' } }).answers.c, 'abc')
  let wizard = startWizard(steps)
  wizard = stepWizard(steps, wizard, { type: 'pick', value: 'y' }); wizard = stepWizard(steps, wizard, { type: 'pick', value: 'x' }); wizard = stepWizard(steps, wizard, { type: 'pick', value: 'y' })
  assert.deepEqual(wizard.answers.a, ['x'], 'a second press removes it')
  wizard = stepWizard(steps, wizard, { type: 'next' }); assert.equal(wizard.step, 'b')
  assert.equal(stepWizard(steps, wizard, { type: 'next' }).error, 'required'); assert.equal(stepWizard(steps, wizard, { type: 'skip' }).error, 'required')
  assert.equal(stepWizard(steps, wizard, { type: 'pick', value: 'nope' }).answers.b, undefined)
  assert.equal(stepWizard(steps, wizard, { type: 'edit', id: 'missing' }).step, 'b')
  assert.equal(submitWizard(steps, wizard).ok, false)
  wizard = stepWizard(steps, stepWizard(steps, wizard, { type: 'pick', value: '1' }), { type: 'next' })
  wizard = stepWizard(steps, wizard, { type: 'next', field: { id: 'c', value: 'hello' } }); assert.equal(wizard.step, 'review'); assert.equal(wizard.answers.c, 'hel')
  const done = submitWizard(steps, wizard); assert.equal(done.ok, true); assert.deepEqual(done.answers, { a: ['x'], b: '1', c: 'hel' })
})
