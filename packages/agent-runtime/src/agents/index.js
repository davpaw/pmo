import { advisingAgent } from './advising.js'
import { financialAidAgent } from './financial-aid.js'
import { registrarAgent } from './registrar.js'
import { schedulingAgent } from './scheduling.js'
import { studentAccountsAgent } from './student-accounts.js'
import { studentSuccessAgent } from './student-success.js'

/** The agents with runtime definitions. The rest of the registry is declared but not yet implemented. */
export const DEMO_AGENTS = Object.freeze([
  studentSuccessAgent, advisingAgent, registrarAgent, schedulingAgent, financialAidAgent, studentAccountsAgent,
])

export {
  advisingAgent, financialAidAgent, registrarAgent, schedulingAgent, studentAccountsAgent, studentSuccessAgent,
}
export { DEMO_SAP_POLICY } from './financial-aid.js'
export { PROGRAM_CHANGE_WORKFLOW } from './student-success.js'
