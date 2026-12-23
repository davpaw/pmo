import { applicantPlatform } from './api.js'
export { applicantApi, applicantResources } from './api.js'
import { defineModule, roleOf, routeLabel } from '@highered/ui-kernel'
import { lifecyclePart, mineOf, nextStepFor } from '@highered/ui-lifecycle'
import { renderJourney, renderNotices } from './views.js'
import { RECOMMENDER_ACTIONS, emptyRecommenderUi, fieldsFrom, focusAfterEvent, nextRecommender, sendRecommendation, submitRecommender } from './recommender-wizard.js'
import { noticeMessages, plainOf } from './notices-copy.js'
import { isWithheld, noticeSource } from './notices-model.js'
import { createFormatters } from '@highered/shared-ui'

export const APPLICANT_ROUTES = Object.freeze([
  { id: 'journey', label: routeLabel('applicant.route.journey', { 'en-US': 'My application', 'es-US': 'Mi solicitud' }), icon: '→' },
  { id: 'notices', label: routeLabel('applicant.route.notices', { 'en-US': 'Notices', 'es-US': 'Avisos' }), icon: '✉' },
])

const aidText = (app) => {
  switch (app.aid.status) {
    case 'offered': return [`Your package is ready: $${app.aid.package.free.toLocaleString('en-US')} you do not repay, plus an optional loan.`, 'Open your journey to review it.']
    case 'accepted': return ['You accepted your aid offer.']
    case 'declined': return ['You declined your aid offer.']
    case 'on-hold': case 'needs-package': return ['The aid office is preparing your package.']
    default: return ['Aid is prepared after you are admitted.']
  }
}

export const interpret = (text) => {
  const t = String(text || '').toLowerCase()
  if (/aid|grant|loan|scholarship|afford|cost|pay/.test(t)) return 'aid'
  if (/notice|notif|text|email|message|miss|unread|summar|catch up|sms/.test(t)) return 'notices'
  return 'next'
}

/**
 * What did I miss: each unread notice with its source and date. A decision or aid notice is named but never
 * summarized, so no decision or aid amount is repeated; the details stay in the account. This only reads. A
 * channel change or consent is proposed here and happens only when the applicant confirms it on the Notices screen.
 */
export const noticesAnswer = (state, app, base, utterance = '') => {
  const preferences = state.preferences || {}
  const m = noticeMessages(preferences)
  const f = createFormatters(preferences)
  const unread = state.notices.filter((notice) => notice.appId === app.id && !notice.read)
  const lines = unread.slice(0, 5).map((notice) => {
    const values = { title: notice.title, source: plainOf(m.message('source.line', { source: plainOf(m.message(`source.${noticeSource(notice)}`)), date: plainOf(f.dateTime(notice.at)) })) }
    return plainOf(m.message(isWithheld(notice) ? 'assistant.withheldLine' : 'assistant.line', values))
  })
  if (!unread.length) lines.push(plainOf(m.message('assistant.none')))
  lines.push(plainOf(m.message('assistant.privacy')))
  if (/text|sms/i.test(utterance)) lines.push(plainOf(m.message('assistant.textProposal')))
  return { ...base, title: plainOf(m.message('assistant.unreadTitle', { count: unread.length })), lines, action: { label: plainOf(m.message('assistant.open')), route: 'notices' } }
}

/** The applicant's assistant answers from their own file only, and never shows another applicant's. */
const applicantAssistant = {
  placeholder: 'Ask, e.g. “Where is my application?” or “What about my aid?”',
  interpret,
  ask(ctx, utterance) {
    const state = ctx.get()
    const app = mineOf(state)
    const base = { kind: 'info', utterance, scopesUsed: [], at: ctx.nowIso(), action: { label: 'Open my journey', route: 'journey' } }
    const kind = interpret(utterance)
    if (kind === 'aid') return { ok: true, patch: { answer: { ...base, title: 'Your aid', lines: aidText(app) } } }
    if (kind === 'notices') return { ok: true, patch: { answer: noticesAnswer(state, app, base, utterance) } }
    const step = nextStepFor(app)
    return { ok: true, patch: { answer: { ...base, title: step.title, lines: [step.detail] } } }
  },
}

/**
 * Applicant module: one person's own application, from first form to
 * registration. Everything shown is that applicant's file; the queues other
 * people work from are not part of this module.
 */
export const applicantModule = defineModule({
  headerLayout: 'rail',
  id: 'applicant',
  platform: applicantPlatform,
  requires: [lifecyclePart],
  role: roleOf('applicant', 'journey'),
  routes: APPLICANT_ROUTES,
  views: { journey: renderJourney, notices: renderNotices },
  grants: ['applicant.self'],
  assistant: applicantAssistant,
  // The recommender wizard's own view state: its step and typed answers. Nothing here is sent; Send request on Review is the only way out.
  state: () => ({ recommenderUi: emptyRecommenderUi() }),
  actions: (ctx) => ({
    recommenderWizard(event) {
      const state = ctx.get()
      if (state.role !== 'applicant') return { ok: false, code: 'POLICY_DENIED' }
      const next = nextRecommender(state, state.recommenderUi, event)
      ctx.set({ recommenderUi: next })
      return { ok: true, ui: next }
    },
    /** Checks the answers exactly as the old form did; the view state returns to the first step only after the caller has sent them. */
    recommenderSubmit(fields) {
      const state = ctx.get()
      if (state.role !== 'applicant') return { ok: false, code: 'POLICY_DENIED' }
      const checked = submitRecommender(state, state.recommenderUi, fields)
      if (!checked.ok) { ctx.set({ recommenderUi: checked.ui }); return { ok: false, code: 'INVALID', ui: checked.ui } }
      return { ok: true, values: checked.values }
    },
    recommenderReset() { ctx.set({ recommenderUi: emptyRecommenderUi() }); return { ok: true } },
  }),
  bindings: {
    click: {
      'submit-application': (store) => store.submitApplication(),
      'upload-item': (store, el) => store.uploadItem(el.dataset.item),
      'accept-offer': (store) => store.acceptOffer(),
      'decline-offer': (store) => store.declineOffer(),
      'respond-aid': (store, el) => store.respondAid(el.dataset.mode),
      'complete-step': (store, el) => store.completeStep(el.dataset.step),
      register: (store, el, ui) => { ui.focusMain(); store.register(el.dataset.option) },
      // Turning a channel off is always one step. Text is turned on only from the agreement's own confirm button, so
      // activating the Off text switch takes the person to the wording instead of recording consent.
      'toggle-notice': (store, el) => {
        const on = el.getAttribute('aria-checked') === 'true'
        if (el.dataset.channel === 'sms' && !on) { el.closest('ul')?.parentElement?.querySelector('[data-action="confirm-sms-consent"]')?.focus(); return { ok: true } }
        return store.setNoticePref(el.dataset.channel, !on)
      },
      'confirm-sms-consent': (store) => store.setNoticePref('sms', true),
      'withdraw-sms-consent': (store) => store.setNoticePref('sms', false),
      'read-notices': (store) => store.markNoticesRead(),
      ...Object.fromEntries(RECOMMENDER_ACTIONS.map((action) => [action, (store, el, ui) => {
        const event = { type: action.slice('rec-'.length), value: el.dataset.value, id: el.dataset.id, fields: fieldsFrom(el) }
        const result = store.recommenderWizard(event)
        if (result.ok) { const target = focusAfterEvent(null, result.ui, event); if (target) ui?.focusAfter?.(target) }
        return result
      }])),
      // Send request, on the Review step only: the same check and the same send as the old form's submit.
      'rec-submit': (store, el, ui) => {
        const checked = store.recommenderSubmit(fieldsFrom(el))
        if (!checked.ok) { const target = focusAfterEvent(null, checked.ui ?? { error: null }, { type: 'next' }); if (target) ui?.focusAfter?.(target); return checked }
        const sent = sendRecommendation(store, checked.values)
        if (sent.ok) store.recommenderReset()
        return sent
      },
    },
    submit: {
      // The request goes out only from this explicit confirm. There is no server work unit
      // for recommender invitations yet, so the store must offer one or nothing is sent.
      'recommender-request': (store, form) => {
        const values = Object.fromEntries(['name', 'email', 'language', 'message'].map((field) => [field, String(form.elements.namedItem(field)?.value || '').trim()]))
        return sendRecommendation(store, values)
      },
    },
  },
  tour: [
    'Submit the application, then add the missing item.',
    'After an admission decision, accept or decline the offer. Decisions and aid amounts appear in your account, not in email or text.',
    'Review and accept the aid package, finish the matriculation checklist, then register.',
  ],
})
