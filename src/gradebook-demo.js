export const GRADEBOOK_SOURCE_OPTIONS = [
  { id: 'ai_interview', label: 'AI Interview', description: 'Adaptive interview capture with rubric notes.' },
  { id: 'csv_upload', label: 'CSV upload', description: 'Structured roster import from a spreadsheet export.' },
  { id: 'ocr', label: 'OCR', description: 'Scanned grading sheets transformed into grade rows.' },
  { id: 'xls', label: 'XLS', description: 'Legacy Excel file import with grade and comment fields.' },
]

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
