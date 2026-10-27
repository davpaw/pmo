import { raw } from '@highered/shared-ui'
import { normalizeGradebookState as normalizeGradebookStateController } from './gradebook-controller.js'
import {
  GRADE_ENTRY_METHODS,
  buildCurvePreview,
  buildGradeCompletionMessage,
  buildRelativeUnderstandingIndex,
} from './gradebook-demo.js'
import { sampleUsers } from './portal-data.js'
import { GRADEBOOK_GRADE_OPTIONS } from './app-constants.js'
import { gradebookOverrides, setGradebookOverrides, writeGradebookOverrides } from './app-state.js'
import { escapeHtml } from './recruiting-editors.js'

export const normalizeGradebookStudent = (student = {}, index = 0) => {
  const name = String(student.name || '').trim()
  const grade = String(student.grade || '').trim().toUpperCase()
  return {
    id: String(student.id || `student-${index + 1}`),
    name,
    grade: GRADEBOOK_GRADE_OPTIONS.includes(grade) ? grade : '',
    comment: String(student.comment || '').trim(),
    source: String(student.source || 'manual'),
  }
}

export const normalizeGradebookAuditEntry = (entry = {}, index = 0) => {
  const action = String(entry.action || '').trim().toLowerCase()
  if (!['finalize', 'unlock'].includes(action)) {
    return null
  }

  const timestamp = String(entry.timestamp || '').trim()
  const actor = String(entry.actor || '').trim() || 'Unknown'
  const note = String(entry.note || '').trim()
  return {
    id: String(entry.id || `${action}-${timestamp || index + 1}`),
    action,
    timestamp,
    actor,
    note,
  }
}

export const appendGradebookAuditEntry = (state = {}, entry = {}) => {
  const existing = Array.isArray(state.lockHistory) ? state.lockHistory : []
  return {
    ...state,
    lockHistory: [
      ...existing,
      {
        id: String(entry.id || `${escapeHtml(entry.action || 'event')}-${Date.now()}`),
        action: String(entry.action || '').trim().toLowerCase(),
        timestamp: String(entry.timestamp || new Date().toISOString()).trim(),
        actor: String(entry.actor || '').trim() || 'Unknown',
        note: String(entry.note || '').trim(),
      },
    ].slice(-25),
  }
}

export const normalizeGradebookState = (state = {}) => {
  const students = Array.isArray(state.students)
    ? state.students.map((student, index) => normalizeGradebookStudent(student, index)).filter((student) => student.name)
    : []
  const activeIndexRaw = Number.parseInt(state.activeIndex, 10)
  const activeIndex = Number.isNaN(activeIndexRaw)
    ? 0
    : Math.max(0, Math.min(activeIndexRaw, Math.max(0, students.length - 1)))

  return {
    teacherName: String(state.teacherName || '').trim(),
    className: String(state.className || '').trim(),
    assignment: String(state.assignment || 'All assignments').trim() || 'All assignments',
    section: String(state.section || 'All sections').trim() || 'All sections',
    studentSearch: String(state.studentSearch || '').trim(),
    rosterText: String(state.rosterText || '').trim(),
    ocrText: String(state.ocrText || '').trim(),
    voiceText: String(state.voiceText || '').trim().slice(0, 8000),
    defaultGrade: GRADEBOOK_GRADE_OPTIONS.includes(String(state.defaultGrade || '').trim().toUpperCase())
      ? String(state.defaultGrade || '').trim().toUpperCase()
      : 'B',
    defaultComment: String(state.defaultComment || '').trim().slice(0, 1200),
    defaultExceptionsText: String(state.defaultExceptionsText || '').trim().slice(0, 8000),
    curveAdjustment: Math.max(-1, Math.min(1, Number.parseFloat(state.curveAdjustment) || 0.3)),
    importStatus: String(state.importStatus || '').trim(),
    finalized: Boolean(state.finalized),
    finalizedAt: String(state.finalizedAt || '').trim(),
    finalizedBy: String(state.finalizedBy || '').trim(),
    lockHistory: Array.isArray(state.lockHistory)
      ? state.lockHistory
        .map((entry, index) => normalizeGradebookAuditEntry(entry, index))
        .filter(Boolean)
        .slice(-25)
      : [],
    students,
    activeIndex,
  }
}

export const getGradebookState = (userId) => normalizeGradebookStateController(gradebookOverrides[userId])

export const saveGradebookState = (userId, nextState) => {
  setGradebookOverrides({
    ...gradebookOverrides,
    [userId]: normalizeGradebookStateController(nextState),
  })
  writeGradebookOverrides()
}

export const parseSimpleCsvLine = (line = '') => {
  const values = []
  let current = ''
  let inQuotes = false

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]

    if (char === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"'
        index += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }

    if (char === ',' && !inQuotes) {
      values.push(current.trim())
      current = ''
      continue
    }

    current += char
  }

  values.push(current.trim())
  return values
}

export const parseDelimitedGradeRows = (rawText = '', source = 'spreadsheet') => {
  const lines = String(rawText)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (!lines.length) {
    return []
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ','
  const rows = lines.map((line) => (delimiter === '\t' ? line.split('\t').map((value) => value.trim()) : parseSimpleCsvLine(line)))

  const header = rows[0].map((value) => value.toLowerCase())
  const studentIndex = header.findIndex((value) => ['student', 'student_name', 'name'].includes(value))
  const gradeIndex = header.findIndex((value) => ['grade', 'score', 'mark'].includes(value))
  const commentIndex = header.findIndex((value) => ['comment', 'comments', 'note', 'notes', 'feedback'].includes(value))
  const hasHeader = studentIndex >= 0 || gradeIndex >= 0 || commentIndex >= 0

  const startIndex = hasHeader ? 1 : 0
  const resolvedStudentIndex = studentIndex >= 0 ? studentIndex : 0
  const resolvedGradeIndex = gradeIndex >= 0 ? gradeIndex : 1
  const resolvedCommentIndex = commentIndex >= 0 ? commentIndex : 2

  const parsed = []
  for (let index = startIndex; index < rows.length; index += 1) {
    const row = rows[index]
    const name = String(row[resolvedStudentIndex] || '').trim()
    if (!name) {
      continue
    }
    const rawGrade = String(row[resolvedGradeIndex] || '').trim().toUpperCase()
    const grade = GRADEBOOK_GRADE_OPTIONS.includes(rawGrade) ? rawGrade : ''
    const comment = String(row[resolvedCommentIndex] || '').trim()
    parsed.push({ name, grade, comment, source })
  }

  return parsed
}

export const parseOcrGradeRows = (rawText = '') => {
  const text = String(rawText || '')
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const gradePattern = '(A\\+|A-|A|B\\+|B-|B|C\\+|C-|C|D\\+|D-|D|F|P|NP|I|INCOMPLETE)'
  const entryRegex = new RegExp(`^(?:\\d+[.)]\\s*)?(.+?)\\s*[|,:;-]\\s*${gradePattern}(?:\\s*[|,:;-]\\s*(.*))?$`, 'i')
  const entryRegexLoose = new RegExp(`^(?:\\d+[.)]\\s*)?(.+?)\\s+${gradePattern}(?:\\s+(.*))?$`, 'i')

  let teacherName = ''
  let className = ''
  const rows = []

  lines.forEach((line) => {
    const lowered = line.toLowerCase()
    if (lowered.startsWith('teacher:')) {
      teacherName = line.split(':').slice(1).join(':').trim()
      return
    }
    if (lowered.startsWith('class:') || lowered.startsWith('course:')) {
      className = line.split(':').slice(1).join(':').trim()
      return
    }

    const match = line.match(entryRegex) || line.match(entryRegexLoose)
    if (!match) {
      return
    }

    const name = String(match[1] || '').trim()
    if (!name) {
      return
    }
    const rawGrade = String(match[2] || '').trim().toUpperCase()
    const normalizedGrade = rawGrade === 'INCOMPLETE' ? 'I' : rawGrade
    const grade = GRADEBOOK_GRADE_OPTIONS.includes(normalizedGrade) ? normalizedGrade : ''
    const comment = String(match[3] || '').trim()
    rows.push({ name, grade, comment, source: 'ocr' })
  })

  if (!rows.length) {
    return {
      teacherName,
      className,
      rows: parseDelimitedGradeRows(text, 'ocr'),
    }
  }

  return { teacherName, className, rows }
}

export const mergeGradebookRows = (existingStudents = [], incomingRows = []) => {
  const existing = Array.isArray(existingStudents) ? existingStudents : []
  const incoming = Array.isArray(incomingRows) ? incomingRows : []
  if (!existing.length) {
    return incoming.map((row, index) => ({ id: row.id || `student-${index + 1}`, name: row.name, grade: row.grade, comment: row.comment, source: row.source }))
  }
  const byName = new Map(incoming.map((row) => [String(row.name || '').trim().toLowerCase(), row]))
  const matchedNames = new Set()
  const merged = existing.map((student) => {
    const key = String(student.name || '').trim().toLowerCase()
    const incoming = byName.get(key)
    if (!incoming) return student
    matchedNames.add(key)
    return { ...student, grade: incoming.grade, comment: incoming.comment, source: incoming.source }
  })
  incoming.filter((row) => !matchedNames.has(String(row.name || '').trim().toLowerCase())).forEach((row, index) => {
    merged.push({ id: row.id || `imported-${index + 1}`, name: row.name, grade: row.grade, comment: row.comment, source: row.source })
  })
  return merged
}

export const readFileAsText = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('Unable to read file.'))
    reader.readAsText(file)
  })
}

export const runOcrForFile = async (file) => {
  if (!file) {
    return ''
  }

  if (file.type.startsWith('text/') || file.name.toLowerCase().endsWith('.csv') || file.name.toLowerCase().endsWith('.tsv')) {
    return readFileAsText(file)
  }

  if (file.type === 'application/pdf') {
    throw new Error('PDF OCR is not supported in-browser yet. Export text from your scanner and paste it below.')
  }

  if (!file.type.startsWith('image/')) {
    throw new Error('Use an image, text, CSV, or TSV file for grade import.')
  }

  const tesseract = await import('tesseract.js')
  const { data } = await tesseract.recognize(file, 'eng')
  return String(data?.text || '')
}

export const hasGradebookEditAccess = (user = {}) => {
  const roles = Array.isArray(user.roles) ? user.roles : []
  if (roles.includes('educator') || roles.includes('institution-admin')) {
    return true
  }

  const persona = String(user.persona || '').toLowerCase()
  if (persona.includes('teacher') || persona.includes('registrar')) {
    return true
  }

  return false
}

export const getGradebookFinalizeValidation = (gradebookState = {}) => {
  const students = Array.isArray(gradebookState.students) ? gradebookState.students : []
  const missingGradeStudents = students.filter((student) => !String(student.grade || '').trim())
  const missingCount = missingGradeStudents.length
  return {
    canFinalize: students.length > 0 && missingCount === 0,
    missingCount,
    missingNames: missingGradeStudents.slice(0, 6).map((student) => student.name),
    hasMoreMissing: missingCount > 6,
  }
}

export const renderGradebookAdvancedTools = ({ gradebookState, gradebookEditable }) => {
  const relativeIndex = buildRelativeUnderstandingIndex(gradebookState.students)
  const curvePreview = buildCurvePreview({ students: gradebookState.students, adjustment: gradebookState.curveAdjustment })
  const gradeOptions = GRADEBOOK_GRADE_OPTIONS.map((grade) => `<option value="${grade}" ${gradebookState.defaultGrade === grade ? 'selected' : ''}>${grade}</option>`).join('')
  const curveSample = curvePreview.changes.slice(0, 3).map((change) => `${escapeHtml(change.name)}: ${escapeHtml(change.from)} → ${escapeHtml(change.to)}`).join(' · ')
  return `
    <div class="gradebook-method-intro"><div><p class="eyebrow">Multiple entry methods</p><h3>Capture grades the way work actually gets graded—then review before records change.</h3><p>Every method preserves its source and ends in a teacher-controlled record. Voice and handwriting are capture aids, not autonomous grading.</p></div><div class="gradebook-method-pills">${GRADE_ENTRY_METHODS.map((method) => `<span>${escapeHtml(method.label)}</span>`).join('')}</div></div>
    <div class="gradebook-method-grid">
      <section><p class="eyebrow">Voice call-and-response</p><h4>Review a transcript, then load it</h4><p>Say or paste one line per learner: <code>Ava Chen | A- | concise feedback</code>. Microphone capture is optional and the transcript remains editable.</p><label class="scenario-switch"><span>Reviewed transcript</span><textarea data-grades-voice-text rows="6" placeholder="Ava Chen | A- | Strong lab synthesis&#10;Marcus Hill | B+ | Revise citations" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.voiceText)}</textarea></label><div class="workflow-template-row"><button type="button" class="secondary-button" data-grades-action="start-voice" ${gradebookEditable ? '' : 'disabled'}>Start microphone capture</button><button type="button" class="secondary-button" data-grades-action="parse-voice" ${gradebookEditable ? '' : 'disabled'}>Review and load transcript</button></div></section>
      <section><p class="eyebrow">Default with exceptions</p><h4>Set a documented starting point</h4><p>Apply a declared default to the loaded roster, then name every exception. Use only when course policy supports it; this does not infer an exception.</p><label class="scenario-switch"><span>Default grade</span><select data-grades-default-grade ${gradebookEditable ? '' : 'disabled'}>${gradeOptions}</select></label><label class="scenario-switch"><span>Default comment</span><input data-grades-default-comment value="${escapeHtml(gradebookState.defaultComment)}" placeholder="Complete work received." ${gradebookEditable ? '' : 'disabled'} /></label><label class="scenario-switch"><span>Exceptions</span><textarea data-grades-default-exceptions rows="4" placeholder="Ava Chen | A | Excellent synthesis" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.defaultExceptionsText)}</textarea></label><button type="button" class="secondary-button" data-grades-action="apply-default" ${gradebookEditable ? '' : 'disabled'}>Apply default and named exceptions</button></section>
      <section><p class="eyebrow">Curve grading</p><h4>Preview the policy decision first</h4><p>Adjust only existing A–F grades. Pass/fail and incomplete records are unchanged, and the teacher must review the complete impact before applying.</p><label class="scenario-switch"><span>Curve adjustment · ${gradebookState.curveAdjustment >= 0 ? '+' : ''}${gradebookState.curveAdjustment.toFixed(1)} points</span><input data-grades-curve-adjustment type="range" min="-1" max="1" step="0.1" value="${gradebookState.curveAdjustment}" ${gradebookEditable ? '' : 'disabled'} /></label><p class="gradebook-curve-preview"><strong>${curvePreview.changes.length}</strong> of ${curvePreview.eligibleCount} comparable grades would change${curveSample ? `: ${curveSample}` : '.'}</p><button type="button" class="secondary-button" data-grades-action="apply-curve" ${gradebookEditable && curvePreview.changes.length ? '' : 'disabled'}>Apply reviewed curve</button></section>
    </div>
    <div class="gradebook-analysis"><div><p class="eyebrow">AI-assisted analysis</p><h3>Relative understanding index</h3><p>${escapeHtml(relativeIndex.evidence)} ${escapeHtml(relativeIndex.guardrail)}</p></div><div class="gradebook-analysis-score"><strong>${relativeIndex.score === null ? '—' : `${relativeIndex.score}`}</strong><span>/ 100</span><small>${escapeHtml(relativeIndex.band)} · ${relativeIndex.coverage}% grade coverage</small></div></div>
    <div class="gradebook-analysis-metrics"><article><strong>${relativeIndex.coverage}%</strong><span>rubric evidence coverage</span><small>Only grade records with A–F values contribute.</small></article><article><strong>${curvePreview.eligibleCount}</strong><span>curve-eligible records</span><small>Pass/fail and incomplete remain untouched.</small></article><article><strong>Human review</strong><span>required before posting</span><small>AI may summarize class-level evidence; it cannot issue a grade.</small></article></div>
  `
}

export const escapeCsvField = (value = '') => {
  const text = String(value)
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

export const serializeGradebookCsv = (gradebookState = {}) => {
  const header = ['teacher', 'class', 'student', 'grade', 'comment', 'source']
  const rows = (gradebookState.students || []).map((student) => [
    gradebookState.teacherName || '',
    gradebookState.className || '',
    student.name || '',
    student.grade || '',
    student.comment || '',
    student.source || '',
  ])

  return [
    header.join(','),
    ...rows.map((row) => row.map((value) => escapeCsvField(value)).join(',')),
  ].join('\n')
}

export const downloadTextFile = ({ content, fileName, mimeType = 'text/plain;charset=utf-8' }) => {
  const blob = new Blob([content], { type: mimeType })
  const downloadUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = downloadUrl
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
}

export const clampNumber = (value, min, max, fallback) => {
  const parsedValue = Number.parseInt(value, 10)

  if (Number.isNaN(parsedValue)) {
    return fallback
  }

  return Math.min(max, Math.max(min, parsedValue))
}

export const getStudentPortalClassMessageStore = () => {
  const raw = window.localStorage.getItem('highered-student-portal-class-messages-v1')
  if (!raw) {
    return {}
  }

  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export const saveStudentPortalClassMessageStore = (nextStore = {}) => {
  window.localStorage.setItem('highered-student-portal-class-messages-v1', JSON.stringify(nextStore))
}

export const sendGradebookCompletionToStudentPortal = ({ studentName, teacherName, className, grade, source, comment }) => {
  const message = buildGradeCompletionMessage({ studentName, teacherName, className, grade, source, comment })
  const targetId = sampleUsers.find((student) => student.name.toLowerCase() === String(studentName || '').trim().toLowerCase())?.id
    || sampleUsers.find((student) => student.name.split(' ')[0].toLowerCase() === String(studentName || '').trim().split(' ')[0].toLowerCase())?.id
    || 'student-full'

  const nextStore = getStudentPortalClassMessageStore()
  nextStore[targetId] = {
    ...message,
    teacherName: message.teacherName || 'Instructor message',
    updatedAt: message.updatedAt,
    isRead: false,
  }
  saveStudentPortalClassMessageStore(nextStore)
  return { targetId, message }
}
