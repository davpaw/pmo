import test from 'node:test'
import assert from 'node:assert/strict'

import { syncCampusIncidentToJira } from './jira-client.js'

test('syncCampusIncidentToJira builds a Jira payload and response for campus incidents', () => {
  const incident = {
    id: 'incident-1',
    title: 'Access control alert',
    location: 'Hillman Library',
    summary: 'A door sensor reported an unauthorized access attempt near Hillman Library after hours.',
    status: 'Active investigation',
    jira: {
      issueKey: 'PITT-1042',
      projectKey: 'PITT',
      summary: 'Access control alert at Hillman Library',
      status: 'In Progress',
      assignee: 'Renee Price',
      reporter: 'Alex Morgan',
      priority: 'High',
      lastUpdated: '9:28 PM',
      syncStatus: 'Synced to Jira',
      linkedTickets: ['PITT-1041', 'SEC-921'],
    },
    dispatch: {
      status: 'Unit deployed',
      owner: 'Campus police unit 4',
      eta: '6 min',
    },
  }

  const model = syncCampusIncidentToJira(incident)

  assert.equal(model.response.issueKey, 'PITT-1042')
  assert.equal(model.request.issue.project.key, 'PITT')
  assert.equal(model.request.issue.summary, 'Access control alert at Hillman Library')
  assert.equal(model.request.issue.fields.priority.name, 'High')
  assert.equal(model.response.status, 'ok')
})
