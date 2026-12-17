import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { LIFECYCLE_API_ACTIONS, createLifecycleApi, lifecycleResources } from './api.js'
import { PROPOSAL_MESSAGES } from './proposal-copy.js'
import { fixedFieldOf, proposalSteps, valuesFromAnswers } from './proposal-wizard.js'

// Step 8.2.32: the lifecycle proposal form as a wizard. A stub store stands in for the host: it keeps the view state a real host keeps,
// records the writes, and the "page" is the markup the api renders, so a press reads the hidden values from what was last rendered.
const ACTIONS = Object.keys(LIFECYCLE_API_ACTIONS)
const TYPED = { term: '2027FA', intendedMajor: 'Nursing', evidenceRef: 'ev-1', loanId: 'loan-1', amount: '500', taskId: 'task-1', aidYear: '2026-27', deadline: '2030-12-05', depositCents: '50000', sectionId: 'sec-1', subject: 'person-a', accessReason: 'Review the record', rationale: 'Because it is needed.' }
const dataOf = (revision) => ({ found: true, revision, rows: [{ applicationId: 'app-1', revision }], holds: [{ id: 'hold-1', revision }], depositCents: 100, currency: 'USD', deadline: '2030-01-01' })
const rig = (actionId, { revision = 'r1', language = 'en-US', actor = { id: 'staff-1' } } = {}) => {
  const action = LIFECYCLE_API_ACTIONS[actionId], writes = [], sends = []
  const domain = createLifecycleApi({ actions: [actionId], send: undefined })
  const state = { actor, preferences: { language, locale: language }, identity: { status: 'loaded' }, connection: { online: true }, viewState: {}, resources: {}, detail: null }
  const load = (rev) => {
    const data = dataOf(rev)
    state.resources = { [action.resource]: { status: 'loaded', data: { data } } }
    state.detail = action.subject ? { status: 'loaded', data: { workUnitId: `highered.${action.resource}`, data } } : null
  }
  load(revision)
  const store = {
    getState: () => state, loadDetail: async () => {}, change: async (path, body) => { writes.push({ path, body }); return { status: 202, body: { proposal: { id: 'p1', status: 'awaiting_approval' } } } },
    setViewState(patch) { state.viewState = JSON.parse(JSON.stringify({ ...state.viewState, ...patch })); return { ok: true } },
  }
  const page = () => toHtml(domain.render(action.resource, { data: state.resources[action.resource].data.data }, state))
  const key = () => /data-key="([^"]+)"/.exec(page())?.[1]
  const press = async (name, { value, typed, from, id } = {}) => {
    const markup = from ?? page(), segment = markup.split('data-lifecycle-wizard data-key=').slice(1).find((part) => part.startsWith(`"${key()}"`))
    const hidden = [...segment.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map(([, name, field]) => ({ name, value: field }))
    const step = state.viewState.lifecycleWizard?.step
    const input = typed === undefined ? null : { dataset: { wizardInput: step }, value: typed }
    const root = { dataset: { operation: actionId, key: key() }, querySelector: (selector) => (selector === '[data-wizard-input]' ? input : null), querySelectorAll: () => hidden }
    const start = /data-action="lifecycle-wizard-start" data-subject="([^"]*)" data-access-reason="([^"]*)"/.exec(segment)
    const dataset = { action: name, value, id, ...(name === 'lifecycle-wizard-start' && start ? { subject: start[1], accessReason: start[2] } : {}) }
    return domain.bindings.click[name](store, { dataset, closest: () => root }, { focusAfter() {}, focusMain() {} })
  }
  return { domain, state, store, writes, sends, page, press, load, action, step: () => state.viewState.lifecycleWizard?.step }
}
/** Drives the wizard through every question of the action with the typed values, picking the last option, then stops on Review. */
const answerAll = async (r, actionId, overrides = {}) => {
  await r.press('lifecycle-wizard-start')
  for (const step of proposalSteps({ preferences: {} }, actionId)) {
    assert.equal(r.step(), step.id)
    if (step.kind === 'choice') { await r.press('lifecycle-wz-pick', { value: step.options.at(-1).value }); await r.press('lifecycle-wz-next') }
    else if (!step.required && !(step.id in TYPED)) await r.press('lifecycle-wz-skip')
    else await r.press('lifecycle-wz-next', { typed: overrides[step.id] ?? TYPED[step.id] })
  }
  assert.equal(r.step(), 'review')
}
/** A frozen copy of what the old form held and sent: its controls in order, a select untouched sends its first option, and the pick here is the last. */
const oldValues = (actionId, revision = 'r1') => {
  const action = LIFECYCLE_API_ACTIONS[actionId], values = {}
  if (actionId !== 'register') values.expectedRevision = revision
  for (const field of action.fields || []) values[field.name] = actionId === 'decideApplication' && field.name === 'applicationId' ? 'app-1' : actionId === 'clearHold' && field.name === 'holdId' ? 'hold-1' : field.options ? field.options.at(-1) : (field.optional ? TYPED[field.name] : TYPED[field.name])
  if (action.subject) { values.subject = TYPED.subject; values.accessReason = TYPED.accessReason }
  values.rationale = TYPED.rationale
  return values
}

test('every action gets its questions from its definition: fixed record references hidden, options as buttons, the reason last', () => {
  for (const id of ACTIONS) {
    const action = LIFECYCLE_API_ACTIONS[id], steps = proposalSteps({ preferences: {} }, id)
    const fields = (action.fields || []).filter((field) => field.name !== fixedFieldOf(id))
    assert.deepEqual(steps.slice(0, fields.length).map((step) => step.id), fields.map((field) => field.name), id)
    assert.deepEqual(steps.slice(fields.length).map((step) => step.id), [...(action.subject ? ['subject', 'accessReason'] : []), 'rationale'], id)
    for (const field of fields) {
      const step = steps.find((candidate) => candidate.id === field.name)
      assert.equal(step.kind, field.options ? 'choice' : 'text'); assert.equal(step.required, !field.optional)
      if (field.options) assert.deepEqual(step.options.map((option) => option.value), field.options)
    }
    assert.ok(steps.every((step) => step.help === true && step.label && step.question))
    assert.equal(steps.at(-1).maxLength, 2000)
  }
  assert.equal(fixedFieldOf('decideApplication'), 'applicationId'); assert.equal(fixedFieldOf('clearHold'), 'holdId'); assert.equal(fixedFieldOf('acceptOffer'), null)
  assert.equal(proposalSteps({ preferences: {} }, 'respondLoan').find((step) => step.id === 'amount').required, false)
})

test('the panel starts as a short card with the revision and the record kept as hidden values, and nothing is typed until Start', () => {
  const r = rig('decideApplication')
  const markup = r.page()
  assert.match(markup, /data-lifecycle-wizard/); assert.match(markup, /data-operation="decideApplication"/)
  assert.match(markup, /<input type="hidden" name="expectedRevision" value="r1"/); assert.match(markup, /<input type="hidden" name="applicationId" value="app-1"/)
  assert.match(markup, /data-action="lifecycle-wizard-start"/); assert.doesNotMatch(markup, /<textarea|<select|name="rationale"|data-wizard-input/)
  assert.deepEqual(r.state.viewState, {})
  assert.equal(r.domain.viewState, true)
})

test('Submit from the wizard sends exactly the request the old form sent, once, for every action', async () => {
  for (const id of ACTIONS) {
    const unread = rig(id)
    if (LIFECYCLE_API_ACTIONS[id].subject) assert.equal((await unread.domain.submitObserved(unread.store, id, oldValues(id))).code, 'ACCESS_REASON_REQUIRED', `${id} needs the lookup first`)
    const prepared = rig(id)
    if (LIFECYCLE_API_ACTIONS[id].subject) await prepared.domain.loadRecord(prepared.store, lifecycleResources[LIFECYCLE_API_ACTIONS[id].resource].path, TYPED.subject, TYPED.accessReason)
    const expected = await prepared.domain.submitObserved(prepared.store, id, oldValues(id))
    const next = rig(id)
    if (LIFECYCLE_API_ACTIONS[id].subject) await next.domain.loadRecord(next.store, lifecycleResources[LIFECYCLE_API_ACTIONS[id].resource].path, TYPED.subject, TYPED.accessReason)
    await answerAll(next, id)
    assert.equal(next.writes.length, 0, `${id} sends nothing before Submit`)
    const sent = await next.press('lifecycle-wz-submit')
    assert.equal(next.writes.length, 1, id)
    assert.deepEqual(next.writes[0], prepared.writes[0], id)
    assert.equal(sent.status, expected.status)
    assert.equal(next.state.viewState.lifecycleWizard, null, `${id} clears the draft once accepted`)
  }
})

test('the subject and access reason of a lookup start the wizard filled in, as the old form did', async () => {
  const r = rig('releaseAid')
  await r.domain.loadRecord(r.store, '/v1/student-aid/aid-summary', 'person-z', 'Aid review today')
  assert.match(r.page(), /data-subject="person-z" data-access-reason="Aid review today"/)
  await r.press('lifecycle-wizard-start')
  assert.deepEqual(r.state.viewState.lifecycleWizard.answers, { subject: 'person-z', accessReason: 'Aid review today' })
})

test('a stale revision is still refused, nothing is sent, and the wizard says so; a refreshed page sends the new revision as the old form did', async () => {
  const r = rig('acceptOffer')
  await answerAll(r, 'acceptOffer')
  const shown = r.page()
  r.state.resources[r.action.resource].data.data.revision = 'r2'
  const refused = await r.press('lifecycle-wz-submit', { from: shown })
  assert.equal(refused.code, 'RECORD_CHANGED'); assert.equal(r.writes.length, 0)
  assert.equal(r.step(), 'review'); assert.equal(r.state.viewState.lifecycleWizard.refusal, 'RECORD_CHANGED')
  assert.match(r.page(), /The record changed since this form was shown/)
  r.load('r2')
  assert.match(r.page(), /name="expectedRevision" value="r2"/)
  const again = await r.press('lifecycle-wz-submit')
  assert.equal(again.status, 202); assert.equal(r.writes.length, 1); assert.equal(r.writes[0].body.payload.expectedRevision, 'r2')
  assert.equal(r.state.viewState.lifecycleWizard, null)
})

test('a server refusal keeps the draft on Review and shows its code; nothing else is sent', async () => {
  const r = rig('acceptOffer'); r.store.change = async (path, body) => { r.writes.push({ path, body }); return { status: 409, body: { error: { code: 'RECORD_LOCKED' } } } }
  await answerAll(r, 'acceptOffer'); await r.press('lifecycle-wz-submit')
  assert.equal(r.writes.length, 1); assert.equal(r.step(), 'review'); assert.match(r.page(), /RECORD_LOCKED/)
})

test('Next cannot pass a missing or too short answer, only the optional amount can be skipped, and a decision has no default', async () => {
  const r = rig('respondLoan')
  await r.press('lifecycle-wizard-start')
  assert.equal(r.step(), 'loanId')
  await r.press('lifecycle-wz-next', { typed: '' }); assert.equal(r.step(), 'loanId'); assert.equal(r.state.viewState.lifecycleWizard.error, 'required')
  assert.equal((await r.press('lifecycle-wz-skip')).ok, true); assert.equal(r.step(), 'loanId')
  await r.press('lifecycle-wz-next', { typed: 'loan-1' }); assert.equal(r.step(), 'decision')
  await r.press('lifecycle-wz-next'); assert.equal(r.step(), 'decision'); assert.equal(r.state.viewState.lifecycleWizard.error, 'required')
  assert.deepEqual(r.state.viewState.lifecycleWizard.answers, { loanId: 'loan-1' })
  await r.press('lifecycle-wz-pick', { value: 'reduce' }); await r.press('lifecycle-wz-next')
  assert.equal(r.step(), 'amount'); await r.press('lifecycle-wz-skip'); assert.equal(r.step(), 'rationale')
  await r.press('lifecycle-wz-next', { typed: 'ab' }); assert.equal(r.step(), 'rationale'); assert.match(r.page(), /Write a reason of at least 3 characters/)
  await r.press('lifecycle-wz-next', { typed: 'abc' }); assert.equal(r.step(), 'review')
  assert.equal((await r.press('lifecycle-wz-skip')).ok, true)
})

test('Review lists every answer with Edit, and Edit returns to that question with the answer kept', async () => {
  const r = rig('createOffer')
  await r.domain.loadRecord(r.store, '/v1/enrollment/offer', TYPED.subject, TYPED.accessReason)
  await answerAll(r, 'createOffer')
  const markup = r.page()
  for (const text of ['2030-12-05', '50000', 'Because it is needed.', 'Review the record']) assert.ok(markup.includes(text), text)
  assert.equal((markup.match(/data-action="lifecycle-wz-edit"/g) || []).length, 5)
  await r.press('lifecycle-wz-edit', { id: 'deadline' })
  assert.equal(r.step(), 'deadline'); assert.equal(r.state.viewState.lifecycleWizard.answers.deadline, '2030-12-05')
  await r.press('lifecycle-wz-next', { typed: '2031-01-02' }); await r.press('lifecycle-wz-edit', { id: 'rationale' }); await r.press('lifecycle-wz-next', { typed: TYPED.rationale })
  assert.equal(r.step(), 'review'); assert.equal(r.state.viewState.lifecycleWizard.answers.deadline, '2031-01-02')
})

test('Save and finish later keeps the answers for this form only, in memory, and Continue returns to the same place', async () => {
  const r = rig('acceptOffer')
  await r.press('lifecycle-wizard-start'); await r.press('lifecycle-wz-next', { typed: 'keep this reason' }); await r.press('lifecycle-wz-later')
  assert.equal(r.state.viewState.lifecycleWizard.open, false); assert.equal(r.writes.length, 0)
  assert.match(r.page(), /Your answers are kept in this session only/); assert.match(r.page(), /Continue the request/)
  await r.press('lifecycle-wizard-start')
  assert.equal(r.step(), 'review'); assert.equal(r.state.viewState.lifecycleWizard.answers.rationale, 'keep this reason')
  r.state.actor = { id: 'someone-else' }
  assert.doesNotMatch(r.page(), /Continue the request/); assert.match(r.page(), /Start the request/)
})

test('one wizard is open at a time and each record has its own form', async () => {
  const r = rig('decideApplication')
  r.state.resources[r.action.resource].data.data.rows = [{ applicationId: 'app-1', revision: 'r1' }, { applicationId: 'app-2', revision: 'r1' }]
  const keys = [...r.page().matchAll(/data-key="([^"]+)"/g)].map((match) => match[1])
  assert.deepEqual(keys, ['decideApplication:app-1', 'decideApplication:app-2'])
  assert.equal((r.page().match(/name="applicationId" value="app-[12]"/g) || []).length, 2)
})

test('Help me choose explains the question and never answers it', async () => {
  const r = rig('respondAid')
  await r.press('lifecycle-wizard-start')
  const before = r.state.viewState.lifecycleWizard.answers
  await r.press('lifecycle-wz-help')
  assert.equal(r.state.viewState.lifecycleWizard.help, true); assert.deepEqual(r.state.viewState.lifecycleWizard.answers, before)
  assert.match(r.page(), /This help does not/); assert.equal((r.page().match(/aria-pressed="true"/g) || []).length, 0)
  await r.press('lifecycle-wz-help-close'); assert.equal(r.state.viewState.lifecycleWizard.help, false)
})

test('es-US has every English message key and shows the wizard in Spanish with Spanish option labels', async () => {
  assert.deepEqual(Object.keys(PROPOSAL_MESSAGES['es-US']).sort(), Object.keys(PROPOSAL_MESSAGES['en-US']).sort())
  assert.deepEqual(Object.keys(PROPOSAL_MESSAGES['es-US'].fields).sort(), Object.keys(PROPOSAL_MESSAGES['en-US'].fields).sort())
  assert.deepEqual(Object.keys(PROPOSAL_MESSAGES['es-US'].options).sort(), Object.keys(PROPOSAL_MESSAGES['en-US'].options).sort())
  const r = rig('decideApplication', { language: 'es-US' })
  assert.match(r.page(), /Recomendar decisión de admisión/); assert.match(r.page(), /Iniciar la solicitud/)
  await r.domain.loadRecord(r.store, '/v1/admissions/queue', TYPED.subject, TYPED.accessReason)
  await r.press('lifecycle-wizard-start')
  assert.match(r.page(), /¿Qué decisión de admisión recomienda\?/); assert.match(r.page(), /Paso 1 de 5/); assert.match(r.page(), />Admitir</)
  assert.doesNotMatch(r.page(), /Which admissions decision/)
  await r.press('lifecycle-wz-next'); assert.match(r.page(), /Responda esta pregunta para continuar/)
  await r.press('lifecycle-wz-help'); assert.match(r.page(), /no elige por usted/)
})

test('valuesFromAnswers trims like the old submit and leaves the revision out of a registration change', () => {
  assert.deepEqual(valuesFromAnswers('register', { sectionId: ' s1 ', operation: 'add', rationale: ' why ' }, { expectedRevision: 'ignored' }), { sectionId: 's1', operation: 'add', rationale: 'why' })
  assert.equal(valuesFromAnswers('acceptOffer', { rationale: 'x' }, { expectedRevision: 'r9' }).expectedRevision, 'r9')
})
