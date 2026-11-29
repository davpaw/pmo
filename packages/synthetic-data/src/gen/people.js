import { FIRST_NAMES, LAST_NAMES } from '../names.js'
import { pad } from '../prng.js'
import { PITT_CATALOG, schoolOfSubject } from '../catalog.js'

const SCHOOLS = [...new Set(PITT_CATALOG.majors.map((major) => major.school))].sort()

const STAFF_ROLES = [
  ['registrar', 4], ['admissions-reader', 8], ['aid-officer', 5], ['bursar', 3], ['housing-coordinator', 3],
  ['dining-manager', 2], ['id-office', 2], ['parking-manager', 2], ['safety-responder', 5], ['compliance-officer', 3],
  ['facilities-operator', 4], ['support-coach', 6], ['care-team', 3], ['catalog-editor', 2], ['recruiter', 5],
  ['events-moderator', 2], ['it-administrator', 3],
]

const pronouns = ['she/her', 'he/him', 'they/them', 'ze/zir']
const languages = ['English', 'Spanish', 'French', 'Arabic', 'Mandarin', 'Hindi', 'Amharic', 'Portuguese', 'Korean']
const chosenNames = ['Ari', 'Luna', 'Milo', 'Noor', 'Sage', 'Jules', 'Em', 'Rae', 'Nico', 'Zuri']
const relationships = ['parent', 'guardian', 'spouse', 'partner', 'sibling', 'friend', 'roommate', 'caregiver']

const personName = (random, profileRandom = random) => {
  const first = random.pick(FIRST_NAMES)
  const last = random.pick(LAST_NAMES)
  const familyNameFirst = profileRandom.chance(0.18)
  const name = {
    first,
    last,
    preferred: profileRandom.chance(0.12) ? profileRandom.pick(FIRST_NAMES) : first,
    ...(familyNameFirst ? { familyNameFirst: true } : {}),
    ...(profileRandom.chance(0.14) ? { formerNames: [profileRandom.pick(FIRST_NAMES), profileRandom.pick(LAST_NAMES)] } : {}),
    ...(profileRandom.chance(0.2) ? { chosenName: profileRandom.pick(chosenNames) } : {}),
    ...(profileRandom.chance(0.35) ? { pronouns: profileRandom.pick(pronouns) } : {}),
  }
  if (familyNameFirst) name.displayName = `${last}, ${first}`
  else name.displayName = `${first} ${last}`
  return name
}

const emailOf = (name, serial, domain) => `${name.first}.${name.last}${serial}`.toLowerCase().replace(/[^a-z0-9.]/g, '') + `@${domain}`

const contactProfile = (random, name, serial, domain) => ({
  email: emailOf(name, serial, domain),
  phone: `+1 (412) ${String(200 + serial).padStart(7, '0')}`,
  preferredLanguage: random.pick(languages),
})

const emergencyContact = (random, name) => ({
  name: `${random.pick(FIRST_NAMES)} ${random.pick(LAST_NAMES)}`,
  relationship: random.pick(relationships),
  phone: `+1 (412) ${String(500 + (name.first.length + name.last.length) * 3).padStart(7, '0')}`,
})

/** Staff: advisors per school, instructors per subject, and the operating roles every service needs. */
export const generatePeople = (ctx) => {
  const { random, tables } = ctx
  let serial = 1
  const staff = []
  const addStaff = (role, extra = {}) => {
    const profileRandom = random.fork(`person-profile:staff:${serial}`)
    const name = personName(random, profileRandom)
    const contact = contactProfile(profileRandom, name, serial, 'staff.example.org')
    const entry = { id: `E${pad(serial, 5)}`, name, email: contact.email, contact, role, ...extra }
    serial += 1
    staff.push(entry)
    return entry
  }

  for (const school of SCHOOLS) {
    const count = school === 'Dietrich School of Arts and Sciences' ? 16 : 6
    for (let i = 0; i < count; i += 1) addStaff('advisor', { school })
  }
  for (const subject of PITT_CATALOG.subjects) {
    const count = ['CS', 'MATH', 'ENGCMP', 'BIOSC', 'CHEM', 'PSY', 'ECON', 'STAT'].includes(subject.code) ? 3 : 1
    for (let i = 0; i < count; i += 1) addStaff('instructor', { homeSubject: subject.code, school: schoolOfSubject(subject.code) })
  }
  for (const [role, count] of STAFF_ROLES) for (let i = 0; i < count; i += 1) addStaff(role)
  tables.staff = staff
  ctx.addInstructor = (subject) => addStaff('instructor', { homeSubject: subject, school: schoolOfSubject(subject), adjunct: true })

  const advisorsBySchool = new Map(SCHOOLS.map((school) => [school, staff.filter((member) => member.role === 'advisor' && member.school === school)]))
  const majors = PITT_CATALOG.majors.filter((major) => major.courseIds.length >= 8)
  const cohorts = [[2026, 27], [2025, 25], [2024, 23], [2023, 22], [2022, 3]]
  const students = []
  ctx.ability = new Map()
  for (let i = 0; i < ctx.studentCount; i += 1) {
    const id = `S${pad(1000001 + i, 7)}`
    const profileRandom = random.fork(`person-profile:student:${id}`)
    const name = personName(random, profileRandom)
    const major = random.pick(majors)
    const cohortYear = random.weighted(cohorts)
    const residency = random.weighted([['in-state', 58], ['out-of-state', 32], ['international', 10]])
    const email = emailOf(name, 1000001 + i, 'students.example.org')
    const contact = contactProfile(profileRandom, name, 1000001 + i, 'students.example.org')
    ctx.ability.set(id, Math.round((random.chance(0.07) ? random.bell(1.0, 1.9) : random.bell(2.0, 3.95)) * 100) / 100)
    students.push({
      id,
      name: {
        ...name,
        preferred: random.chance(0.1) ? random.pick(FIRST_NAMES) : name.first,
        ...(profileRandom.chance(0.12) ? { formerNames: [profileRandom.pick(FIRST_NAMES), profileRandom.pick(LAST_NAMES)] } : {}),
      },
      email,
      contact,
      emergencyContact: profileRandom.chance(0.82) ? emergencyContact(profileRandom, name) : undefined,
      cohortYear,
      major: major.name,
      school: major.school,
      advisorId: random.pick(advisorsBySchool.get(major.school)).id,
      residency,
      status: random.chance(0.02) ? 'on-leave' : 'active',
      directoryOptOut: random.chance(0.08),
      campus: 'Pittsburgh',
    })
  }
  tables.students = students
}
