// Re-exports the app-level modules the student portal package reads.
// A package may reach outside itself only through src/contracts/**; this file
// is that doorway. It is a stopgap: step 7.10.60 moves each module to a package
// or to src/contracts and removes this file.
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
