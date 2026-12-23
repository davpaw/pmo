import { browseDetail, browseSearch, buildBrowseIndex } from '@highered/catalog'
import { CATALOG_BROWSE_CONTRACT_ID, browseRefusal, isBrowseRefusal } from '../../../src/contracts/catalog-browse.js'

/**
 * The standalone page's catalog: authored fixture rows, answered by the catalog domain's own browse code with the same
 * response shapes and refusals the platform sends (the published contract, step 8.83.2). It is not a second catalog model:
 * every constraint, total, cursor and schedule below is decided by `browseSearch` and `browseDetail`. Everything here is
 * fictional and labelled as fixture data; nothing is a real course, person or release. Only dev.js and tests import it.
 */
const TERM = { term_code: 'S27', name: 'Spring 2027', start_date: '2027-01-11', end_date: '2027-04-23' }
const PAST = { term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-11' }

export const FIXTURE_COURSES = Object.freeze([
  {
    course_code: 'MATH 0220', title: 'Analytic geometry and calculus I', credits: '4', subject: 'MATH', description_format: 'markdown', description_language: 'en-US',
    description: 'Explore **derivatives and integrals** of one-variable functions.\n\n# What you will study\n- Limits and continuity\n- Differentiation and applications\n- Integration and the fundamental theorem\n\n# Preparation\nCheck the published prerequisites before selecting a section.',
  },
  {
    course_code: 'MATH 0230', title: 'Analytic geometry and calculus II', credits: '4', subject: 'MATH', description_format: 'markdown', description_language: 'en-US',
    description: 'Continue the calculus sequence with **integration techniques** and series.\n\n# Topics\n1. Techniques of integration\n2. Infinite sequences and series\n3. Applications\n\n> A course description does not establish your personal eligibility.',
  },
  {
    course_code: 'SYN WR 101', title: 'Writing for everyday audiences', credits: '3', subject: 'WR', description_format: 'markdown', description_language: 'en-US',
    description: 'Practice clear, purposeful writing for **real audiences**.\n\n# Course structure\n| Activity | Focus |\n| --- | --- |\n| Workshops | Draft and revise |\n| Portfolio | Reflect and improve |',
  },
  {
    course_code: 'SYN CE 161', title: 'Computer basics', subject: 'CE', description_format: 'markdown', description_language: 'en-US',
    description: 'Build confidence with **everyday computer skills**.\n\n- Manage files and folders\n- Create a simple document\n- Explore email and the web\n\n# Offering information\nSection dates and price are shown only when the source provides them.',
  },
  {
    course_code: 'SYN CE 204', title: 'Fermentation basics', subject: 'CE', description_format: 'markdown', description_language: 'en-US',
    description: 'Discover **fermentation** through a practical introduction.\n\n# Topics\n- Ingredients and preparation\n- Safe handling\n- Everyday applications\n\n*Price, inventory and material fees are not provided in this fixture.*',
  },
  { course_code: 'SYN WR 110', title: 'Introduction to creative writing', credits: '3', subject: 'WR' },
  {
    course_code: 'SYN HS 150', title: 'History of ideas', credits: '3', subject: 'HS', description_language: 'es-US',
    description: 'Un recorrido por las ideas que dieron forma al mundo moderno. <b>Texto sin formato declarado</b>: se muestra tal como se escribió.',
  },
  {
    course_code: 'SYN SEC 100', title: 'Text safety sample', credits: '1', subject: 'SEC', description_format: 'markdown', description_language: 'en-US',
    description: '# Heading\n\nA [safe link](https://example.org) and a [script link](javascript:alert(1)).\n\n<script>alert(1)</script>\n\n![<img src=x onerror=alert(1)>](https://tracker.example/pixel.png)\n\n```\ncode stays literal <b>\n```',
  },
])

const section = (course, code, extra) => ({ term_code: 'S27', course_code: course, section_code: code, ...extra })
export const FIXTURE_SECTIONS = Object.freeze([
  section('MATH 0220', '01', { delivery_mode: 'in_person', meeting_days: 'MWF', start_time: '9:00', end_time: '9:50', instructor_id: 'I-100', instructor_name: 'Jordan Ellis', room_building: 'North Hall', room_number: '201' }),
  section('MATH 0220', '02', { delivery_mode: 'in_person', meeting_days: 'Tu/Th', start_time: '18:00', end_time: '19:15', instructor_id: 'I-100', instructor_name: 'Jordan Ellis', room_building: 'North Hall', room_number: '204' }),
  section('MATH 0220', '03', { delivery_mode: 'in_person', meeting_days: 'Tu/Th', start_time: '14:00', end_time: '15:15', instructor_id: 'I-100', instructor_name: 'Jordan Ellis', room_building: 'North Hall', room_number: '205' }),
  section('MATH 0230', '01', { delivery_mode: 'in_person', meeting_days: 'Arranged', instructor_id: 'I-200', instructor_name: 'Taylor Morgan', room_building: 'North Hall' }),
  section('MATH 0230', '02', { delivery_mode: 'in_person', meeting_days: 'MW', start_time: '13:00', end_time: '14:15', instructor_id: 'I-200', instructor_name: 'Taylor Morgan', room_building: 'North Hall', room_number: '212' }),
  // Two different published people share the name Jordan Ellis: a name alone never picks one.
  section('SYN WR 101', 'ON', { delivery_mode: 'online', meeting_days: 'Self paced', instructor_id: 'I-100', instructor_name: 'Jordan Ellis', room_building: 'Online' }),
  section('SYN WR 101', '02', { delivery_mode: 'online', meeting_days: 'Tu', start_time: '14:00', end_time: '15:30', instructor_id: 'I-101', instructor_name: 'Jordan Ellis', room_building: 'Online' }),
  section('SYN CE 161', '01', { delivery_mode: 'in_person', meeting_days: 'W', start_time: '10:00', end_time: '13:00', instructor_id: 'I-300', instructor_name: 'Casey Brooks', room_building: 'Learning Center', room_number: '12' }),
  section('SYN CE 204', '01', { delivery_mode: 'in_person', meeting_days: 'W', start_time: '18:30', end_time: '20:30', instructor_id: 'I-300', instructor_name: 'Casey Brooks', room_building: 'Teaching kitchen' }),
  section('SYN HS 150', '01', { delivery_mode: 'hybrid', meeting_days: '', instructor_name: 'Pat Doe' }),
  section('SYN HS 150', '02', { delivery_mode: 'online', meeting_days: 'TBA', start_time: '09:00', end_time: '10:00' }),
  section('SYN SEC 100', '01', { delivery_mode: 'online', meeting_days: 'F', start_time: '10:00', end_time: '10:50', instructor_id: 'I-400', instructor_name: 'Lee <b>Hostile</b> Name', room_building: 'Online' }),
  { term_code: 'F26', course_code: 'MATH 0220', section_code: '01', delivery_mode: 'in_person', meeting_days: 'MWF', start_time: '8:00', end_time: '8:50', instructor_id: 'I-100', instructor_name: 'Jordan Ellis', room_building: 'North Hall', room_number: '101' },
])

const DIGEST = (character) => character.repeat(64)
const wrap = (result) => {
  if (isBrowseRefusal(result)) {
    const { status, code, message, details, ...rest } = result.refusal
    return { status, body: { error: { code, message, details: { contract: CATALOG_BROWSE_CONTRACT_ID, ...rest, ...(details || {}) } } } }
  }
  return { status: 200, body: { data: result } }
}
const failure = (status, code, message) => ({ status, body: { error: { code, message } } })

/**
 * `source(path)` answers one read path as the platform would: `{ status, body }`.
 * Modes: ready; unavailable (reason from the contract); denied; session; offline; unzoned (no campus time zone is recorded).
 * `republish()` makes every cursor already issued stale, as a later publication would.
 */
export const createFixtureSource = ({ mode = 'ready', reason = 'release_not_bound', zone = 'America/New_York', extraCourses = [], extraSections = [] } = {}) => {
  const held = { mode, reason, digest: DIGEST('a'), zone, calls: [] }
  const tables = { courses: [...FIXTURE_COURSES, ...extraCourses], sections: [...FIXTURE_SECTIONS, ...extraSections], terms: [TERM, PAST], programs: [], enrollments: [] }
  const rows = { datasetRows: (entity) => tables[entity] ?? [], datasetVersion: (...entities) => entities.map(() => 1).join('.') }
  const index = buildBrowseIndex(rows)
  const proof = () => ({
    ok: true,
    provenance: {
      bindingId: 'fixture-binding', catalogReleaseId: 'fixture-catalog-2026-2027', releaseDecisionId: 'fixture-release-decision', proposalId: 'fixture-proposal', approvedBy: [],
      snapshotDigest: held.digest, verifiedAt: '2026-12-22T12:00:00.000Z', termCode: 'S27', timeZone: held.zone ? { zone: held.zone, source: 'Fixture campus calendar' } : null,
      snapshot: Object.fromEntries(['courses', 'sections', 'terms', 'programs'].map((entity) => [entity, { datasetVersion: 1, rowCount: tables[entity].length, digest: `fixture-${entity}` }])),
    },
  })
  const read = (path) => {
    held.calls.push(path)
    if (held.mode === 'denied') return failure(403, 'ACCESS_DENIED', 'This role may not read the catalog.')
    if (held.mode === 'session') return failure(401, 'AUTHENTICATION_REQUIRED', 'Sign in.')
    if (held.mode === 'offline') return failure(0, 'CONNECTION_FAILED', 'The service could not be reached.')
    if (held.mode === 'unavailable') return wrap(browseRefusal('BROWSE_UNAVAILABLE', { reason: held.reason }))
    const url = new URL(path, 'http://fixture.invalid')
    const input = Object.fromEntries(url.searchParams)
    const current = proof()
    if (held.mode === 'unzoned') current.provenance.timeZone = null
    const run = url.pathname.endsWith('/course-detail') ? browseDetail : browseSearch
    return wrap(run({ index, proof: current, input, source: rows }))
  }
  read.fixture = true
  read.calls = held.calls
  read.setMode = (next, nextReason) => { held.mode = next; if (nextReason) held.reason = nextReason }
  read.republish = () => { held.digest = DIGEST(held.digest[0] === 'a' ? 'b' : 'a') }
  return read
}
