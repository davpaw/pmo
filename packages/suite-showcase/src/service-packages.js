const PACKAGE = (id, label, capability, factory, load) => ({ id, packageName: `@highered/${id}`, label, capability, factory, load })

/** Domain service packages the showcase can call. Each is a read-only client over the synthetic dataset. */
export const SERVICE_PACKAGES = Object.freeze([
  PACKAGE('admissions', 'Admissions', 'Application queue, completeness, decisions and reader load.', 'createAdmissionsService', () => import('@highered/admissions')),
  PACKAGE('recruiting', 'Recruiting', 'Prospects, territories, duplicates and consent-aware campaign audiences.', 'createRecruitingService', () => import('@highered/recruiting')),
  PACKAGE('enrollment', 'Enrollment', 'Offers, funnel and yield scenarios with stated assumptions.', 'createEnrollmentService', () => import('@highered/enrollment')),
  PACKAGE('people', 'People and access', 'Role assignments, pending approvals and temporary advisor relationships.', 'createPeopleService', () => import('@highered/people')),
  PACKAGE('programs', 'Programs', 'Curriculum revisions, degree plans and revision impact on students.', 'createProgramsService', () => import('@highered/programs')),
  PACKAGE('student-health', 'Student health', 'Intake and immunization status only; no clinical detail.', 'createStudentHealthService', () => import('@highered/student-health')),
  PACKAGE('food-plans', 'Food plans', 'Dining plans, balances and term pace.', 'createFoodPlansService', () => import('@highered/food-plans')),
  PACKAGE('student-id', 'Student ID', 'Credential status, photo review and access-system sync exceptions.', 'createStudentIdService', () => import('@highered/student-id')),
  PACKAGE('parking', 'Parking', 'Lots, permits and event restrictions.', 'createParkingService', () => import('@highered/parking')),
  PACKAGE('safety', 'Safety', 'Incident status and follow-up with restricted disclosure.', 'createSafetyService', () => import('@highered/safety')),
  PACKAGE('compliance', 'Compliance', 'Obligations, attestations and overdue follow-up.', 'createComplianceService', () => import('@highered/compliance')),
  PACKAGE('reports', 'Reports', 'Aggregate enrollment trend and data freshness.', 'createReportsService', () => import('@highered/reports')),
])

export const ROLE_SERVICE_PACKAGES = Object.freeze({
  'student-success': ['programs', 'food-plans', 'student-id', 'student-health'],
  'admissions-yield': ['recruiting', 'admissions', 'enrollment', 'reports'],
  'academic-operations': ['programs', 'people', 'compliance', 'reports'],
  'campus-operations': ['food-plans', 'parking', 'safety', 'student-id'],
})

export const servicePackagesForRole = (roleId) => (ROLE_SERVICE_PACKAGES[roleId] || [])
  .map((id) => SERVICE_PACKAGES.find((entry) => entry.id === id))
  .filter(Boolean)

const loadCard = async (entry) => {
  const base = { id: entry.id, packageName: entry.packageName, label: entry.label, capability: entry.capability }
  try {
    const module = await entry.load()
    const service = module[entry.factory]()
    const reply = service.answer()
    return { ...base, status: 'ready', answer: reply.answer, records: reply.records.slice(0, 2), citations: reply.citations, dataset: service.dataset }
  } catch {
    return { ...base, status: 'unavailable', answer: 'This service package could not be loaded.', records: [], citations: [], dataset: null }
  }
}

/** Calls each service package for a role and returns display-ready cards. A failed package never blocks the others. */
export const loadServiceCards = (roleId) => Promise.all(servicePackagesForRole(roleId).map(loadCard))
