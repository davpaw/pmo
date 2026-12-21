import { ENTITIES } from './templates.js'

/**
 * The data the GA beta needs, and where each piece comes from (step 7.2.1).
 *
 * Every entity is supplied one of four ways:
 *   import    the college sends it, from the system named in `source`; its owner corrects it there
 *   derived   HigherEd computes it from other entities; nothing is sent
 *   authored  HigherEd creates it when someone decides something (a waitlist request, a catalog release)
 *   later     the beta does not load it; the unit that reads it answers "not loaded" until a college provides it
 *
 * Every import entity, the original ten and the twelve the beta adds, has its template in templates.js (the twelve were
 * drafts here until step 7.2.2 promoted them), and is listed below with its source and owner. A template never carries
 * an account or routing number, a tax identifier or a date of birth; the test that reads this file checks the column
 * names for that.
 */
export const SUPPLY_KINDS = Object.freeze(['import', 'derived', 'authored', 'later'])

/** Source systems named by what they do, because each college's product differs. */
export const SOURCES = Object.freeze({
  sis: 'student information system',
  hr: 'HR and identity management',
  billing: 'billing and student accounts system',
  aid: 'financial aid system',
  card: 'ID card system',
  training: 'compliance training system',
  lms: 'learning management system',
  tax: 'tax-form provider',
})

const supply = (kind, source, owner, extra = {}) => ({ kind, source, owner, ...extra })

/** Who supplies each entity and who corrects it. The first ten are the existing import templates. */
export const ENTITY_SUPPLY = Object.freeze({
  terms: supply('import', SOURCES.sis, 'registrar'),
  programs: supply('import', SOURCES.sis, 'registrar'),
  courses: supply('import', SOURCES.sis, 'registrar'),
  sections: supply('import', SOURCES.sis, 'registrar'),
  staff: supply('import', SOURCES.hr, 'HR office'),
  students: supply('import', SOURCES.sis, 'registrar'),
  enrollments: supply('import', SOURCES.sis, 'registrar'),
  aid_awards: supply('import', SOURCES.aid, 'financial aid office'),
  grades: supply('import', SOURCES.sis, 'registrar'),
  class_assignments: supply('import', SOURCES.lms, 'registrar'),
  class_grades: supply('import', SOURCES.lms, 'registrar'),
  charges: supply('import', SOURCES.billing, 'bursar'),
  // Beyond the ten (templates added in step 7.2.2)
  holds: supply('import', SOURCES.sis, 'registrar'),
  advising_relationships: supply('import', SOURCES.sis, 'advising office'),
  role_assignments: supply('import', SOURCES.hr, 'IT access administrator'),
  payment_plans: supply('import', SOURCES.billing, 'bursar'),
  refunds: supply('import', SOURCES.billing, 'bursar'),
  transcript_requests: supply('import', SOURCES.sis, 'registrar'),
  release_consents: supply('import', SOURCES.sis, 'registrar'),
  transfer_credits: supply('import', SOURCES.sis, 'registrar'),
  program_requirements: supply('import', SOURCES.sis, 'registrar'),
  aid_verifications: supply('import', SOURCES.aid, 'financial aid office'),
  sap_reviews: supply('import', SOURCES.aid, 'financial aid office'),
  id_credentials: supply('import', SOURCES.card, 'ID office'),
  compliance_obligations: supply('import', SOURCES.training, 'compliance officer'),
  compliance_attestations: supply('import', SOURCES.training, 'compliance officer'),
  // Degree requirements and prerequisites are modelled and loaded by step 4.7.7
  degree_requirements: supply('import', SOURCES.sis, 'registrar', { step: '4.7.7' }),
  prerequisites: supply('import', SOURCES.sis, 'registrar', { step: '4.7.7' }),
  // Computed or created here
  term_summaries: supply('derived', 'computed from grades and enrollments', 'institutional research'),
  seat_requests: supply('authored', 'created when a student asks for a seat or an override', 'registrar'),
  catalog_releases: supply('authored', 'created when the catalog manager publishes a release', 'catalog manager'),
  catalog_conflicts: supply('authored', 'raised when a source review finds a conflict', 'catalog manager'),
  // Not loaded in the beta
  attendance: supply('later', SOURCES.lms, 'registrar'),
  tax_documents: supply('later', SOURCES.tax, 'bursar'),
})

const U = (module, key) => `highered.${module}.${key}`
const needs = (module, table) => Object.fromEntries(Object.entries(table).map(([key, entities]) => [U(module, key), Object.freeze(entities)]))

/**
 * The entities each beta unit reads or acts on. A read lists what it answers from; a proposal lists what the decision
 * is about, so the college knows what must be loaded before the unit can be used. Derived and authored entities appear
 * where the unit needs them; "later" entities appear so the unit's "not loaded" answer is expected, not a surprise.
 */
export const BETA_UNIT_NEEDS = Object.freeze({
  ...needs('registration', { 'course-search': ['courses', 'sections', 'terms'], schedule: ['enrollments', 'sections', 'courses', 'terms', 'students'], 'registration-change': ['enrollments', 'sections', 'holds', 'students', 'terms'], 'hold-clearance': ['holds', 'students'], 'override-request': ['enrollments', 'sections', 'holds', 'prerequisites', 'students'], 'schedule-plan': ['sections', 'courses', 'enrollments', 'students'], waitlist: ['sections', 'enrollments', 'seat_requests', 'students'] }),
  ...needs('academics', { 'policy-change': ['sections', 'enrollments'], 'degree-progress': ['grades', 'programs', 'courses', 'degree_requirements', 'students'], 'course-fit': ['courses', 'prerequisites', 'grades', 'programs', 'students'], 'academic-plan': ['degree_requirements', 'grades', 'courses', 'students'], 'advisor-appointment': ['advising_relationships', 'staff', 'students'], 'learning-support': ['students', 'advising_relationships'] }),
  ...needs('catalog', { 'course-search': ['courses', 'programs'], 'course-detail': ['courses', 'sections', 'prerequisites'], 'program-catalog': ['programs', 'degree_requirements', 'courses'], 'release-publication': ['courses', 'programs', 'catalog_releases'], 'source-review': ['courses', 'programs', 'catalog_conflicts'] }),
  ...needs('records', { transcript: ['grades', 'courses', 'terms', 'students', 'transfer_credits'], attendance: ['attendance', 'sections', 'students'], directory: ['students'], 'class-roster': ['sections', 'enrollments', 'students'], 'class-grades': ['grades', 'sections', 'students', 'class_assignments', 'class_grades'], 'grade-finalization': ['grades', 'sections', 'students'], 'grade-unlock': ['grades', 'sections', 'students'], 'record-request': ['transcript_requests', 'students', 'holds'], 'record-correction': ['grades', 'students'], disclosure: ['release_consents', 'transcript_requests', 'students'], 'certificate-conferral': ['grades', 'programs', 'degree_requirements', 'program_requirements', 'students'] }),
  ...needs('finances', { 'account-balance': ['charges', 'payment_plans', 'students'], refund: ['refunds', 'students'], 'tax-document': ['tax_documents', 'students'], payment: ['charges', 'payment_plans', 'students'], 'payment-plan': ['charges', 'payment_plans', 'students'], 'plan-request-check': ['charges', 'payment_plans', 'students'], reconciliation: ['charges', 'payment_plans', 'aid_awards', 'students'] }),
  ...needs('student-aid', { 'aid-summary': ['aid_awards', 'aid_verifications', 'students'], disbursement: ['aid_awards', 'students'], 'disbursement-dates': ['aid_awards', 'aid_verifications', 'students'], 'multi-year-plan': ['aid_awards', 'students'], 'aid-appeal': ['aid_awards', 'sap_reviews', 'students'], 'aid-document': ['aid_verifications', 'students'], 'package-release': ['aid_awards', 'aid_verifications', 'students', 'terms'], 'package-response': ['aid_awards', 'students', 'terms'], 'loan-decision': ['aid_awards', 'students'] }),
  ...needs('aid-eligibility', { eligibility: ['aid_awards', 'sap_reviews', 'grades', 'students'], renewal: ['aid_awards', 'sap_reviews', 'grades', 'students'], 'exception-review': ['aid_awards', 'sap_reviews', 'grades', 'students'], 'rule-simulation': ['aid_awards', 'sap_reviews', 'grades', 'students'] }),
  ...needs('people', { 'access-report': ['students', 'staff'], directory: ['staff', 'role_assignments'], profile: ['staff', 'role_assignments'], 'access-review': ['role_assignments', 'staff'], 'role-request': ['role_assignments', 'staff'], 'review-schedule': ['role_assignments', 'staff'], 'role-decision': ['role_assignments', 'staff'], 'access-certification': ['role_assignments', 'staff'] }),
  ...needs('identity', { 'credential-status': ['id_credentials', 'students'], 'access-issue': ['id_credentials', 'students'], 'lost-card': ['id_credentials', 'students'], replacement: ['id_credentials', 'students'], 'first-card': ['id_credentials', 'students'], 'card-production': ['id_credentials', 'students'], 'card-advance': ['id_credentials', 'students'], 'record-intake': ['id_credentials', 'students'] }),
  ...needs('compliance', { policy: [], obligation: ['compliance_obligations', 'compliance_attestations', 'staff'], consent: ['release_consents', 'students'], incident: ['staff'], 'evidence-export': ['compliance_obligations', 'compliance_attestations'] }),
  ...needs('reports', { dashboard: ['term_summaries', 'students', 'enrollments', 'grades'], metric: ['term_summaries', 'enrollments', 'grades', 'charges'], 'report-build': ['term_summaries', 'students', 'enrollments'], 'report-export': ['term_summaries'], 'report-subscription': [] }),
})

const existing = new Set(Object.keys(ENTITIES))

/** Every entity the beta names, with how it is supplied, who owns it, which template it has and which units need it. */
export const betaEntityPlan = () => Object.entries(ENTITY_SUPPLY).map(([id, how]) => {
  const units = Object.entries(BETA_UNIT_NEEDS).filter(([, entities]) => entities.includes(id)).map(([unit]) => unit)
  const template = existing.has(id) ? 'in the import templates' : how.step ? `modelled in step ${how.step}` : null
  return { id, kind: how.kind, source: how.source, owner: how.owner, template, units }
})

