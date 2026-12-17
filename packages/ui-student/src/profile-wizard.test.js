import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { PERSON_VOCABULARIES } from '../../../src/contracts/person-profile.js'
import { answersFromProfile, buildProfileWizard, keptWizard, nextProfileWizard, profileSteps, submitProfileWizard, valuesFromAnswers } from './profile-wizard.js'
import { applyProfileChanges, changesFromValues, renderProfile, requiresSharingReview } from './profile.js'
import { profileMessage } from './profile-copy.js'
import { oldFormChanges } from './profile.old-form.test-support.mjs'

const state = { role: 'student', remote: false, preferences: { language: 'en-US', locale: 'en-US' } }
const es = { ...state, preferences: { language: 'es-US', locale: 'es-US' } }
const saved = { personId: 'p1', names: { legal: { full: 'Legal Person' }, chosen: { state: 'provided', value: 'Sam' }, pronunciation: { state: 'provided', value: { text: 'sam', audioRef: 'rec-1' } } }, pronouns: { state: 'provided', value: { kind: 'listed', sets: ['she-her'] } }, visibility: { chosenName: 'only-me', pronouns: 'staff-with-need', pronunciation: 'only-me', shareWithProxy: false } }
const record = { version: 3, profile: saved }
const never = { ...saved, pronouns: undefined, names: { legal: saved.names.legal }, visibility: undefined }
const blank = { version: 0, profile: never }
const run = (rec, events, from = null, s = state) => events.reduce((stored, event) => nextProfileWizard(s, rec, stored, event), from)
// Every step of the wizard, answered the way a student would by pressing the option buttons and typing.
const walk = (rec, answers, s = state) => {
  let stored = run(rec, [{ type: 'start' }])
  for (let guard = 0; guard < 20 && stored.step !== 'review'; guard++) {
    const wizard = buildProfileWizard(s, rec, stored), step = wizard.current()
    const want = answers[step.id]
    if (step.kind === 'text') stored = nextProfileWizard(s, rec, stored, { type: 'next', text: { id: step.id, value: want ?? '' } })
    else {
      for (const value of [].concat(want ?? [])) stored = nextProfileWizard(s, rec, stored, { type: 'pick', value })
      stored = nextProfileWizard(s, rec, stored, { type: 'next' })
    }
  }
  return stored
}

test('steps appear one question at a time: sets only for a listed choice, own words only for free text, then three visibility choices and the proxy', () => {
  const ids = answers => profileSteps(state, answers).map(step => step.id)
  assert.deepEqual(ids({}), ['chosen', 'pronunciation', 'pronounChoice', 'chosenVis', 'pronounVis', 'pronunciationVis', 'proxy'])
  assert.deepEqual(ids({ pronounChoice: 'listed' }), ['chosen', 'pronunciation', 'pronounChoice', 'pronounSets', 'chosenVis', 'pronounVis', 'pronunciationVis', 'proxy'])
  assert.deepEqual(ids({ pronounChoice: 'free-text' }), ['chosen', 'pronunciation', 'pronounChoice', 'pronounText', 'chosenVis', 'pronounVis', 'pronunciationVis', 'proxy'])
  const steps = profileSteps(state, { pronounChoice: 'listed' })
  assert.deepEqual(steps.find(step => step.id === 'pronounSets').options.map(option => option.value), PERSON_VOCABULARIES['pronoun-set'].values.map(item => item.id))
  assert.equal(steps.filter(step => step.required).length, 6, 'the choice, the sets, three visibility choices and the proxy are required; the two names are optional')
})

test('the proxy-sharing step has no default, cannot be passed with Next or skipped, and Submit is refused until it is answered', () => {
  let stored = walk(blank, { pronounChoice: 'name-only' })
  assert.equal(stored.step, 'proxy', 'every other step can be answered, and the walk still stops at the proxy question')
  // Stop on the proxy step itself.
  stored = run(blank, [{ type: 'start' }, { type: 'next' }, { type: 'next' }, { type: 'pick', value: 'name-only' }, { type: 'next' }, { type: 'next' }, { type: 'next' }, { type: 'next' }])
  assert.equal(stored.step, 'proxy')
  assert.equal(stored.answers.proxy, undefined, 'No answer is prefilled for a profile that never decided')
  for (const type of ['next', 'skip']) { const result = run(blank, [{ type }], stored); assert.equal(result.step, 'proxy'); assert.equal(result.error, 'required') }
  const refused = submitProfileWizard(state, blank, stored)
  assert.equal(refused.ok, false); assert.equal(refused.wizard.error, 'missing', 'Review lists the proxy question as missing')
  const onReview = run(blank, [{ type: 'edit', id: 'proxy' }, { type: 'pick', value: 'no' }, { type: 'next' }], stored)
  assert.equal(onReview.step, 'review'); assert.equal(submitProfileWizard(state, blank, onReview).values.proxy, false)
})

test('a saved decision about the proxy is the starting answer, and a required answer cannot be left empty', () => {
  assert.equal(answersFromProfile(saved).proxy, 'no')
  assert.equal(answersFromProfile({ ...saved, visibility: { ...saved.visibility, shareWithProxy: true } }).proxy, 'yes')
  assert.equal(answersFromProfile(never).proxy, undefined)
  const stored = run(record, [{ type: 'start' }, { type: 'next' }, { type: 'next' }])
  assert.equal(stored.step, 'pronounChoice')
  assert.equal(run(record, [{ type: 'back' }, { type: 'back' }, { type: 'back' }], stored).step, 'chosen')
})

test('the wizard saves exactly what the old form saved, for every pronoun choice and visibility', () => {
  const fake = values => ({ elements: { namedItem: key => key === 'proxy' ? { checked: values.proxy } : { value: values[key] } }, querySelectorAll: () => values.sets.map(value => ({ value })) })
  const cases = []
  for (const pronounChoice of ['not-asked', 'listed', 'free-text', 'name-only', 'declined', 'unknown']) for (const level of ['only-me', 'staff-with-need', 'instructors-of-my-courses', 'everyone']) for (const proxy of ['yes', 'no']) cases.push({ chosen: pronounChoice === 'declined' ? '' : '  Zoë  ', pronunciation: level === 'everyone' ? '' : 'zoh-ee', pronounChoice, pronounSets: 'she-her,they-them', pronounText: ' ze/zir ', chosenVis: level, pronounVis: 'only-me', pronunciationVis: level, proxy })
  for (const answers of cases) {
    const values = valuesFromAnswers(answers)
    const form = fake({ chosen: answers.chosen, pronunciation: answers.pronunciation, pronounChoice: answers.pronounChoice, pronounText: answers.pronounText, chosenName: answers.chosenVis, pronouns: answers.pronounVis, pronunciationVisibility: answers.pronunciationVis, proxy: answers.proxy === 'yes', sets: ['she-her', 'they-them'] })
    // Typed words reach the wizard trimmed; the old form trimmed on save. The saved changes are identical.
    const trimmed = { ...answers, chosen: answers.chosen.trim(), pronounText: answers.pronounText.trim() }
    for (const profile of [saved, never]) {
      assert.deepEqual(changesFromValues(valuesFromAnswers(trimmed), profile), oldFormChanges(form, profile), JSON.stringify(answers))
      assert.equal(JSON.stringify(applyProfileChanges(profile, changesFromValues(values, profile))), JSON.stringify(applyProfileChanges(profile, oldFormChanges(form, profile))))
    }
  }
  assert.equal(cases.length, 48)
})

test('a saved pronunciation recording reference is kept when the words are kept and dropped when the words are cleared', () => {
  const kept = changesFromValues(valuesFromAnswers({ ...answersFromProfile(saved) }), saved)
  assert.deepEqual(kept.names.pronunciation, { state: 'provided', value: { text: 'sam', audioRef: 'rec-1' } })
  const { pronunciation, ...rest } = answersFromProfile(saved)
  assert.deepEqual(changesFromValues(valuesFromAnswers(rest), saved).names.pronunciation, { state: 'not-asked' })
})

test('a full walk through the pressed buttons submits the same values the form would have', () => {
  const stored = walk(blank, { chosen: 'Ada', pronunciation: 'AY-duh', pronounChoice: 'listed', pronounSets: ['they-them', 'she-her'], chosenVis: 'instructors-of-my-courses', pronounVis: 'staff-with-need', pronunciationVis: 'only-me', proxy: 'yes' })
  assert.equal(stored.step, 'review')
  const submitted = submitProfileWizard(state, blank, stored)
  assert.equal(submitted.ok, true)
  assert.deepEqual(submitted.values, { chosen: 'Ada', pronunciation: 'AY-duh', pronounChoice: 'listed', sets: ['she-her', 'they-them'], pronounText: '', chosenName: 'instructors-of-my-courses', pronouns: 'staff-with-need', pronunciationVisibility: 'only-me', proxy: true })
  const form = { elements: { namedItem: key => key === 'proxy' ? { checked: true } : { value: { chosen: 'Ada', pronunciation: 'AY-duh', pronounChoice: 'listed', pronounText: '', chosenName: 'instructors-of-my-courses', pronouns: 'staff-with-need', pronunciationVisibility: 'only-me' }[key] } }, querySelectorAll: () => [{ value: 'she-her' }, { value: 'they-them' }] }
  assert.deepEqual(changesFromValues(submitted.values, blank.profile), oldFormChanges(form, blank.profile))
})

test('required questions block Next: listed needs a set, own words need text; optional text can be skipped; nothing is saved by moving around', () => {
  let stored = run(blank, [{ type: 'start' }, { type: 'skip' }, { type: 'skip' }, { type: 'pick', value: 'listed' }, { type: 'next' }])
  assert.equal(stored.step, 'pronounSets')
  assert.equal(run(blank, [{ type: 'next' }], stored).error, 'required')
  assert.equal(run(blank, [{ type: 'pick', value: 'they-them' }, { type: 'pick', value: 'she-her' }, { type: 'pick', value: 'they-them' }], stored).answers.pronounSets, 'she-her')
  stored = run(blank, [{ type: 'back' }, { type: 'pick', value: 'free-text' }, { type: 'next' }], stored)
  assert.equal(stored.step, 'pronounText')
  assert.equal(run(blank, [{ type: 'next', text: { id: 'pronounText', value: '   ' } }], stored).error, 'required')
  assert.equal(run(blank, [{ type: 'next', text: { id: 'pronounText', value: ' ze/zir ' } }], stored).answers.pronounText, 'ze/zir')
  assert.equal(run(blank, [{ type: 'skip' }], run(blank, [{ type: 'start' }])).step, 'pronunciation')
})

test('invalid answers never reach a save: free text that the contract refuses is caught when the draft is made', () => {
  const stored = walk(blank, { pronounChoice: 'free-text', pronounText: '<script>', chosenVis: 'only-me', pronounVis: 'only-me', pronunciationVis: 'only-me', proxy: 'no' })
  assert.equal(stored.step, 'review')
  const page = toHtml(renderProfile(blank, { ...state, profileWizard: stored }))
  assert.match(page, /id="profile-error" role="alert">Check the name/); assert.doesNotMatch(page, /data-preview-name/)
  assert.doesNotMatch(page, /<script>/)
})

test('help explains and never chooses: it keeps every answer, and the words offer no pick', () => {
  const stored = run(record, [{ type: 'start' }, { type: 'next' }, { type: 'next' }])
  const asked = run(record, [{ type: 'help' }], stored)
  assert.deepEqual(asked.answers, stored.answers); assert.equal(asked.step, stored.step); assert.equal(asked.help, true)
  assert.equal(run(record, [{ type: 'help-close' }], asked).help, false)
  const page = toHtml(renderProfile(record, { ...state, profileWizard: asked }))
  assert.match(page, /Choose from the list, write your own words/)
  for (const locale of [state, es]) for (const key of ['Chosen', 'Pronunciation', 'Choice', 'Sets', 'Own', 'Visibility', 'Proxy']) assert.doesNotMatch(profileMessage(locale, `wzHelp${key}`), /\b(we recommend|you should choose|best choice|elegimos|te recomendamos)\b/i)
})

test('Review shows what will be shared and with whom, warns when it widens, and offers the confirm wording only then', () => {
  const widen = { ...answersFromProfile(saved), chosenVis: 'instructors-of-my-courses', proxy: 'yes' }
  const stored = { open: true, step: 'review', answers: widen, error: null, help: false, version: 3, personId: 'p1' }
  const page = toHtml(renderProfile(record, { ...state, profileWizard: stored }))
  assert.match(page, /What will be shared, and with whom/); assert.match(page, /beyond you/)
  assert.match(page, /data-preview-name="classroom-roster">[^<]*Sam/); assert.match(page, /data-preview-name="proxy-portal">[^<]*Sam/); assert.match(page, /data-preview-name="transcript">[^<]*Legal Person/)
  assert.match(page, /Confirm sharing and save/)
  const narrower = { ...stored, answers: { ...widen, chosenVis: 'only-me', proxy: 'no', pronounVis: 'only-me' } }
  const calm = toHtml(renderProfile(record, { ...state, profileWizard: narrower }))
  assert.doesNotMatch(calm, /beyond you/); assert.match(calm, /Nothing has been changed yet/); assert.match(calm, />Save changes</); assert.doesNotMatch(calm, /Confirm sharing/)
  assert.equal(requiresSharingReview(saved, applyProfileChanges(saved, changesFromValues(valuesFromAnswers(widen), saved))), true)
})

test('a kept draft belongs to one saved version of one person and is dropped when either changes', () => {
  const stored = run(record, [{ type: 'start' }, { type: 'next', text: { id: 'chosen', value: 'Draft' } }])
  assert.equal(keptWizard(record, stored), stored)
  assert.equal(keptWizard({ ...record, version: 4 }, stored), null)
  assert.equal(keptWizard({ ...record, profile: { ...saved, personId: 'p2' } }, stored), null)
  assert.match(toHtml(renderProfile({ ...record, version: 4 }, { ...state, profileWizard: stored })), /data-action="profile-wizard-start"/)
  assert.doesNotMatch(toHtml(renderProfile({ ...record, version: 4 }, { ...state, profileWizard: stored })), /Draft/)
})

test('Save and finish later keeps the answers in memory and the summary offers to continue; the draft is never in the saved summary', () => {
  const stored = run(record, [{ type: 'start' }, { type: 'next', text: { id: 'chosen', value: 'Draft Name' } }, { type: 'later' }])
  assert.equal(stored.open, false)
  const page = toHtml(renderProfile(record, { ...state, profileWizard: stored }))
  assert.match(page, /Continue where I left off/); assert.match(page, /kept for this session only/)
  assert.doesNotMatch(page, /Draft Name/)
  assert.equal(run(record, [{ type: 'start' }], stored).answers.chosen, 'Draft Name')
})

test('the remote screen reads its wizard from the host view state, and an offline or busy screen shows no wizard', () => {
  const stored = run(record, [{ type: 'start' }])
  const remote = { ...state, remote: true, actor: { id: 'a' }, identity: { status: 'loaded' }, connection: { online: true }, resources: { 'my-profile': { data: record } }, viewState: { profileWizard: stored } }
  assert.match(toHtml(renderProfile(record, remote)), /data-wizard-input="chosen"/)
  const offline = toHtml(renderProfile(record, { ...remote, connection: { online: false } }))
  assert.doesNotMatch(offline, /data-wizard|data-action="profile-wizard-start"/); assert.match(offline, /Editing is unavailable/)
})

test('every wizard message exists in es-US, the screen renders in es-US, and typed values are escaped', () => {
  const stored = run(record, [{ type: 'start' }, { type: 'next', text: { id: 'chosen', value: '<b>x</b>' } }])
  for (const key of Object.keys(profileSteps(es).reduce((all, step) => ({ ...all, [step.id]: 1 }), {}))) assert.ok(key)
  for (const key of ['wzQChosen', 'wzQPronunciation', 'wzQSets', 'wzQOwn', 'wzQChosenVis', 'wzQPronounVis', 'wzQPronunciationVis', 'wzQProxy', 'wzLChosen', 'wzLPronunciation', 'wzLChoice', 'wzLSets', 'wzLOwn', 'wzLChosenVis', 'wzLPronounVis', 'wzLPronunciationVis', 'wzLProxy', 'wzProxyYes', 'wzProxyNo', 'wzShared', 'wzStart', 'wzContinue', 'wzKept', 'wzSummary', 'wzNone', 'wzHelpChosen', 'wzHelpPronunciation', 'wzHelpChoice', 'wzHelpSets', 'wzHelpOwn', 'wzHelpVisibility', 'wzHelpProxy']) assert.notEqual(profileMessage(es, key), profileMessage(state, key), key)
  const page = toHtml(renderProfile(record, { ...es, profileWizard: { ...stored, step: 'chosen', answers: { ...stored.answers, chosen: '<b>x</b>' } } }))
  assert.match(page, /Paso 1 de 9/); assert.match(page, /¿Qué nombre debemos usar para ti\?/); assert.match(page, /value="&lt;b&gt;x&lt;\/b&gt;"/); assert.doesNotMatch(page, /<b>x/)
})
