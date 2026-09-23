import '@highered/shared-personalization/tokens.css'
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
import { buildDegreeAuditFlowDesign, createDegreeAuditFlowDesignerHost } from './degree-audit-flow.js'
import { createAuditRuleTemplate } from './tiered-audit.js'
import {
  createBrowserDegreeAuditArchiveStore,
  createDegreeAuditRuleset,
  exportDegreeAuditRulesetArchive,
  lockDegreeAuditRuleset,
} from './degree-audit-rulesets.js'
import { applyDegreeAuditRuleProposal, interpretDegreeAuditRuleLanguage } from './rule-authoring-nlp.js'
import { html, toHtml } from '@highered/shared-ui'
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
  requirements: [{ id: 'science-credit', label: 'Science credit', type: 'rule', rule: { type: 'counter_minimum', counterId: 'science', metric: 'credits', minimum: 3 } }],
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
const auditArchiveStore = createBrowserDegreeAuditArchiveStore()
const downloadAuditArchive = (archive) => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${archive.ruleset.id}-v${archive.ruleset.version}.json`
  link.click()
  URL.revokeObjectURL(url)
}

const students = [
  { id: 'priya-shah', name: 'Priya Shah', academicProfile: { program: 'BSN', cohortIds: ['cohort-12'] } },
  { id: 'morgan-cole', name: 'Morgan Cole', studentType: 'continuing_education' },
  { id: 'jordan-kim', name: 'Jordan Kim', academicProfile: { program: 'Psychology', cohortIds: ['cohort-12'] } },
]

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
  auditRuleset: createDegreeAuditRuleset({
    id: 'studio-core-v1', title: 'Studio Core rules', institutionId: 'studio', catalogReleaseId: auditCatalogSnapshot.id,
    catalogReleaseSnapshot: auditCatalogSnapshot, academicPlans: [auditFlowPlan], ruleTemplates: auditRuleTemplates,
    metadata: { ownerRole: CATALOG_ADMIN_ROLE, purpose: 'Audit Flow preview' }, createdBy: CATALOG_ADMIN_ROLE,
  }),
  auditArchive: null,
  nlpRuleText: '',
  nlpRuleResult: null,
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

const renderAuditFlow = () => {
  const flow = buildDegreeAuditFlowDesign({ academicPlan: state.auditRuleset.academicPlans[0], ruleTemplates: state.auditRuleset.ruleTemplates }).flow
  const host = createDegreeAuditFlowDesignerHost(flow)
  const validationErrors = host.validate()
  const preview = host.previewTranscript({ attempts: auditPreviewAttempts, catalogCourses: auditPreviewCatalog })
  const selectedTrace = preview.traces.find((trace) => trace.courseId === state.selectedAuditCourseId) || preview.traces[0]
  const ruleset = state.auditRuleset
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
      <div class="flow-canvas" aria-label="Degree Audit flow">
        ${flow.nodes.map((flowNode) => html`<div class="flow-node flow-node-${flowNode.type}"><span>${flowNode.type}</span><strong>${flowNode.label}</strong></div>`)}
      </div>
      <form class="nlp-rule-window" data-action="interpret-rule">
        <label>Write a rule in plain language<textarea name="ruleText" ${ruleset.state === 'locked' ? 'disabled' : ''} placeholder="e.g. Require 2 Science classes">${state.nlpRuleText}</textarea></label>
        <p class="muted">One rule at a time: category quantity, total/failed credits, overall or scoped GPA, grade threshold, or a known course.</p>
        <div class="actions"><button type="submit" ${ruleset.state === 'locked' ? 'disabled' : ''}>Preview rule</button>${state.nlpRuleResult?.proposal ? html`<button type="button" class="quiet-button" data-action="apply-nlp-rule">Add to draft</button>` : ''}</div>
        ${state.nlpRuleResult?.proposal ? html`<p class="nlp-result">Proposed: ${state.nlpRuleResult.proposal.label}</p>` : state.nlpRuleResult?.clarification ? html`<p class="nlp-result">${state.nlpRuleResult.clarification}</p>` : ''}
      </form>
      <section class="trace-panel">
        <div><h3>Transcript preview</h3><p class="muted">Choose an entry to see its counter branches. This preview is read-only.</p></div>
        <div class="trace-choices">${auditPreviewAttempts.map((attempt) => html`<button type="button" class="trace-choice ${attempt.courseId === selectedTrace?.courseId ? 'is-selected' : ''}" data-action="preview-audit-entry" data-course-id="${attempt.courseId}">${attempt.courseId} · ${attempt.grade}</button>`)}</div>
        ${selectedTrace ? html`<div class="trace-result"><strong>${selectedTrace.courseId}</strong>${selectedTrace.routes.map((route) => html`<span class="trace-route ${route.branch === 'included' ? 'is-included' : ''}">${route.counterId}: ${route.branch}</span>`)}</div>` : ''}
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
          <h1>${state.activeView === 'content' ? 'Catalog content' : state.activeView === 'schedules' ? 'Fixed schedules' : state.activeView === 'audit' ? 'Audit flow' : 'Pitt catalog prototype'}</h1>
          <p class="muted">${state.activeView === 'content' ? 'Build the release students and planners will read. Publish only when the review is complete.' : state.activeView === 'schedules' ? 'Assign a prescribed Nursing or Continuing Education schedule. Registration confirms the final result.' : state.activeView === 'audit' ? 'Inspect the degree-audit decision path before a policy is used for student progress.' : 'Browse the Pitt preprocessed catalog, retrieve cited knowledge, and inspect source administration gates.'}</p>
        </div>
        ${state.activeView === 'schedules' ? html`<button type="button" data-action="open-create">Create schedule</button>` : ''}
      </header>

      ${catalogInstallation ? html`<p class="setup-context">Configured for ${catalogInstallation.configuration.firstTerm || 'the selected term'} · catalog release remains ${catalogInstallation.installation.resources.catalogReleaseState || 'draft'}.</p>` : ''}

      ${state.notice ? html`<p class="notice" role="status">${state.notice}</p>` : ''}

      <nav class="studio-tabs" aria-label="Catalog Studio views">
        <button type="button" class="tab ${state.activeView === 'content' ? 'is-selected' : ''}" data-action="show-content">Content</button>
        <button type="button" class="tab ${state.activeView === 'pitt' ? 'is-selected' : ''}" data-action="show-pitt">Pitt catalog</button>
        <button type="button" class="tab ${state.activeView === 'schedules' ? 'is-selected' : ''}" data-action="show-schedules">Fixed schedules</button>
        <button type="button" class="tab ${state.activeView === 'audit' ? 'is-selected' : ''}" data-action="show-audit">Audit flow</button>
      </nav>

      ${state.activeView === 'content' ? renderRelease() : ''}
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
  document.querySelector('[data-action="show-pitt"]')?.addEventListener('click', () => { state.activeView = 'pitt'; state.notice = ''; render() })
  document.querySelector('[data-action="show-schedules"]')?.addEventListener('click', () => { state.activeView = 'schedules'; state.notice = ''; render() })
  document.querySelector('[data-action="show-audit"]')?.addEventListener('click', () => { state.activeView = 'audit'; state.notice = ''; render() })
  if (state.activeView === 'pitt') pittCatalogPrototype.bindEvents()
  document.querySelectorAll('[data-action="preview-audit-entry"]').forEach((button) => button.addEventListener('click', () => {
    state.selectedAuditCourseId = button.dataset.courseId
    render()
  }))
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
    state.nlpRuleText = new FormData(event.currentTarget).get('ruleText')
    state.nlpRuleResult = interpretDegreeAuditRuleLanguage({ message: state.nlpRuleText, ruleset: state.auditRuleset })
    render()
  })
  document.querySelector('[data-action="apply-nlp-rule"]')?.addEventListener('click', () => {
    const result = applyDegreeAuditRuleProposal(state.auditRuleset, state.nlpRuleResult?.proposal, { actor: CATALOG_ADMIN_ROLE })
    if (result.ruleset) { state.auditRuleset = result.ruleset; state.nlpRuleResult = null; state.nlpRuleText = '' }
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
