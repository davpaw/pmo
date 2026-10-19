import { FIRST_NAMES, LAST_NAMES } from '../names.js'
import { pad } from '../prng.js'
import { iso, plusDays } from '../time.js'

const STAFF_FAMILIES = ['Advising', 'Admissions', 'Information technology', 'Facilities', 'Finance and business', 'Student affairs', 'Libraries']
const FACULTY_FAMILIES = ['Sciences', 'Engineering', 'Humanities', 'Health sciences', 'Business', 'Social sciences']
const SOURCES = ['Job board', 'Referral', 'Conference', 'Search firm', 'Career site', 'Internal posting']
const STAGES = [['sourced', 40], ['screened', 28], ['interview', 18], ['offer', 8], ['hired', 6]]

/**
 * A pool of people the institution may recruit as employees: staff and faculty.
 * Rows hold only what outreach needs. There is no age, sex, race, disability,
 * national origin or health detail, because hiring outreach must never use them.
 * Generated last, from its own random stream, so no earlier table changes.
 */
export const generateWorkforceCandidates = (ctx) => {
  const random = ctx.random.fork('workforce-candidates')
  const candidates = []
  const add = (track, families, count) => {
    for (let i = 0; i < count; i += 1) {
      candidates.push({
        id: `C-${pad(candidates.length + 1, 4)}`,
        name: { first: random.pick(FIRST_NAMES), last: random.pick(LAST_NAMES) },
        track, roleFamily: random.pick(families), source: random.pick(SOURCES),
        stage: random.weighted(STAGES), consent: { email: random.chance(0.7) },
        duplicateOf: null, createdAt: iso(plusDays(ctx.asOf, -random.int(5, 200))),
      })
    }
  }
  add('staff', STAFF_FAMILIES, 90)
  add('faculty', FACULTY_FAMILIES, 70)
  // A few repeat sightings of the same person, so duplicate handling has real cases.
  for (const candidate of random.sample(candidates.slice(30), 6)) {
    const original = candidates[random.int(0, 29)]
    candidate.name = { ...original.name }
    candidate.track = original.track
    candidate.duplicateOf = original.id
  }
  ctx.tables.candidates = candidates
}
