import { createAdmissionsService } from '@highered/admissions'
import { createAcademicPlan } from '@highered/catalog'
import { createEnrollmentService } from '@highered/enrollment'
import { DEMO_CATALOG } from '@highered/institution-twin'
import { createProgramsService } from '@highered/programs'
import { createRecruitingService } from '@highered/recruiting'
import { buildDemoCohort, createCalibration } from '@highered/simulation'
import { compliancePoliciesFor } from './agents/compliance-policies.js'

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

// aid, campus and report fixtures; a real service replaces each without touching an agent
const DEMO_AID = { 'student-full': { receivedCents: 800_000, disbursedCents: 400_000, pendingCount: 1 }, enrollee: { receivedCents: 0, disbursedCents: 0, pendingCount: 0 } }
const DEMO_CREDENTIALS = { 'student-full': { status: 'active', credentialId: 'id-student-full' }, enrollee: { status: 'none' }, 'student-lost': { status: 'deactivated', credentialId: 'id-student-lost' } }
const DEMO_PERMITS = { 'student-full': { active: true, lot: 'B' } }
const DEMO_MEAL_BALANCES = { 'student-full': 12_500 }
// health fixtures hold status only: no diagnosis, visit reason or message ever enters this service
const DEMO_HEALTH = {
  'student-full': { appointment: { hasUpcoming: true, date: '2026-11-03', location: 'Student Health Center' }, immunization: { status: 'pending', outstandingCount: 1 } },
  enrollee: { appointment: { hasUpcoming: false }, immunization: { status: 'complete', outstandingCount: 0 } },
}
// compliance fixtures: obligations by person and organisation totals, counts only
const DEMO_OBLIGATIONS = {
  'staff-1': [
    { obligationId: 'OB-1', name: 'FERPA training', regulation: 'FERPA', dueAt: '2026-12-01', status: 'overdue' },
    { obligationId: 'OB-2', name: 'HIPAA privacy refresher', regulation: 'HIPAA', dueAt: '2027-01-15', status: 'complete' },
  ],
}
const DEMO_COMPLETION = [
  { obligationId: 'OB-1', name: 'FERPA training', assigned: 120, complete: 104, outstanding: 16, dueAt: '2026-12-01' },
  { obligationId: 'OB-2', name: 'HIPAA privacy refresher', assigned: 40, complete: 40, outstanding: 0, dueAt: '2027-01-15' },
]
const DEMO_METRICS = {
  'enrollment-headcount': { id: 'enrollment-headcount', label: 'Enrollment headcount', tier: 'aggregate' },
  'retention-rate': { id: 'retention-rate', label: 'Retention rate', tier: 'aggregate' },
  'students-on-hold': { id: 'students-on-hold', label: 'Students on hold (named)', tier: 'person-level' },
}
const DEMO_FACILITIES = { 'science-hall': { status: 'operational', openWorkOrders: 0 }, 'north-dorm': { status: 'degraded', openWorkOrders: 0 }, library: { status: 'operational', openWorkOrders: 2 } }

/**
 * @param {{ twin: object, now?: () => string, balances?: Record<string, number>, refunds?: Record<string, number> }} options
 */
export const createDemoServices = ({ twin, now = () => new Date().toISOString(), balances = {}, refunds = {}, cohort = buildDemoCohort(), calibration = createCalibration() } = {}) => {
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
      refundMinor: (studentId) => refunds[studentId] ?? 0,
    },
    aid: {
      summary: (studentId) => ({ ...(DEMO_AID[studentId] || { receivedCents: 0, disbursedCents: 0, pendingCount: 0 }) }),
    },
    campus: {
      credential: (studentId) => ({ ...(DEMO_CREDENTIALS[studentId] || { status: 'none' }) }),
      permit: (studentId) => ({ ...(DEMO_PERMITS[studentId] || { active: false }) }),
      mealPlan: (studentId) => ({ balanceCents: DEMO_MEAL_BALANCES[studentId] ?? 0 }),
    },
    health: {
      appointment: (studentId) => ({ ...(DEMO_HEALTH[studentId]?.appointment || { hasUpcoming: false }) }),
      immunization: (studentId) => ({ ...(DEMO_HEALTH[studentId]?.immunization || { status: 'unknown', outstandingCount: 0 }) }),
    },
    compliance: {
      policies: ({ workUnitId = null, q = '' } = {}) => compliancePoliciesFor({ workUnitId, q }).map((item) => ({ ...item })),
      obligations: (personId) => (DEMO_OBLIGATIONS[personId] || []).map((row) => ({ ...row })),
      completion: () => DEMO_COMPLETION.map((row) => ({ ...row })),
    },
    reports: {
      metric: (metricId) => (DEMO_METRICS[metricId] ? { ...DEMO_METRICS[metricId] } : null),
    },
    operations: {
      facility: (buildingId) => ({ ...(DEMO_FACILITIES[buildingId] || { status: 'unknown', openWorkOrders: 0 }) }),
    },
  }
}
