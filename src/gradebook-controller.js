/** Gradebook normalization, intake, analysis, and view helpers. */

import {
  GRADE_ENTRY_METHODS,
  applyDefaultGradeWithExceptions,
  buildCurvePreview,
  buildRelativeUnderstandingIndex,
} from './gradebook-demo.js'

export const GRADEBOOK_GRADE_OPTIONS = Object.freeze(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F', 'P', 'NP', 'I'])
export const GRADEBOOK_POINTS = Object.freeze({ A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, 'D-': 0.7, F: 0 })

const normalizeStudent = (student = {}, index = 0) => {
  const grade = String(student.grade || '').trim().toUpperCase()
  return {
    id: String(student.id || `student-${index + 1}`),
    name: String(student.name || '').trim(),
    grade: GRADEBOOK_GRADE_OPTIONS.includes(grade) ? grade : '',
    comment: String(student.comment || '').trim(),
    source: String(student.source || 'manual'),
  }
}

const normalizeAuditEntry = (entry = {}, index = 0) => {
  const action = String(entry.action || '').trim().toLowerCase()
  if (!['finalize', 'unlock'].includes(action)) return null
  return {
    id: String(entry.id || `${action}-${entry.timestamp || index + 1}`), action,
    timestamp: String(entry.timestamp || '').trim(), actor: String(entry.actor || '').trim() || 'Unknown', note: String(entry.note || '').trim(),
  }
}

export const normalizeGradebookState = (state = {}) => {
  const students = Array.isArray(state.students) ? state.students.map(normalizeStudent).filter((student) => student.name) : []
  const activeIndexRaw = Number.parseInt(state.activeIndex, 10)
  return {
    teacherName: String(state.teacherName || '').trim(), className: String(state.className || '').trim(),
    assignment: String(state.assignment || 'All assignments').trim() || 'All assignments', section: String(state.section || 'All sections').trim() || 'All sections',
    studentSearch: String(state.studentSearch || '').trim(), rosterText: String(state.rosterText || '').trim(), ocrText: String(state.ocrText || '').trim(), voiceText: String(state.voiceText || '').trim().slice(0, 8000),
    defaultGrade: GRADEBOOK_GRADE_OPTIONS.includes(String(state.defaultGrade || '').trim().toUpperCase()) ? String(state.defaultGrade).trim().toUpperCase() : 'B',
    defaultComment: String(state.defaultComment || '').trim().slice(0, 1200), defaultExceptionsText: String(state.defaultExceptionsText || '').trim().slice(0, 8000),
    curveAdjustment: Math.max(-1, Math.min(1, Number.parseFloat(state.curveAdjustment) || 0.3)), importStatus: String(state.importStatus || '').trim(),
    finalized: Boolean(state.finalized), finalizedAt: String(state.finalizedAt || '').trim(), finalizedBy: String(state.finalizedBy || '').trim(),
    lockHistory: Array.isArray(state.lockHistory) ? state.lockHistory.map(normalizeAuditEntry).filter(Boolean).slice(-25) : [],
    students, activeIndex: Number.isNaN(activeIndexRaw) ? 0 : Math.max(0, Math.min(activeIndexRaw, Math.max(0, students.length - 1))),
  }
}

export const appendGradebookAuditEntry = (state = {}, entry = {}) => ({
  ...state,
  lockHistory: [...(Array.isArray(state.lockHistory) ? state.lockHistory : []), {
    id: String(entry.id || `${String(entry.action || 'event').replace(/[^a-z0-9_-]/gi, '')}-${Date.now()}`),
    action: String(entry.action || '').trim().toLowerCase(), timestamp: String(entry.timestamp || new Date().toISOString()).trim(),
    actor: String(entry.actor || '').trim() || 'Unknown', note: String(entry.note || '').trim(),
  }].slice(-25),
})

const parseCsvLine = (line = '') => {
  const values = []; let current = ''; let inQuotes = false
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]
    if (character === '"') { if (inQuotes && line[index + 1] === '"') { current += '"'; index += 1 } else inQuotes = !inQuotes; continue }
    if (character === ',' && !inQuotes) { values.push(current.trim()); current = ''; continue }
    current += character
  }
  values.push(current.trim()); return values
}

export const parseDelimitedGradeRows = (rawText = '', source = 'spreadsheet') => {
  const lines = String(rawText).split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (!lines.length) return []
  const delimiter = lines[0].includes('\t') ? '\t' : ','
  const rows = lines.map((line) => delimiter === '\t' ? line.split('\t').map((value) => value.trim()) : parseCsvLine(line))
  const header = rows[0].map((value) => value.toLowerCase())
  const studentIndex = header.findIndex((value) => ['student', 'student_name', 'name'].includes(value))
  const gradeIndex = header.findIndex((value) => ['grade', 'score', 'mark'].includes(value))
  const commentIndex = header.findIndex((value) => ['comment', 'comments', 'note', 'notes', 'feedback'].includes(value))
  const hasHeader = studentIndex >= 0 || gradeIndex >= 0 || commentIndex >= 0
  return rows.slice(hasHeader ? 1 : 0).flatMap((row) => {
    const name = String(row[studentIndex >= 0 ? studentIndex : 0] || '').trim()
    const grade = String(row[gradeIndex >= 0 ? gradeIndex : 1] || '').trim().toUpperCase()
    return name ? [{ name, grade: GRADEBOOK_GRADE_OPTIONS.includes(grade) ? grade : '', comment: String(row[commentIndex >= 0 ? commentIndex : 2] || '').trim(), source }] : []
  })
}

export const parseOcrGradeRows = (rawText = '') => {
  const lines = String(rawText).split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const pattern = '(A\\+|A-|A|B\\+|B-|B|C\\+|C-|C|D\\+|D-|D|F|P|NP|I|INCOMPLETE)'
  const rowPattern = new RegExp(`^(?:\\d+[.)]\\s*)?(.+?)\\s*[|,:;-]\\s*${pattern}(?:\\s*[|,:;-]\\s*(.*))?$`, 'i')
  const looseRowPattern = new RegExp(`^(?:\\d+[.)]\\s*)?(.+?)\\s+${pattern}(?:\\s+(.*))?$`, 'i')
  let teacherName = ''; let className = ''; const rows = []
  lines.forEach((line) => {
    const lower = line.toLowerCase()
    if (lower.startsWith('teacher:')) { teacherName = line.split(':').slice(1).join(':').trim(); return }
    if (lower.startsWith('class:') || lower.startsWith('course:')) { className = line.split(':').slice(1).join(':').trim(); return }
    const match = line.match(rowPattern) || line.match(looseRowPattern)
    if (!match) return
    const grade = String(match[2] || '').toUpperCase() === 'INCOMPLETE' ? 'I' : String(match[2] || '').toUpperCase()
    if (match[1]?.trim() && GRADEBOOK_GRADE_OPTIONS.includes(grade)) rows.push({ name: match[1].trim(), grade, comment: String(match[3] || '').trim(), source: 'ocr' })
  })
  return { teacherName, className, rows: rows.length ? rows : parseDelimitedGradeRows(rawText, 'ocr') }
}

export const mergeGradebookRows = (existingStudents = [], incomingRows = []) => {
  if (!existingStudents.length) return incomingRows.map((row, index) => ({ id: row.id || `student-${index + 1}`, ...row }))
  const incoming = new Map(incomingRows.map((row) => [String(row.name || '').trim().toLowerCase(), row])); const seen = new Set()
  const merged = existingStudents.map((student) => { const key = String(student.name || '').trim().toLowerCase(); const update = incoming.get(key); if (!update) return student; seen.add(key); return { ...student, grade: update.grade, comment: update.comment, source: update.source } })
  incomingRows.filter((row) => !seen.has(String(row.name || '').trim().toLowerCase())).forEach((row, index) => merged.push({ id: row.id || `imported-${index + 1}`, ...row }))
  return merged
}

export const readFileAsText = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || '')); reader.onerror = () => reject(reader.error || new Error('Unable to read file.')); reader.readAsText(file) })

export const runOcrForFile = async (file) => {
  if (!file) return ''
  if (file.type.startsWith('text/') || /\.(csv|tsv)$/i.test(file.name)) return readFileAsText(file)
  if (file.type === 'application/pdf') throw new Error('PDF OCR is not supported in-browser yet. Export text from your scanner and paste it below.')
  if (!file.type.startsWith('image/')) throw new Error('Use an image, text, CSV, or TSV file for grade import.')
  const tesseract = await import('tesseract.js'); const { data } = await tesseract.recognize(file, 'eng'); return String(data?.text || '')
}

export const hasGradebookEditAccess = (user = {}) => {
  const roles = Array.isArray(user.roles) ? user.roles : []; const persona = String(user.persona || '').toLowerCase()
  return roles.includes('educator') || roles.includes('institution-admin') || persona.includes('teacher') || persona.includes('registrar')
}

export const getGradebookFinalizeValidation = (state = {}) => {
  const missing = (state.students || []).filter((student) => !String(student.grade || '').trim())
  return { canFinalize: Boolean(state.students?.length) && !missing.length, missingCount: missing.length, missingNames: missing.slice(0, 6).map((student) => student.name), hasMoreMissing: missing.length > 6 }
}

const escapeCsvField = (value = '') => /[",\n]/.test(String(value)) ? `"${String(value).replace(/"/g, '""')}"` : String(value)
export const serializeGradebookCsv = (state = {}) => ['teacher,class,student,grade,comment,source', ...(state.students || []).map((student) => [state.teacherName || '', state.className || '', student.name || '', student.grade || '', student.comment || '', student.source || ''].map(escapeCsvField).join(','))].join('\n')

export const renderGradebookAdvancedTools = ({ gradebookState, gradebookEditable, escapeHtml }) => {
  const relativeIndex = buildRelativeUnderstandingIndex(gradebookState.students); const curvePreview = buildCurvePreview({ students: gradebookState.students, adjustment: gradebookState.curveAdjustment })
  const gradeOptions = GRADEBOOK_GRADE_OPTIONS.map((grade) => `<option value="${grade}" ${gradebookState.defaultGrade === grade ? 'selected' : ''}>${grade}</option>`).join('')
  const sample = curvePreview.changes.slice(0, 3).map((change) => `${escapeHtml(change.name)}: ${escapeHtml(change.from)} → ${escapeHtml(change.to)}`).join(' · ')
  return `<div class="gradebook-method-intro"><div><p class="eyebrow">Multiple entry methods</p><h3>Capture grades the way work actually gets graded—then review before records change.</h3><p>Every method preserves its source and ends in a teacher-controlled record. Voice and handwriting are capture aids, not autonomous grading.</p></div><div class="gradebook-method-pills">${GRADE_ENTRY_METHODS.map((method) => `<span>${escapeHtml(method.label)}</span>`).join('')}</div></div><div class="gradebook-method-grid"><section><p class="eyebrow">Voice call-and-response</p><h4>Review a transcript, then load it</h4><p>Say or paste one line per learner: <code>Ava Chen | A- | concise feedback</code>. Microphone capture is optional and the transcript remains editable.</p><label class="scenario-switch"><span>Reviewed transcript</span><textarea data-grades-voice-text rows="6" placeholder="Ava Chen | A- | Strong lab synthesis&#10;Marcus Hill | B+ | Revise citations" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.voiceText)}</textarea></label><div class="workflow-template-row"><button type="button" class="secondary-button" data-grades-action="start-voice" ${gradebookEditable ? '' : 'disabled'}>Start microphone capture</button><button type="button" class="secondary-button" data-grades-action="parse-voice" ${gradebookEditable ? '' : 'disabled'}>Review and load transcript</button></div></section><section><p class="eyebrow">Default with exceptions</p><h4>Set a documented starting point</h4><p>Apply a declared default to the loaded roster, then name every exception. Use only when course policy supports it; this does not infer an exception.</p><label class="scenario-switch"><span>Default grade</span><select data-grades-default-grade ${gradebookEditable ? '' : 'disabled'}>${gradeOptions}</select></label><label class="scenario-switch"><span>Default comment</span><input data-grades-default-comment value="${escapeHtml(gradebookState.defaultComment)}" placeholder="Complete work received." ${gradebookEditable ? '' : 'disabled'} /></label><label class="scenario-switch"><span>Exceptions</span><textarea data-grades-default-exceptions rows="4" placeholder="Ava Chen | A | Excellent synthesis" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.defaultExceptionsText)}</textarea></label><button type="button" class="secondary-button" data-grades-action="apply-default" ${gradebookEditable ? '' : 'disabled'}>Apply default and named exceptions</button></section><section><p class="eyebrow">Curve grading</p><h4>Preview the policy decision first</h4><p>Adjust only existing A–F grades. Pass/fail and incomplete records are unchanged, and the teacher must review the complete impact before applying.</p><label class="scenario-switch"><span>Curve adjustment · ${gradebookState.curveAdjustment >= 0 ? '+' : ''}${gradebookState.curveAdjustment.toFixed(1)} points</span><input data-grades-curve-adjustment type="range" min="-1" max="1" step="0.1" value="${gradebookState.curveAdjustment}" ${gradebookEditable ? '' : 'disabled'} /></label><p class="gradebook-curve-preview"><strong>${curvePreview.changes.length}</strong> of ${curvePreview.eligibleCount} comparable grades would change${sample ? `: ${sample}` : '.'}</p><button type="button" class="secondary-button" data-grades-action="apply-curve" ${gradebookEditable && curvePreview.changes.length ? '' : 'disabled'}>Apply reviewed curve</button></section></div><div class="gradebook-analysis"><div><p class="eyebrow">AI-assisted analysis</p><h3>Relative understanding index</h3><p>${escapeHtml(relativeIndex.evidence)} ${escapeHtml(relativeIndex.guardrail)}</p></div><div class="gradebook-analysis-score"><strong>${relativeIndex.score === null ? '—' : relativeIndex.score}</strong><span>/ 100</span><small>${escapeHtml(relativeIndex.band)} · ${relativeIndex.coverage}% grade coverage</small></div></div><div class="gradebook-analysis-metrics"><article><strong>${relativeIndex.coverage}%</strong><span>rubric evidence coverage</span><small>Only grade records with A–F values contribute.</small></article><article><strong>${curvePreview.eligibleCount}</strong><span>curve-eligible records</span><small>Pass/fail and incomplete remain untouched.</small></article><article><strong>Human review</strong><span>required before posting</span><small>AI may summarize class-level evidence; it cannot issue a grade.</small></article></div>`
}

export { applyDefaultGradeWithExceptions }
