import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export * from './costs.js'
export * from './class-metadata.js'
export * from './roles.js'
export * from './catalog-releases.js'
export * from './canonical-import.js'
export * from './experience.js'
export * from './next-term-plans.js'
export * from './schedule-construction-interview.js'
export * from './section-calendar.js'
export * from './program-requirements.js'
export * from './program-templates.js'
export * from './degree-rules.js'
export * from './academic-rules.js'
export * from './degree-audit.js'
export * from './effective-degree-audit.js'
export * from './tiered-audit.js'
export * from './degree-audit-fixtures.js'
export * from './degree-audit-flow.js'
export * from './degree-audit-rulesets.js'
export * from './rule-authoring-nlp.js'
export * from './fixed-schedules.js'
export * from './scheduler-workflows.js'
export * from './continuing-education.js'
export * from './certificate-programs.js'
export * from './service.js'
export * from './browse.js'

/**
 * The catalog is institution-owned, but its published releases are consumed
 * by applicants, students, advising, and registration.  It owns academic
 * definitions and their prices; billing, aid, payment, and ledger posting
 * remain in their respective finance packages.
 */
export const catalogModule = {
  name: '@highered/catalog',
  scope: 'institution',
  title: 'Academic catalog',
  summary: 'Versioned academic definitions, course-cost relations, and explainable estimates for student planning and registration.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  activeWhen: ['prospect', 'applicant', 'admitted', 'enrolled', 'registered', 'active_student'],
  focusAreas: ['catalog_authoring', 'catalog_releases', 'program_requirements', 'degree_audit_rules', 'degree_audit_rulesets', 'degree_audit_flow_designer', 'tiered_degree_audit', 'requirement_mapping', 'course_costs', 'continuing_education_offerings', 'certificate_programs', 'student_fit', 'guided_discovery', 'next_term_planning', 'fixed_schedule_assignment', 'scheduler_workflows'],
  policies: [
    'Published catalog revisions and their cost relations are effective-dated and never silently rewritten.',
    'Catalog rows from an external source enter a draft release only after mapping and catalog-release review; published releases are immutable snapshots.',
    'Academic-plan requirements describe major, minor, and credential fit; official degree audit and registration remain the downstream authorities.',
    'Degree requirements use declarative, versionable rules with evidence; rules cannot execute arbitrary code and audit projections never confer a credential.',
    'Tiered audit metrics are calculated before school, academic-plan, and course templates compare them to policy rules.',
    'Degree Audit flows are hostable, inspectable graphs that may trace transcript entries through declarative branches, but they never write transcripts or confer credentials.',
    'Degree Audit rulesets are versioned, lockable snapshots with integrity metadata; historical audit requests recover an exported snapshot rather than reconstructing a past policy.',
    'Catalog cost estimates are itemized planning information; billing, aid, payment, tax, and ledger posting remain owned by finance operations.',
    'A cost estimate must identify every applied relation, its version window, and the student or offering facts used to qualify it.',
    'Student-specific eligibility may shape an estimate, but no student financial record is stored in the catalog.',
    'Catalog discovery is a minimal, guided planning experience: reveal only the next decision and let AI ask one narrowing question at a time.',
    'Catalog discovery must not be driven by a transaction. It may hand an informed plan to registration or finance, but it does not register, reserve seats, bill, or collect payment.',
    'Next-term plans are editable drafts. Any later registration action must re-run the registration service eligibility, conflict, and inventory checks.',
    'Competency-based learners may receive same-term prerequisite progressions only when each selected section declares a strictly increasing progression sequence; traditional learners require prior completion.',
    'Administrators may assign published fixed schedules to eligible program cohorts, but assignment creates a traceable draft handoff rather than enrollment or seat reservation.',
    'Scheduler workflow drafts are stored as a task-plus-flow handoff with an idempotency key. Only Scheduler activation and execution history determine whether downstream workflow steps run.',
    'Continuing-education offerings express dated, all-day, recurring, and fluid time commitments; Catalog never treats an arranged schedule as an empty schedule.',
    'Certificate completion candidates are version-bound advisory evaluations. Only Student Records may confer a credential, post a transcript entry, or issue a legal document.'
  ],
}

export default catalogModule

export { CATALOG_PUBLISHED_ENTITIES, catalogFromPublished, createCatalogReadHandlersFromPublished } from './published.js'
export * from './certificate-document-template.js'
export * from './actions.js'
