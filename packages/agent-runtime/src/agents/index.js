import { admissionsAgent } from './admissions.js'
import { advisingAgent } from './advising.js'
import { campusServicesAgent } from './campus-services.js'
import { enrollmentAgent } from './enrollment.js'
import { financialAidAgent } from './financial-aid.js'
import { operationsAgent } from './operations.js'
import { recruitingAgent } from './recruiting.js'
import { registrarAgent } from './registrar.js'
import { schedulingAgent } from './scheduling.js'
import { studentAccountsAgent } from './student-accounts.js'
import { studentHealthAgent } from './student-health.js'
import { studentSuccessAgent } from './student-success.js'

/** The agents with runtime definitions. The rest of the registry is declared but not yet implemented. */
export const DEMO_AGENTS = Object.freeze([
  studentSuccessAgent, advisingAgent, registrarAgent, schedulingAgent, financialAidAgent, studentAccountsAgent,
  recruitingAgent, admissionsAgent, enrollmentAgent, campusServicesAgent, operationsAgent, studentHealthAgent,
])

export {
  admissionsAgent, advisingAgent, campusServicesAgent, enrollmentAgent, operationsAgent, financialAidAgent, recruitingAgent, registrarAgent, schedulingAgent, studentAccountsAgent, studentHealthAgent, studentSuccessAgent,
}
export { STUDENT_HEALTH_CONSENT_SCOPE } from './student-health.js'
export { DEMO_SAP_POLICY } from './financial-aid.js'
export { PROGRAM_CHANGE_WORKFLOW } from './student-success.js'
