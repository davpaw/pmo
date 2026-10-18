import slice from '../data/pitt-catalog-slice.json' with { type: 'json' }

/**
 * The University of Pittsburgh 2026-2027 Undergraduate Catalog, as a slice of
 * catalog facts (code, title, credits, level, the majors a class counts toward).
 * Everything else in the dataset is generated around these real classes.
 */

const ENGINEERING = new Set(['BIOENG', 'CEE', 'CHE', 'COE', 'ECE', 'ENGR', 'ENGSCI', 'IE', 'ME', 'MEMS', 'NUCE', 'PETE'])
const COMPUTING = new Set(['CS', 'CMPINF', 'INFSCI', 'TELCOM'])

export const schoolOfSubject = (subject) => {
  if (ENGINEERING.has(subject)) return 'Swanson School of Engineering'
  if (COMPUTING.has(subject)) return 'School of Computing and Information'
  if (subject.startsWith('BUS')) return 'Pitt Business'
  if (subject === 'NUR') return 'School of Nursing'
  return 'Dietrich School of Arts and Sciences'
}

const subjectNames = new Map(slice.subjects)

const courses = slice.courses.map(([code, title, credits, level, majorIndexes, subject]) => ({
  id: code.replace(' ', ''),
  code,
  title,
  subject,
  subjectName: subjectNames.get(subject) || subject,
  number: Number.parseInt(code.split(' ')[1], 10),
  credits,
  level: slice.levels[level],
  levelIndex: level,
  majors: majorIndexes.map((index) => slice.majors[index]),
}))

const courseById = new Map(courses.map((course) => [course.id, course]))

const majors = slice.majors.map((name) => {
  const members = courses.filter((course) => course.majors.includes(name))
  const tally = members.reduce((counts, course) => counts.set(course.subject, (counts.get(course.subject) || 0) + 1), new Map())
  const [home] = [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
  return { name, school: schoolOfSubject(home), homeSubject: home, courseIds: members.map((course) => course.id) }
})
const majorByName = new Map(majors.map((major) => [major.name, major]))

/**
 * Classes in the same subject one tier down are treated as prerequisites. The
 * catalog slice carries no prerequisite text, so this rule is derived and
 * labelled as such wherever it is shown.
 */
const tier = (number) => Math.floor(number / 500)
const prerequisiteIndex = new Map()
for (const course of courses) {
  if (course.number < 1000) continue
  const earlier = courses.filter((other) => other.subject === course.subject && other.number < course.number && tier(other.number) < tier(course.number))
  const prerequisite = earlier.at(-1)
  if (prerequisite) prerequisiteIndex.set(course.id, prerequisite.id)
}

export const PITT_CATALOG = Object.freeze({
  metadata: Object.freeze({ ...slice.metadata }),
  levels: slice.levels,
  courses,
  majors,
  subjects: slice.subjects.map(([code, name]) => ({ code, name })),
  course: (id) => courseById.get(id) || null,
  major: (name) => majorByName.get(name) || null,
  prerequisiteOf: (id) => prerequisiteIndex.get(id) || null,
})

/**
 * A degree plan for a major: the required spine (lowest level first, one class per
 * subject tier where possible) and the elective pool. Derived from the catalog's
 * program eligibility lists.
 */
export const planFor = (majorName) => {
  const major = majorByName.get(majorName)
  if (!major) return { core: [], electives: [] }
  const members = major.courseIds.map((id) => courseById.get(id))
    .sort((a, b) => a.levelIndex - b.levelIndex || a.number - b.number)
  return { core: members.slice(0, 12), electives: members.slice(12) }
}
