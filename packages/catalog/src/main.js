import '@highered/shared-personalization/tokens.css'
import './style.css'
import {
  assignFixedScheduleToStudent,
  createFixedScheduleTemplate,
  getAssignableFixedSchedules,
  publishFixedScheduleTemplate,
} from './fixed-schedules.js'
import { buildFixedScheduleWorkflowDraft } from './scheduler-workflows.js'
import { html, toHtml } from '@highered/shared-ui'
import { createBrowserInstallationRegistry } from '@highered/setup-orchestrator'

const app = document.querySelector('#app')
const currentDate = '2026-09-01'
const catalogInstallation = createBrowserInstallationRegistry().getActiveModule('catalog')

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
  createdBy: 'Registrar office',
}), { publishedBy: 'Registrar office' }).template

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
  createdBy: 'Continuing education office',
})

const state = {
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

const selectedTemplate = () => state.templates.find((template) => template.id === state.selectedTemplateId) || state.templates[0]
const eligibleStudents = (template) => getAssignableFixedSchedules({ templates: [template], termId: template.termId, at: currentDate })
  ? students.filter((student) => getAssignableFixedSchedules({ templates: [template], student, termId: template.termId, at: currentDate }).length)
  : []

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
          <h1>Fixed schedules</h1>
          <p class="muted">Assign a prescribed Nursing or Continuing Education schedule. Registration confirms the final result.</p>
        </div>
        <button type="button" data-action="open-create">Create schedule</button>
      </header>

      ${catalogInstallation ? html`<p class="setup-context">Configured for ${catalogInstallation.configuration.firstTerm || 'the selected term'} · catalog release remains ${catalogInstallation.installation.resources.catalogReleaseState || 'draft'}.</p>` : ''}

      ${state.notice ? html`<p class="notice" role="status">${state.notice}</p>` : ''}

      <div class="studio-grid">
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
    </section>
  `)
  bindEvents()
}

const bindEvents = () => {
  document.querySelector('[data-action="open-create"]')?.addEventListener('click', () => { state.createOpen = true; render() })
  document.querySelector('[data-action="close-create"]')?.addEventListener('click', () => { state.createOpen = false; render() })
  document.querySelectorAll('[data-action="select-template"]').forEach((button) => button.addEventListener('click', () => {
    state.selectedTemplateId = button.dataset.templateId
    state.notice = ''
    render()
  }))
  document.querySelector('[data-action="publish-template"]')?.addEventListener('click', () => {
    const template = selectedTemplate()
    const result = publishFixedScheduleTemplate(template, { publishedBy: 'Catalog administrator' })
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
      template: selectedTemplate(), student, assignedBy: 'Catalog administrator', assignedAt: `${currentDate}T09:00:00Z`, existingAssignments: state.assignments,
    })
    state.notice = result.errors.length
      ? `Assignment not created: ${result.errors.join('; ')}`
      : `${student.name} has a draft schedule assignment. Registration will validate it next.`
    if (result.assignment) {
      state.assignments = [...state.assignments, result.assignment]
      const workflow = buildFixedScheduleWorkflowDraft({
        assignment: result.assignment,
        createdBy: 'Catalog administrator',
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
      courses: state.draft.courses, createdBy: 'Catalog administrator',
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
