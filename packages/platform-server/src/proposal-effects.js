/**
 * What approval does in the GA beta, for each of the 31 beta propose units (step 7.3.1).
 *
 * The platform does not replace the college's system of record in the beta, so approval is one of two things:
 *
 *   record   the decision itself is the outcome and HigherEd holds it: it takes effect here, now, and nothing is sent to
 *            another system (a consent, a saved plan, a report subscription, a review outcome)
 *   outbox   HigherEd records the decision and delivers an action package to the office that owns it, who carries it out
 *            in their own system; approval does not change that system's record by itself
 *
 * `writeBack: 'ga'` marks the units whose approved change is meant to be applied to the college's system directly, which
 * is decided separately for GA; `'none'` means the decision stays here for good. The text approvers see is built from this
 * table and nothing else, so the wording cannot say more than what happens. A unit not in the table (a module outside the
 * beta) shows no effect text.
 */
export const EFFECT_KINDS = Object.freeze(['record', 'outbox'])
export const WRITE_BACK = Object.freeze(['ga', 'none'])

const record = (note) => Object.freeze({ kind: 'record', writeBack: 'none', note })
const outbox = (recipient, system, target, writeBack = 'ga') => Object.freeze({ kind: 'outbox', recipient, system, target, writeBack })

export const PROPOSAL_EFFECTS = Object.freeze({
  'highered.academics.academic-plan': record('The plan is saved here for the student and their advisor.'),
  'highered.academics.advisor-appointment': outbox('the advising office', 'its scheduling system', "the advising office's calendar"),
  'highered.academics.learning-support': outbox('the academic support office', 'its case system', 'the support request', 'none'),
  'highered.academics.policy-change': outbox('the registrar', 'the student information system', 'the academic rule', 'none'),
  'highered.aid-eligibility.exception-review': outbox('the financial aid office', 'the financial aid system', "the student's aid eligibility"),
  'highered.aid-eligibility.rule-simulation': record('The simulated result is saved here; no real rule or award changes.'),
  'highered.catalog.release-publication': outbox('the registrar', 'the student information system', 'the published catalog'),
  'highered.catalog.source-review': record('The review outcome is recorded here and clears the conflict it was about.'),
  'highered.compliance.consent': record('The consent or disclosure takes effect here from the next request.'),
  'highered.compliance.evidence-export': record('The export is prepared here for the person who asked.'),
  'highered.compliance.incident': outbox('the compliance officer', 'the compliance case queue', 'the concern', 'none'),
  'highered.finances.payment': outbox('student accounts', 'the billing system', "the student's account"),
  'highered.finances.payment-plan': outbox('student accounts', 'the billing system', "the student's payment plan"),
  'highered.identity.access-issue': outbox('the ID office', 'the ID card system', "the student's credential", 'none'),
  'highered.identity.first-card': record('The ID office starts a card from the request; it stays inactive until the office advances and activates it.'),
  'highered.identity.lost-card': outbox('the ID office', 'the ID card system', "the student's card"),
  'highered.identity.replacement': outbox('the ID office', 'the ID card system', "the student's card", 'none'),
  'highered.identity.record-intake': record('The ID office must run the owner intake to save its evidence; no production outcome follows from approval.'),
  'highered.identity.card-advance': record('The ID office must run the owner decision with stage evidence; approval alone is not a card production outcome.'),
  'highered.people.access-review': outbox('the IT access administrator', 'the identity management system', "the person's access"),
  'highered.people.role-request': outbox('the IT access administrator', 'the identity management system', "the person's access"),
  'highered.people.role-decision': record('The People owner must run the governed decision to persist a role-table outcome here; approval alone grants no role.'),
  'highered.people.access-certification': record('The department owner must run the certification to persist its role-table outcome here; approval alone grants no role.'),
  'highered.records.certificate-conferral': outbox('the registrar', 'the student information system', "the student's academic record"),
  'highered.records.grade-finalization': record('The registrar decides here; approval makes the class grades the official record and locks the gradebook.'),
  'highered.records.grade-unlock': record('The registrar decides here; approval reopens the final gradebook so the instructor can change a grade.'),
  'highered.records.disclosure': record('The release consent takes effect here from the next request.'),
  'highered.records.record-correction': outbox('the registrar', 'the student information system', "the student's academic record"),
  'highered.records.record-request': outbox('the registrar', 'the student information system', 'the official record', 'none'),
  'highered.registration.hold-clearance': record('The registrar must execute the approved clearance against the current hold revision; approval alone clears no hold.'),
  'highered.registration.override-request': outbox('the registrar', 'the student information system', "the student's registration"),
  'highered.registration.registration-change': outbox('the registrar', 'the student information system', "the student's schedule"),
  'highered.registration.schedule-plan': record('The plan is saved here for the student; it does not register them for anything.'),
  'highered.registration.waitlist': outbox('the registrar', 'the student information system', 'the waitlist'),
  'highered.reports.report-build': record('The report definition is saved here.'),
  'highered.reports.report-export': record('The export is prepared here for the person who asked.'),
  'highered.reports.report-subscription': record('The subscription is saved here and starts from the next run.'),
  'highered.student-aid.aid-appeal': outbox('the financial aid office', 'the financial aid system', "the student's aid award"),
  'highered.student-aid.aid-document': outbox('the financial aid office', 'the financial aid system', "the student's aid file"),
  'highered.student-aid.loan-decision': record('The student must execute the approved response against the current award revision; approval alone changes no award.'),
  'highered.student-aid.package-release': record('The aid office must execute the approved release or hold against the current award revision; approval alone changes no award.'),
  'highered.student-aid.package-response': record('The student must execute the approved package response against the current award revision; approval alone changes no award.'),
})

/** The sentence an approver reads. It says what is recorded and, for an outbox unit, who carries it out and what it does not do. */
export const approvalNotice = (entry) => (entry.kind === 'record'
  ? `Approving records this decision in HigherEd. ${entry.note} Nothing is sent to another system.`
  : `Approving records this decision and sends it to ${entry.recipient} to carry out in ${entry.system}. It does not change ${entry.target} by itself.`)

/** What approving a proposal for this work unit does, in a form the platform returns with the proposal; null outside the beta. */
export const proposalEffect = (workUnitId) => {
  const entry = PROPOSAL_EFFECTS[workUnitId]
  if (!entry) return null
  return Object.freeze({
    workUnitId, kind: entry.kind, notice: approvalNotice(entry), ...(entry.kind === 'outbox' ? { recipient: entry.recipient } : {}),
  })
}
