import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { requestResources } from '@highered/ui-requests'
import { html } from '@highered/shared-ui'
import { defineModule, readGate, roleOf } from '@highered/ui-kernel'
import { consentChip, fieldChips, minimizationFor, requestsPart, scopeLabel } from '@highered/ui-requests'
import { STUDENT, scheduleGroupFor } from './data.js'
import { nextMoveFor, studentAssistant } from './logic.js'
import { renderHome, renderRegistrationRoute, renderRequests, renderSchedule, renderTrust } from './views.js'
import { addDays, shownDay } from './schedule-model.js'
import { renderMoney, renderProgress } from './views-money.js'
import { renderAcademicSupport } from './support-view.js'
import { preferencesBindings, renderPreferences } from './preferences-view.js'
import { applyProfileChanges, profileBindings, profileResource, profileAccessResource, renderProfile, studentProfileDomain } from './profile.js'
import { profileMessage } from './profile-copy.js'
import { validatePersonProfile } from '../../../src/contracts/person-profile.js'

export * from './data.js'
export { REQUIRED_SCOPES, answerFor, interpret, nextMoveFor } from './logic.js'
export { billBalance, progressTotals } from './views-money.js'
export { DESIGN_WIDGET_IDS } from './widget-vocabulary.js'

export const STUDENT_ROUTES = Object.freeze([
  { id: 'home', label: 'Home', icon: '⌂' },
  { id: 'schedule', label: 'Schedule', icon: '▦' },
  { id: 'registration', label: 'Registration and events', icon: '▤' },
  { id: 'requests', label: 'Requests', icon: '⇄' },
  { id: 'progress', label: 'Degree progress', icon: '◔' },
  { id: 'money', label: 'Money', icon: '$' },
  { id: 'academic-support', label: 'Support', icon: '+' },
  { id: 'trust', label: 'Privacy', icon: '◐' },
  { id: 'profile', label: 'My profile', icon: '◉' },
  { id: 'preferences', label: 'Preferences', icon: '⚙' },
])

/** Buttons the student sees on an answer: open the request, turn on a missing permission, see what was sent. */
const answerExtras = (state, answer) => {
  if (answer.kind === 'blocked') {
    return (answer.missing || []).map((scope) => html`<button type="button" class="btn btn--primary" data-action="grant-and-ask" data-scope="${scope}" data-text="${answer.utterance}">Turn on ${scopeLabel(scope)} and ask again</button>`)
  }
  return html`${answer.proposalId && html`<button type="button" class="btn btn--primary" data-action="navigate" data-route="requests">View request</button>`}
    ${consentChip(answer.scopesUsed)}
    <button type="button" class="btn btn--quiet" data-action="open-drawer" data-topic="answer">What did the assistant see?</button>`
}

const drawers = {
  'next-move': (state) => {
    const move = nextMoveFor(state)
    return {
      title: 'Why this is first',
      body: html`<ol>${move.why.map((line) => html`<li>${line}</li>`)}</ol>
        <h3>Data used</h3>${consentChip(move.scopes)}
        <p class="muted">Turn a permission off in Privacy and this ranking changes to match.</p>`,
    }
  },
  answer: (state) => {
    const ai = state.lastAI || { question: '', ...minimizationFor([]) }
    return {
      title: 'What the assistant saw',
      body: html`<p>${ai.question ? `Question: “${ai.question}”` : 'Nothing has been asked yet.'}</p>
        <h3>Sent</h3><div class="chips">${fieldChips(ai.sent, 'ok')}</div>
        <h3>Held back</h3><div class="chips">${fieldChips(ai.withheld, 'neutral')}</div>`,
    }
  },
}

/**
 * Student module: the home page, schedule, requests, degree progress, money and
 * privacy. It asks the requests domain to route anything that needs approval,
 * and never imports another role.
 */
/** The platform reads the student screens show. A unit is worded for the person it is about: you, your. */
export const STUDENT_READS = Object.freeze({
  progress: 'highered.academics.degree-progress',
  balance: 'highered.finances.account-balance',
  aid: 'highered.student-aid.aid-summary',
  requests: 'platform.proposals',
})

const STUDENT_READ_UNITS = Object.freeze({
  [STUDENT_READS.progress]: {
    label: 'your degree progress',
    notLoaded: 'The college has not published the academic records this is worked out from, so your progress has not been checked. It is not a sign that you have completed nothing.',
    noResult: 'No academic record is on file for you. Your sign-in may not be matched to your student record yet.',
    partial: 'Some of the records behind your progress are not loaded, so credits may be missing. Do not read a short total as your final standing.',
  },
  [STUDENT_READS.balance]: {
    label: 'your account balance',
    notLoaded: 'The college has not published billing data, so your balance has not been read. It is not a zero balance.',
    noResult: 'No bill is on file for you. This is not the same as owing nothing until the college confirms it.',
  },
  [STUDENT_READS.aid]: {
    label: 'your aid summary',
    notLoaded: 'The college has not published aid data, so your aid has not been read. It is not a sign that you have no aid.',
    noResult: 'No aid record is on file for you.',
  },
  [STUDENT_READS.requests]: {
    label: 'your requests',
    noResult: 'You have no requests. Anything that needs a person to approve will appear here.',
  },
})

const apiRead = (id) => {
  const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === id)
  return { id, label: unit.label, path: unit.api.path }
}

export const studentModule = defineModule({
  headerLayout: 'compact',
  platform: {
    roles: ['student'], domain: studentProfileDomain,
    routes: {
      home: [requestResources.proposals],
      schedule: [apiRead('highered.registration.schedule')],
      requests: [requestResources.proposals],
      progress: [apiRead(STUDENT_READS.progress)],
      money: [apiRead(STUDENT_READS.balance), apiRead(STUDENT_READS.aid)],
      'academic-support': [apiRead('highered.support.case-status')],
      trust: [requestResources.consent, requestResources.access],
      profile: [profileResource, profileAccessResource],
    },
  },
  id: 'student',
  requires: [requestsPart],
  role: roleOf('student', 'home'),
  routes: STUDENT_ROUTES,
  views: {
    home: renderHome,
    schedule: renderSchedule,
    registration: renderRegistrationRoute,
    requests: readGate(STUDENT_READS.requests, renderRequests),
    progress: readGate(STUDENT_READS.progress, renderProgress),
    money: readGate([STUDENT_READS.balance, STUDENT_READS.aid], renderMoney),
    'academic-support': renderAcademicSupport,
    trust: renderTrust,
    profile: state => html`<section class="card"><h1>${profileMessage(state, 'title')}</h1>${renderProfile(state.localProfile, state)}</section>`,
    preferences: renderPreferences,
  },
  reads: STUDENT_READ_UNITS,
  grants: [],
  assistant: studentAssistant,
  answerExtras,
  drawers,
  // scheduleNow is the clock when the screen last showed today; scheduleDate is the day the student moved to (null: today).
  state: (ctx) => ({ selectedOption: null, scheduleView: 'day', scheduleDate: null, scheduleNow: ctx.nowIso(), lastAI: null, localProfile: { version: 0, profile: { personId: STUDENT.id, names: { legal: { full: STUDENT.name } } } } }),
  actions: (ctx) => ({
    notePreferences({ status, issues, stored }) { ctx.set({ prefsStatus: status, prefsIssues: issues, prefsStored: stored }); return { ok: true } },
    saveLocalProfile(changes) {
      const state = ctx.get()
      if (state.role !== 'student') return { ok: false }
      const profile = applyProfileChanges(state.localProfile.profile, changes)
      if (!validatePersonProfile(profile).ok) return { ok: false }
      ctx.set({ localProfile: { version: state.localProfile.version + 1, profile }, ...ctx.flash(profileMessage(state, 'demoSaved')) })
      return { ok: true }
    },
    setScheduleView(view) {
      if (!['day', 'week'].includes(view)) return { ok: false, code: 'UNKNOWN_VIEW' }
      ctx.set({ scheduleView: view })
      return { ok: true }
    },
    stepSchedule(direction) {
      const step = Number(direction)
      if (step !== 1 && step !== -1) return { ok: false, code: 'UNKNOWN_DIRECTION' }
      const state = ctx.get()
      ctx.set({ scheduleDate: addDays(shownDay(state), step * (state.scheduleView === 'week' ? 7 : 1)) })
      return { ok: true }
    },
    showScheduleToday() {
      ctx.set({ scheduleNow: ctx.nowIso(), scheduleDate: null })
      return { ok: true }
    },
    chooseOption(id) {
      const option = scheduleGroupFor(ctx.get()).options.find((item) => item.id === id)
      if (!option) return { ok: false, code: 'UNKNOWN_OPTION' }
      ctx.set({ selectedOption: id, ...ctx.flash(`Option ${id} saved. You confirm it when registration opens.`) })
      return { ok: true }
    },
  }),
  bindings: {
    change: preferencesBindings.change,
    click: {
      ...profileBindings.click,
      ...preferencesBindings.click,
      'choose-option': (store, el) => store.chooseOption(el.dataset.option),
      'schedule-view': (store, el) => store.setScheduleView(el.dataset.view),
      'schedule-step': (store, el) => store.stepSchedule(el.dataset.direction),
      'schedule-today': (store) => store.showScheduleToday(),
      withdraw: (store, el) => store.withdrawRequest(el.dataset.id),
      'toggle-consent': (store, el) => store.toggleConsent(el.dataset.scope),
      'grant-and-ask': (store, el) => {
        if (!store.getState().consent[el.dataset.scope]) store.toggleConsent(el.dataset.scope)
        store.ask(el.dataset.text)
      },
    },
    submit: { ...profileBindings.submit, ...preferencesBindings.submit },
  },
  tour: [
    'Ask “Switch me to computer science and graduate by May 2029”. A request is drafted for your advisor.',
    'Open Requests to see the plan, the effect and who decides.',
    'Open Schedule to see your day, switch to the week and move between days. Ask “What is my schedule today?” for the same answer.',
    'Open Registration and events to compare your schedule options and use one.',
    'Open Privacy. Turn off Guidance, then ask “What should I do next?” to see the generic answer.',
    'Ask “What do I owe?” with Financial off and use the button to turn it on.',
  ],
})
