export const GRADEBOOK_SOURCE_OPTIONS = [
  { id: 'ai_interview', label: 'AI Interview', description: 'Adaptive interview capture with rubric notes.' },
  { id: 'csv_upload', label: 'CSV upload', description: 'Structured roster import from a spreadsheet export.' },
  { id: 'ocr', label: 'OCR', description: 'Scanned grading sheets transformed into grade rows.' },
  { id: 'xls', label: 'XLS', description: 'Legacy Excel file import with grade and comment fields.' },
]

export const GRADE_ENTRY_METHODS = Object.freeze([
  { id: 'manual_prompt', label: 'Guided manual entry', description: 'Teacher confirms one learner, grade, and comment at a time.' },
  { id: 'handwritten_scan', label: 'Handwritten scan review', description: 'OCR extracts a scan; the teacher verifies every ambiguous result.' },
  { id: 'spreadsheet_import', label: 'Spreadsheet import', description: 'CSV or TSV rows map to the current roster with validation.' },
  { id: 'voice_response', label: 'Voice call-and-response', description: 'A teacher reviews a transcript before it becomes grade data.' },
  { id: 'default_exceptions', label: 'Default with exceptions', description: 'Apply a documented starting grade, then record named exceptions.' },
])

export const GRADEBOOK_LETTER_POINTS = Object.freeze({
  A: 4.0, 'A-': 3.7, 'B+': 3.3, B: 3.0, 'B-': 2.7, 'C+': 2.3,
  C: 2.0, 'C-': 1.7, 'D+': 1.3, D: 1.0, 'D-': 0.7, F: 0.0,
})

const gradeOptions = Object.freeze([...Object.keys(GRADEBOOK_LETTER_POINTS), 'P', 'NP', 'I'])
const normalizeGrade = (value) => {
  const grade = String(value || '').trim().toUpperCase()
  return grade === 'INCOMPLETE' ? 'I' : gradeOptions.includes(grade) ? grade : ''
}

const nearestLetterGrade = (points) => Object.entries(GRADEBOOK_LETTER_POINTS)
  .sort(([, left], [, right]) => Math.abs(left - points) - Math.abs(right - points))[0]?.[0] || ''

const parseNamedGradeLines = (value = '', source = 'voice_response') => String(value)
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line, index) => {
    const match = line.match(/^(?:\d+[.)]\s*)?(.+?)\s*(?:[|,:;-]|\s+)\s*(A\+|A-|A|B\+|B-|B|C\+|C-|C|D\+|D-|D|F|P|NP|I|INCOMPLETE)(?:\s*[|,:;-]\s*(.*))?$/i)
    if (!match) return null
    const name = String(match[1] || '').trim()
    const grade = normalizeGrade(match[2])
    return name && grade ? { id: `entry-${source}-${index + 1}`, name, grade, comment: String(match[3] || '').trim(), source } : null
  })
  .filter(Boolean)

/** Parse a reviewed voice transcript; microphone capture itself is never grade entry. */
export const parseVoiceGradeResponses = (transcript = '') => parseNamedGradeLines(transcript, 'voice_response')

/**
 * Applies a declared default only to the supplied roster, then makes named
 * exceptions explicit. It never infers an exception from a learner profile.
 */
export const applyDefaultGradeWithExceptions = ({ students = [], defaultGrade = '', defaultComment = '', exceptionsText = '' } = {}) => {
  const grade = normalizeGrade(defaultGrade)
  if (!grade) return { students: [...students], applied: 0, exceptions: [], error: 'Choose a valid default grade.' }
  const exceptions = parseNamedGradeLines(exceptionsText, 'default_exception')
  const byName = new Map(exceptions.map((entry) => [entry.name.toLowerCase(), entry]))
  const nextStudents = students.map((student) => {
    const exception = byName.get(String(student.name || '').toLowerCase())
    return {
      ...student,
      grade: exception?.grade || grade,
      comment: exception?.comment || String(defaultComment || '').trim(),
      source: exception ? 'default_exception' : 'default_grade',
    }
  })
  return { students: nextStudents, applied: nextStudents.length, exceptions, error: '' }
}

/** Return a reviewable, non-final curve preview; callers decide whether to apply it. */
export const buildCurvePreview = ({ students = [], adjustment = 0 } = {}) => {
  const adjustmentValue = Math.max(-1, Math.min(1, Number(adjustment) || 0))
  const changes = students.flatMap((student) => {
    const current = GRADEBOOK_LETTER_POINTS[student.grade]
    if (typeof current !== 'number') return []
    const curvedGrade = nearestLetterGrade(Math.max(0, Math.min(4, current + adjustmentValue)))
    return curvedGrade && curvedGrade !== student.grade ? [{ id: student.id, name: student.name, from: student.grade, to: curvedGrade }] : []
  })
  return { adjustment: adjustmentValue, changes, eligibleCount: students.filter((student) => typeof GRADEBOOK_LETTER_POINTS[student.grade] === 'number').length }
}

/**
 * An aggregate, rubric-linked signal for one class—not a learner ranking or
 * grade recommendation. The teacher owns grading and must inspect evidence.
 */
export const buildRelativeUnderstandingIndex = (students = []) => {
  const gradePoints = students.map((student) => GRADEBOOK_LETTER_POINTS[student.grade]).filter((value) => typeof value === 'number')
  const coverage = students.length ? Math.round((gradePoints.length / students.length) * 100) : 0
  const score = gradePoints.length ? Math.round((gradePoints.reduce((sum, value) => sum + value, 0) / gradePoints.length / 4) * 100) : null
  const band = score === null ? 'Insufficient evidence' : score >= 85 ? 'Strong demonstrated understanding' : score >= 70 ? 'Developing understanding' : 'Support opportunity'
  return {
    score,
    coverage,
    band,
    evidence: 'Aggregate rubric-linked grade records only.',
    guardrail: 'This AI-assisted index is not a student ranking, diagnosis, prediction, or grade recommendation.',
  }
}

export const normalizeGradebookSourceName = (source = '') => {
  const normalized = String(source || '').trim().toLowerCase()
  const lookup = {
    'ai interview': 'ai_interview',
    'ai_interview': 'ai_interview',
    'csv upload': 'csv_upload',
    'csv_upload': 'csv_upload',
    'csv': 'csv_upload',
    'ocr': 'ocr',
    'xls': 'xls',
    'excel': 'xls',
  }
  return lookup[normalized] || normalized || 'manual'
}

export const buildDemoGradeSourceRows = (sourceId = 'ai_interview') => {
  const source = normalizeGradebookSourceName(sourceId)

  const demoRows = {
    ai_interview: [
      { name: 'Ava Chen', grade: 'A-', comment: 'Strong rubric alignment and clear verbal explanation of the final project.', source: 'ai_interview' },
      { name: 'Marcus Hill', grade: 'B+', comment: 'Solid progress after the follow-up coaching conversation.', source: 'ai_interview' },
      { name: 'Sofia Nguyen', grade: 'A', comment: 'Excellent analytical reasoning and concise final summary.', source: 'ai_interview' },
    ],
    csv_upload: [
      { name: 'Daniel Ortiz', grade: 'B', comment: 'Average assignment quality with consistent attendance.', source: 'csv_upload' },
      { name: 'Olivia Brooks', grade: 'A-', comment: 'Timely submissions and high-quality reflection notes.', source: 'csv_upload' },
      { name: 'Ethan Flores', grade: 'C+', comment: 'Needs stronger revision of final draft and lab write-up.', source: 'csv_upload' },
    ],
    ocr: [
      { name: 'Priya Shah', grade: 'A', comment: 'Strong participation and polished final presentation.', source: 'ocr' },
      { name: 'Noah Green', grade: 'B-', comment: 'Good class engagement but missing a peer review checkpoint.', source: 'ocr' },
      { name: 'Jade Patel', grade: 'B', comment: 'Consistent effort with room to improve detail in research notes.', source: 'ocr' },
    ],
    xls: [
      { name: 'Liam Ross', grade: 'C', comment: 'Progressing steadily but still below mastery target in lab precision.', source: 'xls' },
      { name: 'Maya Singh', grade: 'A-', comment: 'Outstanding project leadership and careful revision process.', source: 'xls' },
      { name: 'Caleb Johnson', grade: 'B+', comment: 'Reliable attendance and solid quality on major assessments.', source: 'xls' },
    ],
  }

  return (demoRows[source] || demoRows.ai_interview).map((row, index) => ({
    id: `demo-${source}-${index + 1}`,
    name: row.name,
    grade: row.grade,
    comment: row.comment,
    source,
  }))
}

export const buildGradeCompletionMessage = ({ studentName, teacherName, className, grade, source, comment = '' }) => {
  const safeSource = normalizeGradebookSourceName(source)
  const teacherLabel = String(teacherName || 'Instructor').trim() || 'Instructor'
  const courseLabel = String(className || 'your course').trim() || 'your course'
  const studentLabel = String(studentName || 'Student').trim() || 'Student'
  const gradeText = String(grade || 'grade').trim() || 'grade'
  const commentText = String(comment || '').trim()

  return {
    id: `grade-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    source: safeSource,
    teacherName: teacherLabel,
    studentName: studentLabel,
    message: `${teacherLabel} has posted a ${gradeText} for ${studentLabel} in ${courseLabel}. Source: ${safeSource}. ${commentText ? `Feedback: ${commentText}` : 'Please review the updated assessment in the portal.'}`,
    updatedAt: new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
    isRead: false,
  }
}
