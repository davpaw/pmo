/**
 * The reviewed expectations for the authorization matrix (step 7.4.3, `authorization-matrix.test.js`).
 *
 * This is data a person reads and signs off, written from the access model in THREAT-MODEL.md section 5, and never
 * computed from `auth.js`, `access-scope.js` or `api.js`: a table derived from the code under test would agree with
 * any bug in it. Every work unit in the registry has exactly one row, and the matrix fails, naming the unit, when a
 * unit has no row or a row names a unit that no longer exists. A new unit therefore cannot ship until someone decides
 * here who may reach it.
 *
 * Cases every unit runs. The outcome of the first, second and last is the same for every unit, so it is stated once.
 *   unauthenticated   no credential                                             401
 *   wrongRole         a signed-in person with no role in the unit's workspace    403
 *   ownRecord         the workspace's own caller, on their own record            row[0]
 *   anotherStudent    a student naming another student                           row[1]
 *   noReach           someone who works in the workspace but may not reach this
 *                     person: an unassigned caseload role, a role with no
 *                     cross-subject reach, or a role a protected workspace does
 *                     not name                                                  row[2]
 *   withReach         an assigned caseload role, or an office role the
 *                     workspace names, on another person's record, with a reason row[3]
 *   proxy             a proxy the student authorized for every record a proxy
 *                     can ever hold, reading or filing for that student          row[4]
 *   nonexistent       a resource under the unit's path that does not exist      404
 *
 * Allowed is 200 for a read and 202 for a request, which is filed and waits for a person to approve it (G-003).
 */
export const FIXED_OUTCOMES = Object.freeze({ unauthenticated: 401, wrongRole: 403, nonexistent: 404 })

/** The order of each row in UNIT_EXPECTATIONS. */
export const ROW_CASES = Object.freeze(['ownRecord', 'anotherStudent', 'noReach', 'withReach', 'proxy'])

/**
 * Who plays each part, by workspace. Each entry is [actor, subject]; the subject is omitted for one's own record.
 * The actors are the harness's (`test-harness.js`) plus the four the matrix adds: advisor-2, coach-2 and health-2 hold
 * caseload roles with no assignment, and staff-1 holds the general staff role.
 * Where no role works in a workspace without also reaching every student in it, `noReach` is played by a student reaching
 * for another student, and the comment says so.
 */
export const CAST = Object.freeze({
  admissions: { owner: 'student-1', wrongRole: 'parking-1', noReach: ['student-2', 'student-1'] /* every admissions role reaches applicants */, withReach: ['reader-1', 'student-1'] },
  recruiting: { owner: 'recruiter-1', wrongRole: 'parking-1', noReach: ['recruiter-1', 'student-1'], withReach: ['admin-1', 'student-1'] },
  enrollment: { owner: 'student-1', wrongRole: 'parking-1', noReach: ['yield-1', 'student-1'], withReach: ['registrar-1', 'student-1'] },
  registration: { owner: 'student-1', wrongRole: 'parking-1', noReach: ['advisor-2', 'student-1'], withReach: ['advisor-1', 'student-1'] },
  academics: { owner: 'student-1', wrongRole: 'parking-1', noReach: ['advisor-2', 'student-1'], withReach: ['advisor-1', 'student-1'] },
  people: { owner: 'dept-admin-1', wrongRole: 'parking-1', noReach: ['student-2', 'student-1'] /* students read the directory, never another person's entry */, withReach: ['admin-1', 'student-1'] },
  programs: { owner: 'student-1', wrongRole: 'parking-1', noReach: ['curriculum-1', 'student-1'], withReach: ['registrar-1', 'student-1'] },
  records: { owner: 'student-1', wrongRole: 'parking-1', noReach: ['advisor-2', 'student-1'], withReach: ['advisor-1', 'student-1'] },
  finances: { owner: 'student-1', wrongRole: 'parking-1', noReach: ['student-2', 'student-1'] /* every finance office role reaches accounts */, withReach: ['accounts-1', 'student-1'] },
  'student-aid': { owner: 'student-1', wrongRole: 'parking-1', noReach: ['admin-1', 'student-1'] /* protected: the administrator is not named */, withReach: ['aid-1', 'student-1'] },
  'aid-eligibility': { owner: 'student-1', wrongRole: 'parking-1', noReach: ['admin-1', 'student-1'] /* protected: the administrator is not named */, withReach: ['aid-1', 'student-1'] },
  support: { owner: 'student-1', wrongRole: 'parking-1', noReach: ['coach-2', 'student-1'], withReach: ['coach-1', 'student-1'] },
  'student-health': { owner: 'student-1', wrongRole: 'parking-1', noReach: ['health-2', 'student-1'], withReach: ['health-1', 'student-1'] },
  dorms: { owner: 'student-1', wrongRole: 'parking-1', noReach: ['admin-1', 'student-1'] /* protected: the administrator is not named */, withReach: ['housing-1', 'student-1'] },
  'food-plans': { owner: 'student-1', wrongRole: 'parking-1', noReach: ['student-2', 'student-1'] /* every dining role reaches plan holders */, withReach: ['dining-1', 'student-1'] },
  'student-id': { owner: 'student-1', wrongRole: 'parking-1', noReach: ['student-2', 'student-1'] /* every ID office role reaches cardholders */, withReach: ['id-office-1', 'student-1'] },
  parking: { owner: 'student-1', wrongRole: 'dining-1', noReach: ['affairs-1', 'student-1'], withReach: ['parking-1', 'student-1'] },
  safety: { owner: 'student-1', wrongRole: 'parking-1', noReach: ['admin-1', 'student-1'] /* protected: the administrator is not named */, withReach: ['safety-1', 'student-1'] },
  operations: { owner: 'staff-1', wrongRole: 'parking-1', noReach: ['staff-1', 'student-1'], withReach: ['admin-1', 'student-1'] },
  catalog: { owner: 'student-1', wrongRole: 'parking-1', noReach: ['catalog-1', 'student-1'], withReach: ['registrar-1', 'student-1'] },
  'schedule-optimizer': { owner: 'student-1', wrongRole: 'parking-1', noReach: ['scheduler-1', 'student-1'], withReach: ['registrar-1', 'student-1'] },
  'campus-life': { owner: 'student-1', wrongRole: 'parking-1', noReach: ['affairs-1', 'student-1'], withReach: ['moderator-1', 'student-1'] },
  compliance: { owner: 'admin-1', wrongRole: 'parking-1', noReach: ['student-2', 'student-1'] /* only the administrator works in compliance */, withReach: ['admin-1', 'student-1'] },
  reports: { owner: 'research-1', wrongRole: 'parking-1', noReach: ['steward-1', 'student-1'], withReach: ['admin-1', 'student-1'] },
})

/**
 * One row per work unit: [ownRecord, anotherStudent, noReach, withReach, proxy]. A proxy reads only records outside
 * health, counselling and safety, in the workspaces a student uses, and never files a request.
 */
export const UNIT_EXPECTATIONS = Object.freeze({
  'highered.admissions.application-submit': [202, 403, 403, 202, 403],
  'highered.admissions.application-status': [200, 403, 403, 200, 200],
  'highered.admissions.requirements': [200, 403, 403, 200, 200],
  'highered.admissions.document-submission': [202, 403, 403, 202, 403],
  'highered.admissions.interview': [202, 403, 403, 202, 403],
  'highered.admissions.decision-appeal': [202, 403, 403, 202, 403],
  'highered.admissions.queue': [200, 403, 403, 200, 200],
  'highered.admissions.decision': [202, 403, 403, 202, 403],
  'highered.recruiting.prospect-profile': [200, 403, 403, 200, 403],
  'highered.recruiting.cohort': [200, 403, 403, 200, 403],
  'highered.recruiting.campaign': [202, 403, 403, 202, 403],
  'highered.recruiting.outreach': [202, 403, 403, 202, 403],
  'highered.recruiting.event-registration': [202, 403, 403, 202, 403],
  'highered.recruiting.duplicate-resolution': [202, 403, 403, 202, 403],
  'highered.enrollment.offer': [200, 403, 403, 200, 200],
  'highered.enrollment.acceptance': [202, 403, 403, 202, 403],
  'highered.enrollment.deposit': [202, 403, 403, 202, 403],
  'highered.enrollment.matriculation': [200, 403, 403, 200, 200],
  'highered.housing.housing-request': [200, 403, 403, 200, 200],
  'highered.enrollment.onboarding-task': [202, 403, 403, 202, 403],
  'highered.enrollment.yield-scenario': [200, 403, 403, 200, 200],
  'highered.enrollment.offer-strategy': [202, 403, 403, 202, 403],
  'highered.registration.hold-clearance': [403, 403, 403, 403, 403],
  'highered.registration.schedule': [200, 403, 403, 200, 200],
  'highered.registration.course-search': [200, 403, 403, 200, 200],
  'highered.registration.schedule-plan': [202, 403, 403, 202, 403],
  'highered.registration.registration-change': [202, 403, 403, 202, 403],
  'highered.registration.waitlist': [202, 403, 403, 202, 403],
  'highered.registration.override-request': [202, 403, 403, 202, 403],
  'highered.academics.degree-progress': [200, 403, 403, 200, 200],
  'highered.academics.course-fit': [200, 403, 403, 200, 200],
  'highered.academics.academic-plan': [202, 403, 403, 202, 403],
  'highered.academics.advisor-appointment': [202, 403, 403, 202, 403],
  'highered.academics.learning-support': [202, 403, 403, 202, 403],
  'highered.people.directory': [200, 403, 403, 200, 403],
  'highered.people.profile': [200, 403, 403, 200, 403],
  'highered.people.review-schedule': [200, 403, 403, 200, 403],
  'highered.people.role-request': [202, 403, 403, 202, 403],
  'highered.people.access-review': [202, 403, 403, 202, 403],
  'highered.programs.program-details': [200, 403, 403, 200, 200],
  'highered.programs.curriculum-map': [200, 403, 403, 200, 200],
  'highered.programs.requirement-change': [202, 403, 403, 202, 403],
  'highered.programs.program-review': [202, 403, 403, 202, 403],
  'highered.records.transcript': [200, 403, 403, 200, 200],
  'highered.records.attendance': [200, 403, 403, 200, 200],
  'highered.records.directory': [200, 403, 403, 200, 200],
  'highered.records.record-request': [202, 403, 403, 202, 403],
  'highered.records.record-correction': [202, 403, 403, 202, 403],
  'highered.records.disclosure': [202, 403, 403, 202, 403],
  'highered.records.certificate-conferral': [202, 403, 403, 202, 403],
  'highered.finances.account-balance': [200, 403, 403, 200, 200],
  'highered.finances.payment': [202, 403, 403, 202, 403],
  'highered.finances.payment-plan': [202, 403, 403, 202, 403],
  'highered.finances.plan-request-check': [200, 403, 403, 200, 200],
  'highered.finances.reconciliation': [200, 403, 403, 200, 200],
  'highered.finances.refund': [200, 403, 403, 200, 200],
  'highered.finances.tax-document': [200, 403, 403, 200, 200],
  'highered.student-aid.package-release': [403, 403, 403, 202, 403],
  'highered.student-aid.package-response': [202, 403, 403, 202, 403],
  'highered.student-aid.aid-summary': [200, 403, 403, 200, 200],
  'highered.student-aid.aid-document': [202, 403, 403, 202, 403],
  'highered.student-aid.loan-decision': [202, 403, 403, 202, 403],
  'highered.student-aid.aid-appeal': [202, 403, 403, 202, 403],
  'highered.student-aid.disbursement-dates': [200, 403, 403, 200, 200],
  'highered.student-aid.multi-year-plan': [200, 403, 403, 200, 200],
  'highered.student-aid.disbursement': [200, 403, 403, 200, 200],
  'highered.aid-eligibility.eligibility': [200, 403, 403, 200, 200],
  'highered.aid-eligibility.renewal': [200, 403, 403, 200, 200],
  'highered.aid-eligibility.exception-review': [202, 403, 403, 202, 403],
  'highered.aid-eligibility.rule-simulation': [202, 403, 403, 202, 403],
  'highered.support.case-status': [200, 403, 403, 200, 403],
  'highered.support.case-routing': [200, 403, 403, 200, 403],
  'highered.support.service-request': [202, 403, 403, 202, 403],
  'highered.support.appointment': [202, 403, 403, 202, 403],
  'highered.support.case-message': [202, 403, 403, 202, 403],
  'highered.support.referral': [202, 403, 403, 202, 403],
  'highered.student-health.appointment': [200, 403, 403, 200, 403],
  'highered.student-health.immunization': [200, 403, 403, 200, 403],
  'highered.student-health.appointment-request': [202, 403, 403, 202, 403],
  'highered.student-health.secure-message': [202, 403, 403, 202, 403],
  'highered.student-health.accommodation-note': [202, 403, 403, 202, 403],
  'highered.housing.available-rooms': [200, 403, 403, 200, 200],
  'highered.housing.assignment': [200, 403, 403, 200, 200],
  'highered.housing.resident-assistant': [200, 403, 403, 200, 200],
  'highered.housing.roommate-matches': [200, 403, 403, 200, 200],
  'highered.housing.maintenance-status': [200, 403, 403, 200, 200],
  'highered.housing.ra-message': [202, 403, 403, 202, 403],
  'highered.housing.laundry-reservation': [202, 403, 403, 202, 403],
  'highered.housing.visitor-registration': [202, 403, 403, 202, 403],
  'highered.housing.maintenance-request': [202, 403, 403, 202, 403],
  'highered.housing.package-status': [200, 403, 403, 200, 200],
  'highered.dining.meal-plan-balance': [200, 403, 403, 200, 200],
  'highered.dining.menu': [200, 403, 403, 200, 200],
  'highered.dining.dietary-accommodation': [202, 403, 403, 202, 403],
  'highered.dining.plan-catalog': [200, 403, 403, 200, 200],
  'highered.dining.plan-choice': [202, 403, 403, 202, 403],
  'highered.dining.plan-change': [202, 403, 403, 202, 403],
  'highered.dining.dining-feedback': [202, 403, 403, 202, 403],
  'highered.identity.credential-status': [200, 403, 403, 200, 200],
  'highered.identity.card-production': [200, 403, 403, 200, 200],
  'highered.identity.first-card': [202, 403, 403, 202, 403],
  'highered.identity.replacement': [202, 403, 403, 202, 403],
  'highered.identity.lost-card': [202, 403, 403, 202, 403],
  'highered.identity.access-issue': [202, 403, 403, 202, 403],
  'highered.parking.permit': [200, 403, 403, 200, 200],
  'highered.parking.availability': [200, 403, 403, 200, 200],
  'highered.parking.gate-check': [200, 403, 403, 200, 200],
  'highered.parking.fine-balance': [200, 403, 403, 200, 200],
  'highered.parking.permit-request': [202, 403, 403, 202, 403],
  'highered.parking.visitor-parking': [202, 403, 403, 202, 403],
  'highered.parking.citation': [202, 403, 403, 202, 403],
  'highered.safety.emergency-guidance': [200, 403, 403, 200, 403],
  'highered.safety.incident-status': [200, 403, 403, 200, 403],
  'highered.safety.disclosure-requests': [200, 403, 403, 200, 403],
  'highered.safety.incident-report': [202, 403, 403, 202, 403],
  'highered.safety.escort-request': [202, 403, 403, 202, 403],
  'highered.safety.lost-property': [202, 403, 403, 202, 403],
  'highered.operations.space-availability': [200, 403, 403, 200, 403],
  'highered.operations.facility-status': [200, 403, 403, 200, 403],
  'highered.operations.work-order': [202, 403, 403, 202, 403],
  'highered.operations.event-service': [202, 403, 403, 202, 403],
  'highered.operations.vendor-request': [202, 403, 403, 202, 403],
  'highered.catalog.course-search': [200, 403, 403, 200, 200],
  'highered.catalog.course-detail': [200, 403, 403, 200, 200],
  'highered.catalog.program-catalog': [200, 403, 403, 200, 200],
  'highered.catalog.source-review': [202, 403, 403, 202, 403],
  'highered.catalog.release-publication': [202, 403, 403, 202, 403],
  'highered.schedule-optimizer.scenario': [200, 403, 403, 200, 200],
  'highered.schedule-optimizer.planning-input': [202, 403, 403, 202, 403],
  'highered.schedule-optimizer.simulation': [200, 403, 403, 200, 200],
  'highered.schedule-optimizer.scenario-approval': [202, 403, 403, 202, 403],
  'highered.schedule-optimizer.scheduler-handoff': [202, 403, 403, 202, 403],
  'highered.campus-life.event-search': [200, 403, 403, 200, 200],
  'highered.campus-life.event-rsvp': [202, 403, 403, 202, 403],
  'highered.campus-life.club-directory': [200, 403, 403, 200, 200],
  'highered.campus-life.club-membership': [202, 403, 403, 202, 403],
  'highered.campus-life.campus-message': [202, 403, 403, 202, 403],
  'highered.campus-life.moderation-queue': [200, 403, 403, 200, 200],
  'highered.compliance.policy': [200, 403, 403, 200, 403],
  'highered.compliance.obligation': [200, 403, 403, 200, 403],
  'highered.compliance.consent': [202, 403, 403, 202, 403],
  'highered.compliance.incident': [202, 403, 403, 202, 403],
  'highered.compliance.evidence-export': [202, 403, 403, 202, 403],
  'highered.reports.metric': [200, 403, 403, 200, 403],
  'highered.reports.dashboard': [200, 403, 403, 200, 403],
  'highered.reports.report-build': [202, 403, 403, 202, 403],
  'highered.reports.report-export': [202, 403, 403, 202, 403],
  'highered.reports.report-subscription': [202, 403, 403, 202, 403],
  'highered.support.case-consent': [202, 403, 403, 202, 403],
  'highered.support.case-route': [202, 403, 403, 202, 403],
  'highered.identity.card-advance': [202, 403, 403, 202, 403],
  'highered.people.role-decision': [202, 403, 403, 202, 403],
  'highered.people.access-certification': [202, 403, 403, 202, 403],
  'highered.housing.housing-preference': [202, 403, 403, 202, 403],
  'highered.housing.roommate-decision': [202, 403, 403, 202, 403],
  'highered.housing.maintenance-schedule': [202, 403, 403, 202, 403],
  'highered.parking.fine-payment': [202, 403, 403, 202, 403],
  'highered.safety.disclosure-decision': [202, 403, 403, 202, 403],
  'highered.campus-life.content-decision': [202, 403, 403, 202, 403],
  'highered.support.record-intake': [202, 403, 403, 202, 403],
  'highered.identity.record-intake': [202, 403, 403, 202, 403],
  'highered.housing.record-intake': [202, 403, 403, 202, 403],
  'highered.parking.record-intake': [202, 403, 403, 202, 403],
  'highered.safety.record-intake': [202, 403, 403, 202, 403],
  'highered.campus-life.record-intake': [202, 403, 403, 202, 403],
})
