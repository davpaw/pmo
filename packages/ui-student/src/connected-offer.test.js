import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { acceptanceFromRead, renderConnectedOffer } from './connected-offer.js'
import { connectedActions } from './connected-actions.js'
import { renderPreferences } from './preferences-view.js'

// Steps 8.46.4 and 8.46.5: the connected Home shows the offer from the server's reads and acts only by sending requests the student confirms.

const NOW = '2026-12-08T14:00:00Z'
const EN = { preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York' }, scheduleNow: NOW }
const ES = { preferences: { language: 'es-US', locale: 'es-US', timeZone: 'America/New_York' }, scheduleNow: NOW }
const ACCEPTED = {
  found: true, offerId: 'offer-1', status: 'accepted', depositCents: 50000, deadline: '2026-12-20T17:00:00.000Z', deposit: null, smsConsent: { active: true },
  tasks: { deposit: { status: 'open', dueAt: '2026-12-20T17:00:00.000Z' }, housing: { status: 'completed', dueAt: '2026-12-20T17:00:00.000Z', evidenceRef: 'housing-preference:S1:x' }, 'student-id': { status: 'overdue', dueAt: '2026-12-01T17:00:00.000Z' }, 'meal-plan': { status: 'open', dueAt: '2026-12-20T17:00:00.000Z' } },
}
const render = (data, state = EN) => toHtml(renderConnectedOffer(data, state))

test('an accepted offer shows each task and due notices without reminder controls on Home', () => {
  const out = render(ACCEPTED)
  assert.match(out, /data-connected-offer="accepted"/)
  assert.match(out, /You accepted your offer/)
  for (const id of ['deposit', 'housing', 'student-id', 'meal-plan']) assert.match(out, new RegExp(`data-task="${id}"`))
  assert.match(out, /Done/); assert.match(out, /Overdue/)
  assert.match(out, /data-due-item="deposit"/, 'the due notices come from the same data')
  assert.doesNotMatch(out, /data-due-item="housing"/, 'a finished task is not due')
  assert.doesNotMatch(out, /Text reminders|smsNumber|smsOn/)
  assert.match(out, /confirm it under “Your requests”/)
  assert.match(out, /data-id-photo="start"/, 'the first-ID request starts with taking or choosing a photo, not a sample or a typed reference')
  assert.doesNotMatch(out, /data-form="connected-id"|id-photo-ref/)
  assert.doesNotMatch(out, /sample photo/i)
})

test('open, declined, expired and no offer each read plainly; only an open or accepted offer offers anything to do', () => {
  const open = render({ ...ACCEPTED, status: 'open', tasks: {}, smsConsent: { active: false } })
  assert.match(open, /data-acceptance="open"/); assert.match(open, /data-action="offer-ask"/); assert.doesNotMatch(open, /Text reminders|smsNumber|smsOn/)
  const declined = render({ ...ACCEPTED, status: 'declined', tasks: {} })
  assert.match(declined, /You declined your offer/); assert.doesNotMatch(declined, /data-action="offer-ask"|data-due-item|<form/)
  const expired = render({ ...ACCEPTED, status: 'expired', tasks: {}, deadline: '2026-12-09T17:00:00.000Z' }, { ...EN, scheduleNow: '2026-12-08T14:00:00Z' })
  assert.match(expired, /data-level="expired"/, 'the server\'s word is kept even when this clock is behind'); assert.doesNotMatch(expired, /data-action="offer-ask"/)
  const none = render({ found: false, message: 'No enrollment offer is on file.' })
  assert.match(none, /data-connected-offer="none"/); assert.match(none, /You have no offer on file/)
  assert.match(render(undefined), /data-connected-offer="none"/)
  assert.match(render({ found: true, status: 'weird', deadline: 'not a date' }), /data-connected-offer="none"/, 'a malformed read is shown as no offer, not guessed')
})

test('the read\'s overdue and expired states are rebuilt from dates, a number is never taken from it, and a recorded task can be finished', () => {
  const acc = acceptanceFromRead({ ...ACCEPTED, number: '+15551234567', smsConsent: { active: true, number: '+15551234567' }, ownerEvidence: { 'student-id': true, 'meal-plan': true, housing: true } })
  assert.equal(acc.tasks['student-id'].status, 'open')
  assert.equal(acc.sms.number, null)
  assert.deepEqual(acc.finishable, ['student-id', 'meal-plan'], 'only open tasks the owning office has recorded can be finished')
  assert.equal(acceptanceFromRead({ ...ACCEPTED, status: 'expired' }).status, 'open')
  assert.equal(acceptanceFromRead(null), null)
  assert.doesNotMatch(render({ ...ACCEPTED, number: '+15551234567' }), /5551234567/)
  assert.match(render({ ...ACCEPTED, ownerEvidence: { 'meal-plan': true } }), /data-action="task-finish" data-task="meal-plan"/)
})

test('the card follows the language and locale', () => {
  const out = render(ACCEPTED, ES)
  assert.match(out, /Aceptó su oferta/); assert.match(out, /20 de diciembre de 2026/)
  assert.match(out, /Obtenga su identificación estudiantil/); assert.doesNotMatch(out, /recordatorios por texto/, 'reminders are on Preferences, not Home')
  assert.match(out, /Foto de la tarjeta de identificación/); assert.match(out, /Tomar foto/)
  assert.doesNotMatch(out, /You accepted|Done|Overdue|Take photo/)
})

test('connected Preferences shows the reminder status and STOP wording in English and Spanish', () => {
  for (const [state, on, stop] of [[EN, /Text reminders are on\. Reply STOP to a message to end them\./, /Turn off text reminders/], [ES, /Los recordatorios por texto están activados\. Responda STOP a un mensaje para cancelarlos\./, /Desactivar los recordatorios por texto/]]) {
    const out = toHtml(renderPreferences({ ...state, homeOpen: { prefs: true }, viewState: { open: { prefs: true } }, acceptance: acceptanceFromRead(ACCEPTED), acceptanceConnected: true }))
    assert.match(out, on); assert.match(out, stop)
  }
})

const response = (body, status = 200) => ({ status, json: async () => body })
const connected = async ({ offer = () => response({ data: ACCEPTED }), housing = () => response({ data: { found: false } }), post = () => response({ proposal: { id: 'p1', status: 'awaiting_approval' } }, 202) } = {}) => {
  const calls = []
  const store = createHost({ modules: [studentModule], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const u = new URL(url), method = options.method || 'GET'
    calls.push({ method, path: u.pathname, body: options.body ? JSON.parse(options.body) : null })
    if (u.pathname.endsWith('session')) return response({ actor: { id: 'S1', roles: ['student'] } })
    if (method === 'GET' && u.pathname === '/v1/enrollment/offer') return offer()
    if (method === 'GET' && u.pathname === '/v1/housing/housing-request') return housing()
    if (method === 'GET' && u.pathname === '/v1/housing/available-rooms') return response({ data: { byBuilding: [{ name: 'Oak Hall', kind: 'first-year', open: 12 }, { name: 'Elm House', kind: 'first-year', open: 3 }] } })
    if (method === 'GET' && u.pathname === '/v1/housing/assignment') return response({ data: { found: false } })
    if (method === 'GET' && u.pathname === '/v1/platform/proposals') return response({ proposals: [] })
    if (method === 'POST') return post(u.pathname)
    return response({ error: { code: 'NOT_FOUND' } }, 404)
  } } })
  await store.ready
  return { store, calls, posts: () => calls.filter((call) => call.method === 'POST') }
}
const el = (dataset, fields = {}) => ({ dataset, closest: () => ({ elements: Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, typeof value === 'boolean' ? { checked: value } : { value }])) }) })
const OPEN = { ...ACCEPTED, status: 'open', tasks: {}, smsConsent: { active: false }, revision: 'rev-1' }
const notice = (store) => store.getState().viewState?.acceptanceUi?.notice

test('on the connected Home the card comes from the offer read, and a failed read says so instead of showing the demo offer', async () => {
  const ok = await connected()
  const page = renderAppHtml(ok.store.getState(), ok.store.meta)
  assert.ok(ok.calls.some((call) => call.method === 'GET' && call.path === '/v1/enrollment/offer'), 'the offer is read from the server')
  assert.ok(ok.calls.some((call) => call.method === 'GET' && call.path === '/v1/housing/housing-request'), 'and so is the saved housing request')
  assert.match(page, /data-connected-offer="accepted"/)
  assert.match(page, /Your housing request/)
  const failed = await connected({ offer: () => response({ error: { code: 'READ_FAILED', message: 'down' } }, 503) })
  const down = renderAppHtml(failed.store.getState(), failed.store.meta)
  assert.doesNotMatch(down, /data-connected-offer="accepted"|data-acceptance=/)
  assert.doesNotMatch(down, /Accept my offer/)
})

test('accepting asks for a confirmation, then sends one request with the offer revision and the opt-in the student gave', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(NOW) })
  const host = await connected({ offer: () => response({ data: OPEN }) })
  const click = host.store.meta.bindings.click
  assert.equal((await click['offer-ask'](host.store, el({ decision: 'accept' }, { smsOn: true, smsNumber: '12345' }))).ok, false, 'a bad number is refused before anything is sent')
  assert.equal(host.posts().length, 0)
  assert.equal((await click['offer-ask'](host.store, el({ decision: 'accept' }, { smsOn: true, smsNumber: '+15551234567' }))).ok, true)
  assert.match(renderAppHtml(host.store.getState(), host.store.meta), /data-offer-confirm="accept"/, 'the confirmation says what accepting does')
  assert.equal(host.posts().length, 0, 'asking sends nothing')
  assert.equal((await click['offer-confirm'](host.store)).ok, true)
  assert.deepEqual(host.posts().map((call) => call.path), ['/v1/enrollment/acceptance'])
  assert.deepEqual(host.posts()[0].body.payload, { decision: 'accept', expectedRevision: 'rev-1', smsOptIn: { optIn: true, number: '+15551234567', wordingVersion: 'sms-reminders-v1' } })
  assert.equal(notice(host.store).kind, 'sent')
  assert.match(renderAppHtml(host.store.getState(), host.store.meta), /Request sent\. Confirm it under “Your requests”/)
})

test('declining also withdraws a saved housing request, as one visible step; a failed withdrawal is said plainly', async () => {
  const saved = { found: true, status: 'requested', sleep: 'early', guests: 'rarely', cleanliness: 3, smokes: false, needsAccessibleRoom: false, residenceRanks: ['oak-hall'], requestedAt: '2026-12-08T10:00:00.000Z' }
  const host = await connected({ offer: () => response({ data: OPEN }), housing: () => response({ data: saved }) })
  const click = host.store.meta.bindings.click
  await click['offer-ask'](host.store, el({ decision: 'decline' }, { smsOn: false, smsNumber: '' }))
  await click['offer-confirm'](host.store)
  assert.deepEqual(host.posts().map((call) => [call.path, call.body.payload.decision ?? (call.body.payload.withdraw ? 'withdraw' : '')]), [['/v1/enrollment/acceptance', 'decline'], ['/v1/housing/housing-preference', 'withdraw']])
  assert.equal(notice(host.store).kind, 'declineHousing')
  assert.match(renderAppHtml(host.store.getState(), host.store.meta), /Two requests were sent: decline your offer and withdraw your housing request/)
  const partial = await connected({ offer: () => response({ data: OPEN }), housing: () => response({ data: saved }), post: (path) => path.endsWith('acceptance') ? response({ proposal: { id: 'p1' } }, 202) : response({ error: { code: 'PREFERENCE_NOT_FOUND' } }, 409) })
  await partial.store.meta.bindings.click['offer-ask'](partial.store, el({ decision: 'decline' }, { smsOn: false, smsNumber: '' }))
  assert.equal((await partial.store.meta.bindings.click['offer-confirm'](partial.store)).ok, false)
  assert.equal(notice(partial.store).kind, 'partial')
})

test('a refused or stale request is explained in the student\'s language and nothing is shown as sent', async () => {
  for (const [code, text] of [['STALE_LIFECYCLE_RECORD', /your offer changed\. Refresh and try again/], ['OFFER_DEADLINE_PASSED', /the offer deadline has passed/], ['SOMETHING_NEW', /the college could not accept it\. Nothing was changed/]]) {
    const host = await connected({ offer: () => response({ data: OPEN }), post: () => response({ error: { code } }, 409) })
    await host.store.meta.bindings.click['offer-ask'](host.store, el({ decision: 'accept' }, { smsOn: false, smsNumber: '' }))
    assert.equal((await host.store.meta.bindings.click['offer-confirm'](host.store)).ok, false)
    const page = renderAppHtml(host.store.getState(), host.store.meta)
    assert.match(page, /data-connected-notice="refused"/); assert.match(page, text); assert.doesNotMatch(page, /Request sent/)
  }
})

test('housing preferences are checked here before sending, then sent as one request with consent for an accessible-room need', async () => {
  const host = await connected()
  // The residences are the dorms read's, loaded with the Housing screen: with none loaded no ranking is valid.
  host.store.navigate('housing'); await host.store.load()
  const form = (entries) => { const data = new FormData(); for (const [name, value] of Object.entries(entries)) data.append(name, value); return data }
  assert.equal((await connectedActions.saveHousing(host.store, form({ sleep: 'early' }))).ok, false)
  assert.equal(host.posts().length, 0)
  assert.equal((await connectedActions.saveHousing(host.store, form({ sleep: 'early', guests: 'rarely', cleanliness: '3', smokes: 'no', needsAccessibleRoom: 'on' }))).ok, false, 'an accessible-room need needs the student\'s consent')
  assert.equal(host.posts().length, 0)
  assert.equal((await connectedActions.saveHousing(host.store, form({ sleep: 'early', guests: 'rarely', cleanliness: '3', smokes: 'no', needsAccessibleRoom: 'on', accessibleRoomConsent: 'on', rank1: 'oak-hall', rank2: 'elm-house' }))).ok, true)
  assert.deepEqual(host.posts()[0].body.payload, { purpose: 'housing-assignment-request', sleep: 'early', guests: 'rarely', cleanliness: 3, smokes: false, needsAccessibleRoom: true, accessibleRoomConsent: true, residenceRanks: ['oak-hall', 'elm-house'] })
})

test('a first ID needs a safe photo reference; a meal plan sends only the plan; finishing a task sends no evidence', async () => {
  const host = await connected()
  for (const bad of ['', 'https://example.com/me.jpg', 'data:image/png;base64,AAAA', 'a b']) assert.equal((await connectedActions.requestId(host.store, bad)).ok, false, bad)
  assert.equal(host.posts().length, 0)
  assert.equal(host.store.getState().viewState.acceptanceUi.errors.photo, 'photo', 'the guard still refuses an unsafe reference')
  assert.equal((await connectedActions.requestId(host.store, 'photos/mine.jpg')).ok, true)
  assert.equal((await connectedActions.choosePlan(host.store, 'unlimited')).ok, true)
  assert.equal((await connectedActions.finishTask(host.store, 'meal-plan')).ok, true)
  assert.equal((await connectedActions.finishTask(host.store, 'deposit')).ok, false, 'a task another office does not hold is not finished from here')
  assert.deepEqual(host.posts().map((call) => [call.path, call.body.payload]), [
    ['/v1/identity/first-card', { photoRef: 'photos/mine.jpg' }],
    ['/v1/dining/plan-choice', { planId: 'unlimited', housingStatus: 'unknown' }],
    ['/v1/enrollment/onboarding-task', { taskId: 'meal-plan' }],
  ])
})

test('the screen can send only the five acceptance requests', async () => {
  const host = await connected()
  assert.equal((await host.store.change('/v1/enrollment/deposit', { payload: {} })).ok, false)
  assert.equal(host.posts().length, 0)
})

test('the connected Housing route compares residences from the read, as bands, and shows the saved notice', async () => {
  const host = await connected()
  host.store.navigate('housing'); await host.store.load()
  const out = renderAppHtml(host.store.getState(), host.store.meta)
  assert.match(out, /data-dorms/)
  assert.match(out, /data-residence="oak-hall"/)
  assert.match(out, /data-residence="elm-house" data-band="limited"/)
  assert.doesNotMatch(out, /\b12\b open|\b3\b open|accessible reserve/i)
  assert.match(out, /data-housing-wizard/)
})

test('the connected Housing wizard keeps its answers in the view state and sends the same one request as the old form, only from Review', async () => {
  const host = await connected({ offer: () => response({ data: { ...ACCEPTED, tasks: { ...ACCEPTED.tasks, housing: { status: 'open', dueAt: '2026-12-20T17:00:00.000Z' } } } }) })
  host.store.navigate('housing'); await host.store.load()
  const wz = (action, data = {}) => host.store.meta.bindings.click[action](host.store, { dataset: { action, ...data }, closest: () => ({ dataset: { canSkip: 'true' } }) }, { focusAfter() {}, focusMain() {} })
  const stepOf = () => /data-housing-step="([^"]+)"/.exec(renderAppHtml(host.store.getState(), host.store.meta))?.[1]
  assert.equal(stepOf(), 'sleep')
  await wz('housing-wz-next')
  assert.equal(stepOf(), 'sleep'); assert.match(renderAppHtml(host.store.getState(), host.store.meta), /Answer this question to continue\./)
  for (const value of ['early', 'rarely', '3', 'no']) { await wz('housing-wz-pick', { value }); await wz('housing-wz-next') }
  await wz('housing-wz-pick', { value: 'yes' }); await wz('housing-wz-next')
  assert.equal(stepOf(), 'consent')
  await wz('housing-wz-next'); assert.equal(stepOf(), 'consent', 'the consent cannot be passed with Next')
  await wz('housing-wz-pick', { value: 'yes' }); await wz('housing-wz-next')
  await wz('housing-wz-pick', { value: 'oak-hall' }); await wz('housing-wz-next')
  await wz('housing-wz-pick', { value: 'elm-house' }); await wz('housing-wz-next'); await wz('housing-wz-skip')
  assert.equal(stepOf(), 'review')
  assert.equal(host.posts().length, 0, 'nothing is sent before Submit')
  assert.equal((await wz('housing-wz-submit')).ok, true)
  assert.deepEqual(host.posts().map((call) => call.body.payload), [{ purpose: 'housing-assignment-request', sleep: 'early', guests: 'rarely', cleanliness: 3, smokes: false, needsAccessibleRoom: true, accessibleRoomConsent: true, residenceRanks: ['oak-hall', 'elm-house'] }])
  assert.match(renderAppHtml(host.store.getState(), host.store.meta), /data-connected-notice="sent"/)
})

test('the connected Housing wizard\'s Skip for now sends nothing', async () => {
  const host = await connected({ offer: () => response({ data: { ...ACCEPTED, tasks: { ...ACCEPTED.tasks, housing: { status: 'open', dueAt: '2026-12-20T17:00:00.000Z' } } } }) })
  host.store.navigate('housing'); await host.store.load()
  await host.store.meta.bindings.click['housing-wz-later'](host.store, { dataset: { action: 'housing-wz-later' }, closest: () => ({ dataset: { canSkip: 'true' } }) })
  assert.equal(host.posts().length, 0)
  assert.match(renderAppHtml(host.store.getState(), host.store.meta), /You skipped this for now/)
})
