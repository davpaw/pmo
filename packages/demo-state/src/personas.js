/**
 * The persona seed: the people every demo surface shows, defined once.
 *
 * The names are the suite's (ui-suite is the demo surface): the student and the applicant are the people ui-kernel and
 * ui-student already show, so the showcase, the shell and the fixtures say the same name. The frozen root app keeps its own.
 *
 * A persona is data keyed to a canonical platform role (src/contracts/pilot-roles.js).
 * It names a person and says which role they act in; it grants no permission.
 * Permissions stay in the platform server's authorization grants and the role
 * vocabulary, so adding a persona here never widens anyone's access.
 *
 * To add a persona, add one `definePersona({...})` record to PERSONAS below:
 *   id        unique, lower-case, used by surfaces to look the person up
 *   name      full display name; given     first name; short  how a narrative refers to them
 *   label     one-line description of who they are
 *   roles     demo persona ids that map to canonical roles (source 'demo'), or
 *   platformRoles  platform role ids (source 'platform'), for a role the demo set lacks
 *   pilotRoles     suite role ids (source 'pilot', the keys of ui-kernel's ROLE_DIRECTORY), for the people the suite shows
 *   title     optional job title
 * `definePersona` throws when a field is missing, the id repeats, or a role does
 * not map to a canonical role, so a typo fails at import time and in the tests.
 * A surface must read people from here rather than writing a name in its own
 * source; personas.test.js fails when a seed name appears elsewhere in demo-state
 * or in suite-showcase.
 *
 * SHOWCASE_APPLICATION_SEED holds the figures and the featured person for each
 * suite-showcase role application. The figures are illustrative demo signals
 * (`basis: 'illustrative'`), not measurements; step 7.10.33 compares the live
 * suite with them and replaces any that the suite can derive.
 */

import { canonicalRoleIdsFor } from '../../../src/contracts/pilot-roles.js'

const PERSONA_IDS = new Set()

const text = (value, field, id) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`persona ${id || '(unnamed)'}: ${field} is required`)
  return value.trim()
}

/** @param {{ id: string, name: string, given: string, short: string, label: string, roles?: string[], platformRoles?: string[], pilotRoles?: string[], title?: string }} record */
export const definePersona = (record) => {
  const id = text(record.id, 'id', record.id)
  if (PERSONA_IDS.has(id)) throw new Error(`persona ${id}: id is already defined`)
  const roles = record.roles || []
  const platformRoles = record.platformRoles || []
  const pilotRoles = record.pilotRoles || []
  if (!roles.length && !platformRoles.length && !pilotRoles.length) throw new Error(`persona ${id}: at least one role is required`)
  const canonicalRoles = [...new Set([
    ...roles.flatMap((role) => canonicalRoleIdsFor('demo', role)),
    ...platformRoles.flatMap((role) => canonicalRoleIdsFor('platform', role)),
    ...pilotRoles.flatMap((role) => canonicalRoleIdsFor('pilot', role)),
  ])]
  for (const role of roles) if (!canonicalRoleIdsFor('demo', role).length) throw new Error(`persona ${id}: demo role "${role}" does not map to a canonical role`)
  for (const role of platformRoles) if (!canonicalRoleIdsFor('platform', role).length) throw new Error(`persona ${id}: platform role "${role}" does not map to a canonical role`)
  for (const role of pilotRoles) if (!canonicalRoleIdsFor('pilot', role).length) throw new Error(`persona ${id}: pilot role "${role}" does not map to a canonical role`)
  // build and validate the whole record before the id is registered, so a refused record does not reserve its id
  const persona = Object.freeze({
    id,
    name: text(record.name, 'name', id),
    given: text(record.given, 'given', id),
    short: text(record.short, 'short', id),
    label: text(record.label, 'label', id),
    title: record.title ? text(record.title, 'title', id) : null,
    roles: Object.freeze([...roles]),
    platformRoles: Object.freeze([...platformRoles]),
    pilotRoles: Object.freeze([...pilotRoles]),
    canonicalRoles: Object.freeze(canonicalRoles),
  })
  PERSONA_IDS.add(id)
  return persona
}

export const PERSONAS = Object.freeze([
  definePersona({ id: 'guest', name: 'Jordan Kim', given: 'Jordan', short: 'Jordan', label: 'Guest explorer', roles: ['guest'] }),
  definePersona({ id: 'recruit', name: 'Nia Carter', given: 'Nia', short: 'Nia', label: 'Recruit candidate', roles: ['recruit'] }),
  definePersona({ id: 'enrollee', name: 'Jamie Okoye', given: 'Jamie', short: 'Jamie', label: 'Incoming enrollee', roles: ['enrollee'] }),
  definePersona({ id: 'student-full', name: 'Alex Rivera', given: 'Alex', short: 'Alex', label: 'Full-time student', roles: ['student-full'] }),
  definePersona({ id: 'student-part-staff', name: 'Ariana Lee', given: 'Ariana', short: 'Ariana', label: 'Work-study staff learner', roles: ['staff', 'student-part'] }),
  definePersona({ id: 'staff', name: 'Morgan Ellis', given: 'Morgan', short: 'Morgan', label: 'Staff', roles: ['staff'] }),
  definePersona({ id: 'educator', name: 'Dr. Elena Park', given: 'Elena', short: 'Dr. Park', label: 'Educator', roles: ['educator'] }),
  definePersona({ id: 'institution-admin', name: 'Marcus Bell', given: 'Marcus', short: 'Marcus', label: 'Institution admin', roles: ['institution-admin'] }),
  definePersona({ id: 'provost', name: 'Elena Brooks', given: 'Elena', short: 'the provost', label: 'Institution leadership', title: 'Provost', platformRoles: ['executive'] }),
  definePersona({ id: 'advisor', name: 'Dana Whitfield', given: 'Dana', short: 'Dana', label: 'Academic advisor', title: 'Academic advisor', pilotRoles: ['advisor'] }),
  definePersona({ id: 'policy', name: 'Priya Raman', given: 'Priya', short: 'Priya', label: 'Policy author', title: 'Policy author', pilotRoles: ['policy'] }),
  definePersona({ id: 'registrar', name: 'Marcus Oyelaran', given: 'Marcus', short: 'Marcus', label: 'Registrar and policy reviewer', title: 'Registrar and policy reviewer', pilotRoles: ['registrar'] }),
  definePersona({ id: 'auditor', name: 'Hana Kobayashi', given: 'Hana', short: 'Hana', label: 'Internal auditor', title: 'Internal auditor', pilotRoles: ['auditor'] }),
  definePersona({ id: 'admin', name: 'Sam Okafor', given: 'Sam', short: 'Sam', label: 'Institution administrator', title: 'Institution administrator', pilotRoles: ['admin'] }),
  definePersona({ id: 'admissions', name: 'Rosa Delgado', given: 'Rosa', short: 'Rosa', label: 'Admissions reviewer', title: 'Admissions reviewer', pilotRoles: ['admissions'] }),
  definePersona({ id: 'aid', name: 'Tomas Whitaker', given: 'Tomas', short: 'Tomas', label: 'Financial aid officer', title: 'Financial aid officer', pilotRoles: ['aid'] }),
  definePersona({ id: 'recruiter', name: 'Casey Morgan', given: 'Casey', short: 'Casey', label: 'Recruiter', title: 'Recruiter', pilotRoles: ['recruiter'] }),
  definePersona({ id: 'enrollment-manager', name: 'Noor Haddad', given: 'Noor', short: 'Noor', label: 'Enrollment manager', title: 'Enrollment manager', pilotRoles: ['enrollment-manager'] }),
  definePersona({ id: 'talent-lead', name: 'Lena Fischer', given: 'Lena', short: 'Lena', label: 'Talent acquisition lead', title: 'Talent acquisition lead', pilotRoles: ['talent-lead'] }),
  definePersona({ id: 'curriculum-lead', name: 'Imani Brooks', given: 'Imani', short: 'Imani', label: 'Curriculum lead', title: 'Curriculum lead', pilotRoles: ['curriculum-lead'] }),
  definePersona({ id: 'curriculum-committee', name: 'Tomasz Wrona', given: 'Tomasz', short: 'Tomasz', label: 'Curriculum committee chair', title: 'Curriculum committee chair', pilotRoles: ['curriculum-committee'] }),
  definePersona({ id: 'dean', name: 'Alicia Moreau', given: 'Alicia', short: 'Alicia', label: 'Dean of the college', title: 'Dean of the college', pilotRoles: ['dean'] }),
  definePersona({ id: 'catalog-manager', name: 'Naledi Okonkwo', given: 'Naledi', short: 'Naledi', label: 'Catalog manager', title: 'Catalog manager', pilotRoles: ['catalog-manager'] }),
  definePersona({ id: 'scheduler', name: 'Jonas Weber', given: 'Jonas', short: 'Jonas', label: 'Scheduling office', title: 'Scheduling office', pilotRoles: ['scheduler'] }),
  definePersona({ id: 'aid-reviewer', name: 'Imogen Tarr', given: 'Imogen', short: 'Imogen', label: 'Financial aid reviewer', title: 'Financial aid reviewer', pilotRoles: ['aid-reviewer'] }),
  definePersona({ id: 'aid-director', name: 'Gordon Ashby', given: 'Gordon', short: 'Gordon', label: 'Financial aid director', title: 'Financial aid director', pilotRoles: ['aid-director'] }),
  definePersona({ id: 'student-accounts', name: 'Marisol Vega', given: 'Marisol', short: 'Marisol', label: 'Student accounts office', title: 'Student accounts office', pilotRoles: ['student-accounts'] }),
  definePersona({ id: 'support-coach', name: 'Beatriz Lowell', given: 'Beatriz', short: 'Beatriz', label: 'Student support coach', title: 'Student support coach', pilotRoles: ['support-coach'] }),
  definePersona({ id: 'id-office', name: 'Kwame Adjei', given: 'Kwame', short: 'Kwame', label: 'Student ID office', title: 'Student ID office', pilotRoles: ['id-office'] }),
  definePersona({ id: 'department-admin', name: 'Priya Raman', given: 'Priya', short: 'Priya', label: 'Department administrator', title: 'Department administrator', pilotRoles: ['department-admin'] }),
  definePersona({ id: 'access-admin', name: 'Daniel Ferreira', given: 'Daniel', short: 'Daniel', label: 'Institution access administrator', title: 'Institution access administrator', pilotRoles: ['access-admin'] }),
  definePersona({ id: 'housing-coordinator', name: 'Mei Tanaka', given: 'Mei', short: 'Mei', label: 'Residence life housing coordinator', title: 'Residence life housing coordinator', pilotRoles: ['housing-coordinator'] }),
  definePersona({ id: 'dining-manager', name: 'Rafael Ortiz', given: 'Rafael', short: 'Rafael', label: 'Campus dining manager', title: 'Campus dining manager', pilotRoles: ['dining-manager'] }),
  definePersona({ id: 'parking-manager', name: 'Hannah Boyd', given: 'Hannah', short: 'Hannah', label: 'Parking and transportation manager', title: 'Parking and transportation manager', pilotRoles: ['parking-manager'] }),
  definePersona({ id: 'safety-responder', name: 'Colm Reyes', given: 'Colm', short: 'Colm', label: 'Campus safety on-call responder', title: 'Campus safety on-call responder', pilotRoles: ['safety-responder'] }),
  definePersona({ id: 'events-moderator', name: 'Zainab Idowu', given: 'Zainab', short: 'Zainab', label: 'Campus events moderator', title: 'Campus events moderator', pilotRoles: ['events-moderator'] }),
  definePersona({ id: 'student-affairs', name: 'Oliver Grant', given: 'Oliver', short: 'Oliver', label: 'Student affairs administrator', title: 'Student affairs administrator', pilotRoles: ['student-affairs'] }),
  definePersona({ id: 'institutional-research', name: 'Naomi Park', given: 'Naomi', short: 'Naomi', label: 'Institutional research analyst', title: 'Institutional research analyst', pilotRoles: ['institutional-research'] }),
  definePersona({ id: 'data-steward', name: 'Victor Salazar', given: 'Victor', short: 'Victor', label: 'Institutional data steward', title: 'Institutional data steward', pilotRoles: ['data-steward'] }),
])

/** @param {string} id @returns {Readonly<object>} the persona; throws for an id the seed does not define */
export const getPersona = (id) => {
  const persona = PERSONAS.find((candidate) => candidate.id === id)
  if (!persona) throw new Error(`no persona "${id}" in the seed`)
  return persona
}

/** How a narrative refers to a persona ("Mateo", "Dr. Park"). */
export const personaShort = (id) => getPersona(id).short

const metric = (value, label) => Object.freeze({ value, label, basis: 'illustrative' })

/** The featured person and the indicators for each suite-showcase role application. */
export const SHOWCASE_APPLICATION_SEED = Object.freeze({
  'student-success': Object.freeze({
    featured: 'student-full',
    metrics: Object.freeze([metric('3', 'curated schedules'), metric('1', 'advisor handoff'), metric('0', 'hidden eligibility surprises')]),
  }),
  'admissions-yield': Object.freeze({
    featured: 'enrollee',
    metrics: Object.freeze([metric('84%', 'record freshness'), metric('6', 'yield scenarios'), metric('2', 'approval gates')]),
  }),
  'academic-operations': Object.freeze({
    featured: 'provost',
    metrics: Object.freeze([metric('12', 'decision-ready exceptions'), metric('4', 'connected workflows'), metric('100%', 'traceable handoffs')]),
  }),
  'campus-operations': Object.freeze({
    featured: 'institution-admin',
    metrics: Object.freeze([metric('29', 'shared items available'), metric('6', 'owned exceptions'), metric('1', 'service API boundary')]),
  }),
})

/** @param {string} applicationId @returns {{ featured: Readonly<object>, metrics: readonly object[] } | null} */
export const getShowcaseSeed = (applicationId) => {
  const seed = SHOWCASE_APPLICATION_SEED[applicationId]
  return seed ? { featured: getPersona(seed.featured), metrics: seed.metrics } : null
}
