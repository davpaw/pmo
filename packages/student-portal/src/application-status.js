import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export const buildStudentApplicationStatus = ({
  lifecycleStage = 'applicant',
  nextAction = 'Admissions is reviewing your file and an update will be sent when the next step is ready.',
  missingItems = [],
  holdCount = 0,
  decision = 'under_review',
}) => {
  const lifecycleEntry = STUDENT_LIFECYCLE_STATE_MODEL.states.find((state) => state.id === lifecycleStage) || STUDENT_LIFECYCLE_STATE_MODEL.states[1]

  return {
    title: 'Application status',
    stageLabel: lifecycleEntry.label,
    lifecycleStage,
    owner: lifecycleEntry.owner,
    decision,
    nextAction,
    holdCount,
    missingItems,
    readiness: lifecycleEntry.defaultReadiness,
    summary: `Your application is currently in the ${lifecycleEntry.label.toLowerCase()} stage and the next action is to ${nextAction.toLowerCase()}.`,
  }
}

export const studentPortalApplicationStatus = buildStudentApplicationStatus({
  lifecycleStage: 'applicant',
  nextAction: 'Review the admissions checklist and upload any remaining documents.',
  missingItems: ['Final transcript', 'Proof of residency'],
  holdCount: 1,
  decision: 'under_review',
})

export default studentPortalApplicationStatus
