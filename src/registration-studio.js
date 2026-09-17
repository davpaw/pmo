/**
 * Registration Studio keeps the learner in control while making institutional
 * constraints visible. It is a planning and confirmation surface, never an
 * untraceable auto-enrollment mechanism.
 */

export const REGISTRATION_STUDIO_VIEWS = Object.freeze([
  { id: 'explore', label: 'Explore with confidence', description: 'Connect interests, readiness, career context, and cost before choosing.' },
  { id: 'guided', label: 'Guided pathway', description: 'For cohort, clinical, and tightly sequenced programs.' },
  { id: 'flexible', label: 'Flexible builder', description: 'Compare viable schedules against real-life constraints.' },
  { id: 'operations', label: 'Registration operations', description: 'See fair capacity, waitlist, and exception decisions.' },
])

export const normalizeRegistrationStudioState = (preferences = {}) => ({
  registrationStudioView: REGISTRATION_STUDIO_VIEWS.some((view) => view.id === preferences.registrationStudioView)
    ? preferences.registrationStudioView
    : 'explore',
  primaryPlanId: ['plan-a', 'plan-b', 'plan-c'].includes(preferences.primaryPlanId)
    ? preferences.primaryPlanId
    : 'plan-a',
  exploreAction: ['interests', 'career', 'readiness', 'cost'].includes(preferences.registrationStudioExploreAction)
    ? preferences.registrationStudioExploreAction
    : '',
  matchConsent: preferences.registrationMatchConsent === true,
  scheduleDisplay: ['list', 'calendar'].includes(preferences.registrationScheduleDisplay)
    ? preferences.registrationScheduleDisplay
    : 'list',
})

const optionFor = (options, id) => options.find((option) => option.id === id) || options[0]

const DAYS = [
  ['Mon', 'Mon'], ['Tue', 'Tue'], ['Wed', 'Wed'], ['Thu', 'Thu'], ['Fri', 'Fri'],
]

const classForDay = (course, day) => {
  const dayPattern = new RegExp(`\\b${day}(?:/|\\b)`, 'i')
  return dayPattern.test(course)
}

const renderScheduleLens = ({ option, display, scopeLabel, escapeHtml }) => {
  const classes = option?.classes || []
  const list = `<ul class="registration-schedule-list">${classes.map((course) => `<li><strong>${escapeHtml(course.split(' ')[0])}</strong><span>${escapeHtml(course.slice(course.indexOf(' ') + 1))}</span></li>`).join('')}</ul>`
  const calendar = `<div class="registration-week" role="grid" aria-label="${escapeHtml(scopeLabel)} weekly schedule">${DAYS.map(([day, label]) => `<section role="gridcell"><strong>${label}</strong>${classes.filter((course) => classForDay(course, day)).map((course) => `<span>${escapeHtml(course)}</span>`).join('') || '<small>Open</small>'}</section>`).join('')}</div>`
  return `
    <div class="registration-schedule-lens-head"><div><p class="eyebrow">${escapeHtml(scopeLabel)}</p><h4>${escapeHtml(option?.label || 'Schedule')} · ${display === 'calendar' ? 'week view' : 'class list'}</h4></div><div class="registration-schedule-display" role="group" aria-label="Schedule display"><button type="button" class="${display === 'list' ? 'is-active' : ''}" data-registration-schedule-display="list" aria-pressed="${display === 'list'}">List</button><button type="button" class="${display === 'calendar' ? 'is-active' : ''}" data-registration-schedule-display="calendar" aria-pressed="${display === 'calendar'}">Calendar</button></div></div>
    ${display === 'calendar' ? calendar : list}
  `
}

const canViewAssignedSchedules = (user = {}) => (user.roles || []).some((role) => ['educator', 'academic-advisor', 'staff', 'registrar'].includes(role))

/**
 * A recommendation explanation, not a hidden suitability score. The inputs
 * are deliberately bounded to student-approved academic and planning context.
 */
export const buildRegistrationMatchBrief = ({ user = {}, options = [], consent = false } = {}) => {
  const program = user.academicProfile?.program || 'declared program'
  const completed = user.academicProfile?.completedCourses || []
  const preferences = user.schedulePreferences || {}
  const candidates = options
    .filter((option) => option.passed)
    .map((option) => ({
      id: option.id,
      label: option.label,
      reason: `${option.preferenceStrength || option.fit}. ${option.restrictionOutcome}`,
    }))

  return {
    consent,
    candidates,
    evidence: [
      `Program goal: ${program}`,
      completed.length ? `Transcript evidence considered: ${completed.join(', ')}` : 'Transcript evidence is not yet connected.',
      preferences.workBlocks?.length ? `Protected life constraints: ${preferences.workBlocks.join(', ')}` : 'No protected work or caregiving blocks were supplied.',
      preferences.preferredModalities?.length ? `Stated learning preference: ${preferences.preferredModalities.join(' or ')}` : 'No modality preference was supplied.',
    ],
    exclusions: [
      'No protected traits or inferred personality labels.',
      'No prediction that this student will pass or fail.',
      'No raw instructor popularity ranking or undisclosed scoring.',
    ],
  }
}

const renderExplore = (state) => {
  const nextSteps = {
    interests: 'Interest brief ready: translate the learner’s stated interests into majors, minors, and certificates worth exploring with an advisor.',
    career: 'Pathway comparison ready: review sourced labor context, entry routes, and alternatives—not just a salary headline.',
    readiness: 'Support-plan brief ready: review prerequisites, tutoring, bridge options, and a lower-risk first step with an advisor.',
    cost: 'Cost-model brief ready: compare aid, borrowing, time to completion, and repeat-course exposure before committing.',
  }
  return `
  <div class="registration-studio-hero"><div><p class="eyebrow">Start with a safe question</p><h4>“What could I pursue, and what would help me succeed?”</h4><p>Choosing a major, minor, certificate, or next course should combine individual interest with transparent evidence about learning demands, work outcomes, and the full financial path.</p></div><span class="registration-studio-badge">No fit score. No failure prediction.</span></div>
  <div class="registration-studio-explore-grid">
    <article class="registration-studio-card"><p class="eyebrow">Interest and direction</p><h4>Begin with the work that holds attention</h4><p>Ask about problems the learner wants to solve, work settings, values, and preferred ways of learning—not only a job-title ranking.</p><button type="button" class="secondary-button" data-registration-studio-action="interests">Capture interests</button></article>
    <article class="registration-studio-card"><p class="eyebrow">Career context</p><h4>Use labor evidence carefully</h4><p>Show dated regional demand, entry routes, salary ranges, and alternatives. Compensation is context, never a promise or the sole recommendation.</p><button type="button" class="secondary-button" data-registration-studio-action="career">Compare pathways</button></article>
    <article class="registration-studio-card"><p class="eyebrow">Readiness with support</p><h4>Replace “good enough?” with a plan</h4><p>Map prior coursework and skills to prerequisites, then offer tutoring, bridge modules, a lower-risk first course, and advisor conversation before declaring a student likely to fail.</p><button type="button" class="secondary-button" data-registration-studio-action="readiness">Build support plan</button></article>
    <article class="registration-studio-card"><p class="eyebrow">Financial runway</p><h4>Make the whole path visible</h4><p>Compare term cost, aid, expected borrowing, time to completion, and the cost of repeating or stopping. Flag a finance conversation early—never make debt a hidden consequence.</p><button type="button" class="secondary-button" data-registration-studio-action="cost">Model cost</button></article>
  </div>
  <div class="registration-studio-columns"><section class="registration-studio-card"><p class="eyebrow">Choosing sections and teachers</p><h4>Give students useful evidence, not a popularity contest.</h4><ul><li>Match section time, modality, accessibility, teaching approach, and support hours to the learner’s constraints.</li><li>Show course outcomes, workload expectations, withdrawal patterns, and available academic support in context.</li><li>Use student feedback with bias checks and sufficient sample sizes; never tell a learner to avoid an instructor based on rumor or a raw rating.</li></ul></section><aside class="registration-studio-card registration-studio-side"><p class="eyebrow">When risk rises</p><ul><li>Surface options before a withdrawal or failed term: reduced load, alternate section, tutoring, aid review, and leave-of-absence guidance.</li><li>Connect the decision to debt, completion timing, and wellbeing without shaming the student.</li><li>Keep a human advisor, instructor, and financial-aid route one step away.</li></ul></aside></div>
  ${state.exploreAction ? `<div class="registration-studio-action-result" role="status">${nextSteps[state.exploreAction]}</div>` : ''}
  <div class="registration-studio-ai-note"><strong>AI’s role:</strong> organize the student’s questions, summarize cited institutional and labor data, expose assumptions, and suggest support. It must not predict personal failure, rank a student’s worthiness, or steer choices using protected traits.</div>
`
}

const renderGuided = ({ options, state, escapeHtml }) => {
  const primary = optionFor(options, state.primaryPlanId)
  return `
    <div class="registration-studio-hero"><div><p class="eyebrow">Structured path</p><h4>Keep the sequence; choose the life fit.</h4><p>Some programs need a defined order because of accreditation, clinical placement, lab progression, or cohort learning. The pathway protects those requirements while still exposing valid sections and fallbacks.</p></div><span class="registration-studio-badge">Student confirmation required</span></div>
    <div class="registration-studio-columns">
      <section class="registration-studio-card"><p class="eyebrow">Your term scaffold</p><h4>${escapeHtml(primary?.label || 'Schedule A')} is the current starting point</h4><ol class="registration-studio-sequence">${(primary?.classes || []).map((course, index) => `<li><span>${index + 1}</span><div><strong>${escapeHtml(course)}</strong><small>${index === 0 ? 'Sequence anchor' : index === 1 ? 'Required co-requisite' : 'Flexible completion component'}</small></div></li>`).join('')}</ol></section>
      <aside class="registration-studio-card registration-studio-side"><p class="eyebrow">What is fixed</p><ul><li>Program outcomes and prerequisite order</li><li>Safety, clinical, room, and instructor limits</li><li>Published registration priority and hold policy</li></ul><p class="eyebrow">What you control</p><ul><li>Time windows, work and caregiving blocks</li><li>Modality, campus, and instructor preferences</li><li>Which valid schedule you confirm</li></ul></aside>
    </div>
  `
}

const renderFlexible = ({ options, state, user, escapeHtml }) => {
  const match = buildRegistrationMatchBrief({ user, options, consent: state.matchConsent })
  return `
  <div class="registration-studio-hero"><div><p class="eyebrow">Flexible planning</p><h4>Build around your life, then prove the schedule works.</h4><p>AI turns preferences into candidate schedules; the rules engine decides eligibility and the student chooses the plan to submit.</p></div><span class="registration-studio-badge">Rules re-check on every edit</span></div>
  <section class="registration-match-panel"><div><p class="eyebrow">Your trusted schedule advisor</p><h4>${match.consent ? 'Curated options, with the evidence visible' : 'Use your approved context to curate options'}</h4><p>${match.consent ? 'These recommendations combine your declared goal, transcript-backed prerequisite evidence, and stated life and learning preferences. They are suggestions—not suitability judgments.' : 'Turn this on to let the planner use the academic and life preferences you choose to share. You can review or withdraw it at any time.'}</p></div><button type="button" class="${match.consent ? 'secondary-button selected' : 'primary-button'}" data-registration-match-consent="${match.consent ? 'off' : 'on'}">${match.consent ? 'Using my approved context' : 'Use my approved context'}</button></section>
  ${match.consent ? `<div class="registration-match-evidence"><section><h4>Why these plans fit</h4><ul>${match.evidence.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></section><section><h4>Matching guardrails</h4><ul>${match.exclusions.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></section></div>` : ''}
  <section class="registration-schedule-lens">${renderScheduleLens({ option: optionFor(options, state.primaryPlanId), display: state.scheduleDisplay, scopeLabel: 'My schedule', escapeHtml })}</section>
  <div class="registration-studio-plan-grid">${options.map((option) => `<article class="registration-studio-plan ${option.id === state.primaryPlanId ? 'is-primary' : ''} ${option.passed ? 'is-valid' : 'is-blocked'}"><div class="object-card-top"><h4>${escapeHtml(option.label)}</h4><span>${escapeHtml(option.status)}</span></div><p><strong>${escapeHtml(option.fit)}</strong> · ${escapeHtml(option.risk)}</p><ul>${option.classes.map((course) => `<li>${escapeHtml(course)}</li>`).join('')}</ul><p class="registration-studio-rule">${escapeHtml(option.restrictionOutcome)}</p><button type="button" class="${option.id === state.primaryPlanId ? 'secondary-button selected' : 'secondary-button'}" data-registration-studio-plan="${escapeHtml(option.id)}" ${option.passed ? '' : 'disabled'}>${option.id === state.primaryPlanId ? 'Primary plan' : 'Make primary'}</button></article>`).join('')}</div>
  <div class="registration-studio-ai-note"><strong>AI’s job:</strong> interpret plain-language needs, generate alternatives, explain tradeoffs, and prepare the next action. <strong>Your job:</strong> confirm the schedule. <strong>The institution’s job:</strong> apply published rules consistently and preserve a decision trace.</div>
`
}

const renderOperations = ({ options, state, user, escapeHtml }) => {
  const valid = options.filter((option) => option.passed).length
  return `
    <div class="registration-studio-hero"><div><p class="eyebrow">Fair access operations</p><h4>Manage supply without making students guess.</h4><p>Capacity, reserves, waitlists, and exceptions are visible as policy-backed decisions—not secret queues.</p></div><span class="registration-studio-badge">${valid} validated fallback${valid === 1 ? '' : 's'} available</span></div>
    <div class="registration-studio-operations"><article><span>Demand signal</span><strong>312</strong><small>active schedule requests</small></article><article><span>At capacity</span><strong>46</strong><small>plans need a waitlist or alternative</small></article><article><span>Protected progress</span><strong>129</strong><small>students have a valid backup plan</small></article><article><span>Human review</span><strong>27</strong><small>exceptions await accountable approval</small></article></div>
    <div class="registration-studio-columns"><section class="registration-studio-card"><p class="eyebrow">AI-assisted operations</p><ol class="registration-studio-sequence"><li><span>1</span><div><strong>Forecast pressure</strong><small>Model likely requests and viable alternates by requirement group.</small></div></li><li><span>2</span><div><strong>Protect fairness</strong><small>Apply published priority, reserve, and waitlist rules—not opaque scoring.</small></div></li><li><span>3</span><div><strong>Offer next best action</strong><small>Explain the result, preserve the trace, and route true exceptions to people.</small></div></li></ol></section><aside class="registration-studio-card registration-studio-side"><p class="eyebrow">Never automatic</p><ul><li>AI cannot waive prerequisites, holds, or capacity.</li><li>AI cannot choose a student’s final schedule.</li><li>AI cannot create an override without an owner and audit trail.</li></ul></aside></div>
    ${canViewAssignedSchedules(user) ? `<section class="registration-schedule-lens registration-assigned-schedule"><div class="registration-assigned-note"><strong>Assigned-student access</strong><span>Educators and advisors see only students in their roster; access is logged and the same calendar/list lens is used.</span></div>${renderScheduleLens({ option: optionFor(options, state.primaryPlanId), display: state.scheduleDisplay, scopeLabel: 'Assigned student schedule', escapeHtml })}</section>` : ''}
  `
}

export const renderRegistrationStudio = ({ scheduleOptions = [], preferences = {}, user = {}, escapeHtml }) => {
  const state = normalizeRegistrationStudioState(preferences)
  const content = state.registrationStudioView === 'explore'
    ? renderExplore(state)
    : state.registrationStudioView === 'flexible'
      ? renderFlexible({ options: scheduleOptions, state, user, escapeHtml })
    : state.registrationStudioView === 'operations'
      ? renderOperations({ options: scheduleOptions, state, user, escapeHtml })
      : renderGuided({ options: scheduleOptions, state, escapeHtml })

  return `
    <section class="panel registration-studio" data-registration-studio>
      <div class="section-heading"><div><p class="eyebrow">Registration studio</p><h3>From course wish list to a schedule you can actually keep</h3><p>One surface supports predetermined pathways, flexible schedules, and the people who keep access fair when demand exceeds supply.</p></div></div>
      <div class="registration-studio-tabs" role="tablist" aria-label="Registration perspectives">${REGISTRATION_STUDIO_VIEWS.map((view) => `<button type="button" role="tab" class="${state.registrationStudioView === view.id ? 'is-active' : ''}" aria-selected="${state.registrationStudioView === view.id}" data-registration-studio-view="${view.id}"><strong>${view.label}</strong><small>${view.description}</small></button>`).join('')}</div>
      <div class="registration-studio-window" role="tabpanel">${content}</div>
    </section>
  `
}
