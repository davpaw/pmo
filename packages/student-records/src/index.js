import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export * from './certificate-records.js'
export * from './service.js'
export * from './published.js'
export * from './transcript-export.js'

export const studentRecordsModule = {
  name: '@highered/student-records',
  scope: 'student',
  title: 'Student records',
  summary: 'Transcript, academic history, and record-status surfaces that stay separate from finance and student accounts.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  activeWhen: ['enrolled', 'registered', 'active_student'],
  focusAreas: ['transcripts', 'attendance_history', 'record_status', 'official_document_requests', 'certificate_completion', 'credential_issuance'],
  policies: [
    'Keep records access role-aware and scoped to the student and authorized staff workflows.',
    'Separate academic record status from financial aid or payment workflows for audit clarity.',
    'Only Records can confer a certificate, post its transcript entry, or bind an issued legal document to its conferred record.',
  ],
}

export default studentRecordsModule
export * from './actions.js'
