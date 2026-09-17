/** Search, request, and waitlist decisions for the registration workspace. */

const VIEWS = [
  { id: 'search', label: 'Course search' },
  { id: 'request', label: 'Seat requests' },
  { id: 'waitlist', label: 'Waitlist actions' },
]

export const normalizeRegistrationRequestState = (preferences = {}) => ({
  requestView: VIEWS.some((view) => view.id === preferences.registrationRequestView) ? preferences.registrationRequestView : 'search',
  query: String(preferences.registrationCourseQuery || '').slice(0, 80),
  selectedCourse: String(preferences.registrationSelectedCourse || ''),
})

const isEligible = (course, user) => {
  const program = user.academicProfile?.program || 'Nursing'
  return course.programEligibility?.includes('All students') || course.programEligibility?.includes(program)
}

const searchCourses = ({ courses, query, user }) => {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  return courses
    .filter((course) => isEligible(course, user))
    .filter((course) => !terms.length || terms.every((term) => `${course.code} ${course.title} ${course.subject}`.toLowerCase().includes(term)))
    .slice(0, 4)
}

export const renderRegistrationRequestBoard = ({ user, courses, preferences, escapeHtml }) => {
  const state = normalizeRegistrationRequestState(preferences)
  const results = searchCourses({ courses, query: state.query, user })
  const selected = courses.find((course) => course.code === state.selectedCourse) || results[0]
  const requestRecorded = preferences.registrationSeatRequestCourse === selected?.code
  const waitlistOffers = Number(user.status?.waitlistOffers || 0)
  const expiry = Number(user.status?.waitlistExpiryHours)
  const search = `
    <div class="registration-request-search"><label for="registration-course-query">Ask for a course, requirement, or subject</label><input id="registration-course-query" data-registration-course-query value="${escapeHtml(state.query)}" placeholder="e.g. physiology, online statistics" /></div>
    <div class="registration-request-results">${results.map((course) => `<article><div><strong>${escapeHtml(course.code)} · ${escapeHtml(course.title)}</strong><small>${escapeHtml(course.format)} · ${course.credits} credits · ${course.seats} seats shown</small><p>${escapeHtml(course.notes)}</p></div><button type="button" class="secondary-button" data-registration-course-select="${escapeHtml(course.code)}">Review request</button></article>`).join('') || '<p class="registration-request-empty">No current result matches those words. Try a broader subject or ask the AI advisor for alternatives.</p>'}</div>
    <div class="registration-request-note"><strong>AI search is a guide.</strong><span>It narrows the catalog by your declared path and terms; a prerequisite, hold, conflict, seat, and section check always runs before a request can become registration.</span></div>
  `
  const request = selected ? `
    <div class="registration-request-focus"><div><p class="eyebrow">${requestRecorded ? 'Seat request recorded' : 'Proposed seat request'}</p><h4>${escapeHtml(selected.code)} · ${escapeHtml(selected.title)}</h4><p>${requestRecorded ? 'Your preferred schedule has been linked to this request. We will notify you when the governed rules and live inventory return a result.' : escapeHtml(selected.notes)}</p><span>${selected.seats} seats currently shown · ${escapeHtml(selected.status)}</span></div><button type="button" class="${requestRecorded ? 'secondary-button selected' : 'primary-button'}" data-registration-seat-request="${escapeHtml(selected.code)}" ${requestRecorded ? 'disabled' : ''}>${requestRecorded ? 'Request pending' : 'Request this seat'}</button></div>
    <div class="registration-request-steps"><article><strong>1. Check now</strong><span>Prerequisites, conflicts, holds, program rules, and live capacity.</span></article><article><strong>2. Preserve options</strong><span>Keep your selected schedule and valid fallback visible while the request resolves.</span></article><article><strong>3. Notify clearly</strong><span>Send the result, reason, and next action only when the request changes state.</span></article></div>
  ` : '<p class="registration-request-empty">Search for a course first, then review its request path.</p>'
  const waitlist = waitlistOffers > 0 ? `
    <div class="registration-waitlist-offer"><div><p class="eyebrow">Offer requiring a decision</p><h4>Waitlist opportunity · review before it expires</h4><p>AI has checked the visible schedule context. Confirm the section still works for you before accepting; accepting does not hide your fallback plan.</p><span>${Number.isFinite(expiry) && expiry > 0 ? `Expires in ${expiry} hour${expiry === 1 ? '' : 's'}` : 'Time-sensitive offer'}</span></div><div class="registration-waitlist-actions"><button type="button" class="primary-button" data-registration-waitlist-response="accept">Accept offer</button><button type="button" class="secondary-button" data-registration-waitlist-response="decline">Keep fallback</button></div></div>
    <div class="registration-request-note"><strong>What happens next:</strong><span>Acceptance records your decision, then the registration rules and inventory service make the final assignment. Declining preserves your other plan and removes this offer from your action queue.</span></div>
  ` : '<div class="registration-request-empty"><strong>No live waitlist offer.</strong><span>Your fallback schedule remains visible. We will notify you only if an eligible offer needs a response.</span></div>'
  const content = state.requestView === 'request' ? request : state.requestView === 'waitlist' ? waitlist : search
  return `
    <section class="panel registration-request-board" data-registration-request-board>
      <div class="section-heading"><div><p class="eyebrow">Course-to-seat flow</p><h3>Find a path, request a seat, keep a safe fallback</h3><p>Minimal decisions up front; policy, inventory, and exception detail only when the flow needs it.</p></div></div>
      <div class="registration-request-tabs" role="tablist" aria-label="Registration course actions">${VIEWS.map((view) => `<button type="button" role="tab" class="${state.requestView === view.id ? 'is-active' : ''}" aria-selected="${state.requestView === view.id}" data-registration-request-view="${view.id}">${view.label}</button>`).join('')}</div>
      <div class="registration-request-window" role="tabpanel">${content}</div>
    </section>
  `
}
