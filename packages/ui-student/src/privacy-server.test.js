import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { CONSENT_SCOPES } from '@highered/ui-requests'
import { studentModule } from './index.js'
import { PRIVACY_MESSAGES } from './privacy-copy.js'
import { PRIVACY_SERVER_MESSAGES } from './privacy-server-copy.js'
import { privacyBindings } from './privacy-actions.js'
import { scopeKey } from './privacy-view.js'
import { SUPPORT_APPOINTMENT_CONSENT_SCOPE as SUPPORT } from '../../../src/contracts/support-appointment-consent.js'

// Step 8.27.33: the connected Privacy screen is drawn from the consent, the access log and the access reports, with no generic resource cards.
const response = (body, status = 200) => ({ status, json: async () => body })
const ENTRY = { id: 'acc-7', at: '2026-12-08T14:00:00.000Z', byActorId: 'advisor-1', workUnitId: 'highered.academics.academic-plan', mode: 'propose', reason: 'Annual advising review for this student' }
const PROXY = { id: 'acc-9', at: '2026-12-09T14:00:00.000Z', byActorId: 'proxy-1', workUnitId: 'highered.finances.account-balance', mode: 'read', reason: 'Help me check my balance', via: 'proxy', authorizationId: 'auth-1' }
/** A stand-in for the platform: the held consent and history, the access log, and the reports. Every call is recorded. */
const platform = ({ scopes = ['ai-context:registration'], accesses = [ENTRY, PROXY], consentStatus = 200, logStatus = 200, saveStatus = 200, reportStatus = 201 } = {}) => {
  const server = { scopes, history: [], accesses, reports: [], calls: [] }
  server.fetchImpl = async (url, options = {}) => {
    const path = new URL(url).pathname, method = options.method ?? 'GET', body = options.body ? JSON.parse(options.body) : null
    server.calls.push([method, path, body])
    if (path.endsWith('/auth/session')) return response({ actor: { id: 'student-1', roles: ['student'] } })
    if (path === '/v1/platform/consent' && method === 'GET') return consentStatus === 200 ? response({ scopes: server.scopes, updatedAt: null, history: server.history }) : response({ error: { code: 'X' } }, consentStatus)
    if (path === '/v1/platform/consent' && method === 'PUT') {
      if (saveStatus !== 200) return response({ error: { code: 'X' } }, saveStatus)
      for (const scope of body.scopes) if (!server.scopes.includes(scope)) server.history.unshift({ at: '2026-12-10T15:00:00.000Z', scope, enabled: true })
      for (const scope of server.scopes) if (!body.scopes.includes(scope)) server.history.unshift({ at: '2026-12-10T15:00:00.000Z', scope, enabled: false })
      server.scopes = body.scopes
      return response({ scopes: body.scopes })
    }
    if (path === '/v1/platform/access-log') return logStatus === 200 ? response({ accesses: server.accesses }) : response({ error: { code: 'X' } }, logStatus)
    if (path === '/v1/platform/access-reports' && method === 'GET') return response({ reports: server.reports })
    if (path === '/v1/platform/access-reports' && method === 'POST') {
      if (reportStatus !== 201) return response({ error: { code: 'X' } }, reportStatus)
      server.reports.push({ id: 'ar-1', entryId: body.entryId, status: 'waiting', reportedAt: '2026-12-10T16:00:00.000Z', note: body.note })
      return response({ report: server.reports[0] }, 201)
    }
    return response({ error: { code: 'NOT_FOUND' } }, 404)
  }
  return server
}
const connect = async (server, language = 'en-US') => {
  const store = createHost({ modules: [studentModule], preferences: { language, locale: language, timeZone: 'America/New_York' }, platform: { url: 'https://college.example', fetchImpl: server.fetchImpl, now: () => '2026-12-10T15:00:00Z' } })
  await store.ready
  store.navigate('trust'); await store.load()
  // The details under each permission show on request (8.2.38); these tests read them.
  store.setViewState({ privacyUi: { reporting: null, details: true } })
  return store
}
const page = (store) => renderAppHtml(store.getState(), store.meta)
const click = (store, id, dataset = {}) => privacyBindings.click[id](store, { dataset })
const withForm = async (note, run) => { const prior = globalThis.FormData; globalThis.FormData = class { get() { return note } }; try { return await run() } finally { globalThis.FormData = prior } }

test('both catalogs have the same keys, and none repeats a key of the demonstration', () => {
  assert.deepEqual(Object.keys(PRIVACY_SERVER_MESSAGES['es-US']).sort(), Object.keys(PRIVACY_SERVER_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const key of Object.keys(PRIVACY_SERVER_MESSAGES[language])) assert.equal(Object.hasOwn(PRIVACY_MESSAGES[language], key), false, key)
})

test('connected, Privacy is drawn by the module with the server\'s permissions and no generic resource cards', async () => {
  const html = page(await connect(platform()))
  assert.match(html, /data-privacy="server"/); assert.match(html, /<h1[^>]*>Privacy and permissions</)
  assert.doesNotMatch(html, /Your permissions|Who accessed your record|What you allow|Save permissions|api-consent|not yet connected|\[object Object\]|undefined/)
  for (const scope of CONSENT_SCOPES) assert.match(html, new RegExp(`aria-labelledby="privacy-label-${scopeKey(scope.id)} privacy-state-${scopeKey(scope.id)}"`))
  assert.match(html, /id="privacy-state-registration">On</); assert.match(html, /id="privacy-state-financial">Off</)
  assert.match(html, /data-stops="financial"[^>]*>While this is off, these stop working: answers about what you owe/)
  assert.doesNotMatch(html, /data-stops="registration"/)
  assert.match(html, /data-action="privacy-toggle"/); assert.doesNotMatch(html, /data-action="toggle-consent"/)
})

test('turning a switch off saves through the consent endpoint, keeps other held scopes, and shows in the history', async () => {
  const server = platform({ scopes: ['ai-context:registration', 'ai-context:schedule', 'legacy-scope'] })
  const store = await connect(server)
  assert.doesNotMatch(page(store), /Permission history/)
  const response = await click(store, 'privacy-toggle', { scope: 'ai-context:registration' })
  assert.equal(response.status, 200)
  assert.deepEqual(server.calls.find(([method, path]) => method === 'PUT' && path === '/v1/platform/consent'), ['PUT', '/v1/platform/consent', { scopes: ['ai-context:schedule', 'legacy-scope'] }])
  const html = page(store)
  assert.match(html, /id="privacy-state-registration">Off</); assert.match(html, /data-stops="registration"[^>]*>While this is off, these stop working: answers about your courses/)
  assert.match(html, /data-privacy-notice="saved"[^>]*>Registration is off and saved/)
  assert.match(html, /Permission history \(1\)/); assert.match(html, /Registration turned off/)
  await click(store, 'privacy-toggle', { scope: 'ai-context:financial' })
  assert.match(page(store), /id="privacy-state-financial">On</); assert.match(page(store), /Permission history \(2\)/)
  assert.deepEqual(server.scopes, ['ai-context:schedule', 'legacy-scope', 'ai-context:financial'])
})

test('a switch the server did not save is unchanged and says so', async () => {
  const store = await connect(platform({ saveStatus: 500 }))
  await click(store, 'privacy-toggle', { scope: 'ai-context:registration' })
  const html = page(store)
  assert.match(html, /id="privacy-state-registration">On</); assert.match(html, /data-privacy-notice="saveFailed"[^>]*>The change to Registration was not saved/)
  assert.equal((await click(store, 'privacy-toggle', { scope: 'not-a-scope' })).code, 'NOT_ALLOWED')
})

test('each access entry shows who, what, why and when, as the server holds it, and can be reported once', async () => {
  const server = platform()
  const store = await connect(server)
  let html = page(store)
  assert.match(html, /data-log-entry="acc-7"/); assert.match(html, /advisor-1/); assert.match(html, /Annual advising review for this student/); assert.match(html, /<time datetime="2026-12-08T14:00:00.000Z"/)
  assert.match(html, /Opened by someone you authorized/); assert.match(html, /Help me check my balance/)
  assert.ok(html.indexOf('acc-9') < html.indexOf('acc-7'), 'newest first')
  assert.match(html, /aria-label="Report this access: advisor-1"/)
  await click(store, 'privacy-report-open', { entry: 'acc-7' })
  assert.match(page(store), /data-form="privacy-report-server" data-entry="acc-7"/)
  await click(store, 'privacy-report-cancel')
  assert.doesNotMatch(page(store), /data-form="privacy-report-server"/)
  await click(store, 'privacy-report-open', { entry: 'acc-7' })
  const sent = await withForm('I did not expect this', () => privacyBindings.submit['privacy-report-server'](store, { dataset: { entry: 'acc-7' } }))
  assert.equal(sent.status, 201)
  assert.deepEqual(server.calls.find(([method, path]) => method === 'POST' && path === '/v1/platform/access-reports'), ['POST', '/v1/platform/access-reports', { entryId: 'acc-7', note: 'I did not expect this' }])
  html = page(store)
  assert.match(html, /data-reported="acc-7" data-report-status="waiting"[^>]*>You reported this on [^<]*The privacy office has not decided yet/)
  assert.match(html, /data-privacy-notice="reportSent"/); assert.doesNotMatch(html, /aria-label="Report this access: advisor-1"/)
  assert.match(html, /aria-label="Report this access: proxy-1"/)
  assert.doesNotMatch(html, /data-form="privacy-report-server"/)
})

test('a decided report shows the privacy office\'s finding and its reason as held; a refused report says so', async () => {
  const server = platform()
  server.reports.push({ id: 'ar-1', entryId: 'acc-7', status: 'dismissed', reportedAt: '2026-12-09T10:00:00.000Z', decidedAt: '2026-12-10T10:00:00.000Z', rationale: 'The advisor reviewed the plan you asked about.' })
  let html = page(await connect(server))
  assert.match(html, /data-report-status="dismissed"[^>]*>You reported this on [^<]*The privacy office closed your report on/); assert.match(html, /The advisor reviewed the plan you asked about\./)
  const refused = await connect(platform({ reportStatus: 409 }))
  await click(refused, 'privacy-report-open', { entry: 'acc-7' })
  await withForm('', () => privacyBindings.submit['privacy-report-server'](refused, { dataset: { entry: 'acc-7' } }))
  assert.match(page(refused), /data-privacy-notice="reportAlready"/)
  const failed = await connect(platform({ reportStatus: 500 }))
  await withForm('', () => privacyBindings.submit['privacy-report-server'](failed, { dataset: { entry: 'acc-7' } }))
  assert.match(page(failed), /data-privacy-notice="reportFailed"/); assert.doesNotMatch(page(failed), /data-reported=/)
})

test('an assistant suggestion only opens this screen; nothing changes until the student turns the switch', async () => {
  const server = platform()
  const store = await connect(server)
  store.navigate('home'); await store.load()
  await click(store, 'grant-and-ask', { scope: 'ai-context:financial', text: 'What do I owe?' })
  assert.equal(store.getState().route, 'trust'); await store.load()
  assert.deepEqual(server.calls.filter(([method]) => method !== 'GET' && method !== 'POST').concat(server.calls.filter(([method, path]) => method === 'POST' && !path.endsWith('/auth/session'))), [], 'no write was sent')
  assert.equal(server.scopes.includes('ai-context:financial'), false)
  let html = page(store)
  assert.match(html, /data-privacy-suggestion="ai-context:financial" data-privacy-suggestion-on="false"/); assert.match(html, /Nothing changes until you turn it on yourself/)
  assert.doesNotMatch(html, /data-action="privacy-ask"/)
  assert.equal((await click(store, 'privacy-ask')).code, 'NOT_ALLOWED')
  await click(store, 'privacy-toggle', { scope: 'ai-context:financial' })
  html = page(store)
  assert.match(html, /data-privacy-suggestion-on="true"/); assert.match(html, /data-action="privacy-ask"/)
  await click(store, 'privacy-dismiss')
  assert.doesNotMatch(page(store), /data-privacy-suggestion=/)
  await click(store, 'grant-and-ask', { scope: 'made-up', text: 'x' })
  assert.doesNotMatch(page(store), /data-privacy-suggestion=/)
})

test('missing reads say so and never read as an empty or switched-off state', async () => {
  const noConsent = page(await connect(platform({ consentStatus: 500 })))
  assert.match(noConsent, /data-privacy-consent="unavailable"/); assert.doesNotMatch(noConsent, /data-scope-row/)
  const noLog = page(await connect(platform({ logStatus: 500 })))
  assert.match(noLog, /data-privacy-log="unavailable"[^>]*>The college did not return the access log/); assert.doesNotMatch(noLog, /No one has opened your record/)
  assert.match(noLog, /data-scope-row/)
  assert.match(page(await connect(platform({ accesses: [] }))), /No one has opened your record/)
})

test('Spanish shows the connected screen in Spanish', async () => {
  const store = await connect(platform(), 'es-US')
  const html = page(store)
  assert.match(html, /<h1[^>]*>Privacidad y permisos</); assert.match(html, /id="privacy-state-financial">Desactivado</); assert.match(html, /aria-label="Reportar este acceso: advisor-1"/)
  assert.match(html, /Abierto por alguien que usted autorizó/); assert.match(html, /Annual advising review for this student/)
  await click(store, 'privacy-toggle', { scope: 'ai-context:financial' })
  assert.match(page(store), /Finanzas está activado y guardado/); assert.match(page(store), /Historial de permisos \(1\)/)
})

test('the demonstration is unchanged: no connection, no server screen', () => {
  const demo = createHost({ modules: [studentModule], clock: () => new Date('2026-12-08T14:00:00Z'), preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York' } })
  demo.navigate('trust')
  const html = renderAppHtml(demo.getState(), demo.meta)
  assert.doesNotMatch(html, /data-privacy="server"|privacy-toggle/); assert.match(html, /data-action="toggle-consent"/); assert.match(html, /data-log-entry="log-seed-2"/)
})

// Step 8.27.46: the named scope for sharing a support appointment with staff has its own switch and says what stops when it is off.
test('the support appointment sharing switch is listed with what it releases, never shares and what stops, in both languages', async () => {
  for (const [language, label, stops] of [['en-US', 'Sharing support appointments with staff', /While this is off, these stop working: booking, moving and cancelling a confirmed appointment/], ['es-US', 'Compartir citas de apoyo con el personal', /Mientras esto esté desactivado, dejan de funcionar: reservar, mover y cancelar una cita confirmada/]]) {
    const html = page(await connect(platform(), language))
    assert.match(html, new RegExp(`data-scope-row="${SUPPORT}"`), language)
    assert.ok(html.includes(`<strong id="privacy-label-support">${label}</strong>`), language)
    assert.match(html, /aria-labelledby="privacy-label-support privacy-state-support"/)
    assert.match(html, new RegExp(`data-action="privacy-toggle" data-scope="${SUPPORT}"`))
    assert.match(html, stops, language)
    assert.match(html, /data-stops="support"/)
  }
  for (const language of ['en-US', 'es-US']) for (const part of ['label', 'releases', 'hidden', 'stops']) assert.ok(PRIVACY_MESSAGES[language][`privacy.scope.support.${part}`], `${language} ${part}`)
  assert.deepEqual(Object.keys(PRIVACY_MESSAGES['es-US']).sort(), Object.keys(PRIVACY_MESSAGES['en-US']).sort())
})

test('turning the support switch on saves the scope with the other held scopes, shows it on and in the history, and off again stops it', async () => {
  const server = platform({ scopes: ['ai-context:registration'] })
  const store = await connect(server)
  assert.match(page(store), /id="privacy-state-support">Off</)
  assert.equal((await click(store, 'privacy-toggle', { scope: SUPPORT })).status, 200)
  assert.deepEqual(server.calls.find(([method, path]) => method === 'PUT' && path === '/v1/platform/consent'), ['PUT', '/v1/platform/consent', { scopes: ['ai-context:registration', SUPPORT] }])
  let html = page(store)
  assert.match(html, /id="privacy-state-support">On</); assert.doesNotMatch(html, /data-stops="support"/)
  assert.match(html, /data-privacy-notice="saved"[^>]*>Sharing support appointments with staff is on and saved/); assert.match(html, /Sharing support appointments with staff turned on/)
  await click(store, 'privacy-toggle', { scope: SUPPORT })
  html = page(store)
  assert.match(html, /id="privacy-state-support">Off</); assert.match(html, /data-stops="support"/)
  assert.deepEqual(server.scopes, ['ai-context:registration'])
})

test('the switch reflects only the signed-in student\'s own consent as the server returns it', async () => {
  const store = await connect(platform({ scopes: [SUPPORT] }))
  assert.match(page(store), /id="privacy-state-support">On</)
  assert.match(page(await connect(platform({ scopes: [] }))), /id="privacy-state-support">Off</)
  assert.equal((await click(await connect(platform()), 'privacy-toggle', { scope: 'support-appointment:other' })).code, 'NOT_ALLOWED')
})
