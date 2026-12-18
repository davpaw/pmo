import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { CONSENT_SCOPES } from '@highered/ui-requests'
import { studentModule } from './index.js'
import { PRIVACY_MESSAGES } from './privacy-copy.js'
import { privacyBindings } from './privacy-actions.js'
import { scopeKey } from './privacy-view.js'

// Step 8.27.17: named switches, what stops when one is off, a reportable access log, and suggestions that only point to the switch.
const clock = () => new Date('2026-12-08T14:00:00Z')
const demo = (language = 'en-US') => { const store = createHost({ modules: [studentModule], clock, preferences: { language, locale: language, timeZone: 'America/New_York' } }); store.navigate('trust'); store.setPrivacyUi({ reporting: null, details: true }); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const click = (store, id, dataset = {}) => privacyBindings.click[id](store, { dataset })

test('both languages have the same messages, and every permission has its words', () => {
  assert.deepEqual(Object.keys(PRIVACY_MESSAGES['es-US']).sort(), Object.keys(PRIVACY_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const scope of CONSENT_SCOPES) for (const part of ['label', 'releases', 'hidden', 'stops']) assert.ok(PRIVACY_MESSAGES[language][`privacy.scope.${scopeKey(scope.id)}.${part}`], `${language} ${scope.id} ${part}`)
})

test('every switch is named by its permission and its state', () => {
  const html = page(demo())
  for (const scope of CONSENT_SCOPES) {
    const key = scopeKey(scope.id)
    assert.match(html, new RegExp(`aria-labelledby="privacy-label-${key} privacy-state-${key}"`))
    assert.match(html, new RegExp(`id="privacy-label-${key}"`)); assert.match(html, new RegExp(`id="privacy-state-${key}"`))
  }
  assert.match(html, /id="privacy-state-financial">Off</); assert.match(html, /id="privacy-state-registration">On</)
  assert.match(page(demo('es-US')), /id="privacy-state-financial">Desactivado</)
})

test('turning a permission off shows which features stop working, and turning it on removes the note', () => {
  const store = demo()
  assert.doesNotMatch(page(store), /data-stops="registration"/)
  assert.match(page(store), /data-stops="financial"[^>]*>While this is off, these stop working: answers about what you owe/)
  store.toggleConsent('ai-context:registration')
  assert.match(page(store), /data-stops="registration"[^>]*>While this is off, these stop working: answers about your courses/)
  store.toggleConsent('ai-context:financial')
  assert.doesNotMatch(page(store), /data-stops="financial"/)
  store.toggleConsent('records-release')
  assert.match(page(store), /data-stops="records"/)
  assert.match(page(demo('es-US')), /Mientras esto esté desactivado, dejan de funcionar/)
})

test('staff access is its own section, apart from the assistant list', () => {
  const html = page(demo())
  const assistant = html.slice(html.indexOf('id="consent-title"'), html.indexOf('id="staff-title"')), staff = html.slice(html.indexOf('id="staff-title"'), html.indexOf('id="saw-title"'))
  assert.doesNotMatch(assistant, /data-scope="records-release"/); assert.match(staff, /data-scope="records-release"/)
  assert.match(staff, /Turning this off stops your advisor/)
})

test('an access entry shows who, what, why and when, and can be reported once', () => {
  const store = demo()
  const html = page(store)
  assert.match(html, /data-log-entry="log-seed-2"/); assert.match(html, /Financial aid office/); assert.match(html, /Aid summary/); assert.match(html, /Annual aid review/); assert.match(html, /<time datetime=/); assert.match(html, />Allowed</)
  assert.match(html, /aria-label="Report this access: Financial aid office"/)
  click(store, 'privacy-report-open', { entry: 'log-seed-2' })
  assert.match(page(store), /data-form="privacy-report" data-entry="log-seed-2"/)
  click(store, 'privacy-report-cancel')
  assert.doesNotMatch(page(store), /data-form="privacy-report"/)
  click(store, 'privacy-report-open', { entry: 'log-seed-2' })
  const form = { dataset: { entry: 'log-seed-2' } }
  globalThis.FormData = class { get() { return 'I did not expect this' } }
  assert.equal(privacyBindings.submit['privacy-report'](store, form).ok, true)
  assert.equal(store.getState().accessReports[0].note, 'I did not expect this')
  assert.match(page(store), /data-reported="log-seed-2"[^>]*>You reported this on/)
  assert.doesNotMatch(page(store), /Report this access by Financial aid office/)
  assert.equal(privacyBindings.submit['privacy-report'](store, form).code, 'NOT_REPORTABLE')
  assert.equal(store.reportAccess('nope', '').code, 'NOT_REPORTABLE')
  assert.match(page(demo('es-US')), /aria-label="Reportar este acceso: Financial aid office"/)
})

test('an assistant suggestion only points to the switch; the permission changes when the student turns it', () => {
  const store = demo()
  store.navigate('home')
  assert.equal(store.getState().consent['ai-context:financial'], false)
  click(store, 'grant-and-ask', { scope: 'ai-context:financial', text: 'What do I owe?' })
  assert.equal(store.getState().consent['ai-context:financial'], false, 'the suggestion did not change the permission')
  assert.equal(store.getState().route, 'trust')
  assert.match(page(store), /data-privacy-suggestion="ai-context:financial" data-privacy-suggestion-on="false"/)
  assert.match(page(store), /the assistant needs Financial\. Nothing changes until you turn it on yourself/)
  assert.equal(click(store, 'privacy-ask').code, 'NOT_ALLOWED')
  store.toggleConsent('ai-context:financial')
  assert.match(page(store), /data-privacy-suggestion-on="true"/); assert.match(page(store), /Ask now/)
  click(store, 'privacy-ask')
  assert.equal(store.getState().privacySuggestion, null)
  assert.ok(store.getState().answer, 'the question was asked after the student turned the switch')
  assert.equal(click(store, 'grant-and-ask', { scope: 'nope', text: 'x' }).code, 'UNKNOWN_SCOPE')
  click(store, 'grant-and-ask', { scope: 'ai-context:guidance', text: 'x' }); click(store, 'privacy-dismiss')
  assert.doesNotMatch(page(store), /data-privacy-suggestion/)
})

test('the labels on Home and Money no longer promise a change they do not make', () => {
  const store = demo(); store.navigate('home')
  assert.doesNotMatch(page(store), /Turn on Financial and ask/); store.navigate('money'); assert.match(page(store), /Review Financial permission/)
})
