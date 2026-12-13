/**
 * Proposed-surface skeletons on the Work Floor (step 8.78.6). A skeleton shows a screen that does not exist yet the way the
 * demo shows work: the workflow it needs, which capabilities the registry already serves, a walk through it with fixture data,
 * and what it still needs. Coverage is computed from the registry, never typed in. Fixture data only.
 */
import { html } from '@highered/shared-ui'
import { GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'

export const SKELETON_TEXT = Object.freeze({
  badge: 'Proposed, not built',
  sectionTitle: 'Proposed surfaces',
  sectionIntro: 'These screens do not exist yet. Open one to see the workflow it needs and how much of it the platform already covers.',
  open: 'Open skeleton',
  close: 'Close skeleton',
  host: 'Would live in',
  workflow: 'Workflow needed',
  coverage: 'Coverage',
  coverageSummary: '{registered} of {total} capabilities registered, {partial} partial, {missing} missing',
  capability: 'Capability',
  unit: 'Work unit',
  status: 'Status',
  registered: 'Registered',
  partial: 'Partial',
  missing: 'Missing',
  noUnit: 'No unit yet',
  walk: 'Walk the workflow',
  tryStep: 'Try this step',
  fixtureResult: 'Fixture result',
  needsNext: 'What it needs next',
  actors: Object.freeze({ student: 'Student', ai: 'AI assistant', staff: 'Staff', system: 'System' }),
  proposedCount: '{n} proposed',
})

/**
 * A capability is Registered when its unit is in the registry, Partial when the unit exists but the skeleton says it covers only
 * part of the need, and Missing when no unit serves it. `unitId: null` always means Missing.
 */
const unitIndex = () => new Map(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => [unit.id, unit]))

export const SKELETONS = Object.freeze([
  Object.freeze({
    id: 'course-search', district: 'registration', title: 'Find the right class',
    host: 'Student, Registration',
    summary: 'Ask for a class in your own words; see open sections that fit your major and your week, then save one to a plan.',
    workflow: [
      { actor: 'student', text: 'Asks: “Find an open calculus class that fits my Tuesday.”', unitId: 'highered.registration.course-search', ask: 'Find an open calculus class',
        result: ['MATH 0220 Calculus 1, MWF 9:00, 4 seats left', 'MATH 0220 Calculus 1, TTh 1:00, 11 seats left', 'MATH 0230 Calculus 2, MWF 11:00, full (waitlist open)'] },
      { actor: 'ai', text: 'Looks the courses up in the catalog and keeps only sections that fit the schedule.', unitId: 'highered.catalog.course-search', ask: 'Find calculus courses',
        result: ['Catalog lists 3 calculus courses this term', 'Section TTh 1:00 has no conflict with your lab'] },
      { actor: 'ai', text: 'Explains whether each class counts toward the degree.', unitId: 'highered.academics.course-fit', ask: 'Does this class count toward my major?',
        result: ['MATH 0220 counts toward the Biology B.S. quantitative requirement'] },
      { actor: 'student', text: 'Compares two sections and saves one to a schedule plan.', unitId: 'highered.registration.schedule-plan', ask: 'Build schedule options A, B, and C',
        result: ['Plan A: TTh 1:00 section; Plan B: MWF 9:00 section'] },
    ],
    needs: [
      { capability: 'Search open class sections', unitId: 'highered.registration.course-search' },
      { capability: 'Browse and inspect catalog courses', unitId: 'highered.catalog.course-search' },
      { capability: 'Say whether a course counts toward the degree', unitId: 'highered.academics.course-fit' },
      { capability: 'Save sections to a schedule plan', unitId: 'highered.registration.schedule-plan' },
      { capability: 'Filter sections by time conflict and seats left', unitId: null, note: 'No read returns conflict-free sections; the search returns every match.' },
    ],
    next: ['A read that filters sections by the student schedule and seats left', 'A results list with compare and save, led by the ask box', 'Student Registration route to host it (8.77.3 audit)'],
  }),
  Object.freeze({
    id: 'seat-requests', district: 'registration', title: 'Ask for a seat in a full class',
    host: 'Student, Requests',
    summary: 'When a section is full or a prerequisite is missing, ask for a review; a person decides and the student sees the answer.',
    workflow: [
      { actor: 'student', text: 'Tries to add a full section and is told why.', unitId: 'highered.registration.registration-change', ask: 'Add this section',
        result: ['MATH 0230 is full. You can join the waitlist or request a review.'] },
      { actor: 'student', text: 'Requests a prerequisite override with a reason.', unitId: 'highered.registration.override-request', ask: 'Request a prerequisite override',
        result: ['Request prepared for registrar review with your transcript attached'] },
      { actor: 'staff', text: 'The registrar approves or declines with a reason; the decision is audited.', unitId: null,
        result: ['Approved: seat held for 48 hours'] },
      { actor: 'system', text: 'Clears any hold that blocks the add.', unitId: 'highered.registration.hold-clearance', ask: 'Clear this registration hold',
        result: ['Advising hold cleared after the advisor confirmed your plan'] },
    ],
    needs: [
      { capability: 'Add, drop or swap a class', unitId: 'highered.registration.registration-change' },
      { capability: 'Request a prerequisite or seat override', unitId: 'highered.registration.override-request' },
      { capability: 'Clear a registration hold', unitId: 'highered.registration.hold-clearance' },
      { capability: 'Seat-specific reason codes and a seat hold window', unitId: 'highered.registration.override-request', partial: true, note: 'The override request exists; seat reasons and a timed hold are not defined.' },
      { capability: 'Read the status of my request', unitId: null, note: 'Students see proposals in Requests, but there is no registration-specific status read.' },
    ],
    next: ['Seat reason codes and a hold window in the override request contract', 'A request status read for the student', 'Student Requests route section for registration requests'],
  }),
  Object.freeze({
    id: 'waitlist', district: 'registration', title: 'Join a waitlist and be enrolled when a seat opens',
    host: 'Student, Registration',
    summary: 'Join a waitlist for a full section, see your position, and let the system propose enrollment when a seat opens.',
    workflow: [
      { actor: 'student', text: 'Joins the waitlist for a full section.', unitId: 'highered.registration.waitlist', ask: 'Join the waitlist',
        result: ['You are on the waitlist for MATH 0230 (section 2)'] },
      { actor: 'ai', text: 'Shows your position and the chance a seat opens before the term starts.', unitId: null,
        result: ['Position 3 of 12; about 2 seats usually open'] },
      { actor: 'system', text: 'A seat opens and enrollment is proposed to the student for approval.', unitId: 'highered.registration.registration-change', ask: 'Add this section',
        result: ['A seat opened in MATH 0230. Approve to enroll within 24 hours.'] },
      { actor: 'student', text: 'Leaves the waitlist when no longer needed.', unitId: 'highered.registration.waitlist', ask: 'Leave the waitlist',
        result: ['You left the waitlist; your place goes to the next student'] },
    ],
    needs: [
      { capability: 'Join or leave a waitlist', unitId: 'highered.registration.waitlist' },
      { capability: 'Enroll from the waitlist when a seat opens', unitId: 'highered.registration.registration-change' },
      { capability: 'Waitlist position and likelihood', unitId: null, note: 'No read returns position or history.' },
      { capability: 'Tell the student a seat opened', unitId: null, note: 'No notification unit for registration events; the channel contract exists.' },
    ],
    next: ['A waitlist position read', 'A seat-opened event and notification', 'Student Registration route section for waitlists'],
  }),
])

export const skeletonsFor = (districtId) => SKELETONS.filter((skeleton) => skeleton.district === districtId)

/** Each capability with its status from the registry. */
export const coverageOf = (skeleton) => {
  const units = unitIndex()
  const rows = skeleton.needs.map((need) => {
    const unit = need.unitId ? units.get(need.unitId) : null
    const status = !unit ? 'missing' : need.partial ? 'partial' : 'registered'
    return { ...need, unit, status }
  })
  const count = (status) => rows.filter((row) => row.status === status).length
  return { rows, registered: count('registered'), partial: count('partial'), missing: count('missing'), total: rows.length }
}

const fill = (template, values) => String(template).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''))
export const summaryLine = (coverage) => fill(SKELETON_TEXT.coverageSummary, coverage)

/** The skeleton card in a workspace's list. */
export const renderSkeletonCard = (skeleton, open) => html`<li class="floor-unit floor-unit--proposed">
  <div class="floor-unit-top"><span class="floor-effect">${SKELETON_TEXT.badge}</span></div>
  <h4>${skeleton.title}</h4><p class="muted">${skeleton.summary}</p>
  <p class="floor-examples-label">${SKELETON_TEXT.host}: ${skeleton.host}</p>
  <div class="floor-unit-actions"><button type="button" class="secondary-button" data-floor-action="${open ? 'skeleton-close' : 'skeleton-open'}" data-skeleton="${skeleton.id}">${open ? SKELETON_TEXT.close : SKELETON_TEXT.open}</button></div>
</li>`

/** The open skeleton: workflow walk, coverage table, what it needs. `renderRunFor(unitId)` draws a live run under a step. */
export const renderSkeleton = (skeleton, { renderRunFor = () => '', stepOpen = {} } = {}) => {
  const coverage = coverageOf(skeleton)
  return html`<section class="floor-skeleton" aria-labelledby="skel-${skeleton.id}">
    <p class="floor-eyebrow">${SKELETON_TEXT.badge}</p>
    <h3 id="skel-${skeleton.id}" tabindex="-1">${skeleton.title}</h3>
    <p>${skeleton.summary}</p>
    <h4>${SKELETON_TEXT.workflow}</h4>
    <ol class="floor-flow">${skeleton.workflow.map((step, index) => html`<li class="floor-flow-step floor-flow-step--${step.actor}">
      <span class="floor-actor">${SKELETON_TEXT.actors[step.actor]}</span>
      <p>${step.text}</p>
      <div class="floor-unit-actions">
        ${step.unitId ? html`<button type="button" class="secondary-button" data-floor-action="skeleton-step" data-skeleton="${skeleton.id}" data-step="${index}" data-unit="${step.unitId}" data-ask="${step.ask || ''}">${SKELETON_TEXT.tryStep}</button>` : ''}
        <button type="button" class="secondary-button" data-floor-action="skeleton-peek" data-skeleton="${skeleton.id}" data-step="${index}" aria-expanded="${stepOpen[index] ? 'true' : 'false'}">${SKELETON_TEXT.fixtureResult}</button>
      </div>
      ${stepOpen[index] ? html`<ul class="floor-fixture">${step.result.map((line) => html`<li>${line}</li>`)}</ul>` : ''}
      ${step.unitId ? renderRunFor(step.unitId, index) : ''}
    </li>`)}</ol>
    <h4>${SKELETON_TEXT.coverage}</h4>
    <p class="floor-coverage-summary" role="status">${summaryLine(coverage)}</p>
    <table class="floor-coverage"><thead><tr><th scope="col">${SKELETON_TEXT.capability}</th><th scope="col">${SKELETON_TEXT.unit}</th><th scope="col">${SKELETON_TEXT.status}</th></tr></thead>
      <tbody>${coverage.rows.map((row) => html`<tr class="is-${row.status}"><th scope="row">${row.capability}${row.note ? html`<small>${row.note}</small>` : ''}</th>
        <td>${row.unit ? row.unit.label : SKELETON_TEXT.noUnit}</td><td><span class="floor-status floor-status--${row.status}">${SKELETON_TEXT[row.status]}</span></td></tr>`)}</tbody></table>
    <h4>${SKELETON_TEXT.needsNext}</h4>
    <ul>${skeleton.next.map((line) => html`<li>${line}</li>`)}</ul>
  </section>`
}
