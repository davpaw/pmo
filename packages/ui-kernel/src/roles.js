/**
 * The shared directory of people and roles. In production this comes from the
 * identity provider; in the pilot it is a fixture every module can read so a
 * proposal can name the person who must decide it without importing that
 * person's module.
 */
import { getPersona } from '@highered/demo-state/personas'

/** The person for a role the persona seed covers: the seed's name and, when it has one, its title. */
const seeded = (personaId, title) => {
  const persona = getPersona(personaId)
  return { person: persona.name, title: persona.title || title }
}

export const ROLE_DIRECTORY = Object.freeze({
  educator: Object.freeze({ id: 'educator', label: 'Educator', ...seeded('educator', null) }),
  student: Object.freeze({ id: 'student', label: 'Student', ...seeded('student-full', 'Biology B.S. · Fall 2026') }),
  advisor: Object.freeze({ id: 'advisor', label: 'Advisor', ...seeded('advisor') }),
  policy: Object.freeze({ id: 'policy', label: 'Policy author', ...seeded('policy') }),
  registrar: Object.freeze({ id: 'registrar', label: 'Registrar', ...seeded('registrar') }),
  auditor: Object.freeze({ id: 'auditor', label: 'Auditor', ...seeded('auditor') }),
  admin: Object.freeze({ id: 'admin', label: 'Operations', ...seeded('admin') }),
  executive: Object.freeze({ id: 'executive', label: 'Executive', ...seeded('provost') }),
  applicant: Object.freeze({ id: 'applicant', label: 'Applicant', ...seeded('enrollee', 'Applying to Biology B.S. · Spring 2027') }),
  admissions: Object.freeze({ id: 'admissions', label: 'Admissions', ...seeded('admissions') }),
  aid: Object.freeze({ id: 'aid', label: 'Financial aid', ...seeded('aid') }),
  recruiter: Object.freeze({ id: 'recruiter', label: 'Recruiter', ...seeded('recruiter') }),
  'enrollment-manager': Object.freeze({ id: 'enrollment-manager', label: 'Enrollment manager', ...seeded('enrollment-manager') }),
  'talent-lead': Object.freeze({ id: 'talent-lead', label: 'Talent acquisition', ...seeded('talent-lead') }),
  'curriculum-lead': Object.freeze({ id: 'curriculum-lead', label: 'Curriculum lead', ...seeded('curriculum-lead') }),
  'curriculum-committee': Object.freeze({ id: 'curriculum-committee', label: 'Curriculum committee', ...seeded('curriculum-committee') }),
  dean: Object.freeze({ id: 'dean', label: 'Dean', ...seeded('dean') }),
  'catalog-manager': Object.freeze({ id: 'catalog-manager', label: 'Catalog manager', ...seeded('catalog-manager') }),
  scheduler: Object.freeze({ id: 'scheduler', label: 'Scheduler', ...seeded('scheduler') }),
  'aid-reviewer': Object.freeze({ id: 'aid-reviewer', label: 'Aid reviewer', ...seeded('aid-reviewer') }),
  'aid-director': Object.freeze({ id: 'aid-director', label: 'Aid director', ...seeded('aid-director') }),
  'student-accounts': Object.freeze({ id: 'student-accounts', label: 'Student accounts', ...seeded('student-accounts') }),
  'support-coach': Object.freeze({ id: 'support-coach', label: 'Support coach', ...seeded('support-coach') }),
  'id-office': Object.freeze({ id: 'id-office', label: 'ID office', ...seeded('id-office') }),
  'department-admin': Object.freeze({ id: 'department-admin', label: 'Department administrator', ...seeded('department-admin') }),
  'access-admin': Object.freeze({ id: 'access-admin', label: 'Access administrator', ...seeded('access-admin') }),
  'housing-coordinator': Object.freeze({ id: 'housing-coordinator', label: 'Housing coordinator', ...seeded('housing-coordinator') }),
  'dining-manager': Object.freeze({ id: 'dining-manager', label: 'Dining manager', ...seeded('dining-manager') }),
  'parking-manager': Object.freeze({ id: 'parking-manager', label: 'Parking manager', ...seeded('parking-manager') }),
  'safety-responder': Object.freeze({ id: 'safety-responder', label: 'Safety responder', ...seeded('safety-responder') }),
  'events-moderator': Object.freeze({ id: 'events-moderator', label: 'Events moderator', ...seeded('events-moderator') }),
  'student-affairs': Object.freeze({ id: 'student-affairs', label: 'Student affairs', ...seeded('student-affairs') }),
  'institutional-research': Object.freeze({ id: 'institutional-research', label: 'Institutional research', ...seeded('institutional-research') }),
  'data-steward': Object.freeze({ id: 'data-steward', label: 'Data steward', ...seeded('data-steward') }),
})

/** A role record for a module: the directory entry plus the route it opens on. */
export const roleOf = (id, landing) => {
  const entry = ROLE_DIRECTORY[id]
  if (!entry) throw new Error(`Unknown role: ${id}`)
  return Object.freeze({ ...entry, landing })
}

export const roleLabel = (id) => ROLE_DIRECTORY[id]?.label || id

/**
 * Which platform roles a pilot role acts with, and the reverse. The one map lives in src/contracts/pilot-roles.js so the
 * platform server reads the same one; a pilot role with no platform counterpart gets an empty list.
 */
export { PILOT_PLATFORM_ROLES, pilotRolesOf, platformRolesOf } from '../../../src/contracts/pilot-roles.js'
export const personOf = (id) => ROLE_DIRECTORY[id]?.person || id
