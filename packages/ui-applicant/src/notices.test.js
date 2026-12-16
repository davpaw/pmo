import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { applicantModule, interpret, noticesAnswer } from './index.js'
import { NOTICE_MESSAGES, noticeMessages, plainOf } from './notices-copy.js'
import { groupNotices, isWithheld, noticeKind, noticeSource, smsConsentAt } from './notices-model.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [applicantModule], clock })
const preferences = (language, extra = {}) => ({ language, locale: language, timeZone: 'America/New_York', textSize: 1, dir: 'ltr', ...extra })
const screen = (store, prefs) => { store.navigate('notices'); return renderAppHtml({ ...store.getState(), preferences: { ...store.getState().preferences, ...prefs } }, store.meta) }
const click = (store, action, channel, checked = 'false') => applicantModule.bindings.click[action](store, { dataset: { channel }, getAttribute: () => checked, closest: () => null })
const notice = (event, body, extra = {}) => ({ appId: 'app-jamie', event, title: 'T', body, at: '2026-10-17T10:00:00Z', read: false, channels: ['in-app'], withheld: false, ...extra })

test('en-US and es-US notice messages have the same keys and no empty text', () => {
  const en = Object.keys(NOTICE_MESSAGES['en-US']).sort(), es = Object.keys(NOTICE_MESSAGES['es-US']).sort()
  assert.deepEqual(es, en)
  for (const lang of Object.keys(NOTICE_MESSAGES)) for (const [key, text] of Object.entries(NOTICE_MESSAGES[lang])) assert.ok(text.trim(), `${lang} ${key}`)
  for (const key of en) if (!/^(state\.|channel\.|assistant\.line$)/.test(key)) assert.notEqual(NOTICE_MESSAGES['es-US'][key], NOTICE_MESSAGES['en-US'][key], `${key} is untranslated`)
})

test('each channel is a labelled switch with its state, the address used and its verification', () => {
  const html = screen(standalone(), preferences('en-US'))
  for (const channel of ['email', 'sms']) {
    assert.match(html, new RegExp(`role="switch"[^>]*aria-labelledby="pref-${channel}"[^>]*data-channel="${channel}"`))
    assert.match(html, new RegExp(`data-address="${channel}"`))
    assert.match(html, new RegExp(`data-verification="${channel}"[^>]*>.*Verification: not available yet`))
  }
  assert.match(html, /aria-checked="true"[^>]*data-channel="email"[^>]*><span class="switch-text">On</)
  assert.match(html, /aria-checked="false"[^>]*data-channel="sms"[^>]*><span class="switch-text">Off</)
  assert.match(html, /Each switch shows whether that way of reaching you is on/)
  assert.match(html, /urgent items such as a deadline are also sent by text/)
  assert.doesNotMatch(html, /undefined|\[object Object\]|NaN/)
})

test('text consent shows its wording, records only after confirmation and can be withdrawn', () => {
  const store = standalone()
  let html = screen(store, preferences('en-US'))
  assert.match(html, /data-sms-consent="none"/)
  assert.match(html, /I agree to receive text messages from the admissions office/)
  assert.match(html, /Nothing is recorded until you choose Agree and turn on text messages/)
  // The Off switch only leads to the wording: it records nothing.
  let focused = false
  const el = { dataset: { channel: 'sms' }, getAttribute: () => 'false', closest: () => ({ parentElement: { querySelector: (selector) => (/confirm-sms-consent/.test(selector) ? { focus: () => { focused = true } } : null) } }) }
  applicantModule.bindings.click['toggle-notice'](store, el)
  assert.equal(focused, true)
  assert.equal(store.getState().noticePrefs.sms, false)
  assert.ok(!store.getState().ledger.some((entry) => entry.action === 'consent.granted'))
  // Only the confirm button records, in the audit log, with its date.
  assert.equal(click(store, 'confirm-sms-consent', 'sms').ok, true)
  assert.equal(store.getState().noticePrefs.sms, true)
  const granted = store.getState().ledger.filter((entry) => entry.action === 'consent.granted' && entry.subject === 'notices:sms')
  assert.equal(granted.length, 1)
  assert.equal(smsConsentAt(store.getState()), granted[0].at)
  html = screen(store, preferences('en-US'))
  assert.match(html, /data-sms-consent="given"/)
  assert.match(html, /You agreed on Oct 18, 2026/)
  assert.match(html, /data-action="withdraw-sms-consent"/)
  assert.doesNotMatch(html, /data-action="confirm-sms-consent"/)
  assert.equal(click(store, 'withdraw-sms-consent', 'sms').ok, true)
  assert.equal(store.getState().noticePrefs.sms, false)
  assert.ok(store.getState().ledger.some((entry) => entry.action === 'consent.withdrawn' && entry.subject === 'notices:sms'))
  assert.equal(smsConsentAt(store.getState()), null)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  // Turning a channel off from its switch is one step.
  click(store, 'confirm-sms-consent', 'sms')
  assert.equal(applicantModule.bindings.click['toggle-notice'](store, { dataset: { channel: 'sms' }, getAttribute: () => 'true', closest: () => null }).ok, true)
  assert.equal(store.getState().noticePrefs.sms, false)
})

test('the screen reads in Spanish with localized dates and the same controls', () => {
  const store = standalone()
  click(store, 'confirm-sms-consent', 'sms')
  const html = screen(store, preferences('es-US'))
  assert.match(html, /<h1>Avisos/)
  assert.match(html, /Usted aceptó el 18 oct 2026/)
  assert.match(html, /Retirar el consentimiento/)
  assert.match(html, /Verificación: aún no disponible/)
  assert.match(html, /Cada interruptor muestra/)
  assert.match(html, /español/)
  assert.doesNotMatch(html, /undefined|\[object Object\]/)
})

test('notices group as unread and earlier, are named by kind and source, and can all be marked read', () => {
  const store = standalone()
  store.submitApplication()
  let html = screen(store, preferences('en-US'))
  assert.match(html, /data-notice="submitted" data-kind="update"/)
  assert.match(html, /From Admissions office, Oct 18, 2026/)
  assert.match(html, /Sent by: your account and email\./)
  assert.match(html, /id="inbox-unread"/)
  assert.match(html, /data-action="read-notices"/)
  store.markNoticesRead()
  html = screen(store, preferences('en-US'))
  assert.match(html, /id="inbox-earlier"/)
  assert.doesNotMatch(html, /id="inbox-unread"|data-action="read-notices"/)
  const groups = groupNotices([notice('a', 'x', { at: '2026-10-01T00:00:00Z' }), notice('b', 'x', { read: true }), notice('c', 'x')])
  assert.deepEqual(groups.unread.map((n) => n.event), ['c', 'a'])
  assert.deepEqual(groups.earlier.map((n) => n.event), ['b'])
  assert.equal(noticeKind(notice('admitted', 'x')), 'decision')
  assert.equal(noticeKind(notice('info-needed', 'x')), 'action')
  assert.equal(noticeKind(notice('submitted', 'x')), 'update')
  assert.equal(noticeSource(notice('aid-offered', 'x')), 'aid')
  assert.equal(noticeSource(notice('registered', 'x')), 'registrar')
})

test('the empty inbox says so honestly', () => {
  assert.match(screen(standalone(), preferences('en-US')), /Nothing yet\. Submit your application and updates appear here\./)
})

test('a notice summary states its source and never repeats a decision or an aid amount', () => {
  const store = standalone()
  const state = { ...store.getState(), preferences: preferences('en-US'), notices: [
    notice('admitted', 'You have been admitted to Program. Pay the $500 deposit.', { title: 'You have a decision' }),
    notice('aid-offered', 'Your package includes $12,000 you do not repay.', { title: 'Your aid offer is ready' }),
    notice('info-needed', 'To keep your application moving, send: Recommendation.', { title: 'We need one more item' }),
    notice('waitlisted', 'You are on the waitlist.', { read: true }),
  ] }
  const app = { id: 'app-jamie' }
  const answer = noticesAnswer(state, app, { kind: 'info' }, 'What did I miss?')
  const text = answer.lines.join(' ')
  assert.equal(answer.title, '3 unread notices')
  assert.doesNotMatch(text, /admitted|\$|12,000|500|waitlist/)
  assert.equal(answer.lines.filter((line) => /From Admissions office, Oct 17, 2026/.test(line)).length, 2)
  assert.match(text, /From Financial aid office/)
  assert.match(text, /You have a decision\. From Admissions office, Oct 17, 2026, 6:00 AM\. The details are only in your account\./)
  assert.match(text, /We need one more item\. From Admissions office/)
  assert.match(text, /Decisions and aid amounts appear only in your account/)
  assert.equal(isWithheld(notice('submitted', 'Your package is $9')), true)
  assert.equal(answer.action.route, 'notices')
  const spanish = noticesAnswer({ ...state, preferences: preferences('es-US') }, app, { kind: 'info' }, '')
  assert.equal(spanish.title, '3 avisos sin leer')
  assert.match(spanish.lines.join(' '), /Los detalles solo están en su cuenta/)
})

test('the assistant proposes a text change but changes no channel and records no consent', () => {
  const store = standalone()
  assert.equal(interpret('what did I miss'), 'notices')
  assert.equal(interpret('text me only for deadlines'), 'notices')
  store.ask('Can you text me only for deadlines?')
  const answer = store.getState().answer
  assert.match(answer.lines.join(' '), /Nothing changes until you confirm it there/)
  assert.equal(answer.action.route, 'notices')
  assert.equal(store.getState().noticePrefs.sms, false)
  assert.ok(!store.getState().ledger.some((entry) => entry.action === 'consent.granted'))
})

test('the Notices screen uses tokens and logical layout only and is escaped', () => {
  const source = ['notices-view.js', 'notices-copy.js', 'notices-model.js'].map((file) => readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')).join('\n')
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|margin-left|margin-right|padding-left|padding-right|text-align:\s*(left|right)|style="/)
  const store = standalone()
  store.submitApplication()
  const state = { ...store.getState(), notices: [notice('submitted', '<img src=x onerror=alert(1)>', { title: '<script>x</script>' })] }
  const html = renderAppHtml({ ...state, route: 'notices' }, store.meta)
  assert.doesNotMatch(html, /<script>x|<img src=x/)
  assert.equal(plainOf(noticeMessages(preferences('en-US')).message('title')), 'Notices')
})
