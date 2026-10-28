import { getGradebookFinalizeValidation as getGradebookFinalizeValidationController, hasGradebookEditAccess as hasGradebookEditAccessController, renderGradebookAdvancedTools as renderGradebookAdvancedToolsView } from './gradebook-controller.js'
import { GRADEBOOK_SOURCE_OPTIONS, normalizeGradebookSourceName } from './gradebook-demo.js'
import { privacyComplianceModel, recordsWorkspaceModel } from './portal-data.js'
import { GRADEBOOK_GRADE_OPTIONS, GRADEBOOK_POINTS } from './app-constants.js'
import { getGradebookState } from './root-gradebook.js'
import { getActiveUser } from './schedule-catalog-state.js'
import { renderObjectBadges, renderMetricCards, renderPillRow } from './render-helpers.js'
import { escapeHtml, renderListItems } from './recruiting-editors.js'
import {
  getActiveRolesLabel,
  renderSummaryList,
  renderWorkspaceSection,
  renderPointOfViewSection,
  renderModuleProjectSection,
} from './student-domain.js'

export const renderRecordsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const canEditGradebook = hasGradebookEditAccessController(user)
  const gradebookState = getGradebookState(user.id)
  const gradebookLocked = Boolean(gradebookState.finalized)
  const gradebookEditable = canEditGradebook && !gradebookLocked
  const finalizeValidation = getGradebookFinalizeValidationController(gradebookState)
  const summaryHtml = renderMetricCards(recordsWorkspaceModel.recordSummary, 'records-summary-card', 'records-summary-label')
  const viewHtml = renderPillRow(recordsWorkspaceModel.recordViews)
  const signalHtml = renderPillRow(recordsWorkspaceModel.disclosureSignals)
  const queueHtml = renderListItems(recordsWorkspaceModel.recordQueues)
  const auditHtml = renderListItems(recordsWorkspaceModel.auditControls)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const privacyCapabilityHtml = renderListItems(privacyComplianceModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Returning Student, Registrar',
  })
  const gradebookAssignments = ['All assignments', 'Midterm Exam', 'Lab 3', 'Reading Reflection', 'Final project']
  const gradebookSections = ['All sections', 'Section A', 'Section B', 'Section C']
  const studentSearchText = String(gradebookState.studentSearch || '').trim().toLowerCase()
  const filteredStudents = gradebookState.students.filter((student) => {
    const matchesAssignment = gradebookState.assignment === 'All assignments' || gradebookState.assignment === '' || gradebookState.assignment === 'All assignments'
    const matchesSection = gradebookState.section === 'All sections' || gradebookState.section === '' || gradebookState.section === 'All sections'
    const matchesSearch = !studentSearchText || student.name.toLowerCase().includes(studentSearchText)
    return matchesAssignment && matchesSection && matchesSearch
  })
  const totalStudents = filteredStudents.length
  const gradedStudents = filteredStudents.filter((student) => student.grade).length
  const averageGpaValues = filteredStudents
    .map((student) => GRADEBOOK_POINTS[student.grade])
    .filter((value) => typeof value === 'number')
  const averageGpa = averageGpaValues.length
    ? (averageGpaValues.reduce((sum, value) => sum + value, 0) / averageGpaValues.length).toFixed(2)
    : 'N/A'
  const activeIndex = Math.max(0, Math.min(gradebookState.activeIndex, Math.max(0, filteredStudents.length - 1)))
  const activeStudent = filteredStudents[activeIndex] || gradebookState.students[0] || null
  const gradebookSummaryHtml = renderMetricCards([
    {
      label: 'Roster size',
      value: `${totalStudents}`,
      note: 'Students currently loaded for this class.',
    },
    {
      label: 'Graded',
      value: `${gradedStudents}`,
      note: 'Students with a saved grade value.',
    },
    {
      label: 'Remaining',
      value: `${Math.max(0, totalStudents - gradedStudents)}`,
      note: 'Students still awaiting a grade entry.',
    },
    {
      label: 'Average GPA',
      value: `${averageGpa}`,
      note: 'Computed from A-F scale grades only.',
    },
  ], 'records-summary-card', 'records-summary-label')
  const gradebookRowsHtml = totalStudents
    ? filteredStudents
      .map((student, index) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${index + 1}. ${escapeHtml(student.name)}</h4>
            <span>${escapeHtml(student.grade || 'Pending')}</span>
          </div>
          <p><strong>Source</strong> ${normalizeGradebookSourceName(student.source || 'manual')}</p>
          <p><strong>Assignment</strong> ${escapeHtml(gradebookState.assignment || 'All assignments')}</p>
          <p>${escapeHtml(student.comment || 'No comment yet.')}</p>
        </article>
      `)
      .join('')
    : '<p class="muted">No students match the current teacher portal filters.</p>'
  const gradeOptionsHtml = GRADEBOOK_GRADE_OPTIONS
    .map((grade) => `<option value="${grade}" ${activeStudent?.grade === grade ? 'selected' : ''}>${grade}</option>`)
    .join('')
  const lockStatusText = gradebookLocked
    ? `Finalized${gradebookState.finalizedBy ? ` by ${escapeHtml(gradebookState.finalizedBy)}` : ''}${gradebookState.finalizedAt ? ` on ${new Date(gradebookState.finalizedAt).toLocaleString()}` : ''}`
    : 'Draft (editable)'
  const accessBadgeClass = canEditGradebook ? 'gradebook-access-editable' : 'gradebook-access-readonly'
  const accessBadgeLabel = canEditGradebook ? 'Can edit grades' : 'Read-only grades'
  const auditTrailHtml = gradebookState.lockHistory.length
    ? gradebookState.lockHistory
      .slice()
      .reverse()
      .map((entry) => `
        <article class="gradebook-audit-item">
          <div class="object-card-top">
            <h4>${entry.action === 'finalize' ? 'Finalized' : 'Unlocked'}</h4>
            <span>${entry.timestamp ? new Date(entry.timestamp).toLocaleString() : 'Timestamp unavailable'}</span>
          </div>
          <p><strong>Actor</strong> ${escapeHtml(entry.actor)}</p>
          ${entry.note ? `<p>${escapeHtml(entry.note)}</p>` : ''}
        </article>
      `)
      .join('')
    : '<p class="muted">No finalize or unlock actions recorded yet.</p>'

  return `
    <section class="domain-hero module-hero records-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="records-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel records-panel-block">
        <h3>Protected record views</h3>
        ${viewHtml}
      </div>
      <div class="panel records-panel-block">
        <h3>Disclosure and access signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'records-workspace-panel',
      eyebrow: 'Protected operations',
      title: 'Transcript, attendance, and grade-review queue',
      contentHtml: `
        <div class="panel records-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'records-workspace-panel',
      eyebrow: 'Interactive grading',
      title: 'Teacher -> class -> students grading workflow',
      contentHtml: `
        <section class="records-summary-grid">
          ${gradebookSummaryHtml}
        </section>

        <div class="panel records-panel-block">
          <h3>Teacher portal</h3>
          <div class="gradebook-access-row">
            <span class="workflow-state-badge ${accessBadgeClass}">${accessBadgeLabel}</span>
          </div>
          <div class="info-grid module-grid">
            <label class="scenario-switch">
              <span>Assignment</span>
              <select data-grades-assignment ${gradebookEditable ? '' : 'disabled'}>
                ${gradebookAssignments.map((assignment) => `<option value="${assignment}" ${gradebookState.assignment === assignment ? 'selected' : ''}>${assignment}</option>`).join('')}
              </select>
            </label>
            <label class="scenario-switch">
              <span>Section</span>
              <select data-grades-section ${gradebookEditable ? '' : 'disabled'}>
                ${gradebookSections.map((section) => `<option value="${section}" ${gradebookState.section === section ? 'selected' : ''}>${section}</option>`).join('')}
              </select>
            </label>
            <label class="scenario-switch">
              <span>Student search</span>
              <input data-grades-student-search type="search" value="${escapeHtml(gradebookState.studentSearch || '')}" placeholder="Search student name" ${gradebookEditable ? '' : 'disabled'} />
            </label>
          </div>
          <p><strong>Status</strong> ${lockStatusText}</p>
          <p>${canEditGradebook ? (gradebookLocked ? 'This gradebook is locked. Unlock to edit values.' : 'You can edit and finalize this gradebook.') : 'Read-only view. Only teacher or registrar personas can edit grades.'}</p>
          ${!gradebookLocked && totalStudents > 0 && !finalizeValidation.canFinalize ? `
            <div class="gradebook-warning-block">
              <p><strong>Finalize check</strong> ${finalizeValidation.missingCount} student(s) are missing a grade.</p>
              <p>Missing: ${finalizeValidation.missingNames.join(', ')}${finalizeValidation.hasMoreMissing ? ', ...' : ''}</p>
            </div>
          ` : ''}
          <div class="workflow-template-row">
            <button type="button" class="secondary-button" data-grades-action="export-csv" ${totalStudents ? '' : 'disabled'}>Export grades CSV</button>
            <button type="button" class="secondary-button" data-grades-action="finalize-gradebook" ${canEditGradebook && !gradebookLocked && finalizeValidation.canFinalize ? '' : 'disabled'}>Finalize gradebook</button>
            <button type="button" class="secondary-button" data-grades-action="unlock-gradebook" ${canEditGradebook && gradebookLocked ? '' : 'disabled'}>Unlock gradebook</button>
          </div>
        </div>

        <div class="panel records-panel-block">
          <h3>Finalize and unlock audit trail</h3>
          <div class="catalog-grid compact-catalog-grid">${auditTrailHtml}</div>
        </div>

        <div class="info-grid module-grid">
          <div class="panel records-panel-block">
            <h3>Teacher and class setup</h3>
            <label class="scenario-switch">
              <span>Teacher name</span>
              <input data-grades-teacher type="text" value="${escapeHtml(gradebookState.teacherName)}" placeholder="Ms. Rivera" ${gradebookEditable ? '' : 'disabled'} />
            </label>
            <label class="scenario-switch">
              <span>Class</span>
              <input data-grades-class type="text" value="${escapeHtml(gradebookState.className)}" placeholder="Biology 201 - Period 2" ${gradebookEditable ? '' : 'disabled'} />
            </label>
            <label class="scenario-switch">
              <span>Roster (one student per line)</span>
              <textarea data-grades-roster rows="7" placeholder="Alex Kim&#10;Riya Patel&#10;Noah Green" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.rosterText)}</textarea>
            </label>
            <div class="workflow-template-row">
              <button type="button" class="secondary-button" data-grades-action="save-metadata" ${gradebookEditable ? '' : 'disabled'}>Save teacher + class</button>
              <button type="button" class="secondary-button" data-grades-action="load-roster" ${gradebookEditable ? '' : 'disabled'}>Load roster list</button>
              <button type="button" class="secondary-button" data-grades-action="reset-gradebook" ${gradebookEditable ? '' : 'disabled'}>Reset gradebook</button>
            </div>
          </div>

          <div class="panel records-panel-block">
            <h3>Prompt teacher student-by-student</h3>
            ${activeStudent ? `
              <p><strong>Current student</strong> ${escapeHtml(activeStudent.name)}</p>
              <p><strong>Teacher</strong> ${escapeHtml(gradebookState.teacherName || 'Not set')} · <strong>Class</strong> ${escapeHtml(gradebookState.className || 'Not set')}</p>
              <label class="scenario-switch">
                <span>Grade</span>
                <select data-grades-grade ${gradebookEditable ? '' : 'disabled'}>
                  <option value="">Select grade</option>
                  ${gradeOptionsHtml}
                </select>
              </label>
              <label class="scenario-switch">
                <span>Comment (optional)</span>
                <textarea data-grades-comment rows="4" placeholder="Strong lab participation and clear write-ups." ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(activeStudent.comment || '')}</textarea>
              </label>
              <div class="workflow-template-row">
                <button type="button" class="secondary-button" data-grades-action="previous-student" ${gradebookEditable ? '' : 'disabled'}>Previous</button>
                <button type="button" class="secondary-button" data-grades-action="save-next" data-grades-student-index="${activeIndex}" ${gradebookEditable ? '' : 'disabled'}>Save grade and next student</button>
              </div>
            ` : '<p class="muted">Load students to begin interactive grading prompts.</p>'}
            ${gradebookState.importStatus ? `<p><strong>Status</strong> ${escapeHtml(gradebookState.importStatus)}</p>` : ''}
          </div>
        </div>

        <div class="info-grid module-grid">
          <div class="panel records-panel-block">
            <h3>Demo grade sources</h3>
            <p>Preload realistic grade data from common workflows: AI interview, spreadsheet imports, OCR scans, and legacy Excel records.</p>
            <div class="workflow-template-row">
              ${GRADEBOOK_SOURCE_OPTIONS.map((source) => `
                <button type="button" class="secondary-button" data-grades-demo-source="${source.id}" ${gradebookEditable ? '' : 'disabled'}>${source.label}</button>
              `).join('')}
            </div>
          </div>

          <div class="panel records-panel-block">
            <h3>Import from spreadsheet</h3>
            <p>Upload CSV or TSV with columns like <code>student,grade,comment</code>. Teacher and class columns are optional.</p>
            <label class="scenario-switch">
              <span>Spreadsheet file</span>
              <input data-grades-sheet-file type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values,text/plain" ${gradebookEditable ? '' : 'disabled'} />
            </label>
            <button type="button" class="secondary-button" data-grades-action="import-sheet" ${gradebookEditable ? '' : 'disabled'}>Load spreadsheet grades</button>
          </div>
        </div>

        <div class="info-grid module-grid">
          <div class="panel records-panel-block">
            <h3>Scan document (OCR)</h3>
            <p>Upload a handwritten or printed grading sheet for OCR review, or paste extracted text directly. Expected row format: <code>Student Name - B+ - comment</code>. Verify handwriting-derived values before loading.</p>
            <label class="scenario-switch">
              <span>Scan file (image/text/CSV)</span>
              <input data-grades-ocr-file type="file" accept="image/*,.txt,.csv,.tsv,text/plain,text/csv" ${gradebookEditable ? '' : 'disabled'} />
            </label>
            <div class="workflow-template-row">
              <button type="button" class="secondary-button" data-grades-action="run-ocr-file" ${gradebookEditable ? '' : 'disabled'}>Run OCR and load</button>
            </div>
            <label class="scenario-switch">
              <span>OCR text</span>
              <textarea data-grades-ocr-text rows="7" placeholder="Teacher: Ms. Rivera&#10;Class: Biology 201 - Period 2&#10;Alex Kim - A - Great analysis" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.ocrText)}</textarea>
            </label>
            <button type="button" class="secondary-button" data-grades-action="parse-ocr-text" ${gradebookEditable ? '' : 'disabled'}>Parse OCR text into grades</button>
          </div>

          <div class="panel records-panel-block">
            <h3>Source reference</h3>
            <ul class="policy-list compact-policy-list">
              ${GRADEBOOK_SOURCE_OPTIONS.map((source) => `<li><strong>${source.label}</strong> — ${source.description}</li>`).join('')}
            </ul>
          </div>
        </div>

        ${renderGradebookAdvancedToolsView({ gradebookState, gradebookEditable, escapeHtml })}

        <div class="panel records-panel-block">
          <h3>Student grades</h3>
          <div class="catalog-grid compact-catalog-grid">${gradebookRowsHtml}</div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'records-workspace-panel',
      eyebrow: 'Disclosure discipline',
      title: 'FERPA-aware release and audit controls',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel records-panel-block">
            <h3>Applicable frameworks</h3>
            ${frameworkHtml}
            <p>${privacyComplianceModel.summary}</p>
          </div>
          <div class="panel records-panel-block">
            <h3>Control capabilities</h3>
            <ul class="policy-list compact-policy-list">${privacyCapabilityHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'records-workspace-panel',
      eyebrow: 'Audit posture',
      title: 'Traceability without breaking protected-record boundaries',
      contentHtml: `
        <div class="panel records-panel-block">
          <ul class="policy-list compact-policy-list">${auditHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'records-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power records access, knowledge, and disclosure workflows',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'records-workspace-panel',
      title: 'Records and disclosure questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

export const renderTeacherPortalPage = (user = getActiveUser()) => {
  const canEditGradebook = hasGradebookEditAccessController(user)
  const gradebookState = getGradebookState(user.id)
  const gradebookLocked = Boolean(gradebookState.finalized)
  const gradebookEditable = canEditGradebook && !gradebookLocked
  const finalizeValidation = getGradebookFinalizeValidationController(gradebookState)
  const totalStudents = gradebookState.students.length
  const gradedStudents = gradebookState.students.filter((student) => student.grade).length
  const averageGpaValues = gradebookState.students
    .map((student) => GRADEBOOK_POINTS[student.grade])
    .filter((value) => typeof value === 'number')
  const averageGpa = averageGpaValues.length
    ? (averageGpaValues.reduce((sum, value) => sum + value, 0) / averageGpaValues.length).toFixed(2)
    : 'N/A'
  const activeIndex = Math.max(0, Math.min(gradebookState.activeIndex, Math.max(0, totalStudents - 1)))
  const activeStudent = gradebookState.students[activeIndex] || null
  const gradebookAssignments = ['All assignments', 'Midterm Exam', 'Lab 3', 'Reading Reflection', 'Final project']
  const gradebookSections = ['All sections', 'Section A', 'Section B', 'Section C']
  const studentSearchText = String(gradebookState.studentSearch || '').trim().toLowerCase()
  const filteredStudents = gradebookState.students.filter((student) => {
    const matchesSearch = !studentSearchText || student.name.toLowerCase().includes(studentSearchText)
    const matchesAssignment = gradebookState.assignment === 'All assignments' || gradebookState.assignment === '' || gradebookState.assignment === undefined
    const matchesSection = gradebookState.section === 'All sections' || gradebookState.section === '' || gradebookState.section === undefined
    return matchesAssignment && matchesSection && matchesSearch
  })
  const gradebookSummaryHtml = renderMetricCards([
    {
      label: 'Roster size',
      value: `${filteredStudents.length}`,
      note: 'Students currently visible for this assignment view.',
    },
    {
      label: 'Graded',
      value: `${filteredStudents.filter((student) => student.grade).length}`,
      note: 'Students with a saved grade value.',
    },
    {
      label: 'Remaining',
      value: `${Math.max(0, filteredStudents.length - filteredStudents.filter((student) => student.grade).length)}`,
      note: 'Students still awaiting a grade entry.',
    },
    {
      label: 'Average GPA',
      value: `${averageGpa}`,
      note: 'Computed from A-F grades only.',
    },
  ], 'records-summary-card', 'records-summary-label')
  const gradeOptionsHtml = GRADEBOOK_GRADE_OPTIONS
    .map((grade) => `<option value="${grade}" ${activeStudent?.grade === grade ? 'selected' : ''}>${grade}</option>`)
    .join('')
  const lockStatusText = gradebookLocked
    ? `Finalized${gradebookState.finalizedBy ? ` by ${escapeHtml(gradebookState.finalizedBy)}` : ''}${gradebookState.finalizedAt ? ` on ${new Date(gradebookState.finalizedAt).toLocaleString()}` : ''}`
    : 'Draft (editable)'
  const accessBadgeClass = canEditGradebook ? 'gradebook-access-editable' : 'gradebook-access-readonly'
  const accessBadgeLabel = canEditGradebook ? 'Can edit grades' : 'Read-only grades'
  const auditTrailHtml = gradebookState.lockHistory.length
    ? gradebookState.lockHistory
      .slice()
      .reverse()
      .map((entry) => `
        <article class="gradebook-audit-item">
          <div class="object-card-top">
            <h4>${entry.action === 'finalize' ? 'Finalized' : 'Unlocked'}</h4>
            <span>${entry.timestamp ? new Date(entry.timestamp).toLocaleString() : 'Timestamp unavailable'}</span>
          </div>
          <p><strong>Actor</strong> ${escapeHtml(entry.actor)}</p>
          ${entry.note ? `<p>${escapeHtml(entry.note)}</p>` : ''}
        </article>
      `)
      .join('')
    : '<p class="muted">No finalize or unlock actions recorded yet.</p>'
  const gradebookRowsHtml = filteredStudents.length
    ? filteredStudents
      .map((student, index) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${index + 1}. ${escapeHtml(student.name)}</h4>
            <span>${escapeHtml(student.grade || 'Pending')}</span>
          </div>
          <p><strong>Source</strong> ${normalizeGradebookSourceName(student.source || 'manual')}</p>
          <p><strong>Assignment</strong> ${escapeHtml(gradebookState.assignment || 'All assignments')}</p>
          <p>${escapeHtml(student.comment || 'No comment yet.')}</p>
        </article>
      `)
      .join('')
    : '<p class="muted">No students match the current teacher portal filters.</p>'

  return `
    <section class="domain-hero module-hero records-hero">
      <p class="eyebrow accent">Teacher portal</p>
      <h3>Instructor gradebook</h3>
      <p>Manage class records, assignment scoring, and communication with students from a dedicated teacher workspace.</p>
      <div class="object-badge-row">${renderObjectBadges(['person', 'organization'])}</div>
    </section>

    <section class="records-summary-grid">
      ${gradebookSummaryHtml}
    </section>

    <div class="panel records-panel-block">
      <h3>Teacher portal</h3>
      <div class="gradebook-access-row">
        <span class="workflow-state-badge ${accessBadgeClass}">${accessBadgeLabel}</span>
      </div>
      <div class="info-grid module-grid">
        <label class="scenario-switch">
          <span>Assignment</span>
          <select data-grades-assignment ${gradebookEditable ? '' : 'disabled'}>
            ${gradebookAssignments.map((assignment) => `<option value="${assignment}" ${gradebookState.assignment === assignment ? 'selected' : ''}>${assignment}</option>`).join('')}
          </select>
        </label>
        <label class="scenario-switch">
          <span>Section</span>
          <select data-grades-section ${gradebookEditable ? '' : 'disabled'}>
            ${gradebookSections.map((section) => `<option value="${section}" ${gradebookState.section === section ? 'selected' : ''}>${section}</option>`).join('')}
          </select>
        </label>
        <label class="scenario-switch">
          <span>Student search</span>
          <input data-grades-student-search type="search" value="${escapeHtml(gradebookState.studentSearch || '')}" placeholder="Search student name" ${gradebookEditable ? '' : 'disabled'} />
        </label>
      </div>
      <p><strong>Status</strong> ${lockStatusText}</p>
      <p>${canEditGradebook ? (gradebookLocked ? 'This gradebook is locked. Unlock to edit values.' : 'You can edit and finalize this gradebook.') : 'Read-only view. Only teacher or registrar personas can edit grades.'}</p>
      ${!gradebookLocked && filteredStudents.length > 0 && !finalizeValidation.canFinalize ? `
        <div class="gradebook-warning-block">
          <p><strong>Finalize check</strong> ${finalizeValidation.missingCount} student(s) are missing a grade.</p>
          <p>Missing: ${finalizeValidation.missingNames.join(', ')}${finalizeValidation.hasMoreMissing ? ', ...' : ''}</p>
        </div>
      ` : ''}
      <div class="workflow-template-row">
        <button type="button" class="secondary-button" data-grades-action="export-csv" ${filteredStudents.length ? '' : 'disabled'}>Export grades CSV</button>
        <button type="button" class="secondary-button" data-grades-action="finalize-gradebook" ${canEditGradebook && !gradebookLocked && finalizeValidation.canFinalize ? '' : 'disabled'}>Finalize gradebook</button>
        <button type="button" class="secondary-button" data-grades-action="unlock-gradebook" ${canEditGradebook && gradebookLocked ? '' : 'disabled'}>Unlock gradebook</button>
      </div>
    </div>

    <div class="info-grid module-grid">
      <div class="panel records-panel-block">
        <h3>Teacher and class setup</h3>
        <label class="scenario-switch">
          <span>Teacher name</span>
          <input data-grades-teacher type="text" value="${escapeHtml(gradebookState.teacherName)}" placeholder="Ms. Rivera" ${gradebookEditable ? '' : 'disabled'} />
        </label>
        <label class="scenario-switch">
          <span>Class</span>
          <input data-grades-class type="text" value="${escapeHtml(gradebookState.className)}" placeholder="Biology 201 - Period 2" ${gradebookEditable ? '' : 'disabled'} />
        </label>
        <label class="scenario-switch">
          <span>Roster (one student per line)</span>
          <textarea data-grades-roster rows="7" placeholder="Alex Kim&#10;Riya Patel&#10;Noah Green" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.rosterText)}</textarea>
        </label>
        <div class="workflow-template-row">
          <button type="button" class="secondary-button" data-grades-action="save-metadata" ${gradebookEditable ? '' : 'disabled'}>Save teacher + class</button>
          <button type="button" class="secondary-button" data-grades-action="load-roster" ${gradebookEditable ? '' : 'disabled'}>Load roster list</button>
          <button type="button" class="secondary-button" data-grades-action="reset-gradebook" ${gradebookEditable ? '' : 'disabled'}>Reset gradebook</button>
        </div>
      </div>

      <div class="panel records-panel-block">
        <h3>Prompt teacher student-by-student</h3>
        ${activeStudent ? `
          <p><strong>Current student</strong> ${escapeHtml(activeStudent.name)}</p>
          <p><strong>Teacher</strong> ${escapeHtml(gradebookState.teacherName || 'Not set')} · <strong>Class</strong> ${escapeHtml(gradebookState.className || 'Not set')}</p>
          <label class="scenario-switch">
            <span>Grade</span>
            <select data-grades-grade ${gradebookEditable ? '' : 'disabled'}>
              <option value="">Select grade</option>
              ${gradeOptionsHtml}
            </select>
          </label>
          <label class="scenario-switch">
            <span>Comment (optional)</span>
            <textarea data-grades-comment rows="4" placeholder="Strong lab participation and clear write-ups." ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(activeStudent.comment || '')}</textarea>
          </label>
          <div class="workflow-template-row">
            <button type="button" class="secondary-button" data-grades-action="previous-student" ${gradebookEditable ? '' : 'disabled'}>Previous</button>
            <button type="button" class="secondary-button" data-grades-action="save-next" data-grades-student-index="${activeIndex}" ${gradebookEditable ? '' : 'disabled'}>Save grade and next student</button>
          </div>
        ` : '<p class="muted">Load students to begin interactive grading prompts.</p>'}
        ${gradebookState.importStatus ? `<p><strong>Status</strong> ${escapeHtml(gradebookState.importStatus)}</p>` : ''}
      </div>
    </div>

    <div class="info-grid module-grid">
      <div class="panel records-panel-block">
        <h3>Demo grade sources</h3>
        <p>Preload realistic grade data from common workflows: AI interview, spreadsheet imports, OCR scans, and legacy Excel records.</p>
        <div class="workflow-template-row">
          ${GRADEBOOK_SOURCE_OPTIONS.map((source) => `
            <button type="button" class="secondary-button" data-grades-demo-source="${source.id}" ${gradebookEditable ? '' : 'disabled'}>${source.label}</button>
          `).join('')}
        </div>
      </div>

      <div class="panel records-panel-block">
        <h3>Import from spreadsheet</h3>
        <p>Upload CSV or TSV with columns like <code>student,grade,comment</code>. Teacher and class columns are optional.</p>
        <label class="scenario-switch">
          <span>Spreadsheet file</span>
          <input data-grades-sheet-file type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values,text/plain" ${gradebookEditable ? '' : 'disabled'} />
        </label>
        <button type="button" class="secondary-button" data-grades-action="import-sheet" ${gradebookEditable ? '' : 'disabled'}>Load spreadsheet grades</button>
      </div>
    </div>

    <div class="info-grid module-grid">
      <div class="panel records-panel-block">
        <h3>Scan document (OCR)</h3>
        <p>Upload a handwritten or printed grading sheet for OCR review, or paste extracted text directly. Expected row format: <code>Student Name - B+ - comment</code>. Verify handwriting-derived values before loading.</p>
        <label class="scenario-switch">
          <span>Scan file (image/text/CSV)</span>
          <input data-grades-ocr-file type="file" accept="image/*,.txt,.csv,.tsv,text/plain,text/csv" ${gradebookEditable ? '' : 'disabled'} />
        </label>
        <div class="workflow-template-row">
          <button type="button" class="secondary-button" data-grades-action="run-ocr-file" ${gradebookEditable ? '' : 'disabled'}>Run OCR and load</button>
        </div>
        <label class="scenario-switch">
          <span>OCR text</span>
          <textarea data-grades-ocr-text rows="7" placeholder="Teacher: Ms. Rivera&#10;Class: Biology 201 - Period 2&#10;Alex Kim - A - Great analysis" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.ocrText)}</textarea>
        </label>
        <button type="button" class="secondary-button" data-grades-action="parse-ocr-text" ${gradebookEditable ? '' : 'disabled'}>Parse OCR text into grades</button>
      </div>

      <div class="panel records-panel-block">
        <h3>Source reference</h3>
        <ul class="policy-list compact-policy-list">
          ${GRADEBOOK_SOURCE_OPTIONS.map((source) => `<li><strong>${source.label}</strong> — ${source.description}</li>`).join('')}
        </ul>
      </div>
    </div>

    ${renderGradebookAdvancedToolsView({ gradebookState, gradebookEditable, escapeHtml })}

    <div class="panel records-panel-block">
      <h3>Student grades</h3>
      <div class="catalog-grid compact-catalog-grid">${gradebookRowsHtml}</div>
    </div>

    <div class="panel records-panel-block">
      <h3>Finalize and unlock audit trail</h3>
      <div class="catalog-grid compact-catalog-grid">${auditTrailHtml}</div>
    </div>
  `
}
