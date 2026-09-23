/**
 * A class section is a governed assignment surface: enrolled learners,
 * instructional roles, appointment context, coverage, and a clear owner for
 * every exception. It is deliberately not a public people directory.
 */

const STORAGE_KEY = 'highered-class-schedule-studio-v1'

export const CLASS_SCHEDULE_VIEWS = Object.freeze([
  { id: 'sections', label: 'Section overview', description: 'See instructional coverage, room, meetings, and roster capacity.' },
  { id: 'staffing', label: 'Teaching team', description: 'Understand role, appointment context, and substitute coverage.' },
  { id: 'roster', label: 'Learner assignments', description: 'Show only the roster detail your role is allowed to see.' },
])

// Instructional role is specific to this section. Appointment and tenure are
// separate, so a person’s employment status never gets mistaken for their job
// in a particular class.
export const CLASS_INSTRUCTIONAL_ROLES = Object.freeze([
  'lead_instructor', 'co_instructor', 'teaching_assistant', 'graduate_teaching_assistant',
  'lab_instructor', 'substitute_instructor', 'guest_lecturer', 'accessibility_support',
])

export const FACULTY_APPOINTMENT_TYPES = Object.freeze([
  'full_professor', 'associate_professor', 'assistant_professor', 'adjunct_faculty',
  'visiting_faculty', 'clinical_faculty', 'graduate_teaching_assistant', 'teaching_assistant',
  'staff_instructor',
])

export const FACULTY_EMPLOYMENT_STATUSES = Object.freeze([
  'tenured', 'tenure_track', 'term_appointment', 'temporary_assignment', 'graduate_appointment',
])

export const STUDENT_SECTION_ASSIGNMENT_STATUSES = Object.freeze([
  'enrolled', 'waitlisted', 'auditing', 'dropped', 'withdrawn',
])

export const CLASS_SECTIONS = Object.freeze([
  {
    id: 'NUR-301-01', courseCode: 'NUR-301', title: 'Foundations of Nursing Practice', meetings: 'Mon/Wed · 9:00–10:15 AM', room: 'Victoria Hall 214', capacity: 18,
    students: [
      { id: 'student-001', name: 'Ava Chen', status: 'enrolled', program: 'Nursing' },
      { id: 'student-002', name: 'Riya Patel', status: 'enrolled', program: 'Nursing' },
      { id: 'student-003', name: 'Jordan Blake', status: 'enrolled', program: 'Pre-Nursing' },
      { id: 'student-004', name: 'Taylor Morgan', status: 'waitlisted', program: 'Nursing' },
    ],
    instructionalTeam: [
      { name: 'Elena Rivera', role: 'lead_instructor', appointment: 'full_professor', employment: 'tenured', coverage: 'Confirmed' },
      { name: 'Dara Brooks', role: 'graduate_teaching_assistant', appointment: 'graduate_teaching_assistant', employment: 'graduate_appointment', coverage: 'Confirmed' },
      { name: 'Jon Bell', role: 'teaching_assistant', appointment: 'teaching_assistant', employment: 'term_appointment', coverage: 'Confirmed' },
    ],
    staffingStatus: 'Covered', substituteCandidate: null,
  },
  {
    id: 'BIO-220-03', courseCode: 'BIO-220', title: 'Human Physiology Lab', meetings: 'Tue/Thu · 1:00–3:50 PM', room: 'Langley Lab 110', capacity: 24,
    students: [
      { id: 'student-010', name: 'Noah Kim', status: 'enrolled', program: 'Public health' },
      { id: 'student-011', name: 'Cora Smith', status: 'enrolled', program: 'Biology' },
      { id: 'student-012', name: 'Sam Ortiz', status: 'auditing', program: 'Biology' },
    ],
    instructionalTeam: [
      { name: 'Maya Sinclair', role: 'lead_instructor', appointment: 'associate_professor', employment: 'tenure_track', coverage: 'Confirmed' },
      { name: 'Quinn Owens', role: 'lab_instructor', appointment: 'adjunct_faculty', employment: 'term_appointment', coverage: 'Confirmed' },
    ],
    staffingStatus: 'Covered', substituteCandidate: null,
  },
  {
    id: 'ENGR-340-01', courseCode: 'ENGR-340', title: 'Thermodynamics and Energy Systems', meetings: 'Tue/Thu · 9:30–10:45 AM', room: 'Engineering 146', capacity: 22,
    students: [
      { id: 'student-021', name: 'Casey Wu', status: 'enrolled', program: 'Engineering' },
      { id: 'student-022', name: 'Mina Park', status: 'waitlisted', program: 'Engineering' },
    ],
    instructionalTeam: [
      { name: 'Avery Coleman', role: 'teaching_assistant', appointment: 'graduate_teaching_assistant', employment: 'graduate_appointment', coverage: 'Confirmed' },
    ],
    staffingStatus: 'Lead instructor needed',
    substituteCandidate: { name: 'Riley Okafor', role: 'substitute_instructor', appointment: 'visiting_faculty', employment: 'temporary_assignment', coverage: 'Pending department approval' },
  },
])

const DEFAULT_STATE = Object.freeze({ view: 'sections', selectedSectionId: 'NUR-301-01', coverageStagedIds: [] })
const hasSection = (id) => CLASS_SECTIONS.some((section) => section.id === id)
const normalizedIds = (ids = []) => [...new Set(Array.isArray(ids) ? ids.filter(hasSection) : [])]

export const normalizeClassScheduleState = (state = {}) => ({
  view: CLASS_SCHEDULE_VIEWS.some((view) => view.id === state.view) ? state.view : DEFAULT_STATE.view,
  selectedSectionId: hasSection(state.selectedSectionId) ? state.selectedSectionId : DEFAULT_STATE.selectedSectionId,
  coverageStagedIds: normalizedIds(state.coverageStagedIds),
})

const readState = () => {
  try { return normalizeClassScheduleState(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}')) } catch { return normalizeClassScheduleState() }
}

const writeState = (state) => {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalizeClassScheduleState(state))) } catch { /* browser-local demo state */ }
}

const titleize = (value = '') => String(value).split('_').map((word) => word[0]?.toUpperCase() + word.slice(1)).join(' ')
const enrolledCount = (section) => section.students.filter((student) => student.status === 'enrolled').length
const canViewRoster = (user = {}) => (user.roles || []).some((role) => ['educator', 'academic-advisor', 'staff', 'registrar'].includes(role))
const canManageStaffing = (user = {}) => (user.roles || []).some((role) => ['educator', 'staff', 'registrar'].includes(role))

export const buildClassScheduleView = ({ state = {}, user = {} } = {}) => {
  const normalized = normalizeClassScheduleState(state)
  const section = CLASS_SECTIONS.find((candidate) => candidate.id === normalized.selectedSectionId) || CLASS_SECTIONS[0]
  const occupiedSeats = enrolledCount(section)
  const waitlisted = section.students.filter((student) => student.status === 'waitlisted').length
  const stagedCoverage = normalized.coverageStagedIds.includes(section.id)
  const team = section.substituteCandidate && stagedCoverage ? [...section.instructionalTeam, { ...section.substituteCandidate, coverage: 'Proposed coverage · approval pending' }] : section.instructionalTeam
  return {
    ...normalized,
    section,
    team,
    occupiedSeats,
    openSeats: Math.max(0, section.capacity - occupiedSeats),
    waitlisted,
    rosterVisible: canViewRoster(user),
    staffingManageable: canManageStaffing(user),
    stagedCoverage,
  }
}

export const renderClassScheduleStudio = ({ user = {}, escapeHtml, state: stateOverride } = {}) => {
  const view = buildClassScheduleView({ state: stateOverride || readState(), user })
  const roster = view.rosterVisible
    ? `<div class="class-schedule-roster">${view.section.students.map((student) => `<article><div><strong>${escapeHtml(student.name)}</strong><span>${escapeHtml(student.program)}</span></div><em class="is-${escapeHtml(student.status)}">${escapeHtml(titleize(student.status))}</em></article>`).join('')}</div>`
    : `<div class="class-schedule-private-roster"><strong>Your section assignment is protected.</strong><span>You can see your own registration, meeting pattern, learning team, and seat status. Peer names and detailed rosters are visible only to assigned instructional staff and authorized advisors.</span></div>`
  const overview = `
    <div class="class-schedule-section-grid">${CLASS_SECTIONS.map((section) => { const count = enrolledCount(section); return `<button type="button" class="${section.id === view.section.id ? 'is-selected' : ''}" data-class-schedule-section="${section.id}"><p class="eyebrow">${escapeHtml(section.courseCode)} · ${escapeHtml(section.id.split('-').at(-1))}</p><h4>${escapeHtml(section.title)}</h4><p>${escapeHtml(section.meetings)} · ${escapeHtml(section.room)}</p><div><span>${count} / ${section.capacity} enrolled</span><em class="${section.staffingStatus === 'Covered' ? 'is-covered' : 'is-gap'}">${escapeHtml(section.staffingStatus)}</em></div></button>` }).join('')}</div>
    <div class="class-schedule-detail"><div><p class="eyebrow">Selected section</p><h4>${escapeHtml(view.section.courseCode)} · ${escapeHtml(view.section.title)}</h4><p>${escapeHtml(view.section.meetings)} · ${escapeHtml(view.section.room)}</p></div><div class="class-schedule-capacity"><span>${view.occupiedSeats} / ${view.section.capacity}</span><small>enrolled · ${view.openSeats} open · ${view.waitlisted} waitlisted</small></div></div>
    <div class="class-schedule-owner"><strong>Assignment model.</strong><span>Enrollment assigns each learner to a section. Staffing assigns people to a role for that section and time window. A faculty appointment or tenure status describes employment context; it never grants automatic roster access or replaces a section-role assignment.</span></div>
  `
  const staffing = `
    <div class="class-schedule-team-head"><div><p class="eyebrow">${escapeHtml(view.section.id)}</p><h4>Teaching team and coverage</h4><p>One section can have a lead instructor, co-instructors, teaching assistants, graduate teaching assistants, lab staff, and time-bounded substitutes.</p></div><span class="${view.section.staffingStatus === 'Covered' || view.stagedCoverage ? 'is-covered' : 'is-gap'}">${view.stagedCoverage ? 'Coverage proposed' : escapeHtml(view.section.staffingStatus)}</span></div>
    <div class="class-schedule-team">${view.team.map((member) => `<article><div><strong>${escapeHtml(member.name)}</strong><span>${escapeHtml(titleize(member.role))}</span></div><dl><div><dt>Appointment</dt><dd>${escapeHtml(titleize(member.appointment))}</dd></div><div><dt>Employment</dt><dd>${escapeHtml(titleize(member.employment))}</dd></div><div><dt>Section coverage</dt><dd>${escapeHtml(member.coverage)}</dd></div></dl></article>`).join('')}</div>
    ${view.section.substituteCandidate ? `<div class="class-schedule-coverage-action"><div><strong>${view.stagedCoverage ? 'Coverage proposal is ready for department approval.' : 'A lead-instructor coverage gap needs a named, time-bounded assignment.'}</strong><span>${view.stagedCoverage ? 'The substitute remains proposed until an authorized department decision and affected-student notification are recorded.' : `${view.section.substituteCandidate.name} is available as a ${titleize(view.section.substituteCandidate.appointment).toLowerCase()} substitute. Check credentials, time conflict, workload, and department authorization before approval.`}</span></div><button type="button" class="${view.stagedCoverage ? 'secondary-button selected' : 'primary-button'}" data-class-schedule-action="stage-coverage" ${view.staffingManageable && !view.stagedCoverage ? '' : 'disabled'}>${view.stagedCoverage ? 'Coverage proposal staged' : 'Stage substitute coverage'}</button></div>` : '<div class="class-schedule-clear">The teaching team is fully assigned for the selected section.</div>'}
    <div class="class-schedule-service"><code>POST /v1/class-sections/{section_id}/staff-assignments</code><span>Requires an authorized assignment, time and workload validation, effective dates, notification plan, and audit receipt. It never changes a faculty member’s employment record.</span></div>
  `
  const rosterView = `
    <div class="class-schedule-roster-head"><div><p class="eyebrow">${view.rosterVisible ? 'Authorized roster view' : 'Student view'}</p><h4>${view.rosterVisible ? `${view.occupiedSeats} enrolled learners · ${view.waitlisted} waitlisted` : `${view.section.courseCode} section assignment`}</h4><p>${view.rosterVisible ? 'Roster access is scoped to the section and logged. Status is sufficient for instructional and advising work; sensitive support details remain in their authorized services.' : 'The schedule shows the people responsible for instruction, not a directory of classmates.'}</p></div><span>${escapeHtml(view.section.id)}</span></div>
    ${roster}
    <div class="class-schedule-service"><code>GET /v1/class-sections/{section_id}/assignments</code><span>Returns only the assignment fields permitted by the caller’s role and relationship to the section. Enrollment, waitlist, and staff-assignment changes remain separate governed commands.</span></div>
  `
  const content = view.view === 'staffing' ? staffing : view.view === 'roster' ? rosterView : overview
  return `
    <section class="panel class-schedule-studio" data-class-schedule-studio><div class="section-heading"><div><p class="eyebrow">Class schedule workspace</p><h3>Build each section around learners and the people who teach it</h3><p>A schedule is a set of accountable relationships: student-to-section, staff-to-section-role, room-to-meeting, and temporary coverage when a plan changes. Start with the operational status; drill into people only when your role permits it.</p></div></div><div class="class-schedule-tabs" role="tablist" aria-label="Class schedule views">${CLASS_SCHEDULE_VIEWS.map((tab) => `<button type="button" role="tab" class="${view.view === tab.id ? 'is-active' : ''}" aria-selected="${view.view === tab.id}" data-class-schedule-view="${tab.id}"><strong>${escapeHtml(tab.label)}</strong><small>${escapeHtml(tab.description)}</small></button>`).join('')}</div><div class="class-schedule-window" role="tabpanel">${content}</div><div class="class-schedule-mcp"><code>GW MCP · highered.class-schedule.answer</code><span>Conversational interfaces may answer authorized questions about a section’s published schedule, assigned teaching team, or a student’s own enrollment. They must authorize the relationship before retrieving roster detail or proposing a staffing action.</span></div></section>
  `
}

export const bindClassScheduleStudio = (renderApp) => {
  document.querySelectorAll('[data-class-schedule-view]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), view: button.dataset.classScheduleView })
    renderApp()
  }))
  document.querySelectorAll('[data-class-schedule-section]').forEach((button) => button.addEventListener('click', () => {
    writeState({ ...readState(), selectedSectionId: button.dataset.classScheduleSection })
    renderApp()
  }))
  document.querySelectorAll('[data-class-schedule-action="stage-coverage"]').forEach((button) => button.addEventListener('click', () => {
    const state = readState()
    const section = buildClassScheduleView({ state }).section
    if (section.substituteCandidate) writeState({ ...state, coverageStagedIds: normalizedIds([...state.coverageStagedIds, section.id]) })
    renderApp()
  }))
}
