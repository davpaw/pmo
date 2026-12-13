import { applicantPlatform } from './api.js'
export { applicantApi, applicantResources } from './api.js'
import { defineModule, roleOf } from '@highered/ui-kernel'
import { lifecyclePart, mineOf, nextStepFor } from '@highered/ui-lifecycle'
import { renderJourney, renderNotices } from './views.js'
import { validateRequest } from './copy.js'

export const APPLICANT_ROUTES = Object.freeze([
  { id: 'journey', label: 'My application', icon: '→' },
  { id: 'notices', label: 'Notices', icon: '✉' },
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
  if (/notice|notif|text|email|message/.test(t)) return 'notices'
  return 'next'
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
    if (kind === 'notices') {
      const unread = state.notices.filter((notice) => notice.appId === app.id && !notice.read).length
      return { ok: true, patch: { answer: { ...base, title: `${unread} unread ${unread === 1 ? 'notice' : 'notices'}`, lines: ['Decisions and aid amounts appear only in your account.'], action: { label: 'Open notices', route: 'notices' } } } }
    }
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
  bindings: {
    click: {
      'submit-application': (store) => store.submitApplication(),
      'upload-item': (store, el) => store.uploadItem(el.dataset.item),
      'accept-offer': (store) => store.acceptOffer(),
      'decline-offer': (store) => store.declineOffer(),
      'respond-aid': (store, el) => store.respondAid(el.dataset.mode),
      'complete-step': (store, el) => store.completeStep(el.dataset.step),
      register: (store, el, ui) => { ui.focusMain(); store.register(el.dataset.option) },
      'toggle-notice': (store, el) => store.setNoticePref(el.dataset.channel, el.getAttribute('aria-checked') !== 'true'),
      'read-notices': (store) => store.markNoticesRead(),
    },
    submit: {
      // The request goes out only from this explicit confirm. There is no server work unit
      // for recommender invitations yet, so the store must offer one or nothing is sent.
      'recommender-request': (store, form) => {
        const values = Object.fromEntries(['name', 'email', 'language', 'message'].map((field) => [field, String(form.elements.namedItem(field)?.value || '').trim()]))
        if (!validateRequest(values)) return { ok: false, code: 'INVALID' }
        return typeof store.requestRecommendation === 'function' ? store.requestRecommendation(values) : { ok: false, code: 'NOT_AVAILABLE' }
      },
    },
  },
  tour: [
    'Submit the application, then add the missing item.',
    'After an admission decision, accept or decline the offer. Decisions and aid amounts appear in your account, not in email or text.',
    'Review and accept the aid package, finish the matriculation checklist, then register.',
  ],
})
