export const STUDENT_AID_INTEGRATION_CONTRACT = Object.freeze({
  version: '2026-08-31',
  contractName: 'student_aid_status',
  source: 'aid-eligibility',
  request: {
    studentId: 'string',
    termId: 'string',
    aidYear: 'string',
    includeRequiredDocuments: 'boolean',
    includeHoldSummary: 'boolean',
  },
  response: {
    studentId: 'string',
    lifecycleStage: 'applicant|admitted|enrolled|registered|active_student',
    aidStatus: 'not_started|in_review|pending|awarded|rejected|blocked',
    awardSummary: 'string',
    requiredDocuments: ['string'],
    activeHolds: [
      {
        id: 'string',
        type: 'financial|document|verification',
        severity: 'low|medium|high',
        isBlocking: 'boolean',
        owner: 'aid|finance|student-success',
      },
    ],
    nextAction: 'string',
    updatedAt: 'ISO-8601 datetime',
  },
  notes: [
    'Aid information is fetched via integration and should not be treated as a separate local student state source.',
    'The lifecycle contract remains the canonical stage and handoff model; aid status can affect next-step guidance without hard-coding institutional rules in the portal shell.',
  ],
})

export const buildStudentAidIntegrationPayload = ({
  studentId = 'student-unknown',
  termId = '2026-fall',
  aidYear = '2026-27',
  includeRequiredDocuments = true,
  includeHoldSummary = true,
} = {}) => ({
  studentId,
  termId,
  aidYear,
  includeRequiredDocuments,
  includeHoldSummary,
})

export const resolveStudentAidStatus = ({ financialAid = '', activeHolds = 0 } = {}) => {
  const normalized = String(financialAid || '').trim().toLowerCase()
  if (['accepted', 'active', 'awarded'].includes(normalized)) return 'awarded'
  if (['pending', 'in review', 'in_review'].includes(normalized)) return activeHolds > 0 ? 'blocked' : 'in_review'
  if (['denied', 'rejected'].includes(normalized)) return 'rejected'
  if (['not started', 'not_started', 'n/a', 'na'].includes(normalized)) return 'not_started'
  if (normalized === 'needs_action') return 'pending'
  return activeHolds > 0 ? 'blocked' : 'not_started'
}

export const buildStudentAidIntegrationResponse = ({
  studentId = 'student-unknown',
  lifecycleStage = 'admitted',
  aidStatus = 'in_review',
  awardSummary = 'Aid review is in progress.',
  requiredDocuments = ['Submit federal aid checklist'],
  activeHolds = [],
  nextAction = 'Documentation remains open and the aid office is reviewing the file.',
  updatedAt = new Date().toISOString(),
} = {}) => ({
  studentId,
  lifecycleStage,
  aidStatus,
  awardSummary,
  requiredDocuments,
  activeHolds,
  nextAction,
  updatedAt,
})

export default STUDENT_AID_INTEGRATION_CONTRACT
