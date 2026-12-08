import test from 'node:test'
import assert from 'node:assert/strict'
import * as sources from './student-portal-sources.js'

test('the student portal barrel exposes every name the portal imports', () => {
  for (const name of [
    'financeModel', 'recordsWorkspaceModel', 'roleProfiles', 'sampleUsers',
    'schedulingModel', 'studentDomainModel', 'supportWorkspaceModel',
    'buildLogMapChannelsViewModel', 'buildMockStudentScheduleOptions',
    'buildSampleStudentAIRouterPayload', 'deriveAIRouterTaskForStudent',
    'buildJiraIssuePayload', 'getJiraRuntimeConfig',
  ]) {
    assert.notEqual(sources[name], undefined, `${name} is exported`)
  }
})
