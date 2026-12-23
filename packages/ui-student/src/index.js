import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { dataOf } from './connected-actions.js'
import { requestResources, renderAskRequests } from '@highered/ui-requests'
import { button, html } from '@highered/shared-ui'
import { defineModule, readGate, roleOf, routeLabel } from '@highered/ui-kernel'
import { withCatalogBrowse } from '@highered/ui-catalog-browse'
import { mapBindings, renderMap } from './map-view.js'
import { consentChip, fieldChips, minimizationFor, requestsPart, scopeLabel } from '@highered/ui-requests'
import { STUDENT, STUDENT_AID_DISBURSEMENT_READ, scheduleGroupFor } from './data.js'
import { nextMoveFor, studentAssistant } from './logic.js'
import { STUDENT_ASKS } from './asks.js'
import { discloseBindings } from './disclose.js'
import { renderHome, renderPrivacyRoute, renderRegistrationRoute, renderRequests, renderSchedule } from './views.js'
import { addDays, shownDay } from './schedule-model.js'
import { scheduleMessage } from './schedule-copy.js'
import { buildScheduleCalendar } from './calendar-ics.js'
import { downloadFile } from './calendar-download.js'
import { serverCalendarBindings } from './calendar-server-actions.js'
import { renderProgress } from './degree-view.js'
import { degreeBindings } from './degree-actions.js'
import { privacyBindings } from './privacy-actions.js'
import { emptyPrivacyUi } from './privacy-view.js'
import { ACCESS_REPORTS_PATH, PRIVACY_READS } from './privacy-server-view.js'
import { SCHEDULE_UNIT as REGISTRATION_SCHEDULE_UNIT } from './registration-server-view.js'
import { registrationBindings } from './registration-actions.js'
import { emptyRegistrationUi } from './registration-model.js'
import { emptyDegreeUi } from './degree-model.js'
import { renderMoney } from './money-view.js'
import { moneyBindings } from './money-actions.js'
import { PLAN_CHECK_UNIT } from './money-model.js'
import { acceptanceText } from './acceptance-copy.js'
import { SAMPLE_PHOTO_REF, checkSms, choosePlan, initialAcceptance, offerState, requestIdCard, respond, saveHousing, setSms, skipHousing } from './acceptance-model.js'
import { emptyUi } from './acceptance-view.js'
import { WIZARD_ACTIONS, canSkip, focusTitle, nextWizard, submitWizard, wizardEvent } from './housing-wizard.js'
import { FOCUS_STOPS } from './journey-model.js'
import { ASSIGNMENT_UNIT, AVAILABLE_UNIT, residencesOf } from './housing-model.js'
import { renderHousing } from './housing-view.js'
import { studentMobile } from './mobile-home.js'
import { renderAcademicSupport } from './support-view.js'
import { supportBindings } from './support-actions.js'
import { supportBookingBindings } from './support-booking-actions.js'
import { SUPPORT_BOOKING_READS, appointmentsResource, bookingAllows, bookingUiOf, slotsPathFor, slotsResource } from './support-booking-model.js'
import { emptySupportUi } from './support-model.js'
import { ACCOUNT_PREFERENCES_PATH, accountPreferencesResource, preferencesBindings, renderPreferencesSection } from './preferences-view.js'
import { applyProfileChanges, profileBindings, profileResource, profileAccessResource, renderProfile, studentProfileDomain } from './profile.js'
import { profileMessage } from './profile-copy.js'
import { validatePersonProfile } from '../../../src/contracts/person-profile.js'

export * from './data.js'
export { REQUIRED_SCOPES, answerFor, interpret, nextMoveFor } from './logic.js'
export { billBalance, governmentAidCardModel, progressTotals } from './views-money.js'
export { DESIGN_WIDGET_IDS } from './widget-vocabulary.js'
export { setAccountPreferences } from './preferences-view.js'

export const STUDENT_ROUTES = Object.freeze([
  { id: 'home', label: routeLabel('student.route.home', { 'en-US': 'Home', 'es-US': 'Inicio' }), icon: '⌂' },
  { id: 'schedule', label: routeLabel('student.route.schedule', { 'en-US': 'Schedule', 'es-US': 'Horario' }), icon: '▦' },
  { id: 'housing', label: routeLabel('student.route.housing', { 'en-US': 'Housing', 'es-US': 'Vivienda' }), icon: '▥' },
  { id: 'registration', label: routeLabel('student.route.registration', { 'en-US': 'Registration and events', 'es-US': 'Inscripción y eventos' }), icon: '▤' },
  { id: 'requests', label: routeLabel('student.route.requests', { 'en-US': 'Requests', 'es-US': 'Solicitudes' }), icon: '⇄' },
  { id: 'progress', label: routeLabel('student.route.progress', { 'en-US': 'Degree progress', 'es-US': 'Avance del título' }), icon: '◔' },
  { id: 'money', label: routeLabel('student.route.money', { 'en-US': 'Money', 'es-US': 'Dinero' }), icon: '$' },
  { id: 'academic-support', label: routeLabel('student.route.academic-support', { 'en-US': 'Support', 'es-US': 'Apoyo' }), icon: '+' },
  { id: 'trust', label: routeLabel('student.route.trust', { 'en-US': 'Privacy', 'es-US': 'Privacidad' }), icon: '◐' },
  { id: 'profile', label: routeLabel('student.route.profile', { 'en-US': 'My profile', 'es-US': 'Mi perfil' }), icon: '◉' },
  { id: 'map', label: routeLabel('student.route.map', { 'en-US': 'Campus map', 'es-US': 'Mapa del campus' }), icon: '⌖' },
])

/** Buttons the student sees on an answer: open the request, turn on a missing permission, see what was sent. */
const answerExtras = (state, answer) => {
  if (answer.kind === 'blocked') {
    return (answer.missing || []).map((scope) => html`${button({ label: html`Turn on ${scopeLabel(scope)} and ask again`, kind: 'primary', data: { action: 'grant-and-ask', scope: scope, text: answer.utterance } })}`)
  }
  return html`${answer.calendar && html`${button({ label: scheduleMessage(state, 'calendar.button'), data: { action: 'schedule-calendar' } })}`}
    ${answer.proposalId && html`${button({ label: 'View request', kind: 'primary', data: { action: 'navigate', route: 'requests' } })}`}
    ${consentChip(answer.scopesUsed)}
    ${button({ label: 'What did the assistant see?', kind: 'quiet', data: { action: 'open-drawer', topic: 'answer' } })}`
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
  aidDisbursement: STUDENT_AID_DISBURSEMENT_READ,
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
  [STUDENT_AID_DISBURSEMENT_READ]: {
    label: 'your government aid disbursements',
    notLoaded: 'The college has not published aid disbursement data, so scheduled or posted deposits are not available.',
    noResult: 'No government aid disbursement is on file for you.',
    retainData: true,
  },
})

const apiRead = (id) => {
  const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === id)
  return { id, label: unit.label, path: unit.api.path }
}

const smsOf = (form) => ({ smsOn: form.elements.smsOn?.checked === true, smsNumber: form.elements.smsNumber?.value ?? '' })

const connectedDomain = Object.freeze({
  ...studentProfileDomain,
  // A student may also file an access report (8.27.33); the server accepts it only for an entry in their own access log.
  allows: (path, method) => (method === 'POST' && path === ACCESS_REPORTS_PATH) || bookingAllows(path, method) || (path === ACCOUNT_PREFERENCES_PATH && ['PUT', 'DELETE'].includes(method)) || studentProfileDomain.allows(path, method),
  // The open times are read for the kind of support the student is looking at (8.27.30).
  readPath: (resource, state) => (resource.id === slotsResource.id ? slotsPathFor(bookingUiOf(state).type) : null),
  bindings: {
    click: { ...studentProfileDomain.bindings.click, ...mapBindings.click, ...discloseBindings.click, ...preferencesBindings.click, ...supportBindings.click, ...supportBookingBindings.click, ...moneyBindings.click, ...degreeBindings.click, ...registrationBindings.click, ...privacyBindings.click, ...serverCalendarBindings.click },
    submit: { ...studentProfileDomain.bindings.submit, ...preferencesBindings.submit, ...supportBindings.submit, ...degreeBindings.submit, ...privacyBindings.submit },
    change: { ...studentProfileDomain.bindings.change, ...preferencesBindings.change },
  },
})

export const studentModule = defineModule(withCatalogBrowse({
  headerLayout: 'rail',
  platform: {
    roles: ['student'], domain: connectedDomain,
    screens: {
      // The Campus map draws its own view from the campus data; it reads nothing from the platform (8.27.55).
      map: { reads: [] },
      // The dorm screen draws its own view: which residences exist and how open they are, where the student lives, and their own request.
      // The Support screen draws its own view: the kinds of support, a draft the student confirms, and their support requests (the proposals the platform holds).
      // Degree progress draws its own view from the audit and offers a what-if and a draft of next term.
      progress: { reads: [apiRead(STUDENT_READS.progress)] },
      // Privacy draws its own view from the consent, the access log and the student's access reports; no resource cards.
      trust: { reads: PRIVACY_READS },
      // Registration draws the registration schedule read: whether the student can register, their classes, waitlist and holds.
      registration: { reads: [apiRead(REGISTRATION_SCHEDULE_UNIT)] },
      // The Money screen draws its own view from the account, the aid summary and the plan check, and offers pay or a plan as requests.
      money: { reads: [apiRead(STUDENT_READS.balance), apiRead(STUDENT_READS.aid), apiRead(PLAN_CHECK_UNIT), apiRead(STUDENT_READS.aidDisbursement)] },
      'academic-support': { reads: [requestResources.proposals, apiRead('highered.support.case-status'), ...SUPPORT_BOOKING_READS] },
      housing: { reads: [apiRead('highered.enrollment.offer'), apiRead(AVAILABLE_UNIT), apiRead(ASSIGNMENT_UNIT), { ...apiRead('highered.housing.housing-request'), label: 'Your housing request' }] },
    },
    routes: {
      // The mobile home's cards (8.27.54) read the schedule, account and degree audit quietly: they load with Home but draw no card on it.
      // Your requests no longer draws a section on Home (8.2.64): the list loads quietly and the Ask panel shows it.
      home: [{ ...requestResources.proposals, quiet: true }, accountPreferencesResource, apiRead('highered.enrollment.offer'), { ...apiRead('highered.housing.housing-request'), label: 'Your housing request' }, { ...apiRead('highered.registration.schedule'), quiet: true }, { ...apiRead(STUDENT_READS.balance), quiet: true }, { ...apiRead(STUDENT_READS.progress), quiet: true }],
      schedule: [apiRead('highered.registration.schedule'), { ...appointmentsResource, quiet: true }, accountPreferencesResource],
      // The college's request types (8.10.20): the pills on this screen. Quiet, so a platform that has none to serve shows no error.
      requests: [requestResources.proposals, { ...requestResources.requestTypes, quiet: true }],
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
    housing: renderHousing,
    registration: renderRegistrationRoute,
    requests: readGate(STUDENT_READS.requests, renderRequests),
    progress: readGate(STUDENT_READS.progress, renderProgress),
    money: readGate([STUDENT_READS.balance, STUDENT_READS.aid], renderMoney),
    'academic-support': renderAcademicSupport,
    trust: renderPrivacyRoute,
    profile: state => html`<section class="card"><h1>${profileMessage(state, 'title')}</h1>${renderProfile(state.localProfile, state)}</section>`,
    // Not a route (8.2.62): the kernel's single Preferences page draws this as the student's own section.
    map: renderMap,
    preferencesSection: renderPreferencesSection,
    // Not a route (8.2.64): the kernel draws this under the ask box, on Home only.
    askPanel: (state) => (state.route === 'home' ? renderAskRequests(dataOf(state, requestResources.proposals.id), state) : ''),
  },
  reads: STUDENT_READ_UNITS,
  // Catalog browsing (step 8.83.6) adds the read-only catalog.browse grant and the Browse and Compare routes through withCatalogBrowse.
  grants: [],
  // The mobile home (8.27.28): four summary cards plus the AI section, below 768px, in place of the compact header on Home.
  mobile: studentMobile({ ...STUDENT_READS, offer: 'highered.enrollment.offer' }, 'highered.registration.schedule'),
  assistant: studentAssistant,
  asks: STUDENT_ASKS,
  answerExtras,
  drawers,
  // scheduleNow is the clock when the screen last showed today; scheduleDate is the day the student moved to (null: today).
  state: (ctx) => ({ mapBuilding: '', privacyUi: emptyPrivacyUi(), privacySuggestion: null, accessReports: [], registrationUi: emptyRegistrationUi(), degreeUi: emptyDegreeUi(), degreePlans: [], supportUi: emptySupportUi(), supportRequests: [], homeOpen: {}, acceptance: initialAcceptance(ctx.nowIso()), acceptanceUi: emptyUi(), selectedOption: null, scheduleView: 'day', scheduleDate: null, scheduleCalendar: null, scheduleNow: ctx.nowIso(), lastAI: null, profileWizard: null, localProfile: { version: 0, profile: { personId: STUDENT.id, names: { legal: { full: STUDENT.name } } } } }),
  actions: (ctx) => ({
    // The Support draft and request in the demonstration; connected, the draft is the host's view state and the request a proposal.
    setSupportUi(ui) { if (ctx.get().role !== 'student') return { ok: false }; ctx.set({ supportUi: ui }); return { ok: true } },
    addSupportRequest(payload) {
      const state = ctx.get()
      if (state.role !== 'student' || !payload?.supportType) return { ok: false, code: 'NOT_CONFIRMED' }
      ctx.set({ supportRequests: [{ id: ctx.newId('support'), status: 'awaiting_approval', at: ctx.nowIso() }, ...(state.supportRequests ?? [])].slice(0, 20), supportUi: { ...emptySupportUi(), notice: { kind: 'sentDemo' } } })
      return { ok: true }
    },
    setPrivacyUi(ui) { if (ctx.get().role !== 'student') return { ok: false }; ctx.set({ privacyUi: ui }); return { ok: true } },
    // An assistant suggestion to change a permission is only remembered here; the permission changes when the student turns the switch.
    suggestPermission(scope, question) {
      const state = ctx.get()
      if (state.role !== 'student' || !Object.hasOwn(state.consent ?? {}, scope)) return { ok: false, code: 'UNKNOWN_SCOPE' }
      ctx.set({ privacySuggestion: { scope, text: String(question ?? '').slice(0, 280) } })
      return { ok: true }
    },
    dismissSuggestion() { ctx.set({ privacySuggestion: null }); return { ok: true } },
    reportAccess(entry, note) {
      const state = ctx.get()
      if (state.role !== 'student' || !state.accessLog?.some((item) => item.id === entry) || state.accessReports?.some((item) => item.entry === entry)) return { ok: false, code: 'NOT_REPORTABLE' }
      ctx.set({ accessReports: [{ entry, note: String(note).slice(0, 500), at: ctx.nowIso() }, ...(state.accessReports ?? [])].slice(0, 50), privacyUi: emptyPrivacyUi() })
      return { ok: true }
    },
    setRegistrationUi(ui) { if (ctx.get().role !== 'student') return { ok: false }; ctx.set({ registrationUi: ui }); return { ok: true } },
    setDegreeUi(ui) { if (ctx.get().role !== 'student') return { ok: false }; ctx.set({ degreeUi: ui }); return { ok: true } },
    addDegreePlan(courses) {
      const state = ctx.get()
      if (state.role !== 'student' || !courses?.length) return { ok: false, code: 'NOT_CONFIRMED' }
      ctx.set({ degreePlans: [{ id: ctx.newId('plan'), courses: courses.slice(0, 20), at: ctx.nowIso() }, ...(state.degreePlans ?? [])].slice(0, 5), degreeUi: { ...emptyDegreeUi(), notice: { kind: 'sentDemo' } } })
      return { ok: true }
    },
    notePreferences({ status, issues, stored, notifications, onAccount }) { ctx.set({ prefsStatus: status, prefsIssues: issues, prefsStored: stored, ...(notifications !== undefined ? { prefsNotify: notifications } : {}), ...(onAccount !== undefined ? { prefsOnAccount: onAccount } : {}) }); return { ok: true } },
    // The profile wizard's own view state (answers, step, help); it holds the typed draft in memory only and is dropped on save or reset.
    setProfileWizard(value) { if (ctx.get().role !== 'student') return { ok: false }; ctx.set({ profileWizard: value }); return { ok: true } },
    saveLocalProfile(changes) {
      const state = ctx.get()
      if (state.role !== 'student') return { ok: false }
      const profile = applyProfileChanges(state.localProfile.profile, changes)
      if (!validatePersonProfile(profile).ok) return { ok: false }
      ctx.set({ localProfile: { version: state.localProfile.version + 1, profile }, ...ctx.flash(profileMessage(state, 'demoSaved')) })
      return { ok: true }
    },
    // Opens or closes a secondary Home card. It only changes what is shown.
    setMapBuilding(name) { if (ctx.get().role !== 'student') return { ok: false }; ctx.set({ mapBuilding: String(name ?? '').slice(0, 120) }); return { ok: true } },
    toggleHomeCard(card) {
      if (!['offer', 'today', 'events', 'requests', 'preview', 'prefs'].includes(card)) return { ok: false, code: 'UNKNOWN_CARD' }
      const open = ctx.get().homeOpen ?? {}
      ctx.set({ homeOpen: { ...open, [card]: !open[card] } })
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
    // Add to my calendar: the file is built here from what the screen holds and handed to the browser; no request is made.
    addScheduleToCalendar(download = downloadFile) {
      const state = ctx.get()
      if (state.role !== 'student') return { ok: false, code: 'NOT_STUDENT' }
      try {
        const file = buildScheduleCalendar(state), result = download(file)
        if (!result?.ok) throw Error(result?.code ?? 'DOWNLOAD_FAILED')
        ctx.set({ scheduleCalendar: { status: 'done', count: file.count, filename: file.filename } })
        return { ok: true, count: file.count, filename: file.filename }
      } catch (error) { ctx.set({ scheduleCalendar: { status: 'failed' } }); return { ok: false, code: error.message } }
    },
    showScheduleToday() {
      ctx.set({ scheduleNow: ctx.nowIso(), scheduleDate: null })
      return { ok: true }
    },
    // The acceptance journey: each action runs the same rules the owners enforce (acceptance-model.js) and shows the result in the student's language.
    offerAsk({ decision, smsOn, smsNumber }) {
      const state = ctx.get()
      if (state.role !== 'student' || !['accept', 'decline'].includes(decision) || offerState(state.acceptance, Date.parse(ctx.nowIso())) !== 'open') return { ok: false, code: 'OFFER_RESPONSE_INVALID' }
      const draft = { smsOn: smsOn === true, smsNumber: String(smsNumber ?? '').slice(0, 20) }
      const checked = decision === 'accept' ? checkSms({ on: draft.smsOn, number: draft.smsNumber }) : { ok: true }
      ctx.set({ acceptanceUi: { ...emptyUi(), draft, ...(checked.ok ? { confirm: decision } : { errors: checked.errors }) } })
      return checked.ok ? { ok: true } : { ok: false, code: checked.code }
    },
    // A journey stop that is worked on Home: open its section. It only changes what is shown; no task is completed.
    journeyGo(stop) {
      const state = ctx.get()
      if (state.role !== 'student' || !FOCUS_STOPS.includes(stop)) return { ok: false, code: 'UNKNOWN_STOP' }
      ctx.set({ acceptanceUi: { ...state.acceptanceUi, focus: stop, confirm: null, errors: {} } })
      return { ok: true }
    },
    offerBack() { ctx.set({ acceptanceUi: { ...ctx.get().acceptanceUi, confirm: null, errors: {} } }); return { ok: true } },
    offerConfirm() {
      const state = ctx.get(), ui = state.acceptanceUi
      if (state.role !== 'student' || !ui?.confirm) return { ok: false, code: 'OFFER_RESPONSE_INVALID' }
      const result = respond(state.acceptance, { decision: ui.confirm, smsOn: ui.draft.smsOn, smsNumber: ui.draft.smsNumber }, Date.parse(ctx.nowIso()))
      if (!result.ok) { ctx.set({ acceptanceUi: { ...ui, confirm: null, errors: result.errors }, ...ctx.flash(acceptanceText(state, 'error.closed')) }); return { ok: false, code: result.code } }
      // The number is kept only inside the opt-in record; the draft is dropped.
      ctx.set({ acceptance: result.acceptance, acceptanceUi: emptyUi(), ...ctx.flash(acceptanceText(state, ui.confirm === 'accept' ? 'flash.accepted' : 'flash.declined')) })
      return { ok: true }
    },
    saveHousing(values) {
      const state = ctx.get()
      if (state.role !== 'student') return { ok: false, code: 'OFFER_RESPONSE_INVALID' }
      const result = saveHousing(state.acceptance, values, Date.parse(ctx.nowIso()), residencesOf(state))
      if (!result.ok) { ctx.set({ acceptanceUi: { ...state.acceptanceUi, errors: result.errors, housing: values, editHousing: true } }); return { ok: false, code: result.code } }
      ctx.set({ acceptance: result.acceptance, acceptanceUi: emptyUi(), ...ctx.flash(acceptanceText(state, 'flash.housingSaved')) })
      return { ok: true }
    },
    // The Housing wizard: a button changes only the wizard's own view state; nothing is saved until Submit on Review.
    housingWizard(event) {
      const state = ctx.get()
      if (state.role !== 'student' || offerState(state.acceptance, Date.parse(ctx.nowIso())) !== 'accepted') return { ok: false, code: 'OFFER_RESPONSE_INVALID' }
      ctx.set({ acceptanceUi: { ...state.acceptanceUi, wizard: nextWizard(state, state.acceptanceUi, event) } })
      return { ok: true }
    },
    submitHousingWizard() {
      const state = ctx.get(), submitted = submitWizard(state, state.acceptanceUi)
      if (!submitted.ok) { ctx.set({ acceptanceUi: { ...state.acceptanceUi, wizard: submitted.wizard } }); return { ok: false, code: 'PREFERENCE_INVALID' } }
      return { ok: true, values: submitted.values }
    },
    // Closing the wizard on a saved request keeps that request; nothing the student typed is saved.
    cancelHousingEdit() { ctx.set({ acceptanceUi: emptyUi() }); return { ok: true } },
    skipHousing() {
      const state = ctx.get(), result = skipHousing(state.acceptance, Date.parse(ctx.nowIso()))
      if (state.role !== 'student' || !result.ok) return { ok: false, code: 'OFFER_RESPONSE_INVALID' }
      ctx.set({ acceptance: result.acceptance, acceptanceUi: emptyUi(), ...ctx.flash(acceptanceText(state, 'flash.housingSkipped')) })
      return { ok: true }
    },
    editHousing() {
      const state = ctx.get(), request = state.acceptance?.housing.request
      if (state.role !== 'student' || offerState(state.acceptance, Date.parse(ctx.nowIso())) !== 'accepted') return { ok: false, code: 'OFFER_RESPONSE_INVALID' }
      const housing = request ? { sleep: request.sleep, guests: request.guests, cleanliness: request.cleanliness, smokes: request.smokes ? 'yes' : 'no', needsAccessibleRoom: request.needsAccessibleRoom, accessibleRoomConsent: false, ranks: request.ranks } : undefined
      ctx.set({ acceptanceUi: { ...emptyUi(), editHousing: true, housing } })
      return { ok: true }
    },
    setSmsOptIn({ on, number }) {
      const state = ctx.get()
      if (state.role !== 'student') return { ok: false, code: 'OFFER_RESPONSE_INVALID' }
      const result = setSms(state.acceptance, { on, number }, Date.parse(ctx.nowIso()))
      if (!result.ok) { ctx.set({ acceptanceUi: { ...state.acceptanceUi, errors: result.errors, draft: { smsOn: on, smsNumber: String(number ?? '').slice(0, 20) } } }); return { ok: false, code: result.code } }
      ctx.set({ acceptance: result.acceptance, acceptanceUi: emptyUi(), ...ctx.flash(acceptanceText(state, on ? 'flash.smsOn' : 'flash.smsOff')) })
      return { ok: true }
    },
    requestId() {
      const state = ctx.get(), result = requestIdCard(state.acceptance, { photoRef: SAMPLE_PHOTO_REF }, Date.parse(ctx.nowIso()))
      if (state.role !== 'student' || !result.ok) return { ok: false, code: result.code ?? 'OFFER_RESPONSE_INVALID' }
      ctx.set({ acceptance: result.acceptance, ...ctx.flash(acceptanceText(state, 'flash.idRequested')) })
      return { ok: true }
    },
    choosePlan(planId) {
      const state = ctx.get(), result = choosePlan(state.acceptance, { planId }, Date.parse(ctx.nowIso()))
      if (state.role !== 'student' || !result.ok) return { ok: false, code: result.code ?? 'OFFER_RESPONSE_INVALID' }
      ctx.set({ acceptance: result.acceptance, ...ctx.flash(acceptanceText(state, 'flash.planChosen')) })
      return { ok: true }
    },
    chooseOption(id) {
      const option = scheduleGroupFor(ctx.get()).options.find((item) => item.id === id)
      if (!option) return { ok: false, code: 'UNKNOWN_OPTION' }
      ctx.set({ selectedOption: id, registrationUi: emptyRegistrationUi(), ...ctx.flash(scheduleMessage(ctx.get(), 'registration.flash', { id })) })
      return { ok: true }
    },
  }),
  bindings: {
    change: preferencesBindings.change,
    click: {
      ...profileBindings.click,
      ...preferencesBindings.click, ...supportBindings.click, ...degreeBindings.click, ...registrationBindings.click, ...privacyBindings.click,
      'home-toggle': (store, el) => store.toggleHomeCard(el.dataset.card),
      ...mapBindings.click,
      ...discloseBindings.click,
      'choose-option': (store, el) => store.chooseOption(el.dataset.option),
      'offer-ask': (store, el) => store.offerAsk({ decision: el.dataset.decision, ...smsOf(el.closest('form')) }),
      'offer-confirm': (store) => store.offerConfirm(),
      'offer-back': (store) => store.offerBack(),
      'journey-go': (store, el) => store.journeyGo(el.dataset.stop),
      'housing-skip': (store) => store.skipHousing(),
      ...Object.fromEntries(WIZARD_ACTIONS.map((action) => [action, (store, el, ui) => { const event = wizardEvent(el); focusTitle(ui, event); return store.housingWizard(event) }])),
      'housing-wz-later': (store, el) => (canSkip(el) ? store.skipHousing() : store.cancelHousingEdit()),
      'housing-wz-submit': (store, el, ui) => { ui?.focusMain?.(); const submitted = store.submitHousingWizard(); return submitted.ok ? store.saveHousing(submitted.values) : submitted },
      'housing-edit': (store) => store.editHousing(),
      'sms-off': (store) => store.setSmsOptIn({ on: false }),
      'id-request': (store) => store.requestId(),
      'plan-choose': (store, el) => store.choosePlan(el.dataset.plan),
      'schedule-view': (store, el) => store.setScheduleView(el.dataset.view),
      'schedule-step': (store, el) => store.stepSchedule(el.dataset.direction),
      'schedule-today': (store) => store.showScheduleToday(),
      'schedule-calendar': (store) => store.addScheduleToCalendar(),
      withdraw: (store, el) => store.withdrawRequest(el.dataset.id),
      'toggle-consent': (store, el) => store.toggleConsent(el.dataset.scope),
    },
    submit: {
      ...preferencesBindings.submit, ...supportBindings.submit, ...degreeBindings.submit, ...privacyBindings.submit,
      'sms-settings': (store, form) => { const { smsOn, smsNumber } = smsOf(form); return store.setSmsOptIn({ on: smsOn, number: smsNumber }) },
    },
  },
  tour: [
    'Ask “Switch me to computer science and graduate by May 2029”. A request is drafted for your advisor.',
    'Open Requests to see the plan, the effect and who decides.',
    'Open Schedule to see your day, switch to the week and move between days. Ask “What is my schedule today?” for the same answer.',
    'Open Registration and events to compare your schedule options and use one.',
    'On Home, answer your offer: accept it (after a confirmation) and give your housing preferences. Ask “Set my dorm preferences” to be pointed to the same place.',
    'Open Privacy. Turn off Guidance, then ask “What should I do next?” to see the generic answer.',
    'Ask “What do I owe?” with Financial off and use the button to turn it on.',
  ],
}, { role: 'student' }))
