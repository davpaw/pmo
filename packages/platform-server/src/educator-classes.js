/**
 * The Educator's server side (step 8.81.6): which classes an instructor teaches, and the one rule that matters for
 * them. An instructor reads only the classes they teach, never another instructor's roster and never a student body
 * (FERPA, G-006). The class table is a synthetic registrar fixture behind connector-shaped functions, as decided in
 * 8.81.1; a college's student information system replaces `SECTIONS` without changing the callers.
 */
const student = (id, name, section) => Object.freeze({ id, name, section })
const section = (id, title, term, instructorId, sections, roster) => Object.freeze({ id, title, term, instructorId, sections: Object.freeze(sections), roster: Object.freeze(roster) })

/** Sign-in identities (the demonstration server's and the test harness's) and the instructor each one is. Nobody else teaches a class. */
export const INSTRUCTORS = Object.freeze({ 'educator-demo': 'dr-park', 'educator-1': 'dr-park', 'educator-2-demo': 'dr-hale', 'educator-2': 'dr-hale', 'rollout-educator': 'dr-park' })
const instructorOf = (actorId) => (Object.hasOwn(INSTRUCTORS, actorId) ? INSTRUCTORS[actorId] : null)

export const SECTIONS = Object.freeze([
  section('bio-201-p2', 'Biology 201, period 2', 'Fall 2026', 'dr-park', ['A', 'B'], [student('S-101', 'Mateo Santos', 'A'), student('S-102', 'Riya Patel', 'A'), student('S-103', 'Noah Green', 'B'), student('S-104', 'Amara Okafor', 'B'), student('S-105', 'Lena Fischer', 'B')]),
  section('bio-110-p4', 'Biology 110, period 4', 'Fall 2026', 'dr-park', ['A'], [student('S-201', 'Ines Duarte', 'A'), student('S-202', 'Kofi Mensah', 'A')]),
  section('chem-101-p1', 'Chemistry 101, period 1', 'Fall 2026', 'dr-hale', ['A'], [student('S-301', 'Jonas Weber', 'A'), student('S-302', 'Priya Nair', 'A'), student('S-303', 'Omar Haddad', 'A')]),
])

/** The classes an instructor teaches, without rosters. */
export const classesTaughtBy = (actorId) => SECTIONS.filter((item) => item.instructorId === instructorOf(actorId)).map(({ id, title, term, sections, roster }) => ({ id, title, term, sections: [...sections], students: roster.length }))

/** One class's roster, only if the instructor teaches it. A class that is not theirs is refused the same way as one that does not exist. */
export const rosterOfClass = (actorId, classId) => {
  const found = SECTIONS.find((item) => item.id === classId && instructorOf(actorId) !== null && item.instructorId === instructorOf(actorId))
  return found ? { ok: true, class: { id: found.id, title: found.title, term: found.term }, roster: found.roster.map((item) => ({ ...item })) } : { ok: false, code: 'NOT_YOUR_CLASS' }
}

/** A class by id, for the registrar's decision view (not an instructor check): title, roster and nothing else. */
export const classById = (classId) => {
  const found = SECTIONS.find((item) => item.id === classId)
  return found ? { id: found.id, title: found.title, term: found.term, roster: found.roster.map((item) => ({ ...item })) } : null
}

export const isInstructorOf = (actorId, classId) => rosterOfClass(actorId, classId).ok

const READ_ROLES = Object.freeze(['educator'])

/** Read handlers for the educator's records unit. Restricted to the educator role; the instructor is the signed-in actor, never a query field. */
export const createEducatorReadHandlers = () => ({
  'highered.records.class-roster': Object.freeze({
    roles: READ_ROLES,
    run: ({ actor, query = {} }) => {
      const classId = typeof query.classId === 'string' ? query.classId : ''
      if (!classId) return { found: true, classes: classesTaughtBy(actor.id), basis: 'synthetic-registrar-fixture' }
      const read = rosterOfClass(actor.id, classId)
      // Another instructor's class answers exactly like a class that does not exist: nothing about it is disclosed.
      if (!read.ok) return { found: false, message: 'No class with that id is one you teach.' }
      return { found: true, class: read.class, roster: read.roster, basis: 'synthetic-registrar-fixture' }
    },
  }),
})
