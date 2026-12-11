import { admissionsSchoolFor } from './evaluation.js'

/**
 * Admissions on the shared review workspace (4.8.6). A docket is one incoming-class cohort (term, school, major); a case is one
 * applicant file. The panel and rubric are set once on the docket. The workspace keeps the blind scoring, the preparer rule,
 * the quorum and the reason; this file only maps admissions records to dockets and cases and, once a case is decided, builds the
 * call to the admissions decision work unit that already exists. The outcomes are the decision values that unit accepts, so
 * the applicant's notice is whatever that unit already produces. A subject carries the application id only: no name, no score.
 */
export const ADMISSIONS_REVIEW_OUTCOMES = Object.freeze(['admit', 'deny', 'waitlist', 'request-info'])
export const ADMISSIONS_DECISION_UNIT = 'highered.admissions.decision'

export const admissionsReviewRubric = () => ({
  id: 'admissions-applicant-rubric', version: 1,
  criteria: [
    { id: 'preparation', label: 'Academic preparation', weight: 2, scale: { min: 1, max: 5 } },
    { id: 'essay', label: 'Personal essay', weight: 1, scale: { min: 1, max: 5 } },
    { id: 'recommendation', label: 'Recommendation', weight: 1, scale: { min: 1, max: 5 } },
  ],
})

const slug = (value) => String(value ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'unspecified'
const text = (value) => typeof value === 'string' && value.trim().length > 0

/** The cohort an application belongs to: its term, its school and its intended major. */
export const cohortOf = (application) => ({ term: slug(application.term), school: slug(admissionsSchoolFor(application)), major: slug(application.intendedMajor ?? application.program) })

/** One docket body per cohort, in a stable order, each listing the application ids it will hold. */
export const cohortDockets = (applications = [], { panel, rubric = admissionsReviewRubric() } = {}) => {
  const groups = new Map()
  for (const application of applications) {
    const scope = cohortOf(application)
    const id = `admissions-${scope.term}-${scope.school}-${scope.major}`
    if (!groups.has(id)) groups.set(id, { id, scope, applications: [] })
    groups.get(id).applications.push(application)
  }
  return [...groups.values()].sort((a, b) => a.id.localeCompare(b.id)).map((group) => ({
    id: group.id, title: `Incoming class ${group.scope.term}: ${group.scope.school}, ${group.scope.major}`, scope: group.scope,
    rubric, panel, outcomes: [...ADMISSIONS_REVIEW_OUTCOMES], applications: group.applications,
  }))
}

/** The docket panel without the person who prepared this file. They may not review it, so they leave its panel. */
const panelWithout = (panel, personId) => (panel.members.some((member) => member.personId === personId)
  ? { ...panel, members: panel.members.filter((member) => member.personId !== personId) }
  : null)

/**
 * Opens a docket per cohort and a case per applicant. `preparedBy` is the person who assembled the file (the reader who
 * prepared it); when that person sits on the docket panel they are left off this case's panel. Nothing here throws: a refusal is
 * listed with the application id so the caller can see which files did not enter the workspace.
 */
export const openAdmissionsReview = (workspace, { applications = [], panel, rubric, actorId, preparedBy = (application) => application.preparedBy ?? application.readerId } = {}) => {
  const opened = [], refused = []
  for (const docket of cohortDockets(applications, { panel, rubric })) {
    const { applications: files, ...body } = docket
    const made = workspace.openDocket({ ...body, actorId })
    if (!made.ok) { refused.push({ docketId: docket.id, code: made.code }); continue }
    const cases = []
    for (const application of files) {
      const preparer = preparedBy(application)
      const override = text(preparer) ? panelWithout(panel, preparer) : null
      const added = workspace.addCase({ docketId: made.docketId, subject: { type: 'applicant', ref: application.id, preparedBy: preparer }, ...(override ? { panelOverride: override } : {}), actorId })
      if (added.ok) cases.push({ caseId: added.caseId, applicationId: application.id })
      else refused.push({ applicationId: application.id, code: added.code })
    }
    opened.push({ docketId: made.docketId, cases })
  }
  return { ok: refused.length === 0, dockets: opened, refused }
}

/**
 * The call to the existing admissions decision work unit for a decided case, or null while the case has no decision. The
 * decision, its reason and the votes stay in the workspace ledger; only the outcome crosses. `revision` is the file's current
 * revision from the application-status read, so a stale file is refused by the work unit as it is today.
 */
export const decisionHandoff = (caseRecord, { application, revision } = {}) => {
  if (!caseRecord?.decision || !ADMISSIONS_REVIEW_OUTCOMES.includes(caseRecord.decision.outcome)) return null
  if (!application || application.id !== caseRecord.subject?.ref || !text(application.prospectId)) return null
  return { unitId: ADMISSIONS_DECISION_UNIT, subject: application.prospectId, payload: { applicationId: application.id, decision: caseRecord.decision.outcome, expectedRevision: revision } }
}
