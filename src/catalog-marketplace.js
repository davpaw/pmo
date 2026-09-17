/**
 * Catalog Marketplace — a stable catalog, rendered as role-specific virtual
 * views. The course and curriculum records change on governed release dates;
 * seat, staffing, and learner-interest signals change throughout planning.
 */

export const CATALOG_MARKETPLACE_VIEWS = Object.freeze([
  { id: 'student', label: 'My viable path', description: 'Only options that can move this learner forward.' },
  { id: 'operator', label: 'Demand exchange', description: 'Intent, capacity, staffing, and revenue scenarios.' },
  { id: 'designer', label: 'Curriculum studio', description: 'Evidence-backed credential and pathway design.' },
])

const INTERESTS = Object.freeze([
  'Sustainable systems', 'AI and automation', 'Healthcare analytics', 'Project leadership',
])

const demandSignals = Object.freeze([
  { subject: 'Engineering systems', learners: 184, committed: 96, seats: 72, faculty: '1 section unstaffed', revenue: '$38.6k at risk' },
  { subject: 'Healthcare analytics', learners: 132, committed: 61, seats: 48, faculty: 'Adjunct option available', revenue: '$22.1k opportunity' },
  { subject: 'Clinical practice', learners: 88, committed: 74, seats: 64, faculty: 'Lab limit reached', revenue: '$14.8k at risk' },
])

const curriculumConcepts = Object.freeze([
  { name: 'BS Engineering Systems', credential: 'Degree', demand: '184 learners expressed intent', coverage: '5 of 7 outcomes covered', gap: 'Staff Thermodynamics before publishing a new cohort.' },
  { name: 'Healthcare Analytics Certificate', credential: 'Certificate', demand: '132 learners expressed intent', coverage: '4 of 5 outcomes covered', gap: 'Approve one data-governance course and a practicum partner.' },
  { name: 'Clinical Leadership Continuing Ed', credential: 'Continuing education', demand: '88 learners expressed intent', coverage: '3 of 4 outcomes covered', gap: 'Validate accreditation and simulation-lab capacity.' },
])

export const getDefaultCatalogMarketplaceView = (user = {}) => {
  const roles = user.roles || []
  return roles.some((role) => ['staff', 'academic-advisor', 'registrar', 'educator'].includes(role))
    ? 'operator'
    : 'student'
}

export const normalizeCatalogMarketplaceState = (state = {}, user = {}) => {
  const catalogView = CATALOG_MARKETPLACE_VIEWS.some((view) => view.id === state.catalogView)
    ? state.catalogView
    : getDefaultCatalogMarketplaceView(user)
  const interests = Array.isArray(state.interests)
    ? state.interests.filter((interest) => INTERESTS.includes(interest))
    : []
  return { catalogView, interests }
}

const courseReadiness = (course, user = {}) => {
  const program = user.academicProfile?.program || 'Nursing'
  const year = Number(user.academicProfile?.year || 2)
  const completed = new Set(user.academicProfile?.completedCourses || [])
  const prerequisites = course.prerequisites || []
  const acceptsProgram = course.programEligibility?.includes('All students') || course.programEligibility?.includes(program)
  const neededPrerequisite = prerequisites.find((code) => !completed.has(code))
  const levelBlocked = (course.level === 'Junior' && year < 3) || (course.level === 'Senior' && year < 4)
  const statusBlocked = course.status === 'Full' || course.status === 'No instructor assigned' || Number(course.seats) <= 0

  if (!acceptsProgram) return { state: 'outside-path', reason: `Not part of your ${program} pathway.` }
  if (neededPrerequisite) return { state: 'blocked', reason: `Complete ${neededPrerequisite} first.` }
  if (levelBlocked) return { state: 'planned', reason: `${course.level}-level timing; keep it on your roadmap.` }
  if (statusBlocked) return { state: 'unavailable', reason: course.status === 'No instructor assigned' ? 'No instructor is assigned yet.' : 'No open seats right now.' }
  return { state: 'ready', reason: `${course.seats} seats open · ${course.schedule}` }
}

const countByState = (courses, user) => courses.reduce((counts, course) => {
  const state = courseReadiness(course, user).state
  counts[state] = (counts[state] || 0) + 1
  return counts
}, {})

const renderStudentView = ({ user, courses, state, escapeHtml }) => {
  const readiness = courses.map((course) => ({ course, ...courseReadiness(course, user) }))
  const counts = countByState(courses, user)
  const visible = readiness.filter((item) => ['ready', 'planned'].includes(item.state)).slice(0, 4)
  const held = readiness.filter((item) => !['ready', 'planned'].includes(item.state)).slice(0, 4)
  const program = user.academicProfile?.program || 'your program'

  return `
    <div class="catalog-marketplace-kpis">
      <article><span>Ready now</span><strong>${counts.ready || 0}</strong><small>can be requested today</small></article>
      <article><span>Roadmap next</span><strong>${counts.planned || 0}</strong><small>valid, but not this term</small></article>
      <article><span>Needs resolution</span><strong>${(counts.blocked || 0) + (counts.unavailable || 0)}</strong><small>with a plain-language reason</small></article>
      <article><span>My interests</span><strong>${state.interests.length}</strong><small>signals—not enrollment promises</small></article>
    </div>
    <div class="catalog-marketplace-columns">
      <section class="catalog-marketplace-panel">
        <div class="catalog-marketplace-section-head"><div><p class="eyebrow">Your virtual catalog</p><h4>${escapeHtml(program)} options that can lead somewhere</h4></div><span class="catalog-marketplace-trust">Rules checked</span></div>
        <div class="catalog-marketplace-course-list">
          ${visible.map(({ course, state: courseState, reason }) => `<article class="catalog-marketplace-course state-${courseState}"><div><strong>${escapeHtml(course.code)} · ${escapeHtml(course.title)}</strong><p>${escapeHtml(reason)}</p><small>${escapeHtml(course.format)} · ${course.credits} credits · ${escapeHtml(course.instructor)}</small></div><button type="button" class="secondary-button" data-catalog-marketplace-action="inspect" data-catalog-course="${escapeHtml(course.code)}">Why this?</button></article>`).join('') || '<p>No courses meet the current rules. Ask an advisor to review your path.</p>'}
        </div>
      </section>
      <aside class="catalog-marketplace-panel catalog-marketplace-side-panel">
        <p class="eyebrow">Not in this view</p>
        <h4>Nothing is hidden without a reason</h4>
        <ul class="catalog-marketplace-blockers">${held.map(({ course, reason }) => `<li><strong>${escapeHtml(course.code)}</strong><span>${escapeHtml(reason)}</span></li>`).join('') || '<li><span>All evaluated courses are ready or planned.</span></li>'}</ul>
        <p class="catalog-marketplace-note">The full school catalog remains stable and auditable. This is a filtered decision view—not a different catalog.</p>
      </aside>
    </div>
    <section class="catalog-marketplace-interest">
      <div><p class="eyebrow">Plan ahead</p><h4>What would you study if the school could make room?</h4><p>Interest helps planners test supply. It does not create a section, bill you, or alter your requirements.</p></div>
      <div class="catalog-marketplace-interest-options">${INTERESTS.map((interest) => `<button type="button" class="${state.interests.includes(interest) ? 'is-selected' : ''}" data-catalog-interest="${escapeHtml(interest)}" aria-pressed="${state.interests.includes(interest)}">${escapeHtml(interest)}</button>`).join('')}</div>
    </section>
  `
}

const renderOperatorView = ({ state, escapeHtml }) => `
  <div class="catalog-marketplace-operator-head">
    <div><p class="eyebrow">Planning market</p><h4>Demand is an input to supply, not a race for the last seat.</h4><p>Separate curiosity, intent, and committed schedules so planning does not mistake a click for revenue.</p></div>
    <button type="button" class="primary-button" data-catalog-marketplace-action="scenario">Generate staffing scenario</button>
  </div>
  <div class="catalog-marketplace-signal"><strong>${state.interests.length} declared interest signal${state.interests.length === 1 ? '' : 's'} from this learner</strong><span>${state.interests.length ? 'Included in the planning evidence queue; no class or charge was created.' : 'Ask learners what they want to study to add a governed planning signal.'}</span></div>
  <div class="catalog-demand-table" role="table" aria-label="Demand and course supply planning">
    <div class="catalog-demand-row catalog-demand-heading" role="row"><span>Learning demand</span><span>Intent</span><span>Capacity</span><span>Constraint</span><span>Decision value</span></div>
    ${demandSignals.map((signal) => `<div class="catalog-demand-row" role="row"><span><strong>${escapeHtml(signal.subject)}</strong><small>${signal.learners} learners exploring</small></span><span>${signal.committed} schedule-ready</span><span>${signal.seats} planned seats</span><span>${escapeHtml(signal.faculty)}</span><span>${escapeHtml(signal.revenue)}</span></div>`).join('')}
  </div>
  <div class="catalog-marketplace-columns">
    <section class="catalog-marketplace-panel"><p class="eyebrow">AI planning brief</p><h4>Recommend scenarios, not automatic sections</h4><ol class="catalog-marketplace-steps"><li>Cluster declared interests with degree requirements and historical completion—not protected traits.</li><li>Model instructor, room, accreditation, modality, tuition, and financial-aid constraints.</li><li>Show expected fills, waitlist reduction, margin range, and students helped for each scenario.</li><li>Route every publish, price, and staffing decision to accountable humans.</li></ol></section>
    <aside class="catalog-marketplace-panel catalog-marketplace-side-panel"><p class="eyebrow">Fair access guardrails</p><ul class="catalog-marketplace-blockers"><li><strong>No hidden ranking</strong><span>Interest signals cannot displace registration policy.</span></li><li><strong>Explainable forecast</strong><span>Every projection names its sources and assumptions.</span></li><li><strong>Human approval</strong><span>Faculty, finance, and curriculum governance own the decision.</span></li></ul></aside>
  </div>
`

const renderDesignerView = ({ escapeHtml }) => `
  <div class="catalog-marketplace-operator-head"><div><p class="eyebrow">Curriculum studio</p><h4>Turn validated learner demand into governed pathways.</h4><p>A curriculum is a versioned promise of outcomes and requirements; a catalog course is one reusable building block.</p></div><button type="button" class="primary-button" data-catalog-marketplace-action="brief">Create committee brief</button></div>
  <div class="catalog-curriculum-grid">${curriculumConcepts.map((concept) => `<article class="catalog-marketplace-panel catalog-curriculum-card"><span class="catalog-marketplace-trust">${escapeHtml(concept.credential)}</span><h4>${escapeHtml(concept.name)}</h4><p><strong>${escapeHtml(concept.demand)}</strong></p><p>${escapeHtml(concept.coverage)}</p><p class="catalog-marketplace-gap">${escapeHtml(concept.gap)}</p><button type="button" class="secondary-button" data-catalog-marketplace-action="inspect">Inspect evidence</button></article>`).join('')}</div>
  <section class="catalog-marketplace-panel catalog-marketplace-definition"><div><p class="eyebrow">Clear boundaries</p><h4>Three artifacts, three release rhythms</h4></div><dl><div><dt>Catalog</dt><dd>Canonical courses and sections; published, effective-dated, occasionally revised.</dd></div><div><dt>Curriculum</dt><dd>Requirement sets that award a degree, minor, certificate, license, or continuing-ed outcome.</dd></div><div><dt>Demand plan</dt><dd>Forecasts and scenarios that inform supply; never rewrites the first two without governance.</dd></div></dl></section>
`

export const renderCatalogMarketplace = ({ user = {}, courses = [], state = {}, escapeHtml }) => {
  const normalized = normalizeCatalogMarketplaceState(state, user)
  const content = normalized.catalogView === 'operator'
    ? renderOperatorView({ state: normalized, escapeHtml })
    : normalized.catalogView === 'designer'
      ? renderDesignerView({ escapeHtml })
      : renderStudentView({ user, courses, state: normalized, escapeHtml })

  return `
    <section class="panel catalog-marketplace" data-catalog-marketplace>
      <div class="section-heading"><div><p class="eyebrow">Catalog marketplace</p><h3>One academic inventory, purpose-built views</h3><p>Match learner intent to viable pathways while giving academic leaders evidence to plan the supply of quality instruction.</p></div></div>
      <div class="catalog-marketplace-tabs" role="tablist" aria-label="Catalog marketplace perspectives">${CATALOG_MARKETPLACE_VIEWS.map((view) => `<button type="button" role="tab" data-catalog-marketplace-view="${view.id}" aria-selected="${normalized.catalogView === view.id}" class="${normalized.catalogView === view.id ? 'is-active' : ''}"><strong>${view.label}</strong><small>${view.description}</small></button>`).join('')}</div>
      <div class="catalog-marketplace-window" role="tabpanel">${content}</div>
    </section>
  `
}
