// The student portal's one doorway to app-level modules.
//
// packages/student-portal reads the root app's data (src/portal-data*.js) and three integration
// clients (src/integrations/{logmap,ai-router,jira}-client.js). A package may reach outside itself only
// through src/contracts/**, so this file is the only place that coupling exists. The rule, enforced by
// student-portal-sources.test.js: nothing under packages/student-portal imports a root src/ path other
// than src/contracts/**, and this file exports only what the portal imports. If the portal is unfrozen,
// retired or given its own data package, this is the one file to change or delete (step 7.10.60).
export {
  financeModel,
  recordsWorkspaceModel,
  roleProfiles,
  sampleUsers,
  schedulingModel,
  studentDomainModel,
  supportWorkspaceModel,
} from '../portal-data.js'
export { buildLogMapChannelsViewModel } from '../integrations/logmap-client.js'
export {
  buildMockStudentScheduleOptions,
  buildSampleStudentAIRouterPayload,
  deriveAIRouterTaskForStudent,
} from '../integrations/ai-router-client.js'
export { buildJiraIssuePayload, getJiraRuntimeConfig } from '../integrations/jira-client.js'
