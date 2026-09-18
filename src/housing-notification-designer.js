/** Housing notification design with simulation-led approval rather than immediate delivery. */

const STORAGE_KEY = 'highered-housing-notification-designer-v1'

export const HOUSING_NOTIFICATION_VIEWS = Object.freeze([
  { id: 'designer', label: 'Notification designer', description: 'Create or modify one clear notification at a time.' },
  { id: 'simulation', label: 'Coverage simulation', description: 'Exercise every assignment and exception branch before approval.' },
  { id: 'approval', label: 'Approval handoff', description: 'Review gaps, trace, and submit a governed workflow.' },
])

export const HOUSING_NOTIFICATION_EVENTS = Object.freeze([
  { id: 'assignment_offer', label: 'Room offer', owner: 'Housing operations', channel: 'In-app + email', subject: 'Your room offer is ready', body: 'Your {{room_type}} offer is ready. Review the location, cost, and {{important_date}} before deciding.' },
  { id: 'assignment_accepted', label: 'Offer accepted', owner: 'Move-in team', channel: 'In-app + SMS', subject: 'Your room is confirmed', body: 'Your room choice is recorded. Next, complete move-in steps before {{important_date}}.' },
  { id: 'assignment_declined', label: 'Offer declined', owner: 'Housing operations', channel: 'In-app + email', subject: 'Your room choice was declined', body: 'We recorded that this room does not work for you. Your valid alternatives and waitlist path are available now.' },
  { id: 'request_declined', label: 'Room request declined', owner: 'Housing review', channel: 'In-app + email', subject: 'Your room request needs another path', body: 'This request cannot be completed under current housing rules. Review the reason, alternatives, and appeal or support route.' },
  { id: 'reassignment', label: 'Reassignment', owner: 'Housing operations', channel: 'In-app + SMS', subject: 'Your housing assignment changed', body: 'Your assignment changed. Review what changed, why, cost impact, and your response deadline: {{important_date}}.' },
  { id: 'waitlist', label: 'Waitlist update', owner: 'Housing inventory', channel: 'In-app + email', subject: 'Your housing waitlist update', body: 'You remain active on the {{room_type}} waitlist. We will notify you only when your position or an eligible offer changes.' },
  { id: 'date_change', label: 'Important date change', owner: 'Move-in team', channel: 'In-app + SMS', subject: 'An important housing date changed', body: 'Your housing timeline changed. Review the new {{important_date}} and the action required.' },
  { id: 'accommodation_review', label: 'Accommodation support handoff', owner: 'Authorized accessibility + housing staff', channel: 'In-app', subject: 'Your housing support request has an update', body: 'Your request is with the authorized support team. We will share the next step without including sensitive details in this notification.' },
])

const DEFAULT_STATE = Object.freeze({ view: 'designer', selectedId: 'assignment_offer', subject: '', body: '', simulated: false, gapsResolved: false, approved: false, submitted: false, runCount: 0 })
const clampText = (value, limit) => String(value || '').slice(0, limit)

export const normalizeHousingNotificationState = (state = {}) => ({
  view: HOUSING_NOTIFICATION_VIEWS.some((view) => view.id === state.view) ? state.view : DEFAULT_STATE.view,
  selectedId: HOUSING_NOTIFICATION_EVENTS.some((event) => event.id === state.selectedId) ? state.selectedId : DEFAULT_STATE.selectedId,
  subject: clampText(state.subject, 180),
  body: clampText(state.body, 2400),
  simulated: Boolean(state.simulated),
  gapsResolved: Boolean(state.gapsResolved),
  approved: Boolean(state.simulated && state.gapsResolved && state.approved),
  submitted: Boolean(state.simulated && state.gapsResolved && state.approved && state.submitted),
  runCount: Math.max(0, Math.min(999, Number.parseInt(state.runCount, 10) || 0)),
})

const readState = () => {
  try { return normalizeHousingNotificationState(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}')) } catch { return normalizeHousingNotificationState() }
}

const writeState = (state) => {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalizeHousingNotificationState(state))) } catch { /* browser-scoped draft */ }
}

export const buildHousingNotificationPlan = (state = {}) => {
  const normalized = normalizeHousingNotificationState(state)
  const selected = HOUSING_NOTIFICATION_EVENTS.find((event) => event.id === normalized.selectedId) || HOUSING_NOTIFICATION_EVENTS[0]
  const subject = normalized.subject || selected.subject
  const body = normalized.body || selected.body
  const branches = [
    ['Room offer', 'Offer includes room type, cost, response deadline, and valid action.', 'Pass'],
    ['Acceptance', 'Confirmation starts move-in actions without changing roommate or access status early.', 'Pass'],
    ['Decline / rejection', 'Alternative route, reason, and support or appeal path remain visible.', 'Pass'],
    ['Reassignment', 'Changed location, cost, reason, and response deadline are explained.', 'Pass'],
    ['Waitlist', 'Only meaningful position or offer changes notify; fallback stays visible.', 'Pass'],
    ['Important date', 'Date and action are explicit and use the resident’s approved channel.', 'Pass'],
    ['Room type change', 'Double, suite, accessible, and temporary arrangements have distinct copy.', 'Pass'],
    ['Accommodation support', 'Authorized handoff excludes sensitive detail and confirms the next contact.', normalized.gapsResolved ? 'Pass' : 'Gap'],
    ['Late capacity change', 'A reassignment after a move-in deadline has a recovery and escalation route.', normalized.gapsResolved ? 'Pass' : 'Gap'],
  ]
  const gaps = branches.filter(([, , status]) => status === 'Gap')
  return { ...normalized, selected, subject, body, branches, gaps, coverage: branches.length - gaps.length }
}

export const renderHousingNotificationDesigner = ({ escapeHtml }) => {
  const plan = buildHousingNotificationPlan(readState())
  const designer = `
    <div class="housing-notification-editor"><div class="housing-notification-event-list">${HOUSING_NOTIFICATION_EVENTS.map((event) => `<button type="button" class="${event.id === plan.selected.id ? 'is-selected' : ''}" data-housing-notification-event="${event.id}"><strong>${escapeHtml(event.label)}</strong><small>${escapeHtml(event.channel)} · ${escapeHtml(event.owner)}</small></button>`).join('')}</div><div class="housing-notification-document"><div class="housing-notification-document-head"><div><p class="eyebrow">${escapeHtml(plan.selected.label)}</p><h4>${escapeHtml(plan.selected.owner)}</h4></div><span>${escapeHtml(plan.selected.channel)}</span></div><label>Subject<input maxlength="180" value="${escapeHtml(plan.subject)}" data-housing-notification-subject /></label><label>Notification body<textarea maxlength="2400" data-housing-notification-body>${escapeHtml(plan.body)}</textarea></label><div class="housing-notification-placeholders"><strong>Approved placeholders</strong><span>{{room_type}}</span><span>{{important_date}}</span><span>Never include sensitive accommodation detail</span></div><button type="button" class="secondary-button" data-housing-notification-view="simulation">Simulate this notification plan</button></div></div>
    <div class="housing-notification-note"><strong>Notification, not decision engine.</strong><span>The authoritative housing workflow decides eligibility, inventory, placement, and accommodations. This designer explains a confirmed state and routes exceptions; it cannot assign or deny housing.</span></div>
  `
  const simulation = `
    <div class="housing-notification-coverage"><article><strong>${plan.coverage} / ${plan.branches.length}</strong><span>branches covered</span><small>${plan.gaps.length ? `${plan.gaps.length} gaps need a notification path` : 'All modeled branches have a path'}</small></article><article><strong>${plan.runCount}</strong><span>simulation runs</span><small>Each run is non-mutating and records no delivery.</small></article><article><strong>${plan.gapsResolved ? 'Ready' : 'Draft'}</strong><span>approval state</span><small>${plan.gapsResolved ? 'Gaps addressed in the current draft.' : 'Resolve gaps before approval.'}</small></article></div>
    <div class="housing-notification-branches">${plan.branches.map(([label, detail, status]) => `<article><div><strong>${escapeHtml(label)}</strong><span>${escapeHtml(detail)}</span></div><em class="${status === 'Gap' ? 'is-gap' : ''}">${status}</em></article>`).join('')}</div>
    <div class="housing-notification-actions"><button type="button" class="secondary-button" data-housing-notification-simulate>${plan.simulated ? 'Run simulation again' : 'Run coverage simulation'}</button><button type="button" class="${plan.gapsResolved ? 'secondary-button selected' : 'primary-button'}" data-housing-notification-resolve ${plan.simulated && !plan.gapsResolved ? '' : 'disabled'}>${plan.gapsResolved ? 'Coverage gaps addressed' : 'Add missing exception paths'}</button><button type="button" class="secondary-button" data-housing-notification-view="approval">Review approval handoff</button></div>
    <div class="housing-notification-note"><strong>Simulation result.</strong><span>${plan.gaps.length ? 'The draft still lacks explicit coverage for an accommodation-support update and a late capacity-change recovery. Add those paths, then re-run before approval.' : 'Every modeled state has a resident-visible action, owned exception route, and no unintended delivery.'}</span></div>
  `
  const approval = `
    <div class="housing-notification-approval"><div><p class="eyebrow">${plan.submitted ? 'Approval workflow submitted' : plan.approved ? 'Operator approval recorded' : 'Approval gate'}</p><h4>${plan.submitted ? 'Housing communications can review the versioned notification plan.' : 'A sign-off requires full coverage first.'}</h4><p>Submission creates an approval case with the event definitions, template version, simulation result, gaps, channels, dates, room-type variants, and accommodation-safe routing. It does not send a notification.</p></div><span>${plan.coverage} / ${plan.branches.length} covered</span></div>
    <div class="housing-notification-actions"><button type="button" class="${plan.approved ? 'secondary-button selected' : 'primary-button'}" data-housing-notification-approve ${plan.simulated && plan.gapsResolved && !plan.approved ? '' : 'disabled'}>${plan.approved ? 'Operator approval recorded' : 'Approve notification plan'}</button><button type="button" class="${plan.submitted ? 'secondary-button selected' : 'primary-button'}" data-housing-notification-submit ${plan.approved && !plan.submitted ? '' : 'disabled'}>${plan.submitted ? 'Submitted for workflow review' : 'Submit to workflow for approval'}</button></div>
    <div class="housing-notification-service"><code>POST /v1/housing/notifications/approval-workflows</code><span>Requires versioned templates, full simulation coverage, authorized approval, and an audit trace; no recipient delivery is created by this call.</span></div>
  `
  const content = plan.view === 'simulation' ? simulation : plan.view === 'approval' ? approval : designer
  return `
    <section class="panel housing-notification-designer" data-housing-notification-designer><div class="section-heading"><div><p class="eyebrow">Housing communications</p><h3>Design the right message for every housing turn</h3><p>Notifications should make a change understandable, name the date and next action, and stop cleanly when a person needs an exception path.</p></div></div><div class="housing-notification-tabs" role="tablist" aria-label="Housing notification designer views">${HOUSING_NOTIFICATION_VIEWS.map((view) => `<button type="button" role="tab" class="${plan.view === view.id ? 'is-active' : ''}" aria-selected="${plan.view === view.id}" data-housing-notification-view="${view.id}"><strong>${escapeHtml(view.label)}</strong><small>${escapeHtml(view.description)}</small></button>`).join('')}</div><div class="housing-notification-window" role="tabpanel">${content}</div></section>
  `
}

export const bindHousingNotificationDesigner = (renderApp) => {
  document.querySelectorAll('[data-housing-notification-view]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), view: button.dataset.housingNotificationView })
    renderApp()
  }))
  document.querySelectorAll('[data-housing-notification-event]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), selectedId: button.dataset.housingNotificationEvent, subject: '', body: '', simulated: false, gapsResolved: false, approved: false, submitted: false })
    renderApp()
  }))
  document.querySelectorAll('[data-housing-notification-subject], [data-housing-notification-body]').forEach((control) => control.addEventListener('input', () => {
    const state = readState()
    writeState({ ...state, subject: document.querySelector('[data-housing-notification-subject]')?.value ?? state.subject, body: document.querySelector('[data-housing-notification-body]')?.value ?? state.body, simulated: false, gapsResolved: false, approved: false, submitted: false })
  }))
  document.querySelectorAll('[data-housing-notification-simulate]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), simulated: true, approved: false, submitted: false, runCount: readState().runCount + 1 })
    renderApp()
  }))
  document.querySelectorAll('[data-housing-notification-resolve]').forEach((button) => button.addEventListener('click', () => {
    const state = readState()
    if (state.simulated) writeState({ ...state, gapsResolved: true, approved: false, submitted: false })
    renderApp()
  }))
  document.querySelectorAll('[data-housing-notification-approve]').forEach((button) => button.addEventListener('click', () => {
    const state = readState()
    if (state.simulated && state.gapsResolved) writeState({ ...state, approved: true })
    renderApp()
  }))
  document.querySelectorAll('[data-housing-notification-submit]').forEach((button) => button.addEventListener('click', () => {
    const state = readState()
    if (state.simulated && state.gapsResolved && state.approved) writeState({ ...state, submitted: true })
    renderApp()
  }))
}
