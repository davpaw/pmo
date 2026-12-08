import '@highered/shared-personalization/tokens.css'
import { getPersona } from '@highered/demo-state/personas'
import './style.css'
import {
  assignFixedScheduleToStudent,
  createFixedScheduleTemplate,
  getAssignableFixedSchedules,
  publishFixedScheduleTemplate,
} from './fixed-schedules.js'
import { buildFixedScheduleWorkflowDraft } from './scheduler-workflows.js'
import {
  createCatalogRelease,
  publishCatalogRelease,
  upsertClassMetadataDefinition,
  upsertCatalogCourse,
  upsertCatalogSection,
} from './catalog-releases.js'
import { CATALOG_ADMIN_ROLE } from './roles.js'
import { createAcademicPlan } from './program-requirements.js'
import { copyProgramTemplate, createProgramTemplate, publishProgramTemplate } from './program-templates.js'
import { advanceScheduleConstructionNlp, createScheduleConstructionInterview, selectGuidedScheduleOption } from './schedule-construction-interview.js'
import { buildSectionCalendar, querySectionOccurrencesInArea } from './section-calendar.js'
import { beginMapAreaSelection, completeMapAreaSelection, mapFeatureCenter, updateMapAreaSelection } from '@highered/map-views'
import { advanceScheduleDecisionSimulation, createScheduleDecisionSimulation } from '@highered/schedule-optimizer'
import { buildDegreeAuditFlowDesign, createDegreeAuditFlowDesignerHost } from './degree-audit-flow.js'
import { createAuditRuleTemplate } from './tiered-audit.js'
import {
  createBrowserDegreeAuditArchiveStore,
  createDegreeAuditRuleset,
  exportDegreeAuditRulesetArchive,
  lockDegreeAuditRuleset,
} from './degree-audit-rulesets.js'
import { applyDegreeAuditRuleProposal, interpretDegreeAuditRuleLanguage } from './rule-authoring-nlp.js'
import { html, raw, toHtml } from '@highered/shared-ui'
import { createBrowserInstallationRegistry } from '@highered/setup-orchestrator'
import { createPittCatalogPrototype } from './pitt-catalog-prototype.js'

const app = document.querySelector('#app')
const currentDate = '2026-09-01'
const catalogInstallation = createBrowserInstallationRegistry().getActiveModule('catalog')
const firstTerm = catalogInstallation?.configuration.firstTerm || 'Fall 2026'

const auditPreviewCatalog = [{ id: 'BIO-101', creditType: 'science' }, { id: 'ART-101', fulfills: ['liberal_arts'] }]
const auditPreviewAttempts = [
  { courseId: 'BIO-101', credits: 3, grade: 'B', status: 'completed' },
  { courseId: 'ART-101', credits: 3, grade: 'A', status: 'completed' },
]
const auditFlowPlan = createAcademicPlan({
  id: 'studio-core', title: 'Studio Core', type: 'certificate', programId: 'CORE', catalogReleaseId: 'studio-release',
  counters: [
    { id: 'science', label: 'Science', scope: { creditTypes: ['science'] } },
    { id: 'liberal_arts', label: 'Liberal Arts', scope: { fulfills: ['liberal_arts'] } },
  ],
  requirements: [
    { id: 'cumulative-credits', label: '30 cumulative program credits', type: 'credit_minimum', minimumCredits: 30 },
    { id: 'science-credit', label: 'Science credit', type: 'rule', rule: { type: 'counter_minimum', counterId: 'science', metric: 'credits', minimum: 3 } },
  ],
})
const auditRuleTemplates = [createAuditRuleTemplate({
  id: 'studio-gpa', title: 'Overall GPA', tier: 'institution', scope: { kind: 'institution' },
  rules: [{ type: 'metric_minimum', metricId: 'gpa', value: 2 }],
})]
const auditCatalogSnapshot = {
  id: 'studio-release', title: 'Studio Catalog', status: 'published', effectiveFrom: '2026-08-01',
  publishedAt: '2026-07-01T00:00:00Z', courses: auditPreviewCatalog,
}
const auditFlow = buildDegreeAuditFlowDesign({ academicPlan: auditFlowPlan, ruleTemplates: auditRuleTemplates }).flow
const weekendProgramTemplate = publishProgramTemplate(createProgramTemplate({
  id: 'weekend-ce-certificate', title: 'Weekend Continuing Education Certificate', description: 'A reusable evening and weekend certificate pattern for working professionals.',
  academicPlan: createAcademicPlan({
    id: 'weekend-ce-source', title: 'Weekend Certificate', type: 'certificate', programId: 'WCE', catalogReleaseId: 'studio-release',
    requirements: [{ id: 'cumulative-credits', label: '18 cumulative program credits', type: 'credit_minimum', minimumCredits: 18 }],
  }),
}), { publishedBy: CATALOG_ADMIN_ROLE }).template
const scheduleInterviewPlan = createAcademicPlan({
  id: 'weekend-ce-schedule', title: 'Weekend Continuing Education Certificate', type: 'certificate', programId: 'WCE', catalogReleaseId: 'studio-release',
  requirements: [
    { id: 'healthcare-foundations', label: 'Healthcare foundations', type: 'course', courseIds: ['HCA-101'] },
    { id: 'healthcare-practice', label: 'Healthcare practice', type: 'course', courseIds: ['HCA-115'] },
  ],
})
const scheduleInterviewCatalog = {
  id: 'studio-release', status: 'published', courses: [
    { id: 'HCA-101', code: 'HCA-101', title: 'Healthcare Administration', credits: 3, sections: [
      { id: 'HCA-101-EVE', deliveryMode: 'in_person', meetings: [{ days: ['Tue'], start: '6:00 PM', end: '8:30 PM' }], openSeats: 16 },
      { id: 'HCA-101-WED', deliveryMode: 'hybrid', meetings: [{ days: ['Wed'], start: '6:00 PM', end: '8:30 PM' }], openSeats: 12 },
      { id: 'HCA-101-SAT', deliveryMode: 'in_person', meetings: [{ days: ['Sat'], start: '9:00 AM', end: '12:00 PM' }], openSeats: 10 },
    ] },
    { id: 'HCA-115', code: 'HCA-115', title: 'Healthcare Finance and Operations', credits: 3, sections: [
      { id: 'HCA-115-MON', deliveryMode: 'hybrid', meetings: [{ days: ['Mon'], start: '6:00 PM', end: '8:30 PM' }], openSeats: 14 },
      { id: 'HCA-115-THU', deliveryMode: 'in_person', meetings: [{ days: ['Thu'], start: '6:00 PM', end: '8:30 PM' }], openSeats: 10 },
      { id: 'HCA-115-SAT', deliveryMode: 'in_person', meetings: [{ days: ['Sat'], start: '1:00 PM', end: '4:00 PM' }], openSeats: 8 },
    ] },
  ],
}
const scheduleInterviewStudent = { id: 'morgan-cole', academicProfile: { programId: 'WCE' } }
const scheduleDecisionScenario = {
  id: 'weekend-ce-fall-2026', sections: [
    { id: 'hca-101-evening', capacity: 18, minClassSize: 8, demandRange: { low: 11, expected: 16, high: 22 } },
    { id: 'hca-115-evening', capacity: 16, minClassSize: 8, demandRange: { low: 10, expected: 14, high: 18 } },
  ], unassigned: [],
}
const auditArchiveStore = createBrowserDegreeAuditArchiveStore()
const downloadAuditArchive = (archive) => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${archive.ruleset.id}-v${archive.ruleset.version}.json`
  link.click()
  URL.revokeObjectURL(url)
}

// People come from the demo-state persona seed; the catalog adds only its own fields (program, cohorts).
const seedStudent = (personaId, id, fields) => ({ id, name: getPersona(personaId).name, ...fields })
const students = [
  seedStudent('student-full', 'priya-shah', { academicProfile: { program: 'BSN', cohortIds: ['cohort-12'] } }),
  { id: 'morgan-cole', name: 'Morgan Cole', studentType: 'continuing_education' },
  seedStudent('guest', 'jordan-kim', { academicProfile: { program: 'Psychology', cohortIds: ['cohort-12'] } }),
]

const sectionOccurrences = [
  {
    id: 'nur-301-sep-1', sectionId: 'NUR-301-12', title: 'Foundations of Nursing Practice', startAt: '2026-09-01T13:00:00Z', endAt: '2026-09-01T14:15:00Z', timeZone: 'America/New_York', deliveryMode: 'in_person',
    location: { campusId: 'oakland', buildingId: 'victoria-hall', roomId: '214', floorId: '2', zoneId: 'vh-214', spatialBounds: { minX: 12, minY: 18, maxX: 25, maxY: 32 } }, capacity: 18, enrolledCount: 16,
  },
  {
    id: 'bio-220-sep-1', sectionId: 'BIO-220-04', title: 'Human Physiology Lab', startAt: '2026-09-01T17:00:00Z', endAt: '2026-09-01T19:50:00Z', timeZone: 'America/New_York', deliveryMode: 'hybrid',
    location: { campusId: 'oakland', buildingId: 'langley-lab', roomId: '110', floorId: '1', zoneId: 'll-110', spatialBounds: { minX: 55, minY: 42, maxX: 70, maxY: 58 } }, capacity: 24, enrolledCount: 21,
  },
  {
    id: 'hca-101-sep-1', sectionId: 'HCA-101-EVE', title: 'Healthcare Administration', startAt: '2026-09-01T22:00:00Z', endAt: '2026-09-02T00:30:00Z', timeZone: 'America/New_York', deliveryMode: 'in_person',
    location: { campusId: 'oakland', buildingId: 'cathedral', roomId: 'G24', floorId: 'G', zoneId: 'col-g24', spatialBounds: { minX: 73, minY: 16, maxX: 88, maxY: 29 } }, capacity: 28, enrolledCount: 24,
  },
]
const calendarEnrollments = [{ studentId: 'priya-shah', sectionId: 'NUR-301-12', status: 'enrolled' }]
const calendarTeachingAssignments = [{ teacherId: 'elena-rivera', sectionId: 'NUR-301-12', state: 'assigned' }, { teacherId: 'maya-sinclair', sectionId: 'BIO-220-04', state: 'assigned' }]

const nursingTemplate = publishFixedScheduleTemplate(createFixedScheduleTemplate({
  id: 'bsn-fall-2026-cohort-12',
  title: 'BSN Cohort 12',
  programType: 'nursing',
  termId: '2026-fall',
  effectiveFrom: '2026-01-01',
  audience: { programIds: ['BSN'], cohortIds: ['cohort-12'] },
  courses: [
    { courseId: 'NUR-301', sectionId: 'NUR-301-12', credits: 3 },
    { courseId: 'BIO-220', sectionId: 'BIO-220-04', credits: 4 },
  ],
  createdBy: CATALOG_ADMIN_ROLE,
}), { publishedBy: CATALOG_ADMIN_ROLE }).template

const continuingEdTemplate = createFixedScheduleTemplate({
  id: 'hca-evening-fall-2026',
  title: 'Healthcare Administration · Evening',
  programType: 'continuing_education',
  termId: '2026-fall',
  effectiveFrom: '2026-01-01',
  courses: [
    { courseId: 'HCA-101', sectionId: 'HCA-101-EVE', credits: 3 },
    { courseId: 'HCA-115', sectionId: 'HCA-115-EVE', credits: 3 },
  ],
  createdBy: CATALOG_ADMIN_ROLE,
})

const state = {
  activeView: 'content',
  selectedAuditCourseId: 'BIO-101',
  selectedAuditProgramId: 'studio-core',
  selectedAuditFlowNodeId: 'catalog-context',
  auditPlaybackStepIndex: -1,
  auditSimulation: null,
  auditRuleset: createDegreeAuditRuleset({
    id: 'studio-core-v1', title: 'Studio Core rules', institutionId: 'studio', catalogReleaseId: auditCatalogSnapshot.id,
    catalogReleaseSnapshot: auditCatalogSnapshot, academicPlans: [auditFlowPlan], ruleTemplates: auditRuleTemplates,
    metadata: { ownerRole: CATALOG_ADMIN_ROLE, purpose: 'Audit Flow preview' }, createdBy: CATALOG_ADMIN_ROLE,
  }),
  auditArchive: null,
  nlpRuleText: '',
  nlpRuleResult: null,
  nlpConversation: [],
  programTemplates: [weekendProgramTemplate],
  copiedProgramDraft: null,
  calendarDay: currentDate,
  calendarRole: 'dean',
  calendarMapOpen: false,
  calendarSafetyBounds: null,
  calendarSelectedOccurrenceId: null,
  scheduleConstructionMode: 'auto',
  scheduleConstruction: createScheduleConstructionInterview({ mode: 'auto', student: scheduleInterviewStudent, academicPlan: scheduleInterviewPlan, catalogRelease: scheduleInterviewCatalog, targetCredits: 6 }).interview,
  scheduleConstructionNlp: '',
  scheduleConstructionResponse: '',
  scheduleDecisionCase: 'high',
  scheduleDecision: null,
  release: createCatalogRelease({
    id: `release-${firstTerm.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    title: `${firstTerm} Catalog`, termId: firstTerm, effectiveFrom: '2026-08-01', createdBy: CATALOG_ADMIN_ROLE,
  }),
  releaseEditorOpen: false,
  metadataEditorOpen: false,
  templates: [nursingTemplate, continuingEdTemplate],
  selectedTemplateId: nursingTemplate.id,
  assignments: [],
  workflowRecords: [],
  notice: '',
  createOpen: false,
  draft: {
    title: '', programType: 'nursing', termId: '2026-fall',
    courses: [{ courseId: '', sectionId: '', credits: 3 }],
  },
}

const pittCatalogPrototype = createPittCatalogPrototype({ onChange: () => render() })

const selectedTemplate = () => state.templates.find((template) => template.id === state.selectedTemplateId) || state.templates[0]
const selectedAuditPlan = () => state.auditRuleset.academicPlans.find((plan) => plan.id === state.selectedAuditProgramId)
  || state.auditRuleset.academicPlans[0]
const cumulativeProgramCredits = (plan) => Math.max(0, ...(plan?.requirements || [])
  .filter((requirement) => requirement.type === 'credit_minimum' && !(requirement.courseIds || []).length)
  .map((requirement) => Number(requirement.minimumCredits) || 0))
const eligibleStudents = (template) => getAssignableFixedSchedules({ templates: [template], termId: template.termId, at: currentDate })
  ? students.filter((student) => getAssignableFixedSchedules({ templates: [template], student, termId: template.termId, at: currentDate }).length)
  : []

const renderRelease = () => html`
  <section class="release-panel">
    <div class="detail-head">
      <div>
        <p class="eyebrow">${state.release.termId}</p>
        <h2>${state.release.title}</h2>
        <p class="muted">${state.release.courses.length} course${state.release.courses.length === 1 ? '' : 's'} · ${state.release.status}</p>
      </div>
      ${state.release.status === 'published'
        ? html`<span class="status">Published</span>`
        : html`<div class="actions"><button type="button" class="quiet-button" data-action="open-metadata-editor">Class fields</button><button type="button" data-action="open-release-editor">Add course</button><button type="button" class="quiet-button" data-action="publish-release" ${state.release.courses.length ? '' : 'disabled'}>Publish release</button></div>`}
    </div>
    ${state.release.courses.length ? html`
      <ul class="course-list" aria-label="Catalog courses">
        ${state.release.courses.map((course) => html`<li><strong>${course.code}</strong><span>${course.title} · ${course.credits} credits${course.sections.length ? ` · ${course.sections.length} section${course.sections.length === 1 ? '' : 's'}` : ''}</span></li>`)}
      </ul>
    ` : html`<p class="empty-state">Add the first course, or apply an approved import review. Nothing is published automatically.</p>`}
    ${state.release.classMetadataDefinitions.length ? html`<p class="metadata-summary">${state.release.classMetadataDefinitions.length} configured class field${state.release.classMetadataDefinitions.length === 1 ? '' : 's'} · ${state.release.classMetadataDefinitions.map((field) => field.label).join(', ')}</p>` : ''}
  </section>
`

const renderPrograms = () => html`
  <section class="programs-workspace">
    <header class="programs-head">
      <div><p class="eyebrow">Dean workspace</p><h2>Programs and reusable designs</h2><p class="muted">Program policy, cumulative credits, and schedule patterns begin from a versioned template—not an untraceable copy.</p></div>
      <span class="status">${state.auditRuleset.academicPlans.length} active program${state.auditRuleset.academicPlans.length === 1 ? '' : 's'}</span>
    </header>
    <section class="program-portfolio" aria-label="Current programs">
      ${state.auditRuleset.academicPlans.map((plan) => html`<article class="program-card"><p class="eyebrow">${plan.type} · ${plan.programId}</p><h3>${plan.title}</h3><div class="program-credit-metric"><strong>${cumulativeProgramCredits(plan) || '—'}</strong><span>cumulative minimum credits</span></div><p class="muted">Rules are authored against ${state.auditRuleset.catalogReleaseSnapshot.title} and become effective only in a locked ruleset version.</p></article>`)}
    </section>
    <section class="program-template-library" aria-label="Program template library">
      <div><h3>Template library</h3><p class="muted">Copy a published pattern to create a new draft. The source template and version stay attached to the draft.</p></div>
      <div class="program-template-grid">${state.programTemplates.map((template) => html`<article class="program-template-card"><p class="eyebrow">Published template · v${template.version}</p><h3>${template.title}</h3><p>${template.description}</p><dl><div><dt>Program type</dt><dd>${template.academicPlan.type}</dd></div><div><dt>Cumulative credits</dt><dd>${cumulativeProgramCredits(template.academicPlan)}</dd></div></dl><button type="button" data-action="copy-program-template" data-template-id="${template.id}">Copy to new program draft</button></article>`)}</div>
    </section>
    ${state.copiedProgramDraft ? html`<aside class="program-copy-receipt"><div><p class="eyebrow">Draft created</p><h3>${state.copiedProgramDraft.academicPlan.title}</h3><p>${state.copiedProgramDraft.academicPlan.programId} · ${state.copiedProgramDraft.academicPlan.requirements.length} requirement${state.copiedProgramDraft.academicPlan.requirements.length === 1 ? '' : 's'} · ${cumulativeProgramCredits(state.copiedProgramDraft.academicPlan)} cumulative credits</p></div><p>Copied from ${state.copiedProgramDraft.lineage.templateId} v${state.copiedProgramDraft.lineage.templateVersion}. Review rules and schedule before publication.</p></aside>` : ''}
    ${renderScheduleConstruction()}
  </section>
`

const renderScheduleConstruction = () => {
  const interview = state.scheduleConstruction
  const meetingLabel = (meetings = []) => meetings.map((meeting) => `${meeting.days.join('/')} ${meeting.start}–${meeting.end}`).join(', ')
  const decisionPreview = createScheduleDecisionSimulation({ scenario: scheduleDecisionScenario, demandCase: state.scheduleDecisionCase })
  const decisionWorkspace = state.scheduleDecision?.workspace || decisionPreview.workspace
  const decisionSimulation = state.scheduleDecision?.simulation || null
  const decisionCurrentNodeId = decisionSimulation?.pendingNodeIds[0] || null
  const decisionLastNodeId = decisionSimulation?.visitedNodeIds.at(-1) || null
  if (!interview) return html`<section class="schedule-construction"><p class="empty-state">A schedule-construction interview could not be started.</p></section>`
  return html`
    <section class="schedule-construction" aria-label="Schedule construction interview">
      <header class="schedule-construction-head"><div><p class="eyebrow">Schedule construction</p><h2>Build a draft for ${interview.academicPlan.title}</h2><p class="muted">For Morgan Cole · ${interview.academicPlan.programId}. Start from valid program requirements; registration reviews any chosen draft before enrollment.</p></div><span class="audit-designer-readonly">${interview.state === 'complete' ? 'Requirements selected' : 'Planning draft'}</span></header>
      <div class="schedule-mode-picker" role="group" aria-label="Schedule construction mode">
        <button type="button" aria-pressed="${state.scheduleConstructionMode === 'auto' ? 'true' : 'false'}" class="${state.scheduleConstructionMode === 'auto' ? 'is-selected' : ''}" data-action="start-schedule-interview" data-mode="auto"><strong>Auto build</strong><span>Compare three valid options</span></button>
        <button type="button" aria-pressed="${state.scheduleConstructionMode === 'guided' ? 'true' : 'false'}" class="${state.scheduleConstructionMode === 'guided' ? 'is-selected' : ''}" data-action="start-schedule-interview" data-mode="guided"><strong>Guided build</strong><span>Choose each requirement in turn</span></button>
        <button type="button" aria-pressed="${state.scheduleConstructionMode === 'nlp' ? 'true' : 'false'}" class="${state.scheduleConstructionMode === 'nlp' ? 'is-selected' : ''}" data-action="start-schedule-interview" data-mode="nlp"><strong>Talk it through</strong><span>State a constraint; answer only what is missing</span></button>
      </div>
      ${state.scheduleConstructionMode === 'auto' ? html`
        <div class="schedule-auto-results"><p class="muted">${interview.autoMessage}</p><div class="schedule-option-grid">${interview.autoPlans.map((plan) => html`<article class="schedule-option-card"><p class="eyebrow">${plan.label} · ${plan.credits} credits</p><h3>${plan.courses.map((course) => course.sectionId).join(' + ')}</h3><ul>${plan.courses.map((course) => html`<li><strong>${course.courseId}</strong> · ${course.sectionId} · ${meetingLabel(course.meetings)}</li>`)}</ul><p>${plan.explanation.filter(Boolean).join(' · ')}</p></article>`)}</div></div>
      ` : ''}
      ${state.scheduleConstructionMode === 'guided' ? html`
        <div class="schedule-guided-panel">${interview.currentRequirement ? html`<div><p class="eyebrow">Current requirement</p><h3>${interview.currentRequirement.label}</h3><p class="muted">Choose one open section. The interview will then move to the next unmet program requirement.</p></div><div class="guided-section-options">${interview.suggestions.map((course) => course.sections.map((section) => html`<button type="button" data-action="select-guided-schedule-option" data-course-id="${course.id}" data-section-id="${section.id}"><strong>${course.code || course.id} · ${section.id}</strong><span>${course.title} · ${meetingLabel(section.meetings)} · ${section.openSeats} open seats</span></button>`))}</div>` : html`<div class="schedule-complete"><strong>All scheduled requirements are represented in this draft.</strong><span>${interview.selected.map((item) => `${item.course.id} · ${item.section.id}`).join(', ')}</span></div>`}</div>
      ` : ''}
      ${state.scheduleConstructionMode === 'nlp' ? html`
        <form class="schedule-nlp-form" data-action="schedule-construction-nlp"><label>What should this draft accommodate?<textarea name="scheduleConstraint" placeholder="e.g. No classes before 6 PM, or I cannot attend on Wednesdays">${state.scheduleConstructionNlp}</textarea></label><p class="muted">The assistant changes only explicit day, time, delivery-format, work, or course-load constraints. If it needs another fact, it asks one direct question.</p><div class="actions"><button type="submit">Update the interview</button></div></form>${state.scheduleConstructionResponse ? html`<p class="nlp-result nlp-proposal">${state.scheduleConstructionResponse}</p>` : ''}
      ` : ''}
      <p class="schedule-construction-policy">${interview.policy}</p>
      ${decisionWorkspace ? html`<section class="schedule-decision-panel" aria-label="Schedule decision flow simulation"><header><div><p class="eyebrow">Shared Flow Designer simulation</p><h3>Test this schedule before Scheduler review</h3><p class="muted">Step through the selected demand case. This does not assign rooms, publish a schedule, or activate Scheduler.</p></div><div class="schedule-decision-controls"><label>Demand case<select data-action="select-schedule-decision-case"><option value="low" ${state.scheduleDecisionCase === 'low' ? 'selected' : ''}>Low</option><option value="expected" ${state.scheduleDecisionCase === 'expected' ? 'selected' : ''}>Expected</option><option value="high" ${state.scheduleDecisionCase === 'high' ? 'selected' : ''}>High</option></select></label><button type="button" class="quiet-button" data-action="start-schedule-decision">${decisionSimulation ? 'Restart' : 'Start simulation'}</button><button type="button" data-action="next-schedule-decision" ${!decisionSimulation || decisionSimulation.state === 'complete' ? 'disabled' : ''}>Next stage</button></div></header><ol class="schedule-decision-flow">${decisionWorkspace.graph.nodes.map((node) => html`<li class="${decisionSimulation?.visitedNodeIds.includes(node.id) ? 'is-complete' : decisionCurrentNodeId === node.id ? 'is-current' : ''}"><span>${decisionSimulation?.visitedNodeIds.includes(node.id) ? '✓' : decisionCurrentNodeId === node.id ? '→' : '·'}</span><strong>${node.label}</strong>${decisionLastNodeId === node.id && decisionSimulation?.outcomes[node.id]?.explanation ? html`<small>${decisionSimulation.outcomes[node.id].explanation}</small>` : ''}</li>`)}</ol>${decisionSimulation?.state === 'complete' ? html`<p class="schedule-decision-result">Simulation complete: ${decisionLastNodeId === 'schedule-ready' ? 'the case can proceed to a human Scheduler review.' : 'the case is routed to planning review.'}</p>` : ''}</section>` : ''}
    </section>
  `
}

const calendarViewer = () => ({
  dean: { id: 'dean-lee', roles: ['dean'], label: 'Dean' },
  teacher: { id: 'elena-rivera', roles: ['teacher'], label: 'Teacher' },
  student: { id: 'priya-shah', roles: ['student'], label: 'Student' },
  administrator: { id: 'catalog-admin', roles: ['administrator'], label: 'Administrator' },
  safety: { id: 'safety-operations', roles: ['safety'], label: 'Safety operations' },
}[state.calendarRole])

const renderCalendar = () => {
  const viewer = calendarViewer()
  const canSelectMapArea = viewer.roles.some((role) => ['safety', 'security', 'administrator', 'scheduling_admin'].includes(role))
  const calendar = buildSectionCalendar({ viewer, day: state.calendarDay, occurrences: sectionOccurrences, enrollments: calendarEnrollments, teachingAssignments: calendarTeachingAssignments })
  const selectedMapEvent = calendar.events.find((event) => event.occurrenceId === state.calendarSelectedOccurrenceId) || null
  const area = canSelectMapArea && state.calendarSafetyBounds
    ? querySectionOccurrencesInArea({ viewer, day: state.calendarDay, bounds: state.calendarSafetyBounds, occurrences: sectionOccurrences })
    : null
  const time = (value) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }).format(new Date(value))
  const location = (event) => event.location ? `${event.location.buildingId.replaceAll('-', ' ')} · ${event.location.roomId}` : 'Online'
  return html`
    <section class="calendar-workspace">
      <header class="calendar-head-panel"><div><p class="eyebrow">Campus operations</p><h2>Class calendar and campus locations</h2><p class="muted">Review the day by role, then map the classes that the role is authorized to see.</p></div><div class="calendar-controls"><label>Date<input type="date" value="${state.calendarDay}" data-action="calendar-day" /></label><label>View as<select data-action="calendar-role"><option value="student" ${state.calendarRole === 'student' ? 'selected' : ''}>Student</option><option value="teacher" ${state.calendarRole === 'teacher' ? 'selected' : ''}>Teacher</option><option value="dean" ${state.calendarRole === 'dean' ? 'selected' : ''}>Dean</option><option value="administrator" ${state.calendarRole === 'administrator' ? 'selected' : ''}>Administrator</option><option value="safety" ${state.calendarRole === 'safety' ? 'selected' : ''}>Safety operations</option></select></label><button type="button" class="quiet-button" data-action="toggle-calendar-map">${state.calendarMapOpen ? 'List view' : 'Map view'}</button></div></header>
      <p class="calendar-role-context">Viewing as <strong>${viewer.label}</strong>. ${canSelectMapArea ? 'Drag across the map for authorized aggregate class operations in that area.' : viewer.roles.includes('student') ? 'Only your enrolled sections and their locations are shown.' : viewer.roles.includes('teacher') ? 'Only sections assigned to you by the dean are shown.' : 'All scheduled sections are visible for this day.'}</p>
      ${state.calendarMapOpen ? html`
        <section class="calendar-map-panel"><div><h3>Campus map</h3><p class="muted">${canSelectMapArea ? 'Rubber-band an area to inspect classes, rooms, and aggregate occupancy.' : 'Select a class marker to relate the schedule to its campus location.'}</p></div><div class="calendar-map-surface" data-calendar-map>${calendar.events.map((event) => {
          const bounds = sectionOccurrences.find((item) => item.id === event.occurrenceId)?.location?.spatialBounds
          const marker = bounds ? mapFeatureCenter({ bounds }) : { x: 0, y: 0 }
          return html`<button type="button" aria-pressed="${selectedMapEvent?.occurrenceId === event.occurrenceId ? 'true' : 'false'}" class="calendar-map-marker ${selectedMapEvent?.occurrenceId === event.occurrenceId ? 'is-selected' : ''}" style="--map-x: ${marker.x}%; --map-y: ${marker.y}%;" title="${event.title} · ${location(event)}" data-action="select-calendar-map-event" data-occurrence-id="${event.occurrenceId}"><strong>${event.sectionId}</strong><span>${event.location?.roomId || 'Online'}</span></button>`
        })}${state.calendarSafetyBounds ? html`<span class="calendar-map-selection" style="--selection-x: ${state.calendarSafetyBounds.minX}%; --selection-y: ${state.calendarSafetyBounds.minY}%; --selection-w: ${state.calendarSafetyBounds.maxX - state.calendarSafetyBounds.minX}%; --selection-h: ${state.calendarSafetyBounds.maxY - state.calendarSafetyBounds.minY}%;"></span>` : ''}</div>${selectedMapEvent ? html`<aside class="calendar-map-detail"><p class="eyebrow">Selected class</p><h3>${selectedMapEvent.title}</h3><p><strong>${selectedMapEvent.sectionId}</strong> · ${time(selectedMapEvent.startAt)}–${time(selectedMapEvent.endAt)} · ${selectedMapEvent.deliveryMode.replace('_', ' ')}</p><p>${location(selectedMapEvent)}</p></aside>` : ''}${area ? html`<div class="calendar-area-results"><strong>${area.classes.length} class${area.classes.length === 1 ? '' : 'es'} in selected area</strong>${area.classes.map((event) => html`<span>${event.sectionId} · ${location(event)} · ${event.enrolledCount}/${event.capacity}</span>`)}</div>` : ''}</section>
      ` : html`
        <section class="calendar-list-panel"><div class="calendar-summary"><span>${calendar.events.length} visible class${calendar.events.length === 1 ? '' : 'es'}</span><span>${calendar.inProgress.length} in progress now</span></div>${calendar.events.length ? html`<ol class="calendar-event-list">${calendar.events.map((event) => html`<li><div class="calendar-event-time"><strong>${time(event.startAt)}</strong><span>to ${time(event.endAt)}</span></div><div><p class="eyebrow">${event.sectionId} · ${event.deliveryMode.replace('_', ' ')}</p><h3>${event.title}</h3><p>${location(event)}</p></div><span class="calendar-location-pill">${event.location?.campusId || 'online'}</span></li>`)}</ol>` : html`<p class="empty-state">No classes are visible to this role on the selected day.</p>`}</section>
      `}
    </section>
  `
}

const metadataInputs = (scope) => state.release.classMetadataDefinitions
  .filter((definition) => definition.appliesTo === scope || definition.appliesTo === 'both')
  .map((definition) => definition.valueType === 'boolean'
    ? html`<label class="metadata-checkbox"><input type="checkbox" data-metadata-scope="${scope}" data-metadata-id="${definition.id}" data-metadata-type="boolean" />${definition.label}</label>`
    : html`<label>${definition.label}<input data-metadata-scope="${scope}" data-metadata-id="${definition.id}" data-metadata-type="${definition.valueType}" type="${['number', 'money_minor'].includes(definition.valueType) ? 'number' : 'text'}" min="0" step="${definition.valueType === 'money_minor' ? '1' : 'any'}" placeholder="${definition.valueType === 'list' ? 'Comma-separated values' : ''}" /></label>`)

const readMetadata = (form, scope) => Object.fromEntries([...form.querySelectorAll(`[data-metadata-scope="${scope}"]`)].flatMap((input) => {
  if (input.type === 'checkbox') return input.checked ? [[input.dataset.metadataId, true]] : []
  if (!input.value.trim()) return []
  const type = input.dataset.metadataType
  const value = type === 'list' ? input.value.split(',').map((item) => item.trim()).filter(Boolean)
    : ['number', 'money_minor'].includes(type) ? Number(input.value) : input.value.trim()
  return [[input.dataset.metadataId, value]]
}))

const auditNodePreview = (flowNode) => {
  if (flowNode.id === 'transcript-entry') return 'Academic attempts enter from the student record.'
  if (flowNode.id === 'catalog-context') return 'Match each attempt to the locked Catalog release.'
  if (flowNode.id === 'audit-outcome') return 'Return an explainable progress projection.'
  if (flowNode.config?.counterId) return `Evaluate ${flowNode.config.counterId} membership.`
  if (flowNode.type === 'calculation') return `Aggregate ${flowNode.config?.tier || 'policy'} metrics.`
  if (flowNode.config?.requirementId) return 'Check the program requirement against evidence.'
  return 'Compare the policy condition using the configured evidence.'
}

const auditNodeTone = (flowNode) => {
  if (flowNode.type === 'input') return 'input'
  if (flowNode.type === 'output') return 'output'
  if (flowNode.type === 'transform') return 'transform'
  if (flowNode.type === 'calculation') return 'calculation'
  return 'decision'
}

const createAuditCanvasLayout = (flow) => {
  const counters = flow.nodes.filter((item) => item.type === 'decision' && item.config?.counterId)
  const comparisons = flow.nodes.filter((item) => item.type === 'decision' && !item.config?.counterId)
  const calculations = flow.nodes.filter((item) => item.type === 'calculation')
  const positions = new Map()
  const place = (id, column, row) => positions.set(id, { x: 36 + column * 232, y: 56 + row * 132 })
  place('transcript-entry', 0, 0)
  place('catalog-context', 1, 0)
  counters.forEach((item, index) => place(item.id, 2, index))
  calculations.forEach((item, index) => place(item.id, 2, counters.length + index))
  comparisons.forEach((item, index) => place(item.id, 3, index))
  place('audit-outcome', 4, Math.max(0, Math.floor(Math.max(counters.length, comparisons.length, calculations.length + counters.length) / 2)))
  const rows = Math.max(1, counters.length, comparisons.length, calculations.length + counters.length)
  return { positions, height: Math.max(330, 112 + rows * 132), width: 1110 }
}

const auditPlaybackState = (nodeId, playbackNodeIds, activeIndex) => {
  const index = playbackNodeIds.indexOf(nodeId)
  if (index === -1 || activeIndex < 0) return 'idle'
  if (index < activeIndex) return 'done'
  if (index === activeIndex) return 'active'
  return 'upcoming'
}

const renderAuditFlow = () => {
  const academicPlan = selectedAuditPlan()
  const flow = buildDegreeAuditFlowDesign({ academicPlan, ruleTemplates: state.auditRuleset.ruleTemplates }).flow
  const host = createDegreeAuditFlowDesignerHost(flow)
  const validationErrors = host.validate()
  const preview = host.previewTranscript({ attempts: auditPreviewAttempts, catalogCourses: auditPreviewCatalog })
  const selectedTrace = preview.traces.find((trace) => trace.courseId === state.selectedAuditCourseId) || preview.traces[0]
  const summary = host.summarize()
  const schedulerDesigner = host.buildSchedulerDesignerDraft({ owner: CATALOG_ADMIN_ROLE })
  const playback = host.buildPlaybackPath(selectedTrace)
  const playbackStepIndex = playback.nodeIds.length ? Math.min(state.auditPlaybackStepIndex, playback.nodeIds.length - 1) : -1
  const playbackNodeId = playbackStepIndex >= 0 ? playback.nodeIds[playbackStepIndex] : null
  const selectedNode = flow.nodes.find((item) => item.id === state.selectedAuditFlowNodeId) || flow.nodes.find((item) => item.id === playbackNodeId) || null
  const routeByNodeId = new Map((selectedTrace?.routes || []).map((route) => [route.nodeId, route]))
  const { positions, height, width } = createAuditCanvasLayout(flow)
  const ruleset = state.auditRuleset
  const cumulativeCredits = cumulativeProgramCredits(academicPlan)
  return html`
    <section class="audit-flow-panel">
      <div class="detail-head">
        <div>
          <p class="eyebrow">Flow Designer host</p>
          <h2>${flow.title}</h2>
          <p class="muted">${validationErrors.length ? `${validationErrors.length} path issue${validationErrors.length === 1 ? '' : 's'}` : 'All required paths are connected.'}</p>
        </div>
        <div class="actions">
          <span class="status">${validationErrors.length ? 'Needs review' : ruleset.state === 'locked' ? `Locked v${ruleset.version}` : 'Draft v1'}</span>
          ${ruleset.state === 'draft' ? html`<button type="button" data-action="lock-audit-ruleset" ${validationErrors.length ? 'disabled' : ''}>Lock rules</button>` : html`<button type="button" class="quiet-button" data-action="export-audit-ruleset">Export archive</button>`}
        </div>
      </div>
      <p class="ruleset-context">${ruleset.state === 'locked' ? `Locked against ${ruleset.catalogReleaseSnapshot.title} · ${ruleset.integrityHash}` : `Draft is bound to ${ruleset.catalogReleaseSnapshot.title}; lock before using it for student audit.`}${state.auditArchive ? ' Archive stored locally.' : ''}</p>
      <section class="audit-designer" aria-label="Degree Audit Flow Designer">
        <div class="audit-designer-topbar">
          <div class="audit-designer-command">
            <div class="audit-designer-heading"><strong>Degree-audit walkthrough</strong><span>Inspect the policy graph and replay a sample transcript without changing student records.</span></div>
            <div class="audit-designer-command-actions"><span class="audit-designer-readonly">Read-only policy graph</span><span class="audit-designer-version">${flow.schemaVersion}</span></div>
          </div>
          <div class="audit-designer-topbar-side">
            <div class="audit-designer-source-card"><span>Ruleset source</span><strong>${ruleset.catalogReleaseSnapshot.title}</strong><small>${ruleset.state === 'locked' ? 'Locked catalog snapshot' : 'Draft remains bound to this snapshot'}</small></div>
            <div class="audit-designer-overview">
              <div><span>Tasks</span><strong>${summary.nodeCount}</strong><small>${summary.decisionNodes.length} decision task${summary.decisionNodes.length === 1 ? '' : 's'}</small></div>
              <div><span>Connectors</span><strong>${summary.edgeCount}</strong><small>policy evidence paths</small></div>
              <div><span>Entry points</span><strong>${summary.entryNodes.length}</strong><small>${summary.terminalNodes.length} projected result</small></div>
              <div><span>Playback health</span><strong>${summary.isReady ? 'ready' : 'check flow'}</strong><small>${summary.isolatedNodes.length} isolated task${summary.isolatedNodes.length === 1 ? '' : 's'}</small></div>
            </div>
          </div>
        </div>
        ${schedulerDesigner.draft ? html`<section class="scheduler-designer-contract"><div><p class="eyebrow">Scheduler WorkflowTaskBuilder contract</p><h3>Reusable audit elements, assembled as a draft</h3><p class="muted">This graph maps directly to Scheduler’s repository elements and visual flow schema. It cannot be activated here or perform a student-record write.</p></div><div class="scheduler-designer-metrics"><span><strong>${schedulerDesigner.draft.repositoryElements.length}</strong> reusable elements</span><span><strong>${schedulerDesigner.draft.inputPrompts.length}</strong> prompted inputs</span><span><strong>${schedulerDesigner.draft.flowGraph.connections.length}</strong> visual connections</span></div><p class="scheduler-designer-inputs">Before a preview: ${schedulerDesigner.draft.inputPrompts.map((item) => item.label).join(' · ')}</p></section>` : ''}
        <div class="audit-designer-toolbar"><span>Canvas controls</span><div><button type="button" class="quiet-button" data-action="reset-audit-playback" ${playbackStepIndex < 0 ? 'disabled' : ''}>Reset playback</button></div></div>
        <div class="audit-designer-legend"><span>decision = policy check</span><span>included = sample course counts</span><span>skipped = sample course does not count</span><span>student data stays external</span></div>
        <div class="audit-designer-canvas-wrap">
          <aside class="audit-simulator-panel">
            <section class="audit-simulator-card"><h3>Simulation guide</h3><p>${playbackNodeId ? `Reviewing ${flow.nodes.find((item) => item.id === playbackNodeId)?.label}. Continue when the displayed evidence is clear.` : 'Choose a transcript sample, then step through its evaluation path.'}</p><div class="audit-simulator-checklist"><div><span>✓</span><strong>Ruleset is bound to a catalog snapshot.</strong></div><div><span>${selectedTrace ? '✓' : '2'}</span><strong>Choose a representative transcript entry.</strong></div><div><span>${playbackStepIndex >= 0 ? '✓' : '3'}</span><strong>Walk the evaluated policy stages.</strong></div></div></section>
            <section class="audit-simulator-card"><h3>Flow map</h3><div class="audit-simulator-stats"><div><span>Entries</span><strong>${summary.entryNodes.length}</strong></div><div><span>Ends</span><strong>${summary.terminalNodes.length}</strong></div><div><span>Checks</span><strong>${summary.decisionNodes.length}</strong></div><div><span>Isolated</span><strong>${summary.isolatedNodes.length}</strong></div></div><p>Starts at ${summary.entryNodes.map((item) => item.label).join(', ')}.</p></section>
            <section class="audit-simulator-card"><h3>Playback preview</h3><div class="audit-transcript-choices">${auditPreviewAttempts.map((attempt) => html`<button type="button" class="audit-transcript-choice ${attempt.courseId === selectedTrace?.courseId ? 'is-selected' : ''}" data-action="preview-audit-entry" data-course-id="${attempt.courseId}">${attempt.courseId} · ${attempt.grade}</button>`)}</div><div class="audit-playback-actions"><button type="button" data-action="start-audit-playback" ${playback.nodeIds.length ? '' : 'disabled'}>${playbackStepIndex >= 0 ? 'Restart' : 'Start'}</button><button type="button" class="quiet-button" data-action="next-audit-playback" ${playbackStepIndex < 0 || playbackStepIndex >= playback.nodeIds.length - 1 ? 'disabled' : ''}>Next stage</button></div><p>${playback.nodeIds.length ? `${playback.nodeIds.length} reviewed stage${playback.nodeIds.length === 1 ? '' : 's'} for ${selectedTrace.courseId}.` : 'Choose a valid transcript entry to prepare playback.'}</p>${playbackNodeId ? html`<div class="audit-playback-current"><span>Current</span><strong>${flow.nodes.find((item) => item.id === playbackNodeId)?.label}</strong><small>${flow.nodes.find((item) => item.id === playbackNodeId)?.type} · ${auditNodePreview(flow.nodes.find((item) => item.id === playbackNodeId))}</small></div>` : ''}</section>
            <section class="audit-simulator-card"><h3>${selectedNode ? 'Inspector focus' : 'Canvas focus'}</h3>${selectedNode ? html`<p class="audit-selected-name">${selectedNode.label}</p><p>${selectedNode.type} · ${auditNodePreview(selectedNode)}</p>${routeByNodeId.get(selectedNode.id) ? html`<span class="audit-route-pill ${routeByNodeId.get(selectedNode.id).branch === 'included' ? 'is-included' : ''}">${routeByNodeId.get(selectedNode.id).branch}</span>` : ''}` : html`<p>Select a policy task to review what it evaluates.</p>`}</section>
          </aside>
          <div class="audit-flow-scroll">
            <div class="audit-flow-canvas" style="--audit-canvas-width: ${width}px; --audit-canvas-height: ${height}px;" aria-label="Degree Audit policy graph">
              <svg class="audit-flow-links" viewBox="0 0 ${width} ${height}" aria-hidden="true"><defs><marker id="audit-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" /></marker></defs>${flow.edges.map((item) => {
                const source = positions.get(item.source)
                const target = positions.get(item.target)
                if (!source || !target) return ''
                const sx = source.x + 190
                const sy = source.y + 49
                const tx = target.x - 12
                const ty = target.y + 49
                const label = item.label === 'then' ? '' : item.label
                return html`<path class="audit-flow-link" d="M ${sx} ${sy} C ${sx + 58} ${sy}, ${tx - 58} ${ty}, ${tx} ${ty}" marker-end="url(#audit-arrow)" />${label ? html`<text class="audit-flow-link-label" x="${Math.round((sx + tx) / 2)}" y="${Math.round((sy + ty) / 2 - 7)}">${label}</text>` : ''}`
              })}</svg>
              ${flow.nodes.map((flowNode) => {
                const position = positions.get(flowNode.id)
                const playbackState = auditPlaybackState(flowNode.id, playback.nodeIds, playbackStepIndex)
                const route = routeByNodeId.get(flowNode.id)
                return html`<button type="button" aria-pressed="${state.selectedAuditFlowNodeId === flowNode.id ? 'true' : 'false'}" class="audit-flow-node audit-flow-node-${auditNodeTone(flowNode)} audit-flow-node-${playbackState} ${state.selectedAuditFlowNodeId === flowNode.id ? 'is-selected' : ''}" style="--audit-node-x: ${position.x}px; --audit-node-y: ${position.y}px;" data-action="select-audit-flow-node" data-node-id="${flowNode.id}"><span class="audit-flow-node-topline"><em>${flowNode.type}</em>${flowNode.id === 'transcript-entry' ? html`<b>entry</b>` : flowNode.id === 'audit-outcome' ? html`<b>end</b>` : ''}</span><strong>${flowNode.label}</strong><small>${auditNodePreview(flowNode)}</small><span class="audit-flow-node-badges">${flowNode.type === 'decision' ? html`<i>policy check</i>` : ''}${route ? html`<i class="${route.branch === 'included' ? 'is-included' : ''}">${route.branch}</i>` : ''}</span></button>`
              })}
            </div>
          </div>
        </div>
      </section>
      <section class="nlp-rule-window" aria-label="Interactive degree-audit rule authoring">
        <div class="nlp-program-context">
          <label>Authoring program<select data-action="select-audit-program" ${ruleset.state === 'locked' ? 'disabled' : ''}>${ruleset.academicPlans.map((plan) => html`<option value="${plan.id}" ${plan.id === academicPlan.id ? 'selected' : ''}>${plan.title} · ${plan.programId} (${plan.type})</option>`)}</select></label>
          <div class="nlp-credit-target"><span>Cumulative minimum</span><strong>${cumulativeCredits ? `${cumulativeCredits} credits` : 'Not set'}</strong><small>${cumulativeCredits ? 'Program-wide minimum from the designed requirements.' : 'Ask Catalog AI to set a program-wide credit minimum.'}</small></div>
        </div>
        <div class="nlp-authoring-head"><div><h3>Catalog AI rule authoring</h3><p class="muted">I will only draft rules for ${academicPlan.title}. I’ll ask for a program counter or catalog course when the policy does not name one.</p></div><span class="audit-designer-readonly">Review before adding</span></div>
        ${state.nlpConversation.length ? html`<ol class="nlp-conversation" aria-label="Rule authoring conversation">${state.nlpConversation.map((turn) => html`<li class="nlp-turn nlp-turn-${turn.role}"><span>${turn.role === 'assistant' ? 'Catalog AI' : 'You'}</span><p>${turn.content}</p></li>`)}</ol>` : ''}
        <form class="nlp-prompt-form" data-action="interpret-rule">
          <label>Describe the policy<textarea name="ruleText" ${ruleset.state === 'locked' ? 'disabled' : ''} placeholder="e.g. Require 6 Science credits, or set the cumulative minimum to 30 credits">${state.nlpRuleText}</textarea></label>
          <p class="muted">Examples: a category quantity, cumulative program credits, overall or scoped GPA, grade threshold, failed-credit limit, or a known course.</p>
          <div class="actions"><button type="submit" ${ruleset.state === 'locked' ? 'disabled' : ''}>Ask Catalog AI</button>${state.nlpRuleResult?.proposal ? html`<button type="button" class="quiet-button" data-action="apply-nlp-rule">Add proposed rule</button>` : ''}</div>
        </form>
        ${state.nlpRuleResult?.proposal ? html`<p class="nlp-result nlp-proposal">Proposed for ${academicPlan.title}: ${state.nlpRuleResult.proposal.label}</p>` : ''}
        ${state.nlpRuleResult?.clarification ? html`<form class="nlp-followup-form" data-action="continue-rule-conversation"><p class="nlp-result"><strong>Catalog AI:</strong> ${state.nlpRuleResult.clarification}</p>${state.nlpRuleResult.question?.options?.length ? html`<label>${state.nlpRuleResult.question.label}<select name="answer" ${ruleset.state === 'locked' ? 'disabled' : ''}><option value="">Choose one</option>${state.nlpRuleResult.question.options.map((option) => html`<option value="${option.value}">${option.label}</option>`)}</select></label>` : html`<label>Your answer<input name="answer" ${ruleset.state === 'locked' ? 'disabled' : ''} placeholder="Answer the question or describe the missing policy detail" /></label>`}<div class="actions"><button type="submit" ${ruleset.state === 'locked' ? 'disabled' : ''}>Continue</button></div></form>` : ''}
      </section>
    </section>
  `
}

const render = () => {
  const template = selectedTemplate()
  const eligible = template ? eligibleStudents(template) : []
  const assignedStudentIds = new Set(state.assignments.filter((assignment) => assignment.templateId === template?.id && assignment.status !== 'withdrawn').map((assignment) => assignment.studentId))
  const workflowDraftCount = state.workflowRecords.filter((workflow) => workflow.termId === template?.termId && workflow.state === 'draft_stored').length
  app.innerHTML = toHtml(html`
    <section class="studio-shell">
      <header class="studio-head">
        <div>
          <p class="eyebrow">Catalog Studio</p>
          <h1>${state.activeView === 'content' ? 'Catalog content' : state.activeView === 'programs' ? 'Programs' : state.activeView === 'calendar' ? 'Class calendar' : state.activeView === 'schedules' ? 'Fixed schedules' : state.activeView === 'audit' ? 'Audit flow' : 'Pitt catalog prototype'}</h1>
          <p class="muted">${state.activeView === 'content' ? 'Build the release students and planners will read. Publish only when the review is complete.' : state.activeView === 'programs' ? 'Build a program from a governed template, then design its rules and schedule before publication.' : state.activeView === 'calendar' ? 'Review scheduled classes and locations with role-scoped access.' : state.activeView === 'schedules' ? 'Assign a prescribed Nursing or Continuing Education schedule. Registration confirms the final result.' : state.activeView === 'audit' ? 'Inspect the degree-audit decision path before a policy is used for student progress.' : 'Browse the Pitt preprocessed catalog, retrieve cited knowledge, and inspect source administration gates.'}</p>
        </div>
        ${state.activeView === 'schedules' ? html`<button type="button" data-action="open-create">Create schedule</button>` : ''}
      </header>

      ${catalogInstallation ? html`<p class="setup-context">Configured for ${catalogInstallation.configuration.firstTerm || 'the selected term'} · catalog release remains ${catalogInstallation.installation.resources.catalogReleaseState || 'draft'}.</p>` : ''}

      ${state.notice ? html`<p class="notice" role="status">${state.notice}</p>` : ''}

      <nav class="studio-tabs" aria-label="Catalog Studio views">
        <button type="button" ${state.activeView === 'content' ? raw(' aria-current="page"') : ''} class="tab ${state.activeView === 'content' ? 'is-selected' : ''}" data-action="show-content">Content</button>
        <button type="button" ${state.activeView === 'programs' ? raw(' aria-current="page"') : ''} class="tab ${state.activeView === 'programs' ? 'is-selected' : ''}" data-action="show-programs">Programs</button>
        <button type="button" ${state.activeView === 'calendar' ? raw(' aria-current="page"') : ''} class="tab ${state.activeView === 'calendar' ? 'is-selected' : ''}" data-action="show-calendar">Calendar</button>
        <button type="button" ${state.activeView === 'pitt' ? raw(' aria-current="page"') : ''} class="tab ${state.activeView === 'pitt' ? 'is-selected' : ''}" data-action="show-pitt">Pitt catalog</button>
        <button type="button" ${state.activeView === 'schedules' ? raw(' aria-current="page"') : ''} class="tab ${state.activeView === 'schedules' ? 'is-selected' : ''}" data-action="show-schedules">Fixed schedules</button>
        <button type="button" ${state.activeView === 'audit' ? raw(' aria-current="page"') : ''} class="tab ${state.activeView === 'audit' ? 'is-selected' : ''}" data-action="show-audit">Audit flow</button>
      </nav>

      ${state.activeView === 'content' ? renderRelease() : ''}
      ${state.activeView === 'programs' ? renderPrograms() : ''}
      ${state.activeView === 'calendar' ? renderCalendar() : ''}
      ${state.activeView === 'pitt' ? pittCatalogPrototype.render() : ''}
      ${state.activeView === 'audit' ? renderAuditFlow() : ''}

      <div class="studio-grid ${state.activeView === 'schedules' ? '' : 'is-hidden'}">
        <nav class="template-list" aria-label="Fixed schedule templates">
          ${state.templates.map((item) => html`
            <button type="button" class="template-row ${item.id === template?.id ? 'is-selected' : ''}" data-action="select-template" data-template-id="${item.id}">
              <strong>${item.title}</strong>
              <span>${item.programType === 'nursing' ? 'Nursing' : 'Continuing Ed'} · ${item.status}</span>
            </button>
          `)}
        </nav>

        ${template ? html`
          <section class="schedule-detail">
            <div class="detail-head">
              <div>
                <p class="eyebrow">${template.termId}</p>
                <h2>${template.title}</h2>
                <p class="muted">${template.courses.length} fixed classes · ${template.status}</p>
              </div>
              ${template.status === 'draft'
                ? html`<button type="button" data-action="publish-template">Publish</button>`
                : html`<span class="status">Published</span>`}
            </div>

            <ul class="course-list" aria-label="Fixed classes">
              ${template.courses.map((course) => html`<li><strong>${course.courseId}</strong><span>${course.sectionId} · ${course.credits} credits</span></li>`)}
            </ul>

            <section class="assignment-panel">
              <div>
                <h3>Eligible students</h3>
                <p class="muted">${eligible.length} learner${eligible.length === 1 ? '' : 's'} match this program and cohort.</p>
              </div>
              ${template.status !== 'published'
                ? html`<p class="muted">Publish this schedule before assigning it.</p>`
                : eligible.length
                  ? html`<div class="student-list">${eligible.map((student) => html`
                    <div class="student-row">
                      <span>${student.name}</span>
                      <button type="button" data-action="assign-student" data-student-id="${student.id}" ${assignedStudentIds.has(student.id) ? 'disabled' : ''}>
                        ${assignedStudentIds.has(student.id) ? 'Assigned' : 'Assign'}
                      </button>
                    </div>
                  `)}</div>`
                  : html`<p class="muted">No eligible students for this template.</p>`}
              ${workflowDraftCount ? html`<p class="workflow-note">${workflowDraftCount} Scheduler workflow draft${workflowDraftCount === 1 ? '' : 's'} ready for connection.</p>` : ''}
            </section>
          </section>
        ` : html`<section class="schedule-detail"><p class="muted">Create a fixed schedule to begin.</p></section>`}
      </div>

      ${state.createOpen ? html`
        <div class="overlay">
          <form class="create-panel" data-action="create-template">
            <div class="detail-head"><h2>Create fixed schedule</h2><button type="button" data-action="close-create">Close</button></div>
            <label>Schedule name<input required name="title" value="${state.draft.title}" placeholder="e.g. BSN Cohort 13" /></label>
            <div class="form-grid">
              <label>Program<select name="programType"><option value="nursing" ${state.draft.programType === 'nursing' ? 'selected' : ''}>Nursing</option><option value="continuing_education" ${state.draft.programType === 'continuing_education' ? 'selected' : ''}>Continuing Education</option></select></label>
              <label>Term<input required name="termId" value="${state.draft.termId}" /></label>
            </div>
            <fieldset><legend>Fixed classes</legend>
              ${state.draft.courses.map((course, index) => html`
                <div class="course-fields">
                  <input required aria-label="Course code" data-course-index="${index}" data-course-field="courseId" value="${course.courseId}" placeholder="Course" />
                  <input required aria-label="Section code" data-course-index="${index}" data-course-field="sectionId" value="${course.sectionId}" placeholder="Section" />
                  <input required type="number" min="0" step="1" aria-label="Credits" data-course-index="${index}" data-course-field="credits" value="${course.credits}" placeholder="Credits" />
                </div>
              `)}
              <button type="button" class="quiet-button" data-action="add-course">Add class</button>
            </fieldset>
            <button type="submit">Create draft</button>
          </form>
        </div>
      ` : ''}

      ${state.releaseEditorOpen ? html`
        <div class="overlay">
          <form class="create-panel" data-action="create-release-course">
            <div class="detail-head"><h2>Add course</h2><button type="button" data-action="close-release-editor">Close</button></div>
            <p class="muted">Only the fields needed to establish an editable course. Add additional detail through an approved import or a later edit.</p>
            <div class="form-grid">
              <label>Course code<input required name="code" placeholder="e.g. BIO-220" autofocus /></label>
              <label>Credits<input required type="number" min="0" step=".5" name="credits" value="3" /></label>
            </div>
            <label>Course title<input required name="title" placeholder="e.g. Anatomy and Physiology" /></label>
            <label>Pricing basis<select name="pricingBasis"><option value="credit_hour">Credit hour</option><option value="pass_fail">Pass / fail</option><option value="certificate">Certificate</option><option value="audit">Audit</option></select></label>
            ${state.release.classMetadataDefinitions.some((definition) => definition.appliesTo === 'course' || definition.appliesTo === 'both') ? html`<fieldset><legend>Course details</legend>${metadataInputs('course')}</fieldset>` : ''}
            <fieldset><legend>Optional first section</legend>
              <div class="form-grid"><label>Section code<input name="sectionCode" placeholder="e.g. 04" /></label><label>Capacity<input type="number" min="0" step="1" name="capacity" placeholder="e.g. 28" /></label></div>
              ${state.release.classMetadataDefinitions.some((definition) => definition.appliesTo === 'section' || definition.appliesTo === 'both') ? html`<div class="metadata-fields">${metadataInputs('section')}</div>` : ''}
            </fieldset>
            <button type="submit">Add to draft</button>
          </form>
        </div>
      ` : ''}

      ${state.metadataEditorOpen ? html`
        <div class="overlay">
          <form class="create-panel" data-action="create-metadata-field">
            <div class="detail-head"><h2>Add class field</h2><button type="button" data-action="close-metadata-editor">Close</button></div>
            <p class="muted">Use fields only when they affect class information or an explainable cost relation.</p>
            <div class="form-grid"><label>Field ID<input required name="id" placeholder="e.g. books_cost" pattern="[a-zA-Z0-9_.-]+" /></label><label>Label<input required name="label" placeholder="e.g. Books" /></label></div>
            <div class="form-grid"><label>Type<select name="valueType"><option value="text">Text</option><option value="reference">Reference</option><option value="list">List</option><option value="number">Number</option><option value="money_minor">Money (minor units)</option><option value="boolean">Yes / no</option></select></label><label>Apply to<select name="appliesTo"><option value="course">Course</option><option value="section">Section</option><option value="both">Both</option></select></label></div>
            <label>Cost usage<select name="costUsage"><option value="informational">Informational</option><option value="flat_cost">Flat cost</option><option value="per_credit_cost">Per-credit cost</option></select></label>
            <button type="submit">Add field</button>
          </form>
        </div>
      ` : ''}
    </section>
  `)
  bindEvents()
}

const bindEvents = () => {
  document.querySelector('[data-action="show-content"]')?.addEventListener('click', () => { state.activeView = 'content'; state.notice = ''; render() })
  document.querySelector('[data-action="show-programs"]')?.addEventListener('click', () => { state.activeView = 'programs'; state.notice = ''; render() })
  document.querySelector('[data-action="show-calendar"]')?.addEventListener('click', () => { state.activeView = 'calendar'; state.notice = ''; render() })
  document.querySelector('[data-action="show-pitt"]')?.addEventListener('click', () => { state.activeView = 'pitt'; state.notice = ''; render() })
  document.querySelector('[data-action="show-schedules"]')?.addEventListener('click', () => { state.activeView = 'schedules'; state.notice = ''; render() })
  document.querySelector('[data-action="show-audit"]')?.addEventListener('click', () => { state.activeView = 'audit'; state.notice = ''; render() })
  if (state.activeView === 'pitt') pittCatalogPrototype.bindEvents()
  document.querySelectorAll('[data-action="preview-audit-entry"]').forEach((button) => button.addEventListener('click', () => {
    state.selectedAuditCourseId = button.dataset.courseId
    state.auditPlaybackStepIndex = -1
    state.auditSimulation = null
    render()
  }))
  document.querySelectorAll('[data-action="select-audit-flow-node"]').forEach((button) => button.addEventListener('click', () => {
    state.selectedAuditFlowNodeId = button.dataset.nodeId
    render()
  }))
  document.querySelector('[data-action="start-audit-playback"]')?.addEventListener('click', () => {
    const flow = buildDegreeAuditFlowDesign({ academicPlan: selectedAuditPlan(), ruleTemplates: state.auditRuleset.ruleTemplates }).flow
    const trace = createDegreeAuditFlowDesignerHost(flow)
      .previewTranscript({ attempts: auditPreviewAttempts, catalogCourses: auditPreviewCatalog })
      .traces.find((item) => item.courseId === state.selectedAuditCourseId)
    const path = createDegreeAuditFlowDesignerHost(flow).buildPlaybackPath(trace)
    const started = createDegreeAuditFlowDesignerHost(flow).createSimulation({ trace })
    const advanced = started.simulation
      ? createDegreeAuditFlowDesignerHost(flow).advanceSimulation({ workspace: started.workspace, simulation: started.simulation, trace })
      : { simulation: null }
    state.auditSimulation = advanced.simulation ? { workspace: started.workspace, simulation: advanced.simulation, courseId: trace?.courseId } : null
    state.auditPlaybackStepIndex = advanced.simulation?.visitedNodeIds.length ? advanced.simulation.visitedNodeIds.length - 1 : (path.nodeIds.length ? 0 : -1)
    state.selectedAuditFlowNodeId = advanced.simulation?.visitedNodeIds.at(-1) || path.nodeIds[0] || state.selectedAuditFlowNodeId
    render()
  })
  document.querySelector('[data-action="next-audit-playback"]')?.addEventListener('click', () => {
    const flow = buildDegreeAuditFlowDesign({ academicPlan: selectedAuditPlan(), ruleTemplates: state.auditRuleset.ruleTemplates }).flow
    const trace = createDegreeAuditFlowDesignerHost(flow)
      .previewTranscript({ attempts: auditPreviewAttempts, catalogCourses: auditPreviewCatalog })
      .traces.find((item) => item.courseId === state.selectedAuditCourseId)
    const path = createDegreeAuditFlowDesignerHost(flow).buildPlaybackPath(trace)
    const activeSimulation = state.auditSimulation?.courseId === trace?.courseId ? state.auditSimulation : null
    const advanced = activeSimulation
      ? createDegreeAuditFlowDesignerHost(flow).advanceSimulation({ workspace: activeSimulation.workspace, simulation: activeSimulation.simulation, trace })
      : { simulation: null }
    if (advanced.simulation) {
      state.auditSimulation = { workspace: activeSimulation.workspace, simulation: advanced.simulation, courseId: trace?.courseId }
      state.auditPlaybackStepIndex = advanced.simulation.visitedNodeIds.length - 1
      state.selectedAuditFlowNodeId = advanced.simulation.visitedNodeIds.at(-1) || state.selectedAuditFlowNodeId
    } else {
      const nextIndex = Math.min(state.auditPlaybackStepIndex + 1, path.nodeIds.length - 1)
      state.auditPlaybackStepIndex = nextIndex
      state.selectedAuditFlowNodeId = path.nodeIds[nextIndex] || state.selectedAuditFlowNodeId
    }
    render()
  })
  document.querySelector('[data-action="reset-audit-playback"]')?.addEventListener('click', () => {
    state.auditPlaybackStepIndex = -1
    state.auditSimulation = null
    render()
  })
  document.querySelectorAll('[data-action="copy-program-template"]').forEach((button) => button.addEventListener('click', () => {
    const template = state.programTemplates.find((item) => item.id === button.dataset.templateId)
    const copyNumber = state.copiedProgramDraft ? 2 : 1
    const result = copyProgramTemplate({
      template,
      academicPlanId: `${template.academicPlan.id}-draft-${copyNumber}`,
      title: `${template.academicPlan.title} draft`,
      programId: `${template.academicPlan.programId}-${copyNumber}`,
      catalogReleaseId: state.auditRuleset.catalogReleaseId,
      copiedBy: CATALOG_ADMIN_ROLE,
    })
    if (result.draft) state.copiedProgramDraft = result.draft
    state.notice = result.errors.length ? `Program template was not copied: ${result.errors.join('; ')}` : `${result.draft.academicPlan.title} was created as a traceable draft.`
    render()
  }))
  document.querySelectorAll('[data-action="start-schedule-interview"]').forEach((button) => button.addEventListener('click', () => {
    const mode = button.dataset.mode
    const result = createScheduleConstructionInterview({ mode, student: scheduleInterviewStudent, academicPlan: scheduleInterviewPlan, catalogRelease: scheduleInterviewCatalog, targetCredits: 6 })
    state.scheduleConstructionMode = mode
    state.scheduleConstruction = result.interview
    state.scheduleConstructionNlp = ''
    state.scheduleConstructionResponse = result.errors.length ? result.errors.join('; ') : ''
    render()
  }))
  document.querySelectorAll('[data-action="select-guided-schedule-option"]').forEach((button) => button.addEventListener('click', () => {
    const result = selectGuidedScheduleOption({ interview: state.scheduleConstruction, courseId: button.dataset.courseId, sectionId: button.dataset.sectionId })
    if (result.interview) state.scheduleConstruction = result.interview
    state.scheduleConstructionResponse = result.errors.length ? result.errors.join('; ') : ''
    render()
  }))
  document.querySelector('[data-action="schedule-construction-nlp"]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const message = String(new FormData(event.currentTarget).get('scheduleConstraint') || '').trim()
    const result = advanceScheduleConstructionNlp({ interview: state.scheduleConstruction, message })
    if (result.interview) state.scheduleConstruction = result.interview
    state.scheduleConstructionNlp = ''
    state.scheduleConstructionResponse = result.errors.length ? result.errors.join('; ') : result.response?.message || ''
    render()
  })
  document.querySelector('[data-action="select-schedule-decision-case"]')?.addEventListener('change', (event) => {
    state.scheduleDecisionCase = event.currentTarget.value
    state.scheduleDecision = null
    render()
  })
  document.querySelector('[data-action="start-schedule-decision"]')?.addEventListener('click', () => {
    const started = createScheduleDecisionSimulation({ scenario: scheduleDecisionScenario, demandCase: state.scheduleDecisionCase })
    const advanced = started.simulation
      ? advanceScheduleDecisionSimulation({ workspace: started.workspace, simulation: started.simulation, scenario: scheduleDecisionScenario, simulationCase: started.simulationCase })
      : { simulation: null }
    state.scheduleDecision = advanced.simulation ? { workspace: started.workspace, simulation: advanced.simulation, simulationCase: started.simulationCase } : null
    render()
  })
  document.querySelector('[data-action="next-schedule-decision"]')?.addEventListener('click', () => {
    const current = state.scheduleDecision
    if (!current) return
    const advanced = advanceScheduleDecisionSimulation({ workspace: current.workspace, simulation: current.simulation, scenario: scheduleDecisionScenario, simulationCase: current.simulationCase })
    if (advanced.simulation) state.scheduleDecision = { ...current, simulation: advanced.simulation }
    render()
  })
  document.querySelector('[data-action="select-audit-program"]')?.addEventListener('change', (event) => {
    state.selectedAuditProgramId = event.currentTarget.value
    state.auditPlaybackStepIndex = -1
    state.selectedAuditFlowNodeId = 'catalog-context'
    state.auditSimulation = null
    state.nlpRuleResult = null
    state.nlpConversation = []
    render()
  })
  document.querySelector('[data-action="calendar-day"]')?.addEventListener('change', (event) => {
    state.calendarDay = event.currentTarget.value || currentDate
    state.calendarSafetyBounds = null
    state.calendarSelectedOccurrenceId = null
    render()
  })
  document.querySelector('[data-action="calendar-role"]')?.addEventListener('change', (event) => {
    state.calendarRole = event.currentTarget.value
    state.calendarSafetyBounds = null
    state.calendarSelectedOccurrenceId = null
    render()
  })
  document.querySelector('[data-action="toggle-calendar-map"]')?.addEventListener('click', () => {
    state.calendarMapOpen = !state.calendarMapOpen
    render()
  })
  document.querySelectorAll('[data-action="select-calendar-map-event"]').forEach((button) => button.addEventListener('click', (event) => {
    // Do not start a safety rubber-band when an authorized marker is chosen.
    event.stopPropagation()
    state.calendarSelectedOccurrenceId = button.dataset.occurrenceId
    render()
  }))
  const calendarMap = document.querySelector('[data-calendar-map]')
  if (calendarMap && ['safety', 'administrator'].includes(state.calendarRole)) {
    let start = null
    let selection = null
    const point = (event) => {
      const rect = calendarMap.getBoundingClientRect()
      return {
        x: Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100)),
        y: Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100)),
      }
    }
    const draw = (end) => {
      if (!start || !selection) return
      const minX = Math.min(start.start.x, end.x)
      const minY = Math.min(start.start.y, end.y)
      selection.style.left = `${minX}%`
      selection.style.top = `${minY}%`
      selection.style.width = `${Math.abs(end.x - start.start.x)}%`
      selection.style.height = `${Math.abs(end.y - start.start.y)}%`
    }
    calendarMap.addEventListener('pointerdown', (event) => {
      if (event.target.closest('[data-action="select-calendar-map-event"]')) return
      start = beginMapAreaSelection(point(event))
      selection = document.createElement('span')
      selection.className = 'calendar-map-selection calendar-map-selection-dragging'
      calendarMap.append(selection)
      calendarMap.setPointerCapture(event.pointerId)
      draw(start.current)
    })
    calendarMap.addEventListener('pointermove', (event) => {
      if (!start) return
      start = updateMapAreaSelection({ selection: start, ...point(event) })
      draw(start.current)
    })
    calendarMap.addEventListener('pointerup', (event) => {
      if (!start) return
      start = updateMapAreaSelection({ selection: start, ...point(event) })
      state.calendarSafetyBounds = completeMapAreaSelection(start)
      start = null
      render()
    })
  }
  document.querySelector('[data-action="lock-audit-ruleset"]')?.addEventListener('click', () => {
    const result = lockDegreeAuditRuleset(state.auditRuleset, { actor: CATALOG_ADMIN_ROLE })
    if (result.ruleset) state.auditRuleset = result.ruleset
    state.notice = result.errors.length ? `Ruleset was not locked: ${result.errors.join('; ')}` : `Audit ruleset v${state.auditRuleset.version} is locked to its Catalog snapshot.`
    render()
  })
  document.querySelector('[data-action="export-audit-ruleset"]')?.addEventListener('click', () => {
    const exported = exportDegreeAuditRulesetArchive(state.auditRuleset, { exportedBy: CATALOG_ADMIN_ROLE })
    const stored = exported.archive ? auditArchiveStore.save(exported.archive) : { errors: exported.errors }
    if (stored.archive) { state.auditArchive = stored.archive; downloadAuditArchive(stored.archive) }
    state.notice = stored.errors.length ? `Archive was not exported: ${stored.errors.join('; ')}` : `Ruleset v${state.auditRuleset.version} archive was stored and downloaded.`
    render()
  })
  document.querySelector('[data-action="interpret-rule"]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    state.nlpRuleText = String(new FormData(event.currentTarget).get('ruleText') || '').trim()
    state.nlpRuleResult = interpretDegreeAuditRuleLanguage({ message: state.nlpRuleText, ruleset: state.auditRuleset, academicPlanId: selectedAuditPlan().id })
    state.nlpConversation = [
      { role: 'user', content: state.nlpRuleText || 'I need help authoring a rule.' },
      { role: 'assistant', content: state.nlpRuleResult.proposal ? `I drafted “${state.nlpRuleResult.proposal.label}” for ${selectedAuditPlan().title}. Review it before adding.` : state.nlpRuleResult.clarification },
    ]
    render()
  })
  document.querySelector('[data-action="continue-rule-conversation"]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const answer = String(new FormData(event.currentTarget).get('answer') || '').trim()
    if (!answer) { state.notice = 'Answer the Catalog AI question before continuing.'; render(); return }
    const question = state.nlpRuleResult?.question
    const nextMessage = question ? state.nlpRuleText : answer
    state.nlpRuleText = nextMessage
    state.nlpRuleResult = interpretDegreeAuditRuleLanguage({
      message: nextMessage,
      ruleset: state.auditRuleset,
      academicPlanId: selectedAuditPlan().id,
      answers: question ? { [question.key]: answer } : {},
    })
    state.nlpConversation = [
      ...state.nlpConversation,
      { role: 'user', content: answer },
      { role: 'assistant', content: state.nlpRuleResult.proposal ? `I drafted “${state.nlpRuleResult.proposal.label}” for ${selectedAuditPlan().title}. Review it before adding.` : state.nlpRuleResult.clarification },
    ]
    render()
  })
  document.querySelector('[data-action="apply-nlp-rule"]')?.addEventListener('click', () => {
    const result = applyDegreeAuditRuleProposal(state.auditRuleset, state.nlpRuleResult?.proposal, { actor: CATALOG_ADMIN_ROLE })
    if (result.ruleset) { state.auditRuleset = result.ruleset; state.nlpRuleResult = null; state.nlpRuleText = ''; state.nlpConversation = [] }
    state.notice = result.errors.length ? `Rule was not added: ${result.errors.join('; ')}` : 'Rule proposal added to the draft ruleset.'
    render()
  })
  document.querySelector('[data-action="open-release-editor"]')?.addEventListener('click', () => { state.releaseEditorOpen = true; render() })
  document.querySelector('[data-action="close-release-editor"]')?.addEventListener('click', () => { state.releaseEditorOpen = false; render() })
  document.querySelector('[data-action="open-metadata-editor"]')?.addEventListener('click', () => { state.metadataEditorOpen = true; render() })
  document.querySelector('[data-action="close-metadata-editor"]')?.addEventListener('click', () => { state.metadataEditorOpen = false; render() })
  document.querySelector('[data-action="create-metadata-field"]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const result = upsertClassMetadataDefinition(state.release, Object.fromEntries(form), { actor: CATALOG_ADMIN_ROLE })
    if (result.release) { state.release = result.release; state.metadataEditorOpen = false }
    state.notice = result.errors.length ? `Class field was not added: ${result.errors.join('; ')}` : 'Class field added to this draft release.'
    render()
  })
  document.querySelector('[data-action="publish-release"]')?.addEventListener('click', () => {
    const result = publishCatalogRelease(state.release, { actor: CATALOG_ADMIN_ROLE })
    state.notice = result.errors.length ? `Cannot publish: ${result.errors.join('; ')}` : `${state.release.title} is published as an immutable release.`
    if (result.release) state.release = result.release
    render()
  })
  document.querySelector('[data-action="create-release-course"]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const code = String(form.get('code')).trim()
    const result = upsertCatalogCourse(state.release, { id: code, code, title: form.get('title'), credits: Number(form.get('credits')), pricingBasis: form.get('pricingBasis'), metadata: readMetadata(event.currentTarget, 'course') })
    if (result.errors.length) { state.notice = `Course was not added: ${result.errors.join('; ')}`; render(); return }
    state.release = result.release
    const sectionCode = String(form.get('sectionCode') || '').trim()
    if (sectionCode) {
      const sectionResult = upsertCatalogSection(state.release, code, {
        id: `${code}-${sectionCode}`, code: sectionCode, capacity: form.get('capacity') === '' ? undefined : Number(form.get('capacity')), metadata: readMetadata(event.currentTarget, 'section'),
      })
      if (sectionResult.errors.length) { state.notice = `Course added, but section needs attention: ${sectionResult.errors.join('; ')}`; render(); return }
      state.release = sectionResult.release
    }
    state.releaseEditorOpen = false
    state.notice = `${code} was added to the draft release.`
    render()
  })
  document.querySelector('[data-action="open-create"]')?.addEventListener('click', () => { state.createOpen = true; render() })
  document.querySelector('[data-action="close-create"]')?.addEventListener('click', () => { state.createOpen = false; render() })
  document.querySelectorAll('[data-action="select-template"]').forEach((button) => button.addEventListener('click', () => {
    state.selectedTemplateId = button.dataset.templateId
    state.notice = ''
    render()
  }))
  document.querySelector('[data-action="publish-template"]')?.addEventListener('click', () => {
    const template = selectedTemplate()
    const result = publishFixedScheduleTemplate(template, { publishedBy: CATALOG_ADMIN_ROLE })
    if (result.errors.length) {
      state.notice = `Cannot publish: ${result.errors.join('; ')}`
    } else {
      state.templates = state.templates.map((item) => item.id === template.id ? result.template : item)
      state.notice = `${template.title} is published and ready for assignment.`
    }
    render()
  })
  document.querySelectorAll('[data-action="assign-student"]').forEach((button) => button.addEventListener('click', () => {
    const student = students.find((item) => item.id === button.dataset.studentId)
    const result = assignFixedScheduleToStudent({
      template: selectedTemplate(), student, assignedBy: CATALOG_ADMIN_ROLE, assignedAt: `${currentDate}T09:00:00Z`, existingAssignments: state.assignments,
    })
    state.notice = result.errors.length
      ? `Assignment not created: ${result.errors.join('; ')}`
      : `${student.name} has a draft schedule assignment. Registration will validate it next.`
    if (result.assignment) {
      state.assignments = [...state.assignments, result.assignment]
      const workflow = buildFixedScheduleWorkflowDraft({
        assignment: result.assignment,
        createdBy: CATALOG_ADMIN_ROLE,
        registrationWindow: { availableFrom: '2026-08-01T00:00:00Z', availableUntil: '2026-08-31T23:59:59Z' },
      })
      if (workflow.workflowRecord) {
        state.workflowRecords = [...state.workflowRecords, workflow.workflowRecord]
        state.notice = `${student.name} has a draft schedule assignment and a Scheduler workflow draft. It has not been activated or posted.`
      }
    }
    render()
  }))
  document.querySelector('[data-action="add-course"]')?.addEventListener('click', () => {
    state.draft.courses = [...state.draft.courses, { courseId: '', sectionId: '', credits: 3 }]
    render()
  })
  document.querySelectorAll('[data-course-field]').forEach((input) => input.addEventListener('change', () => {
    const index = Number(input.dataset.courseIndex)
    const field = input.dataset.courseField
    state.draft.courses[index] = { ...state.draft.courses[index], [field]: field === 'credits' ? Number(input.value) : input.value }
  }))
  document.querySelector('[data-action="create-template"]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const template = createFixedScheduleTemplate({
      title: form.get('title'), programType: form.get('programType'), termId: form.get('termId'), effectiveFrom: currentDate,
      courses: state.draft.courses, createdBy: CATALOG_ADMIN_ROLE,
    })
    state.templates = [...state.templates, template]
    state.selectedTemplateId = template.id
    state.createOpen = false
    state.draft = { title: '', programType: 'nursing', termId: '2026-fall', courses: [{ courseId: '', sectionId: '', credits: 3 }] }
    state.notice = `${template.title} was created as a draft.`
    render()
  })
}

render()
pittCatalogPrototype.initialize()
