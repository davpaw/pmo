/**
 * A demo cohort: thirty students in one program, each owing three courses and
 * all needing to finish in the coming spring term. There are fewer seats than
 * students in two of the courses, so ten students will miss the deadline unless
 * sections are added. The numbers are a fixture, not institutional data.
 */

export const DEMO_COHORT_PROGRAM_ID = 'cs-bs'
export const DEMO_COHORT_DEADLINE = '2027-05-31'
export const DEMO_COHORT_COURSE_IDS = Object.freeze(['CS-201', 'CS-250', 'MATH-210'])

export const buildDemoCohort = ({ size = 30, deadline = DEMO_COHORT_DEADLINE, courseIds = DEMO_COHORT_COURSE_IDS } = {}) => (
  Array.from({ length: size }, (_, index) => ({
    studentId: `cohort-${String(index + 1).padStart(2, '0')}`,
    programId: DEMO_COHORT_PROGRAM_ID,
    deadline,
    creditsPerTerm: 12,
    remainingCourseIds: [...courseIds],
  }))
)
