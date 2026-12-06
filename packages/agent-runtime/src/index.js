export { AgentRuntimeError } from './errors.js'
export {
  createAgentRuntime, defineAgent, mergeFragment, readTool, stepTool, validateAgentDefinitions,
} from './runtime.js'
export { runWorkflow, validateWorkflow, workflowHandoffs } from './workflow.js'
export { proposeFromFragment } from './assemble.js'
export {
  DEMAND_RANGE, MAX_READS, MAX_REQUEST, MAX_TURNS, PROMPT_VERSION, SCENARIO_APPROVAL, SYSTEM_PROMPT, asAgentModel, createSchedulingAskRunner, parseAction, readArgs, schedulingModelAgent,
} from './agents/scheduling-model.js'
export { authorAction, createAuthorGateway } from './author-model.js'
export { createDemoServices } from './demo-services.js'
export {
  COMPLIANCE_AGENT_POLICIES, DEMO_AGENTS, DEMO_SAP_POLICY, PROGRAM_CHANGE_WORKFLOW, STUDENT_HEALTH_CONSENT_SCOPE,
  admissionsAgent, advisingAgent, campusServicesAgent, complianceAgent, enrollmentAgent, financialAidAgent, operationsAgent, recruitingAgent, registrarAgent, schedulingAgent, studentAccountsAgent, studentHealthAgent, studentSuccessAgent,
} from './agents/index.js'
export {
  PROGRAM_CHANGE_POLICIES, createDemoAgentRuntime, prepareProposal, programChangeExecutor, requestProgramChange,
} from './reference-slice.js'
export {
  CAPACITY_MONITOR, observeCapacityOutcome, requestCapacityReview, sectionsOpenedExecutor,
} from './capacity-slice.js'

export const agentRuntimePackage = {
  name: '@highered/agent-runtime',
  scope: 'shared',
  title: 'Agent runtime',
  summary: 'Registered agents, work-unit tool binding, hand-offs and a workflow executor; agents prepare proposals and never execute them.',
  policies: [
    'Agents prepare proposals; they never execute them. Execution stays behind the proposal service.',
    'An agent may use only work units of the modules it owns; other agents\' work arrives through a registered, declared hand-off.',
    'Read work units return evidence; proposing work units only ever yield a step.',
    'A proposal must cite the evidence it rests on, and every step is re-checked against the registry.',
  ],
}

export default agentRuntimePackage
