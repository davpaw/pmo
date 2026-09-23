/**
 * A consistent set of screen concepts for every root workspace.
 *
 * The existing workspace pages remain the source of detailed behavior. This
 * small, data-driven layer gives every module a tangible overview, queue, and
 * record-detail screen to review before those flows are implemented in depth.
 */

const STORAGE_KEY = 'highered-module-screen-mockups-v1'
const SCREEN_IDS = ['overview', 'queue', 'detail']

const SCREEN_META = {
  overview: {
    label: 'Overview',
    description: 'A decision-first workspace landing screen.',
  },
  queue: {
    label: 'Work queue',
    description: 'A prioritized list for the team that owns the next step.',
  },
  detail: {
    label: 'Record detail',
    description: 'A protected, audit-aware view of one active record.',
  },
}

// Every workspace starts with the smallest decision that moves its audience
// forward. These are interface blueprints, not fake operational data: the
// detailed workspace below remains the source of interactions and records.
export const WORKSPACE_MOCKUP_BLUEPRINTS = Object.freeze({
  admissions: { lens: 'Applicant and admissions reader', question: 'What is the next fair step for this application?', outcome: 'A complete, explainable application decision', metrics: ['Applications ready', 'Reader conflicts', 'Missing evidence'], decisions: ['Review application completeness', 'Resolve duplicate prospect', 'Route scholarship intake'], exception: 'Duplicate identity or missing required document', api: 'highered.admissions.application.answer' },
  enrollment: { lens: 'Admitted student and enrollment operations', question: 'What would make this offer easier to accept with confidence?', outcome: 'A verified matriculation path', metrics: ['Offers awaiting response', 'Aid conversations', 'Readiness blockers'], decisions: ['Review offer and aid context', 'Confirm intent and deposit', 'Escalate readiness blocker'], exception: 'Aid, accessibility, or deposit exception', api: 'highered.enrollment.offer.answer' },
  registration: { lens: 'Student, advisor, and registrar', question: 'Which complete schedule best fits the student’s stated constraints?', outcome: 'A confirmed schedule with a safe fallback', metrics: ['Viable schedules', 'Seat requests', 'Time-sensitive offers'], decisions: ['Compare schedule options', 'Request a governed seat', 'Review waitlist offer'], exception: 'Prerequisite, conflict, hold, or capacity decision', api: 'highered.registration.schedule.answer' },
  academics: { lens: 'Learner and academic advisor', question: 'What is the clearest next academic step with available support?', outcome: 'A transparent progress plan', metrics: ['Requirements in view', 'Support options', 'Advisor follow-ups'], decisions: ['Explore a program path', 'Check requirement progress', 'Prepare advisor conversation'], exception: 'Unmet prerequisite or program-policy review', api: 'highered.academics.progress.answer' },
  records: { lens: 'Student and registrar', question: 'Can this protected record be viewed or changed for this purpose?', outcome: 'A verified record action with an audit trail', metrics: ['Requests awaiting review', 'Release checks', 'Grade reviews'], decisions: ['Open an authorized transcript', 'Review attendance record', 'Route grade question'], exception: 'Identity, consent, or record-lock mismatch', api: 'highered.records.authorized-answer' },
  finances: { lens: 'Student accounts and learner', question: 'What is the safest next action on this balance or aid case?', outcome: 'A clear balance plan without hidden consequences', metrics: ['Balances due', 'Aid exceptions', 'Payment arrangements'], decisions: ['Review payment sources', 'Explain aid eligibility', 'Route account exception'], exception: 'Conflicting aid, payment, or hold state', api: 'highered.finance.account.answer' },
  support: { lens: 'Student and care/support team', question: 'Which support channel can help now without oversharing context?', outcome: 'A warm, accountable handoff', metrics: ['New intakes', 'Follow-ups due', 'Escalations'], decisions: ['Start a support intake', 'Schedule coaching follow-up', 'Escalate urgent need'], exception: 'Urgency, consent, or referral boundary', api: 'highered.support.next-step.answer' },
  dorms: { lens: 'Resident, housing staff, and resident advisor', question: 'Which housing option can be offered fairly with current availability?', outcome: 'A reviewable room or support decision', metrics: ['Rooms available', 'Match notices', 'Move-in exceptions'], decisions: ['Compare room options', 'Review roommate match', 'Resolve move-in exception'], exception: 'Accommodation, capacity, or reassignment review', api: 'highered.dorms.housing.answer' },
  'food-plans': { lens: 'Student and dining operations', question: 'What dining choice works with balance, access, and accommodation needs?', outcome: 'A usable dining plan with clear service status', metrics: ['Plan changes', 'Low balances', 'Accommodation reviews'], decisions: ['Compare dining plans', 'Check balance and locations', 'Review accommodation'], exception: 'Allergen, access, or billing mismatch', api: 'highered.dining.plan.answer' },
  'student-id': { lens: 'Student and identity operations', question: 'Which entitlement is missing, and who owns the repair?', outcome: 'A traceable credential and access resolution', metrics: ['Credentials pending', 'Access failures', 'Replacement requests'], decisions: ['Check credential status', 'Review access entitlement', 'Request replacement'], exception: 'Identity proofing or downstream access conflict', api: 'highered.identity.credential.answer' },
  parking: { lens: 'Commuter and parking operations', question: 'Which permit or access option respects availability and eligibility?', outcome: 'A compliant parking decision with clear alternatives', metrics: ['Permits available', 'Lot capacity alerts', 'Citation reviews'], decisions: ['Compare permit options', 'Check lot access', 'Review citation appeal'], exception: 'Event restriction, payment, or access conflict', api: 'highered.parking.permit.answer' },
  'student-health': { lens: 'Student and authorized care team', question: 'What care action is appropriate without exposing protected details?', outcome: 'A privacy-preserving care handoff', metrics: ['Intakes awaiting triage', 'Appointments today', 'Follow-ups due'], decisions: ['Start protected intake', 'Review appointment options', 'Plan follow-up'], exception: 'Urgency, consent, or protected-record boundary', api: 'highered.health.authorized-answer' },
  recruiting: { lens: 'Recruiting lead and admissions team', question: 'Which cohort deserves the next ethical, consent-aware outreach?', outcome: 'A measurable campaign with preserved provenance', metrics: ['Active cohorts', 'Freshness alerts', 'Opt-out changes'], decisions: ['Build a sourced cohort', 'Inspect geographic distribution', 'Prepare campaign handoff'], exception: 'Duplicate, stale, or opt-out record', api: 'highered.recruiting.cohort.answer' },
  people: { lens: 'Administrator and governance owner', question: 'Does this person have the right role for this relationship and purpose?', outcome: 'A least-privilege, reviewable assignment', metrics: ['Role changes', 'Access reviews', 'Unresolved conflicts'], decisions: ['Review organization relationship', 'Adjust role assignment', 'Resolve access conflict'], exception: 'Segregation-of-duties or expired role', api: 'highered.people.access.answer' },
  programs: { lens: 'Program owner and academic leader', question: 'Which curriculum change improves the path without creating downstream harm?', outcome: 'A governed program and curriculum decision', metrics: ['Programs in review', 'Curriculum changes', 'Accreditation tasks'], decisions: ['Compare curriculum impact', 'Review program health', 'Route accreditation evidence'], exception: 'Requirement conflict or unapproved curriculum change', api: 'highered.programs.curriculum.answer' },
  operations: { lens: 'Operations coordinator', question: 'Which constraint needs an owner before it affects a learner or class?', outcome: 'A visible operational handoff', metrics: ['Open exceptions', 'Service dependencies', 'Due today'], decisions: ['Review scheduling conflict', 'Coordinate facility dependency', 'Assign operational owner'], exception: 'No owner, blocked dependency, or missed service level', api: 'highered.operations.exception.answer' },
  safety: { lens: 'Authorized safety responder', question: 'What action protects people while limiting sensitive disclosure?', outcome: 'A timed, accountable incident response', metrics: ['Active incidents', 'Dispatch actions', 'Follow-ups due'], decisions: ['Assess incident report', 'Coordinate dispatch', 'Review access action'], exception: 'Immediate risk, jurisdiction, or chain-of-custody issue', api: 'highered.safety.incident.answer' },
  compliance: { lens: 'Policy owner and reviewer', question: 'What evidence is still needed to meet this obligation?', outcome: 'A defensible, auditable compliance decision', metrics: ['Open obligations', 'Attestations due', 'Risks escalated'], decisions: ['Review policy obligation', 'Collect attestation', 'Escalate risk finding'], exception: 'Expired evidence, policy conflict, or overdue owner action', api: 'highered.compliance.obligation.answer' },
  reports: { lens: 'Leader and analyst', question: 'What decision can this evidence support, and what cannot it prove?', outcome: 'A cited, drillable institutional insight', metrics: ['Signals monitored', 'Data freshness alerts', 'Questions queued'], decisions: ['Review outcome trend', 'Drill into cohort context', 'Export a governed brief'], exception: 'Stale, incomplete, or misleading comparison', api: 'highered.analytics.question.answer' },
})

const blueprintFor = (item = {}) => WORKSPACE_MOCKUP_BLUEPRINTS[item.id] || {
  lens: 'Authorized workspace user', question: `What is the next accountable step in ${item.label || 'this'} work?`, outcome: 'A clear, reviewable handoff', metrics: ['Open work', 'Exceptions', 'Next actions'], decisions: item.children?.slice(0, 3) || [], exception: 'An exception requiring human review', api: 'highered.workspace.authorized-answer',
}

const readState = () => {
  try {
    const stored = JSON.parse(globalThis.sessionStorage?.getItem(STORAGE_KEY) || '{}')
    return stored && typeof stored === 'object' ? stored : {}
  } catch {
    return {}
  }
}

const writeState = (next) => {
  try {
    globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Screen selection is a presenter convenience, never a product dependency.
  }
}

const getScreen = (moduleId) => {
  const selected = readState()[moduleId]
  return SCREEN_IDS.includes(selected) ? selected : 'overview'
}

const setScreen = (moduleId, screen) => {
  if (!moduleId || !SCREEN_IDS.includes(screen)) return
  writeState({ ...readState(), [moduleId]: screen })
}

const statusFor = (index) => ['Needs review', 'Ready', 'Waiting'][index % 3]
const priorityFor = (index) => ['High', 'Normal', 'Watch'][index % 3]

export const getModuleScreenDefinitions = (item = {}) => SCREEN_IDS.map((id) => ({
  id,
  ...SCREEN_META[id],
  moduleId: item.id || '',
}))

const renderOverview = ({ item, user, escapeHtml }) => {
  const blueprint = blueprintFor(item)
  const tasks = blueprint.decisions.length ? blueprint.decisions : item.children.slice(0, 3)
  const activeRole = user.roles?.[0] || 'authorized user'
  return `
    <div class="module-mockup-command"><div><p class="eyebrow">${escapeHtml(blueprint.lens)}</p><h4>${escapeHtml(blueprint.question)}</h4><p>${escapeHtml(blueprint.outcome)}. Start with the next decision; drill into records only when evidence or an exception requires it.</p></div><code>GW MCP · ${escapeHtml(blueprint.api)}</code></div>
    <div class="module-mockup-kpis">
      ${blueprint.metrics.map((metric, index) => `<article><span>${escapeHtml(metric)}</span><strong>${index === 0 ? tasks.length + 2 : index === 1 ? Math.max(1, tasks.length - 1) : 'Live'}</strong><small>${index === 2 ? `${escapeHtml(activeRole)} scope` : 'decision signal'}</small></article>`).join('')}
    </div>
    <div class="module-mockup-columns">
      <section>
        <div class="module-mockup-section-head"><h4>Today’s decisions</h4><button type="button" class="inline-link">View all</button></div>
        <ul class="module-mockup-decision-list">
          ${tasks.map((task, index) => `
            <li><span class="module-mockup-status status-${index % 3}"></span><div><strong>${escapeHtml(task)}</strong><small>${index === 0 ? escapeHtml(blueprint.question) : escapeHtml(item.experience.interactionModel)}</small></div><button type="button" class="inline-link">Open</button></li>
          `).join('')}
        </ul>
      </section>
      <aside class="module-mockup-aside">
        <p class="eyebrow">Automation boundary</p>
        <strong>AI may summarize, check, and prepare—not decide or commit.</strong>
        <p><strong>Human review:</strong> ${escapeHtml(blueprint.exception)}</p>
        <p>${escapeHtml(item.experience.intent)}</p>
      </aside>
    </div>
  `
}

const renderQueue = ({ item, escapeHtml }) => {
  const blueprint = blueprintFor(item)
  const rows = blueprint.decisions.length ? blueprint.decisions : item.children.length ? item.children : ['New request', 'Pending review', 'Completed handoff']
  return `
    <div class="module-mockup-queue-head">
      <div><strong>${rows.length} decision-ready items</strong><span>Sorted by impact, deadline, and accountable owner—not click order.</span></div>
      <button type="button" class="secondary-button">Query queue</button>
    </div>
    <div class="module-mockup-table" role="table" aria-label="${escapeHtml(item.label)} sample work queue">
      <div class="module-mockup-table-row module-mockup-table-head" role="row"><span>Work item</span><span>Priority</span><span>Owner</span><span>Status</span></div>
      ${rows.map((task, index) => `
        <button type="button" class="module-mockup-table-row" role="row">
          <span><strong>${escapeHtml(task)}</strong><small>${escapeHtml(blueprint.exception)}</small></span>
          <span class="module-mockup-priority priority-${index % 3}">${priorityFor(index)}</span>
          <span>Assigned team</span>
          <span class="module-mockup-status-label status-${index % 3}">${statusFor(index)}</span>
        </button>
      `).join('')}
    </div>
  `
}

const renderDetail = ({ item, user, escapeHtml }) => {
  const blueprint = blueprintFor(item)
  const recordName = blueprint.decisions[0] || item.children[0] || `${item.label} request`
  return `
    <div class="module-mockup-detail-head">
      <div><p class="eyebrow">Active record</p><h4>${escapeHtml(recordName)}</h4><span class="module-mockup-status-label status-1">Ready for review</span></div>
      <div class="module-mockup-detail-actions"><button type="button" class="secondary-button">Assign</button><button type="button" class="primary-button">Complete step</button></div>
    </div>
    <div class="module-mockup-columns">
      <dl class="module-mockup-properties">
        <div><dt>Module</dt><dd>${escapeHtml(item.label)}</dd></div>
        <div><dt>Audience</dt><dd>${escapeHtml(blueprint.lens)}</dd></div>
        <div><dt>Interaction</dt><dd>${escapeHtml(item.experience.surface)}</dd></div>
        <div><dt>Data scope</dt><dd>${escapeHtml((item.objects || []).join(' and ') || 'Institutional record')}</dd></div>
      </dl>
      <section class="module-mockup-timeline">
        <h4>Activity trail</h4>
        <ol>
          <li><strong>Question scoped</strong><span>${escapeHtml(blueprint.question)}</span></li>
          <li><strong>Rules and evidence reviewed</strong><span>Role, policy, and data freshness checks are visible.</span></li>
          <li><strong>Human decision point</strong><span>${escapeHtml(blueprint.exception)}</span></li>
        </ol>
      </section>
    </div>
  `
}

export const renderModuleScreenMockups = ({ section, item, user, escapeHtml }) => {
  const selected = getScreen(item.id)
  const screenDefinitions = getModuleScreenDefinitions(item)
  const blueprint = blueprintFor(item)
  const renderArgs = { section, item, user, escapeHtml }
  const screen = selected === 'queue'
    ? renderQueue(renderArgs)
    : selected === 'detail'
      ? renderDetail(renderArgs)
      : renderOverview(renderArgs)

  return `
    <section class="panel module-screen-mockups" data-module-mockup="${escapeHtml(item.id)}">
      <div class="section-heading">
        <div>
          <p class="eyebrow">AI-first workspace mock-up</p>
          <h3>${escapeHtml(item.label)} workspace mockups</h3>
          <p>${escapeHtml(blueprint.lens)} · ${escapeHtml(blueprint.outcome)}. The same surface can be reached through visual UI, text, speech, or authorized service calls.</p>
        </div>
      </div>
      <div class="module-mockup-tabs" role="tablist" aria-label="${escapeHtml(item.label)} screen concepts">
        ${screenDefinitions.map((definition) => `
          <button type="button" role="tab" data-module-mockup-screen="${definition.id}" aria-selected="${definition.id === selected ? 'true' : 'false'}" class="${definition.id === selected ? 'is-active' : ''}">
            <strong>${escapeHtml(definition.label)}</strong><small>${escapeHtml(definition.description)}</small>
          </button>
        `).join('')}
      </div>
      <div class="module-mockup-window" role="tabpanel">${screen}</div>
    </section>
  `
}

export const bindModuleScreenMockups = (renderApp) => {
  document.querySelectorAll('[data-module-mockup]').forEach((mockup) => {
    const moduleId = mockup.dataset.moduleMockup
    mockup.querySelectorAll('[data-module-mockup-screen]').forEach((button) => {
      button.addEventListener('click', () => {
        setScreen(moduleId, button.dataset.moduleMockupScreen)
        renderApp()
      })
    })
  })
}
