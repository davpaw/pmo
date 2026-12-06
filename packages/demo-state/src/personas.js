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

/** @param {{ id: string, name: string, given: string, short: string, label: string, roles?: string[], platformRoles?: string[], title?: string }} record */
export const definePersona = (record) => {
  const id = text(record.id, 'id', record.id)
  if (PERSONA_IDS.has(id)) throw new Error(`persona ${id}: id is already defined`)
  const roles = record.roles || []
  const platformRoles = record.platformRoles || []
  if (!roles.length && !platformRoles.length) throw new Error(`persona ${id}: at least one role is required`)
  const canonicalRoles = [...new Set([
    ...roles.flatMap((role) => canonicalRoleIdsFor('demo', role)),
    ...platformRoles.flatMap((role) => canonicalRoleIdsFor('platform', role)),
  ])]
  for (const role of roles) if (!canonicalRoleIdsFor('demo', role).length) throw new Error(`persona ${id}: demo role "${role}" does not map to a canonical role`)
  for (const role of platformRoles) if (!canonicalRoleIdsFor('platform', role).length) throw new Error(`persona ${id}: platform role "${role}" does not map to a canonical role`)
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
