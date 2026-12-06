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
  student: Object.freeze({ id: 'student', label: 'Student', ...seeded('student-full', 'Biology B.S. · Fall 2026') }),
  advisor: Object.freeze({ id: 'advisor', label: 'Advisor', person: 'Dana Whitfield', title: 'Academic advisor' }),
  policy: Object.freeze({ id: 'policy', label: 'Policy author', person: 'Priya Raman', title: 'Policy author' }),
  registrar: Object.freeze({ id: 'registrar', label: 'Registrar', person: 'Marcus Oyelaran', title: 'Registrar and policy reviewer' }),
  auditor: Object.freeze({ id: 'auditor', label: 'Auditor', person: 'Hana Kobayashi', title: 'Internal auditor' }),
  admin: Object.freeze({ id: 'admin', label: 'Operations', person: 'Sam Okafor', title: 'Institution administrator' }),
  executive: Object.freeze({ id: 'executive', label: 'Executive', ...seeded('provost') }),
  applicant: Object.freeze({ id: 'applicant', label: 'Applicant', ...seeded('enrollee', 'Applying to Biology B.S. · Spring 2027') }),
  admissions: Object.freeze({ id: 'admissions', label: 'Admissions', person: 'Rosa Delgado', title: 'Admissions reviewer' }),
  aid: Object.freeze({ id: 'aid', label: 'Financial aid', person: 'Tomas Whitaker', title: 'Financial aid officer' }),
  recruiter: Object.freeze({ id: 'recruiter', label: 'Recruiter', person: 'Casey Morgan', title: 'Recruiter' }),
  'enrollment-manager': Object.freeze({ id: 'enrollment-manager', label: 'Enrollment manager', person: 'Noor Haddad', title: 'Enrollment manager' }),
  'talent-lead': Object.freeze({ id: 'talent-lead', label: 'Talent acquisition', person: 'Lena Fischer', title: 'Talent acquisition lead' }),
  'curriculum-lead': Object.freeze({ id: 'curriculum-lead', label: 'Curriculum lead', person: 'Imani Brooks', title: 'Curriculum lead' }),
  'curriculum-committee': Object.freeze({ id: 'curriculum-committee', label: 'Curriculum committee', person: 'Tomasz Wrona', title: 'Curriculum committee chair' }),
  dean: Object.freeze({ id: 'dean', label: 'Dean', person: 'Alicia Moreau', title: 'Dean of the college' }),
  'catalog-manager': Object.freeze({ id: 'catalog-manager', label: 'Catalog manager', person: 'Naledi Okonkwo', title: 'Catalog manager' }),
  scheduler: Object.freeze({ id: 'scheduler', label: 'Scheduler', person: 'Jonas Weber', title: 'Scheduling office' }),
  'aid-reviewer': Object.freeze({ id: 'aid-reviewer', label: 'Aid reviewer', person: 'Imogen Tarr', title: 'Financial aid reviewer' }),
  'aid-director': Object.freeze({ id: 'aid-director', label: 'Aid director', person: 'Gordon Ashby', title: 'Financial aid director' }),
  'student-accounts': Object.freeze({ id: 'student-accounts', label: 'Student accounts', person: 'Marisol Vega', title: 'Student accounts office' }),
  'support-coach': Object.freeze({ id: 'support-coach', label: 'Support coach', person: 'Beatriz Lowell', title: 'Student support coach' }),
  'id-office': Object.freeze({ id: 'id-office', label: 'ID office', person: 'Kwame Adjei', title: 'Student ID office' }),
  'department-admin': Object.freeze({ id: 'department-admin', label: 'Department administrator', person: 'Priya Raman', title: 'Department administrator' }),
  'access-admin': Object.freeze({ id: 'access-admin', label: 'Access administrator', person: 'Daniel Ferreira', title: 'Institution access administrator' }),
  'housing-coordinator': Object.freeze({ id: 'housing-coordinator', label: 'Housing coordinator', person: 'Mei Tanaka', title: 'Residence life housing coordinator' }),
  'dining-manager': Object.freeze({ id: 'dining-manager', label: 'Dining manager', person: 'Rafael Ortiz', title: 'Campus dining manager' }),
  'parking-manager': Object.freeze({ id: 'parking-manager', label: 'Parking manager', person: 'Hannah Boyd', title: 'Parking and transportation manager' }),
  'safety-responder': Object.freeze({ id: 'safety-responder', label: 'Safety responder', person: 'Colm Reyes', title: 'Campus safety on-call responder' }),
  'events-moderator': Object.freeze({ id: 'events-moderator', label: 'Events moderator', person: 'Zainab Idowu', title: 'Campus events moderator' }),
  'student-affairs': Object.freeze({ id: 'student-affairs', label: 'Student affairs', person: 'Oliver Grant', title: 'Student affairs administrator' }),
  'institutional-research': Object.freeze({ id: 'institutional-research', label: 'Institutional research', person: 'Naomi Park', title: 'Institutional research analyst' }),
  'data-steward': Object.freeze({ id: 'data-steward', label: 'Data steward', person: 'Victor Salazar', title: 'Institutional data steward' }),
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
