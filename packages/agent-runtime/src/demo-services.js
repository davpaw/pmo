import { createAdmissionsService } from '@highered/admissions'
import { createAcademicPlan } from '@highered/catalog'
import { createEnrollmentService } from '@highered/enrollment'
import { DEMO_CATALOG } from '@highered/institution-twin'
import { createProgramsService } from '@highered/programs'
import { createRecruitingService } from '@highered/recruiting'
import { buildDemoCohort, createCalibration } from '@highered/simulation'

/**
 * Stand-ins for the systems of record the agents read from. Each is a plain
 * function over demo data, injected so a real service can replace it without
 * touching an agent. Only the twin is a live model; these are fixtures.
 */

// completed work by student; GEN-ED is a block of general-education credit
const DEMO_ATTEMPTS = {
  'student-full': [
    { courseId: 'GEN-ED', credits: 48, status: 'completed' },
    { courseId: 'BIO-220', credits: 4, status: 'completed' },
    { courseId: 'CHEM-201', credits: 4, status: 'completed' },
    { courseId: 'MATH-140', credits: 4, status: 'completed' },
  ],
  enrollee: [],
}

// minor units (cents) per credit, and a flat fee per term
const DEMO_TUITION = {
  'bio-bs': { perCreditMinor: 48000, termFeeMinor: 0, currency: 'USD' },
  'chem-bs': { perCreditMinor: 50000, termFeeMinor: 0, currency: 'USD' },
  'cs-bs': { perCreditMinor: 52000, termFeeMinor: 30000, currency: 'USD' },
}

/**
 * @param {{ twin: object, now?: () => string, balances?: Record<string, number> }} options
 */
export const createDemoServices = ({ twin, now = () => new Date().toISOString(), balances = {}, cohort = buildDemoCohort(), calibration = createCalibration() } = {}) => {
  const plans = new Map(DEMO_CATALOG.academicPlans.map((plan) => [plan.programId, createAcademicPlan({ ...plan, catalogReleaseId: '2026-27' })]))
  let frontDoor = null
  let programs = null
  return {
    twin,
    now,
    // the synthetic recruiting, admissions and enrollment records; built on first use
    get frontDoor() {
      frontDoor ||= { recruiting: createRecruitingService(), admissions: createAdmissionsService(), enrollment: createEnrollmentService() }
      return frontDoor
    },
    // the synthetic curriculum revisions and their impact; built on first use
    get programs() {
      programs ||= createProgramsService()
      return programs
    },
    // the cohort the capacity watch measures; a fixture until a real roster feeds it
    cohort: () => cohort.map((student) => ({ ...student, remainingCourseIds: [...student.remainingCourseIds] })),
    calibration,
    records: {
      attempts: (studentId) => (DEMO_ATTEMPTS[studentId] || []).map((attempt) => ({ ...attempt })),
    },
    catalog: {
      academicPlan: (programId) => plans.get(programId) || null,
      course: (courseId) => DEMO_CATALOG.courses.find((course) => course.id === courseId) || null,
    },
    tuition: {
      schedule: (programId) => (DEMO_TUITION[programId] ? { ...DEMO_TUITION[programId] } : null),
    },
    accounts: {
      balanceMinor: (studentId) => balances[studentId] ?? 0,
    },
  }
}
