/**
 * Vocabulary and unit registry (step 3.9.2). One place that says what a status, kind or type value means, how money is
 * held, and what a date and a moment in time are (the entity design standard, step 3.9.1, expects each of these).
 *
 * Rules fixed here:
 *  - A code set is versioned. Each value has an id, a label, a definition, a deprecated flag, the legacy spellings that
 *    are accepted for it and the external codes it maps to. A code is never mapped to an external code unless the
 *    mapping is certain; `external` is empty otherwise, and that is stated, not guessed.
 *  - Matching ignores case, surrounding space and the difference between space, hyphen and underscore. It returns the
 *    canonical id and keeps the original spelling beside it, so the record shows what the file said.
 *  - A value that is not in a closed code set is quarantined with a reason and counted. It is never coerced to the
 *    nearest value and never dropped. An open code set (names a college chooses, such as an award name) accepts
 *    any text, records it as written and counts it as unlisted so a person can review it.
 *  - Money is an integer count of minor units plus an ISO 4217 currency code. A decimal text is converted exactly with
 *    no floating point, and a value that cannot be exact is rejected.
 *  - A calendar date is an ISO date with no time and no zone. A moment is an ISO 8601 date-time with an explicit zone.
 *
 * This file holds no behaviour beyond pure functions over its own tables.
 */

export const VOCABULARY_REGISTRY_VERSION = '2026-11-08.vocabularies.v1'

export const VOCABULARY_MODES = Object.freeze(['closed', 'open'])
/** Longest value accepted for matching; anything longer is quarantined without being compared. */
export const MAX_VALUE_LENGTH = 200

const value = (id, label, definition, extra = {}) => Object.freeze({
  id, label, definition, deprecated: extra.deprecated === true,
  legacy: Object.freeze([...(extra.legacy || [])]), external: Object.freeze({ ...(extra.external || {}) }),
})
const vocabulary = (id, title, mode, definition, values, extra = {}) => Object.freeze({
  id, title, mode, definition, version: extra.version || 1, values: Object.freeze(values),
  ...(extra.note ? { note: extra.note } : {}),
})

/**
 * The code sets. Where a template already limits a column with `oneOf`, the same ids appear here in the same order.
 * No `external` mapping is filled in: none of these has an external code the platform can name with certainty
 * (Ed-Fi descriptors and IPEDS categories are added in a later step that can check them against a target version).
 */
const VOCABULARIES = [
  vocabulary('program-level', 'Program level', 'open', 'The level of award a program leads to.', [
    value('certificate', 'Certificate', 'A program that leads to a certificate and no degree.'),
    value('associate', 'Associate degree', 'A two-year degree.'),
    value('bachelor', 'Bachelor\'s degree', 'A four-year undergraduate degree.', { legacy: ['bachelors', 'baccalaureate'] }),
    value('master', 'Master\'s degree', 'A graduate degree beyond the bachelor\'s.', { legacy: ['masters'] }),
    value('doctoral', 'Doctoral degree', 'A research doctorate.', { legacy: ['doctorate', 'phd'] }),
    value('professional', 'Professional degree', 'A first professional degree such as law or medicine.'),
  ], { note: 'Colleges name levels their own way (for example Undergraduate), so unlisted levels are accepted and reviewed.' }),
  vocabulary('delivery-mode', 'Section delivery mode', 'closed', 'How a section meets.', [
    value('in_person', 'In person', 'The section meets in a room at stated times.', { legacy: ['on campus', 'face to face'] }),
    value('online', 'Online', 'The section is delivered entirely online.'),
    value('hybrid', 'Hybrid', 'Part of the section meets in person and part is online.', { legacy: ['blended'] }),
    value('offsite', 'Off site', 'The section meets away from the campus.', { legacy: ['off campus'] }),
  ], { note: 'The ids are the ones the catalog already uses for learning offerings.' }),
  vocabulary('staff-role', 'Staff and faculty role', 'open', 'The job role HR records for a person.', [
    value('faculty', 'Faculty', 'Teaches and grades courses.'),
    value('advisor', 'Advisor', 'Advises students on academic plans.'),
    value('registrar', 'Registrar staff', 'Works in the registrar\'s office.'),
    value('staff', 'Staff', 'Works in an administrative or support office.'),
    value('administrator', 'Administrator', 'Leads an office or department.'),
  ], { note: 'HR titles vary by college; unlisted roles are accepted and reviewed.' }),
  vocabulary('student-status', 'Student status', 'closed', 'Where a student stands with the institution on the as-of date.', [
    value('active', 'Active', 'Attending or entitled to attend in the term in effect.'),
    value('inactive', 'Inactive', 'Left the institution without completing.'),
    value('graduated', 'Graduated', 'Completed the program and left.', { legacy: ['alumnus', 'completed'] }),
    value('withdrawn', 'Withdrawn', 'Withdrew formally during or between terms.'),
    value('leave-of-absence', 'Leave of absence', 'Approved time away with the right to return.', { legacy: ['loa', 'on leave'] }),
  ], { note: 'active, inactive and graduated are what the Ed-Fi mapping produces today.' }),
  vocabulary('enrollment-status', 'Enrollment status', 'closed', 'A student\'s place in one section.', [
    value('enrolled', 'Enrolled', 'Holds a seat in the section.', { legacy: ['registered'] }),
    value('completed', 'Completed', 'Finished the section.'),
    value('dropped', 'Dropped', 'Dropped the section within the add and drop period.'),
    value('withdrawn', 'Withdrawn', 'Withdrew from the section after the drop period.'),
    value('waitlisted', 'Waitlisted', 'Waiting for a seat.', { legacy: ['wait list', 'wait-listed'] }),
  ], { note: 'The catalog counts enrolled and registered as holding a seat.' }),
  vocabulary('aid-award-status', 'Aid award status', 'closed', 'Where an aid award stands.', [
    value('offered', 'Offered', 'Offered to the student; not yet accepted.', { legacy: ['pending'] }),
    value('accepted', 'Accepted', 'Accepted by the student; not yet paid.'),
    value('disbursed', 'Disbursed', 'Paid to the student account.', { legacy: ['paid'] }),
    value('declined', 'Declined', 'Declined by the student.'),
    value('cancelled', 'Cancelled', 'Withdrawn by the college.', { legacy: ['canceled'] }),
  ], { note: 'offered, accepted, disbursed and declined, with the aliases pending and paid, are what the student-aid reader accepts today.' }),
  vocabulary('aid-award-type', 'Aid award type', 'open', 'The kind of aid an award is. The load carries the award\'s name, so any name is accepted.', [
    value('grant', 'Grant', 'Aid that is not repaid.'),
    value('scholarship', 'Scholarship', 'Merit or need aid from the college or a donor.'),
    value('loan', 'Loan', 'Aid that is repaid.'),
    value('work-study', 'Work-study', 'Aid earned through campus employment.', { legacy: ['work study', 'workstudy'] }),
    value('waiver', 'Waiver', 'A reduction in charges.'),
  ], { note: 'The student-aid reader groups an award by words in its name; a named award such as Pell Grant is accepted as written.' }),
  vocabulary('support-case-category', 'Support case category', 'closed', 'The broad reason a student support case exists.', [
    value('academic', 'Academic', 'Academic advising or course issue.'),
    value('financial', 'Financial', 'Cost, billing or aid issue.'),
    value('personal', 'Personal', 'Life or wellbeing support.'),
    value('housing', 'Housing', 'Residence or roommate issue.'),
    value('health', 'Health', 'Student health or wellbeing support.'),
    value('access', 'Access', 'Access, identity or campus services issue.'),
  ]),
  vocabulary('support-case-status', 'Support case status', 'closed', 'Where a support case stands.', [
    value('new', 'New', 'Opened and awaiting triage.'),
    value('triage', 'Triage', 'Assigned for intake and routing.'),
    value('active', 'Active', 'In progress with a case owner.'),
    value('waiting-student', 'Waiting on student', 'The case is waiting for a required student response.'),
    value('escalated', 'Escalated', 'Assigned to a specialist or compelling follow-up.'),
    value('closed', 'Closed', 'Resolved or no longer active.'),
  ]),
  vocabulary('health-intake-status', 'Health intake status', 'closed', 'Where a protected health intake stands.', [
    value('not-started', 'Not started', 'No intake has been started.'),
    value('in-progress', 'In progress', 'The intake is being completed.'),
    value('awaiting-review', 'Awaiting review', 'The intake is complete and waiting for clinical review.'),
    value('cleared', 'Cleared', 'The intake is complete and no further action is required.'),
    value('follow-up-needed', 'Follow-up needed', 'A care team needs additional action.'),
  ]),
  vocabulary('contact-channel', 'Contact channel', 'closed', 'Which channel is preferred for a student contact.', [
    value('email', 'Email', 'Email contact.'),
    value('sms', 'SMS', 'Text message.'),
    value('phone', 'Phone', 'Voice call or phone text.'),
    value('mail', 'Mail', 'Postal mail.'),
  ]),
  vocabulary('parking-permit-status', 'Parking permit status', 'closed', 'Where a parking permit stands.', [
    value('pending', 'Pending', 'Awaiting approval or issue.'),
    value('active', 'Active', 'Current and in force.'),
    value('expired', 'Expired', 'Past its end date.'),
    value('suspended', 'Suspended', 'Temporarily suspended.'),
    value('revoked', 'Revoked', 'No longer valid.'),
  ]),
  vocabulary('incident-severity', 'Incident severity', 'closed', 'How severe a campus or safety incident is.', [
    value('low', 'Low', 'Limited impact and no urgent safety issue.'),
    value('medium', 'Medium', 'Needs a prompt response.'),
    value('high', 'High', 'Urgent and requires escalation.'),
    value('critical', 'Critical', 'Immediate safety or major disruption response required.'),
  ]),
  vocabulary('incident-status', 'Incident status', 'closed', 'Where a campus incident stands.', [
    value('open', 'Open', 'The incident is active.'),
    value('in-review', 'In review', 'The incident is being triaged.'),
    value('follow-up', 'Follow-up', 'The incident is being followed up.'),
    value('closed', 'Closed', 'The incident is resolved.'),
  ]),
  vocabulary('organization-status', 'Organization status', 'closed', 'Where a campus organization stands.', [
    value('active', 'Active', 'Current and accepting members.'),
    value('paused', 'Paused', 'Temporarily inactive.'),
    value('archived', 'Archived', 'No longer active.'),
  ]),
  vocabulary('campus-event-status', 'Campus event status', 'closed', 'Where a campus event stands.', [
    value('draft', 'Draft', 'Created but not yet published.'),
    value('open', 'Open', 'Accepting RSVPs.'),
    value('full', 'Full', 'No more capacity.'),
    value('cancelled', 'Cancelled', 'Cancelled by the organizer.', { legacy: ['canceled'] }),
    value('closed', 'Closed', 'Complete or no longer open.'),
  ]),
  vocabulary('access-sync-status', 'Access sync status', 'closed', 'Whether a card or access system is in sync.', [
    value('ok', 'OK', 'The access system is in sync.'),
    value('pending', 'Pending', 'The system is waiting for sync.'),
    value('error', 'Error', 'The sync failed and needs attention.'),
  ]),
  vocabulary('charge-kind', 'Account entry kind', 'closed', 'Which way an account entry moves a student\'s balance.', [
    value('charge', 'Charge', 'Adds to what the student owes.'),
    value('payment', 'Payment', 'Takes away from what is owed; money received.'),
    value('aid', 'Aid', 'Takes away from what is owed; paid by an aid award.'),
    value('credit', 'Credit', 'Takes away from what is owed; an adjustment.'),
  ]),
  vocabulary('charge-category', 'Account entry category', 'open', 'What an account entry is for.', [
    value('tuition', 'Tuition', 'Charges for instruction.'),
    value('fees', 'Fees', 'Charges for services and facilities.', { legacy: ['fee'] }),
    value('housing', 'Housing', 'Charges for a residence hall.'),
    value('meals', 'Meals', 'Charges for a dining plan.', { legacy: ['meal plan', 'dining'] }),
    value('books', 'Books and supplies', 'Charges for course materials.'),
    value('other', 'Other', 'Anything not listed.'),
  ], { note: 'Colleges keep their own category lists; unlisted categories are accepted and reviewed.' }),
  vocabulary('role-assignment-role', 'Platform role', 'open', 'A role granted to a staff member, as the platform role table names it.', [
    value('student', 'Student', 'Reads and acts on their own records.'),
    value('advisor', 'Advisor', 'Advises students on academic plans.'),
    value('registrar', 'Registrar', 'Maintains registration and records.'),
    value('financial_aid_reviewer', 'Financial aid reviewer', 'Reviews aid applications.'),
    value('aid-director', 'Aid director', 'Leads financial aid decisions.'),
    value('student-accounts', 'Student accounts', 'Works with charges and payments.'),
    value('department-admin', 'Department administrator', 'Administers one department.'),
    value('institution-admin', 'Institution administrator', 'Administers the institution.'),
    value('auditor', 'Auditor', 'Reads ledgers and reports.'),
    value('data-steward', 'Data steward', 'Stages and publishes institution data.'),
    value('policy-author', 'Policy author', 'Drafts policy changes.'),
    value('policy-reviewer', 'Policy reviewer', 'Reviews policy changes.'),
    value('support-coach', 'Support coach', 'Works student support cases.'),
    value('id-office', 'ID office', 'Produces student ID cards.'),
    value('staff', 'Staff', 'General staff access.'),
    value('proxy', 'Parent or guardian (proxy)', 'A parent, guardian or sponsor who acts for a student with the student\'s authorisation; reads only what that authorisation covers.'),
    value('provost', 'Provost', 'Executive for academic programs and standing; sees a financial figure only when Finance shares it.'),
    value('cfo', 'CFO', 'Executive for finance, aid and accounts; sees no academic judgment.'),
  ], { note: 'The platform role table is the authority; this list can lag it, so a role not listed is accepted and reviewed.' }),
  vocabulary('role-assignment-scope', 'Role scope', 'open', 'What a role assignment covers.', [
    value('institution', 'Institution', 'The whole institution.'),
    value('department', 'Department', 'One department, named after the word.'),
    value('program', 'Program', 'One program, named after the word.'),
    value('course', 'Course', 'One course, named after the word.'),
  ], { note: 'A scope names what it covers (for example department:ENG), so a named scope is accepted as written.' }),
  vocabulary('role-assignment-status', 'Role assignment status', 'closed', 'Where a role assignment stands.', [
    value('active', 'Active', 'In force.'),
    value('pending-approval', 'Pending approval', 'Requested and not yet approved.'),
    value('expired', 'Expired', 'Ended by its end date.'),
    value('revoked', 'Revoked', 'Withdrawn before its end date.'),
  ]),
  vocabulary('regulation', 'Regulation', 'open', 'The law or rule an obligation comes from.', [
    value('ferpa', 'FERPA', 'Family Educational Rights and Privacy Act.'),
    value('hipaa', 'HIPAA', 'Health Insurance Portability and Accountability Act.'),
    value('glba', 'GLBA', 'Gramm-Leach-Bliley Act (safeguards for student financial information).'),
    value('title-ix', 'Title IX', 'Prohibition of sex discrimination in education.', { legacy: ['title 9'] }),
    value('clery', 'Clery Act', 'Campus safety and crime reporting.', { legacy: ['clery act'] }),
    value('section-504', 'Section 504', 'Rehabilitation Act accessibility requirements.'),
    value('pci-dss', 'PCI DSS', 'Payment card data security standard.'),
  ]),
  vocabulary('compliance-cadence', 'Compliance cadence', 'closed', 'How often an obligation recurs.', [
    value('once', 'Once', 'Due one time.', { legacy: ['one-time', 'one time'] }),
    value('monthly', 'Monthly', 'Due every month.'),
    value('quarterly', 'Quarterly', 'Due every three months.'),
    value('semiannual', 'Twice a year', 'Due every six months.', { legacy: ['semi-annual', 'biannual'] }),
    value('annual', 'Annual', 'Due every year.', { legacy: ['yearly', 'annually'] }),
  ]),
  vocabulary('compliance-obligation-status', 'Compliance obligation status', 'closed', 'Where an obligation stands.', [
    value('open', 'Open', 'Not yet started.'),
    value('in-progress', 'In progress', 'Started and not finished.'),
    value('complete', 'Complete', 'Finished.', { legacy: ['completed', 'done'] }),
    value('overdue', 'Overdue', 'Past its due date and not complete.'),
  ], { note: 'The compliance agent treats anything other than complete as open.' }),
  vocabulary('compliance-attestation-status', 'Compliance attestation status', 'closed', 'Where one person\'s attestation stands.', [
    value('pending', 'Pending', 'Asked for and not yet given.'),
    value('complete', 'Complete', 'Given.', { legacy: ['completed', 'done'] }),
    value('overdue', 'Overdue', 'Past its due date and not given.'),
    value('waived', 'Waived', 'Excused by the compliance officer.'),
  ]),
  vocabulary('hold-type', 'Hold type', 'open', 'The kind of hold placed on a student.', [
    value('financial', 'Financial', 'An unpaid balance or account issue.'),
    value('academic', 'Academic', 'An academic standing or requirement issue.'),
    value('advising', 'Advising', 'An advising meeting is required.'),
    value('immunization', 'Immunization', 'Immunization records are missing.'),
    value('disciplinary', 'Disciplinary', 'A conduct process is open.'),
    value('administrative', 'Administrative', 'Any other office requirement.'),
  ], { note: 'Colleges define their own hold types; unlisted types are accepted and reviewed.' }),
  vocabulary('hold-status', 'Hold status', 'closed', 'Whether a hold is in force.', [
    value('active', 'Active', 'In force.'),
    value('released', 'Released', 'Lifted; no longer blocks anything.'),
  ]),
  vocabulary('section-status', 'Section status', 'closed', 'Whether a section is running.', [
    value('active', 'Active', 'The section is offered. An empty value is read as active.'),
    value('cancelled', 'Cancelled', 'The department cancelled the section; it is no longer offered.'),
  ]),
  vocabulary('advising-kind', 'Advising relationship kind', 'closed', 'Whether an advisor is the student\'s main advisor.', [
    value('primary', 'Primary', 'The student\'s main advisor.'),
    value('interim', 'Interim', 'A temporary advisor.'),
  ]),
  vocabulary('advising-status', 'Advising relationship status', 'closed', 'Whether an advising relationship is current.', [
    value('active', 'Active', 'Current.'),
    value('ended', 'Ended', 'No longer current.'),
  ]),
  vocabulary('seat-request-status', 'Seat request status', 'closed', 'Where a seat request stands.', [
    value('pending', 'Pending', 'Awaiting a decision.'),
    value('approved', 'Approved', 'Granted by the registrar.'),
    value('denied', 'Denied', 'Rejected.'),
    value('withdrawn', 'Withdrawn', 'The student withdrew the request.'),
  ]),
  vocabulary('housing-building-kind', 'Housing building kind', 'closed', 'Whether a building is for first-year or upper-class students.', [
    value('first-year', 'First year', 'For first-year students.'),
    value('upper', 'Upper class', 'For upper-class students.'),
  ]),
  vocabulary('housing-room-type', 'Housing room type', 'closed', 'The layout of a room in a residence hall.', [
    value('single', 'Single', 'One bed.'),
    value('double', 'Double', 'Two beds.'),
    value('triple', 'Triple', 'Three beds.'),
    value('suite', 'Suite', 'A shared suite arrangement.'),
  ]),
  vocabulary('housing-assignment-status', 'Housing assignment status', 'closed', 'Where a housing assignment stands.', [
    value('awaiting-roommate', 'Awaiting roommate', 'The room is assigned but not fully matched yet.'),
    value('assigned', 'Assigned', 'The room is assigned and ready for move-in.'),
  ]),
  vocabulary('support-case-category', 'Support case category', 'closed', 'Why a student support case exists.', [
    value('academic-coaching', 'Academic coaching', 'Support for academic progress or planning.'),
    value('tutoring-referral', 'Tutoring referral', 'A tutor referral is needed.'),
    value('basic-needs-support', 'Basic needs support', 'Food, housing or emergency support.'),
    value('career-planning', 'Career planning', 'Career and professional planning.'),
    value('wellness-check-in', 'Wellness check-in', 'Wellbeing follow-up.'),
    value('accessibility-planning', 'Accessibility planning', 'Accommodation or accessibility planning.'),
  ]),
  vocabulary('support-case-status', 'Support case status', 'closed', 'Where a support case stands.', [
    value('open', 'Open', 'The case is active.'),
    value('scheduled', 'Scheduled', 'An appointment has been set.'),
    value('closed', 'Closed', 'The case has concluded.'),
  ]),
  vocabulary('parking-permit-status', 'Parking permit status', 'closed', 'Where a parking permit stands.', [
    value('active', 'Active', 'The permit is valid and active.'),
    value('pending', 'Pending', 'The permit is being processed.'),
    value('waitlist', 'Waitlist', 'The permit is on a waitlist.'),
  ]),
  vocabulary('campaign-status', 'Campaign status', 'closed', 'Where a recruitment campaign stands.', [
    value('draft', 'Draft', 'The campaign is still in draft form.'),
    value('scheduled', 'Scheduled', 'The campaign is planned for a future send.'),
    value('sent', 'Sent', 'The campaign has been sent.'),
  ]),
  vocabulary('offer-status', 'Offer status', 'closed', 'Where an admissions offer stands.', [
    value('open', 'Open', 'The offer is available to the student.'),
    value('accepted', 'Accepted', 'The student accepted the offer.'),
    value('declined', 'Declined', 'The student declined the offer.'),
  ]),
  vocabulary('curriculum-revision-status', 'Curriculum revision status', 'closed', 'Where a curriculum revision stands.', [
    value('proposed', 'Proposed', 'A change has been proposed.'),
    value('in-review', 'In review', 'The revision is being reviewed.'),
    value('approved', 'Approved', 'The revision has been approved.'),
  ]),
  vocabulary('catalog-release-status', 'Catalog release status', 'closed', 'Where a catalog release stands.', [
    value('published', 'Published', 'The catalog release is published and immutable.'),
    value('draft', 'Draft', 'The catalog release is still a draft.'),
  ]),
  vocabulary('catalog-conflict-status', 'Catalog conflict status', 'closed', 'Where a catalog conflict stands.', [
    value('review-required', 'Review required', 'A review is needed to resolve the conflict.'),
  ]),
  vocabulary('operational-exception-kind', 'Operational exception kind', 'closed', 'The kind of operational exception recorded.', [
    value('room-assignment', 'Room assignment', 'A room assignment is missing or broken.'),
    value('teaching-assignment', 'Teaching assignment', 'A teaching assignment needs attention.'),
    value('room-turnover', 'Room turnover', 'A room turnover requires action.'),
  ]),
  vocabulary('operational-exception-status', 'Operational exception status', 'closed', 'Where an operational exception stands.', [
    value('open', 'Open', 'The issue is still open.'),
    value('awaiting-confirmation', 'Awaiting confirmation', 'The issue is waiting on confirmation.'),
  ]),
  vocabulary('incident-category', 'Incident category', 'closed', 'The kind of visible campus incident reported.', [
    value('slip-and-fall', 'Slip and fall', 'A slip and fall incident.'),
    value('lost-property', 'Lost property', 'A lost property report.'),
    value('suspicious-activity', 'Suspicious activity', 'Suspicious or unusual activity.'),
    value('alarm-activation', 'Alarm activation', 'An alarm triggered or was activated.'),
    value('medical-assist', 'Medical assist', 'Medical assistance was needed.'),
    value('facilities-hazard', 'Facilities hazard', 'A facilities hazard or safety issue.'),
  ]),
  vocabulary('incident-status', 'Incident status', 'closed', 'Where an incident stands.', [
    value('responder-assigned', 'Responder assigned', 'A responder has been assigned.'),
    value('follow-up-due', 'Follow-up due', 'A follow-up is due.'),
    value('closed', 'Closed', 'The incident is closed.'),
  ]),
  vocabulary('event-status', 'Event status', 'closed', 'Where an event stands.', [
    value('open', 'Open', 'The event is open for sign-ups.'),
    value('full', 'Full', 'The event has reached capacity.'),
    value('draft', 'Draft', 'The event is still a draft.'),
  ]),
  vocabulary('campus-message-status', 'Campus message status', 'closed', 'Where a campus message stands.', [
    value('pending-approval', 'Pending approval', 'Waiting for review.'),
    value('approved', 'Approved', 'Approved for publication.'),
    value('rejected', 'Rejected', 'Rejected by a moderator.'),
  ]),
  vocabulary('transcript-request-status', 'Transcript request status', 'closed', 'Where a transcript request stands.', [
    value('requested', 'Requested', 'Asked for and not yet worked.'),
    value('processing', 'Processing', 'Being prepared or checked.', { legacy: ['in process', 'in progress'] }),
    value('sent', 'Sent', 'Sent to the recipient.'),
    value('cancelled', 'Cancelled', 'Withdrawn before it was sent.', { legacy: ['canceled'] }),
  ]),
  vocabulary('program-requirement-kind', 'Program requirement kind', 'closed', 'What kind of requirement a program asks of its students.', [
    value('core', 'Core', 'Required of every student in the program.'),
    value('major', 'Major', 'Required for the major.'),
    value('general', 'General education', 'Met from the general education list.', { legacy: ['gen ed', 'general education'] }),
    value('elective', 'Elective', 'Met from a free or restricted choice.'),
  ]),
  vocabulary('transfer-credit-status', 'Transfer credit status', 'closed', 'Where credits from another institution stand.', [
    value('awaiting', 'Awaiting evaluation', 'The transcript arrived and the credits are not evaluated yet.'),
    value('evaluated', 'Evaluated', 'The college evaluated the credits.'),
    value('declined', 'Declined', 'The college did not accept the credits.'),
  ]),
  vocabulary('release-scope', 'Record release scope', 'open', 'Which records a student has allowed a recipient to see.', [
    value('transcript', 'Transcript', 'The academic transcript.', { legacy: ['transcripts'] }),
    value('grades', 'Grades', 'Course grades.'),
    value('financial', 'Financial', 'Billing and account records.'),
    value('advising', 'Advising', 'Advising notes and plans.'),
  ], { note: 'A consent can name a narrower or wider scope; unlisted scopes are accepted and reviewed.' }),
  vocabulary('card-status', 'ID card status', 'closed', 'Where a student ID card stands.', [
    value('photo-pending', 'Photo pending', 'Waiting for the student\'s photo.'),
    value('replacement-pending', 'Replacement pending', 'A replacement card has been asked for.'),
    value('ready-for-issue', 'Ready for issue', 'Printed and ready to hand over.'),
    value('active', 'Active', 'Issued and working.'),
    value('lost', 'Lost', 'Reported lost and switched off.'),
    value('disabled', 'Disabled', 'Switched off by the ID office.'),
  ], { note: 'photo-pending, replacement-pending, ready-for-issue and active are the statuses the student-id service maps to stages.' }),
  vocabulary('photo-status', 'ID photo status', 'closed', 'Where the photo for an ID card stands.', [
    value('missing', 'Missing', 'No photo has been submitted.'),
    value('pending', 'Pending review', 'Submitted and waiting for review.', { legacy: ['submitted'] }),
    value('approved', 'Approved', 'Accepted for the card.'),
    value('rejected', 'Rejected', 'Not usable; a new photo is needed.'),
  ]),
  vocabulary('payment-plan-status', 'Payment plan status', 'closed', 'Where a payment plan stands.', [
    value('active', 'Active', 'Installments are being paid.'),
    value('completed', 'Completed', 'All installments are paid.', { legacy: ['paid in full'] }),
    value('defaulted', 'Defaulted', 'Installments were missed past the grace period.'),
    value('cancelled', 'Cancelled', 'Ended before completion.', { legacy: ['canceled'] }),
  ]),
  vocabulary('refund-status', 'Refund status', 'closed', 'Where a refund stands.', [
    value('requested', 'Requested', 'Asked for.'),
    value('approved', 'Approved', 'Approved and waiting to be sent.'),
    value('sent', 'Sent', 'Sent to the student.'),
  ]),
  vocabulary('refund-method', 'Refund method', 'closed', 'How a refund is sent; a label, never the account it goes to.', [
    value('original-payment', 'Original payment', 'Back to the card or account that paid.'),
    value('bank-transfer', 'Bank transfer', 'By bank transfer.'),
    value('check', 'Check', 'By check.', { legacy: ['cheque'] }),
  ]),
  vocabulary('aid-verification-status', 'Aid verification status', 'closed', 'Where an aid verification stands.', [
    value('pending', 'Pending', 'Documents have been asked for and not yet received.'),
    value('in-review', 'In review', 'Documents received and being checked.'),
    value('complete', 'Complete', 'Verified.', { legacy: ['completed', 'verified'] }),
    value('waived', 'Waived', 'Not required.'),
  ], { note: 'The finance reader treats pending as a verification still to do.' }),
  vocabulary('sap-review-status', 'Satisfactory academic progress review status', 'closed', 'The outcome of a progress review.', [
    value('meets_policy', 'Meets policy', 'Meets the college\'s progress policy.', { legacy: ['met', 'meeting'] }),
    value('needs_review', 'Needs review', 'A person must review it.'),
    value('warning', 'Warning', 'Below the standard; aid continues for one term.'),
    value('probation', 'Probation', 'On a plan to return to the standard.'),
    value('suspension', 'Suspension', 'Aid has stopped.', { legacy: ['suspended'] }),
  ], { note: 'meets_policy and needs_review are the values the aid-eligibility service produces.' }),
]

/** Which vocabulary each status, kind and type column of the onboarding templates uses (entity.column). */
export const COLUMN_VOCABULARIES = Object.freeze({
  'programs.level': 'program-level',
  'sections.delivery_mode': 'delivery-mode',
  'staff.role': 'staff-role',
  'students.status': 'student-status',
  'enrollments.status': 'enrollment-status',
  'aid_awards.award_type': 'aid-award-type',
  'aid_awards.status': 'aid-award-status',
  'charges.kind': 'charge-kind',
  'charges.category': 'charge-category',
  'role_assignments.role': 'role-assignment-role',
  'role_assignments.scope': 'role-assignment-scope',
  'role_assignments.status': 'role-assignment-status',
  'compliance_obligations.regulation': 'regulation',
  'compliance_obligations.cadence': 'compliance-cadence',
  'compliance_obligations.status': 'compliance-obligation-status',
  'holds.hold_type': 'hold-type',
  'holds.status': 'hold-status',
  'sections.status': 'section-status',
  'advising_relationships.kind': 'advising-kind',
  'advising_relationships.status': 'advising-status',  'seat_requests.status': 'seat-request-status',
  'housing_buildings.kind': 'housing-building-kind',
  'housing_rooms.type': 'housing-room-type',
  'housing_assignments.status': 'housing-assignment-status',
  'support_cases.category': 'support-case-category',
  'support_cases.status': 'support-case-status',
  'parking_permits.status': 'parking-permit-status',
  'campaigns.status': 'campaign-status',
  'offers.status': 'offer-status',
  'curriculum_revisions.status': 'curriculum-revision-status',
  'catalog_releases.status': 'catalog-release-status',
  'catalog_conflicts.status': 'catalog-conflict-status',
  'operational_exceptions.type': 'operational-exception-kind',
  'operational_exceptions.status': 'operational-exception-status',
  'incidents.category': 'incident-category',
  'incidents.status': 'incident-status',
  'events.status': 'event-status',
  'campus_messages.status': 'campus-message-status',  'transcript_requests.status': 'transcript-request-status',  'transfer_credits.status': 'transfer-credit-status',  'program_requirements.kind': 'program-requirement-kind',
  'release_consents.scope': 'release-scope',
  'id_credentials.card_status': 'card-status',
  'id_credentials.photo_status': 'photo-status',
  'payment_plans.status': 'payment-plan-status',
  'refunds.status': 'refund-status',
  'refunds.method': 'refund-method',
  'aid_verifications.status': 'aid-verification-status',
  'sap_reviews.status': 'sap-review-status',
  'compliance_attestations.status': 'compliance-attestation-status',
})

export const VOCABULARY_REGISTRY = Object.freeze(Object.fromEntries(VOCABULARIES.map((item) => [item.id, item])))

/**
 * How two spellings are compared: surrounding space removed, Unicode normalised (NFKC), case folded, and any run of
 * space, hyphen or underscore treated as one hyphen. Only the comparison key changes; the record keeps the original.
 */
export const matchKey = (text) => String(text).normalize('NFKC').trim().toLowerCase().replace(/[\s_-]+/gu, '-')

const SAFE_ID = /^[a-z0-9][a-z0-9_-]*$/
const SAFE_VOCABULARY_ID = /^[a-z0-9][a-z0-9-]*$/

/** One lookup table per vocabulary, with no inherited keys, so a value such as "constructor" is just text. */
const indexes = new Map()
const indexOf = (vocab) => {
  let index = indexes.get(vocab.id)
  if (index) return index
  index = new Map()
  for (const item of vocab.values) {
    // The first writer wins, so an id outranks a label and a label outranks a legacy spelling when they fold to one key.
    const add = (spelling, by) => { const key = matchKey(spelling); if (!index.has(key)) index.set(key, { item, by }) }
    add(item.id, 'id')
    add(item.label, 'label')
    for (const spelling of item.legacy) add(spelling, 'legacy')
  }
  indexes.set(vocab.id, index)
  return index
}

/** The vocabulary with this id, or null. Never reads inherited properties. */
export const resolveVocabulary = (id) => (typeof id === 'string' && SAFE_VOCABULARY_ID.test(id) && Object.hasOwn(VOCABULARY_REGISTRY, id) ? VOCABULARY_REGISTRY[id] : null)

/** Vocabulary ids referenced by column mappings (template-bound coverage set). */
export const vocabularyIds = () => [...new Set(Object.values(COLUMN_VOCABULARIES))]

/**
 * Check the registry itself: ids are well formed, no two values in one vocabulary can be mistaken for each other
 * (ids, labels and legacy spellings all share one comparison key space), and every value is defined.
 * @returns {string[]} problems; empty when the registry is sound
 */
export const validateRegistry = (registry = VOCABULARY_REGISTRY) => {
  const problems = []
  for (const [key, vocab] of Object.entries(registry)) {
    if (vocab.id !== key || !SAFE_VOCABULARY_ID.test(key)) problems.push(`${key}: vocabulary id is not well formed`)
    if (!VOCABULARY_MODES.includes(vocab.mode)) problems.push(`${key}: mode must be closed or open`)
    if (!Number.isInteger(vocab.version) || vocab.version < 1) problems.push(`${key}: version must be a whole number from 1`)
    if (!vocab.title || !vocab.definition) problems.push(`${key}: needs a title and a definition`)
    if (!vocab.values.length) problems.push(`${key}: has no values`)
    const seen = new Map()
    for (const item of vocab.values) {
      if (!SAFE_ID.test(item.id)) problems.push(`${key}.${item.id}: value id is not well formed`)
      if (!item.label || !item.definition) problems.push(`${key}.${item.id}: needs a label and a definition`)
      if (typeof item.deprecated !== 'boolean') problems.push(`${key}.${item.id}: deprecated must be true or false`)
      for (const spelling of [item.id, item.label, ...item.legacy]) {
        const k = matchKey(spelling)
        if (seen.has(k) && seen.get(k) !== item.id) problems.push(`${key}: "${spelling}" could mean ${seen.get(k)} or ${item.id}`)
        seen.set(k, item.id)
      }
    }
  }
  return problems
}

/**
 * Resolve one raw value against a vocabulary.
 *
 * A recognised value returns its canonical id and how it matched. A value outside a closed code set is quarantined with
 * a reason; it is never coerced. An open code set accepts any text and marks one it does not list as `unlisted`.
 * The original spelling is always returned unchanged.
 *
 * @returns {{ ok: true, id: string | null, original: string, matchedBy: 'id'|'label'|'legacy'|null, deprecated: boolean, unlisted: boolean }
 *   | { ok: false, original: unknown, quarantine: { reason: 'unknown_vocabulary'|'empty'|'not_text'|'too_long'|'unrecognised', vocabulary: string } }}
 */
export const normaliseValue = (vocabularyId, raw) => {
  const vocab = resolveVocabulary(vocabularyId)
  const quarantined = (reason) => ({ ok: false, original: raw, quarantine: { reason, vocabulary: String(vocabularyId) } })
  if (!vocab) return quarantined('unknown_vocabulary')
  if (typeof raw !== 'string') return quarantined(raw === null || raw === undefined ? 'empty' : 'not_text')
  if (!raw.trim()) return quarantined('empty')
  if (raw.length > MAX_VALUE_LENGTH) return quarantined('too_long')
  const hit = indexOf(vocab).get(matchKey(raw))
  if (hit) return { ok: true, id: hit.item.id, original: raw, matchedBy: hit.by, deprecated: hit.item.deprecated, unlisted: false }
  if (vocab.mode === 'open') return { ok: true, id: null, original: raw, matchedBy: null, deprecated: false, unlisted: true }
  return quarantined('unrecognised')
}

/**
 * Summarise many results for a load report: how many were recognised, unlisted (open code sets) or quarantined, by
 * reason and by vocabulary, with the distinct quarantined and unlisted spellings (bounded, so a mis-mapped column
 * cannot flood a report).
 */
export const summariseNormalisation = (results, { sampleLimit = 10, sampleLength = 40 } = {}) => {
  const summary = { total: 0, recognised: 0, unlisted: 0, quarantined: 0, byReason: {}, byVocabulary: {} }
  const forVocabulary = (id) => (summary.byVocabulary[id] ||= { recognised: 0, unlisted: 0, quarantined: 0, samples: [] })
  const sample = (bucket, original) => {
    // An empty value has nothing to show, and one over the length limit is counted but never copied into a report.
    if (typeof original !== 'string' || !original.trim() || original.length > MAX_VALUE_LENGTH) return
    const text = original.length > sampleLength ? `${original.slice(0, sampleLength)}…` : original
    if (bucket.samples.length < sampleLimit && !bucket.samples.includes(text)) bucket.samples.push(text)
  }
  for (const { vocabulary: id, result } of results) {
    summary.total += 1
    const bucket = forVocabulary(id)
    if (!result.ok) {
      summary.quarantined += 1
      bucket.quarantined += 1
      summary.byReason[result.quarantine.reason] = (summary.byReason[result.quarantine.reason] || 0) + 1
      sample(bucket, result.original)
    } else if (result.unlisted) {
      summary.unlisted += 1
      bucket.unlisted += 1
      sample(bucket, result.original)
    } else {
      summary.recognised += 1
      bucket.recognised += 1
    }
  }
  return summary
}

// ---- money ------------------------------------------------------------------------------------------------------

/** Minor digits of the ISO 4217 currencies the platform accepts. A currency not listed is refused. */
export const CURRENCIES = Object.freeze({
  USD: 2, CAD: 2, EUR: 2, GBP: 2, AUD: 2, NZD: 2, CHF: 2, MXN: 2, JPY: 0, KRW: 0, KWD: 3, BHD: 3,
})
export const DEFAULT_CURRENCY = 'USD'

const SAFE_MAX = BigInt(Number.MAX_SAFE_INTEGER)

/**
 * Convert a decimal amount to integer minor units, exactly. Nothing is rounded: a value with more decimals than the
 * currency has minor digits is rejected (trailing zeros are exact and allowed). Accepted text is plain decimal
 * (`12`, `12.5`, `-0.50`) or decimal with comma thousands (`1,234.50`, `1,234,567`). Rejected as ambiguous: a lone comma
 * (`1,00`, `1,234`), a comma decimal (`1.234,50`), spaces, symbols and exponents. A JavaScript number is read through its
 * shortest decimal text, so `0.1 + 0.2` (0.30000000000000004) is rejected, not rounded.
 *
 * @returns {{ ok: true, minor: number, currency: string } | { ok: false, reason: string }}
 */
export const parseMoney = (input, { currency = DEFAULT_CURRENCY, allowNegative = false } = {}) => {
  if (typeof currency !== 'string' || !Object.hasOwn(CURRENCIES, currency)) return { ok: false, reason: 'unknown_currency' }
  const digits = CURRENCIES[currency]
  let text
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return { ok: false, reason: 'invalid_number' }
    text = String(input)
    if (/e/i.test(text)) return { ok: false, reason: 'exponent' }
  } else if (typeof input === 'string') {
    text = input.trim()
  } else return { ok: false, reason: input === null || input === undefined ? 'empty' : 'not_text_or_number' }
  if (!text) return { ok: false, reason: 'empty' }
  if (/e/i.test(text) && /^[-+]?[\d.,]+e[-+]?\d+$/i.test(text)) return { ok: false, reason: 'exponent' }
  let negative = false
  if (text.startsWith('-')) { negative = true; text = text.slice(1) } else if (text.startsWith('+')) return { ok: false, reason: 'invalid_number' }
  const [whole = '', fraction, extra] = text.split('.')
  if (extra !== undefined) return { ok: false, reason: 'invalid_number' }
  // A comma after the point (1.234,50) is a European decimal, which this parser will not guess at.
  if (fraction !== undefined && fraction.includes(',')) return { ok: false, reason: 'ambiguous_separator' }
  let integerPart = whole
  if (whole.includes(',')) {
    // Thousands only: groups of three after a leading group of one to three digits. A lone group (1,234) could be a
    // European decimal, so it is ambiguous unless a decimal point follows or the comma repeats.
    if (!/^\d{1,3}(,\d{3})+$/.test(whole)) return { ok: false, reason: 'ambiguous_separator' }
    if (fraction === undefined && !whole.includes(',', whole.indexOf(',') + 1)) return { ok: false, reason: 'ambiguous_separator' }
    integerPart = whole.replaceAll(',', '')
  }
  if (!/^\d+$/.test(integerPart)) return { ok: false, reason: 'invalid_number' }
  if (fraction !== undefined && !/^\d+$/.test(fraction)) return { ok: false, reason: 'invalid_number' }
  let fractionDigits = fraction ?? ''
  if (fractionDigits.length > digits) {
    if (/[1-9]/.test(fractionDigits.slice(digits))) return { ok: false, reason: 'too_many_decimals' }
    fractionDigits = fractionDigits.slice(0, digits)
  }
  fractionDigits = fractionDigits.padEnd(digits, '0')
  let minor = BigInt(integerPart + fractionDigits)
  if (minor > SAFE_MAX) return { ok: false, reason: 'too_large' }
  if (negative && minor !== 0n) {
    if (!allowNegative) return { ok: false, reason: 'negative_not_allowed' }
    minor = -minor
  } else if (negative && !allowNegative) return { ok: false, reason: 'negative_not_allowed' }
  return { ok: true, minor: Number(minor), currency }
}

/** Format integer minor units as an exact decimal text (`12345` USD is `123.45`). Never uses floating point. */
export const formatMoney = (minor, currency = DEFAULT_CURRENCY) => {
  if (!Number.isSafeInteger(minor)) throw new RangeError('Money is a whole number of minor units.')
  if (typeof currency !== 'string' || !Object.hasOwn(CURRENCIES, currency)) throw new RangeError('Unknown currency.')
  const digits = CURRENCIES[currency]
  const sign = minor < 0 ? '-' : ''
  const text = String(BigInt(Math.abs(minor))).padStart(digits + 1, '0')
  return digits ? `${sign}${text.slice(0, -digits)}.${text.slice(-digits)}` : `${sign}${text}`
}

// ---- dates and moments ------------------------------------------------------------------------------------------

const daysIn = (year, month) => [31, (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
const realDate = (year, month, day) => month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month)

/**
 * A calendar date: `YYYY-MM-DD`, a real day, and nothing else. A date that carries a time or a zone is rejected,
 * because a calendar day is the same day wherever it is read.
 * @returns {{ ok: true, date: string } | { ok: false, reason: 'empty'|'not_text'|'has_time_or_zone'|'not_iso'|'not_a_date' }}
 */
export const validateCalendarDate = (input) => {
  if (typeof input !== 'string') return { ok: false, reason: input === null || input === undefined ? 'empty' : 'not_text' }
  const text = input.trim()
  if (!text) return { ok: false, reason: 'empty' }
  if (/^\d{4}-\d{2}-\d{2}[T ]/.test(text)) return { ok: false, reason: 'has_time_or_zone' }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return { ok: false, reason: 'not_iso' }
  const [year, month, day] = match.slice(1).map(Number)
  if (year < 1 || !realDate(year, month, day)) return { ok: false, reason: 'not_a_date' }
  return { ok: true, date: text }
}

/**
 * A moment in time: ISO 8601 `YYYY-MM-DDTHH:MM[:SS[.fraction]]` with an explicit zone (`Z` or `+HH:MM`). A date-time with
 * no zone is rejected as ambiguous, since the same text names different moments in different places. Returns the
 * same instant in UTC and the zone offset the source used.
 * @returns {{ ok: true, instant: string, offset: string, original: string } | { ok: false, reason: 'empty'|'not_text'|'ambiguous_local_time'|'not_iso'|'not_a_moment'|'bad_offset' }}
 */
export const validateMoment = (input) => {
  if (typeof input !== 'string') return { ok: false, reason: input === null || input === undefined ? 'empty' : 'not_text' }
  const text = input.trim()
  if (!text) return { ok: false, reason: 'empty' }
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})?$/.exec(text)
  if (!match) return { ok: false, reason: /^\d{4}-\d{2}-\d{2}$/.test(text) ? 'ambiguous_local_time' : 'not_iso' }
  const [, y, mo, d, h, mi, s = '00', fraction = '', zone] = match
  if (!zone) return { ok: false, reason: 'ambiguous_local_time' }
  const [year, month, day, hour, minute, second] = [y, mo, d, h, mi, s].map(Number)
  // Date.UTC reads a year below 100 as 19xx, so a moment needs a four-digit year from 1000.
  if (year < 1000 || !realDate(year, month, day) || hour > 23 || minute > 59 || second > 59) return { ok: false, reason: 'not_a_moment' }
  let offsetMinutes = 0
  if (zone !== 'Z') {
    const [oh, om] = zone.slice(1).split(':').map(Number)
    if (oh > 14 || om > 59 || (oh === 14 && om > 0)) return { ok: false, reason: 'bad_offset' }
    offsetMinutes = (zone[0] === '-' ? -1 : 1) * (oh * 60 + om)
  }
  const utc = new Date(Date.UTC(year, month - 1, day, hour, minute, second) - offsetMinutes * 60000)
  if (Number.isNaN(utc.getTime())) return { ok: false, reason: 'not_a_moment' }
  const millis = fraction ? `.${fraction.slice(1, 4).padEnd(3, '0')}` : ''
  return { ok: true, instant: `${utc.toISOString().slice(0, 19)}${millis}Z`, offset: zone === 'Z' ? '+00:00' : zone, original: text }
}
