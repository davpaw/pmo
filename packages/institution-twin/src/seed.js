import { sampleUsers } from '../../../src/portal-data.js'

const STUDENT_ROLES = ['recruit', 'enrollee', 'student-full', 'student-part']
const NO_AID = ['N/A', 'Not started']
const clone = (value) => JSON.parse(JSON.stringify(value))

/**
 * Turn the institution's source data into a twin seed.
 *
 * Inputs are plain arrays in the shapes the other packages already use, so the
 * twin imports no domain package: users are `sampleUsers`, `academicPlans`
 * follow the catalog's `createAcademicPlan` output, and the rest are the
 * course, section, room and faculty records a catalog release carries.
 *
 * @param {{
 *   users?: object[],
 *   academicPlans?: object[],
 *   courses?: { id: string, title?: string, credits?: number }[],
 *   sections?: { id: string, courseId: string, capacity?: number, facultyId?: string, roomId?: string }[],
 *   rooms?: { id: string, name?: string, capacity?: number }[],
 *   studentPrograms?: Record<string, string>,
 * }} [input] `studentPrograms` maps a student id to the program they pursue
 */
export const buildTwinSeed = ({
  users = [], academicPlans = [], courses = [], sections = [], rooms = [], studentPrograms = {},
} = {}) => {
  const entities = []
  const relations = []
  const known = new Set()
  const entity = (type, id, attributes = {}) => {
    const key = `${type}:${id}`
    if (known.has(key)) return
    known.add(key)
    entities.push({ type, id: String(id), attributes: clone(attributes) })
  }
  const relate = (from, relation, to) => relations.push({ from, relation, to })
  const ref = (type, id) => ({ type, id: String(id) })

  for (const course of courses) entity('course', course.id, { title: course.title, credits: course.credits })
  for (const room of rooms) entity('room', room.id, { name: room.name, capacity: room.capacity })

  for (const user of users) {
    const roles = user.roles || []
    if (roles.includes('educator')) entity('faculty', user.id, { name: user.name })
    if (!roles.some((role) => STUDENT_ROLES.includes(role))) continue
    entity('student', user.id, {
      name: user.name, persona: user.persona, roles, studentType: user.studentType, status: user.status || {},
    })
    entity('account', `acct-${user.id}`)
    relate(ref('student', user.id), 'owns_account', ref('account', `acct-${user.id}`))
    const aid = String(user.status?.financialAid ?? 'N/A')
    if (!NO_AID.includes(aid)) {
      entity('aid_award', `aid-${user.id}`, { status: aid })
      relate(ref('student', user.id), 'holds_award', ref('aid_award', `aid-${user.id}`))
    }
  }

  for (const plan of academicPlans) {
    const programId = plan.programId || plan.id
    entity('program', programId, { title: plan.title, type: plan.type })
    const credentialId = `${programId}-credential`
    entity('credential', credentialId, { title: plan.title })
    relate(ref('program', programId), 'awards', ref('credential', credentialId))
    for (const requirement of plan.requirements || []) {
      const requirementId = `${plan.id}:${requirement.id}`
      entity('requirement', requirementId, { label: requirement.label, type: requirement.type })
      relate(ref('program', programId), 'requires', ref('requirement', requirementId))
      for (const courseId of requirement.courseIds || []) {
        entity('course', courseId)
        relate(ref('requirement', requirementId), 'satisfied_by', ref('course', courseId))
      }
    }
  }

  for (const section of sections) {
    entity('course', section.courseId)
    entity('section', section.id, { capacity: section.capacity })
    relate(ref('course', section.courseId), 'offered_as', ref('section', section.id))
    if (section.facultyId && known.has(`faculty:${section.facultyId}`)) relate(ref('section', section.id), 'taught_by', ref('faculty', section.facultyId))
    if (section.roomId && known.has(`room:${section.roomId}`)) relate(ref('section', section.id), 'meets_in', ref('room', section.roomId))
  }

  for (const [studentId, programId] of Object.entries(studentPrograms)) {
    if (known.has(`student:${studentId}`) && known.has(`program:${programId}`)) {
      relate(ref('student', studentId), 'pursues', ref('program', programId))
    }
  }

  return { entities, relations }
}

/**
 * The demo institution: `sampleUsers` plus a small catalog that matches the
 * courses the demo scenarios register students for.
 */
export const buildDemoTwinSeed = () => buildTwinSeed({
  users: sampleUsers,
  academicPlans: [
    {
      id: 'chem-bs', programId: 'chem-bs', title: 'BS Chemistry', type: 'major',
      requirements: [
        { id: 'core', label: 'Chemistry core', type: 'course_group', courseIds: ['CHEM-201', 'MATH-140'] },
      ],
    },
    {
      id: 'bio-bs', programId: 'bio-bs', title: 'BS Biology', type: 'major',
      requirements: [
        { id: 'core', label: 'Biology core', type: 'course_group', courseIds: ['BIO-220', 'CHEM-201'] },
      ],
    },
  ],
  courses: [
    { id: 'CHEM-201', title: 'Organic Chemistry I', credits: 4 },
    { id: 'MATH-140', title: 'Calculus II', credits: 4 },
    { id: 'BIO-220', title: 'Cell Biology', credits: 4 },
  ],
  rooms: [
    { id: 'sci-101', name: 'Science Hall 101', capacity: 40 },
    { id: 'sci-210', name: 'Science Hall 210', capacity: 24 },
  ],
  // capacities are small on purpose, so demand visibly moves in a demo
  sections: [
    { id: 'CHEM-201-01', courseId: 'CHEM-201', capacity: 3, facultyId: 'educator', roomId: 'sci-101' },
    { id: 'MATH-140-01', courseId: 'MATH-140', capacity: 2, roomId: 'sci-210' },
    { id: 'BIO-220-01', courseId: 'BIO-220', capacity: 2, facultyId: 'educator', roomId: 'sci-210' },
  ],
  studentPrograms: { enrollee: 'chem-bs', 'student-full': 'bio-bs' },
})
