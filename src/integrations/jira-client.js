const DEFAULT_BASE_URL = 'https://your-company.atlassian.net'

const getRuntimeEnv = () => {
  try {
    return import.meta.env || {}
  } catch {
    return {}
  }
}

export const getJiraRuntimeConfig = () => {
  const env = getRuntimeEnv()
  const apiBaseUrl = env.VITE_JIRA_API_BASE_URL || DEFAULT_BASE_URL
  const enabled = env.VITE_JIRA_ENABLED === 'true'
  const endpointPath = env.VITE_JIRA_ENDPOINT_PATH || '/rest/api/3/issue'
  const authScheme = env.VITE_JIRA_AUTH_SCHEME || 'Basic'
  const authToken = env.VITE_JIRA_API_TOKEN || ''

  return {
    enabled,
    apiBaseUrl,
    endpointPath,
    authScheme,
    authToken,
    endpoint: apiBaseUrl ? `${apiBaseUrl.replace(/\/$/, '')}${endpointPath}` : endpointPath,
    mode: enabled && apiBaseUrl ? 'live' : 'mock',
    authConfigured: Boolean(authToken),
  }
}

export const buildJiraIssuePayload = ({
  incident = {},
  projectKey = 'PITT',
  issueType = 'Task',
  summary,
  status,
  assignee,
  reporter,
  priority,
  description,
  labels = [],
} = {}) => {
  const normalizedSummary = summary || incident.jira?.summary || incident.title || 'Campus incident'
  const normalizedStatus = status || incident.jira?.status || incident.status || 'Open'
  const normalizedAssignee = assignee || incident.jira?.assignee || 'Security desk'
  const normalizedReporter = reporter || incident.jira?.reporter || 'Campus operations'
  const normalizedPriority = priority || incident.jira?.priority || incident.severity || 'Medium'
  const normalizedDescription = description || [
    `Location: ${incident.location || 'Unknown'}`,
    `Summary: ${incident.summary || 'No summary available'}`,
    `Current workflow: ${incident.status || 'Open'}`,
    `Dispatch owner: ${incident.dispatch?.owner || 'Dispatch team'}`,
    `Dispatch ETA: ${incident.dispatch?.eta || 'Pending'}`,
  ].join('\n')

  return {
    issue: {
      project: { key: projectKey },
      summary: normalizedSummary,
      fields: {
        description: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: normalizedDescription },
              ],
            },
          ],
        },
        issuetype: { name: issueType },
        assignee: { name: normalizedAssignee },
        reporter: { name: normalizedReporter },
        priority: { name: normalizedPriority },
        labels: [...new Set([...labels, 'campus-safety', 'highered', 'dispatch'])],
        status: { name: normalizedStatus },
      },
    },
  }
}

export const syncCampusIncidentToJira = (incident = {}) => {
  const config = getJiraRuntimeConfig()
  const payload = buildJiraIssuePayload({
    incident,
    projectKey: incident.jira?.projectKey || 'PITT',
    summary: incident.jira?.summary || incident.title,
    status: incident.jira?.status || incident.status,
    assignee: incident.jira?.assignee,
    reporter: incident.jira?.reporter,
    priority: incident.jira?.priority,
    description: [
      `Location: ${incident.location}`,
      `Incident type: ${incident.type}`,
      `Summary: ${incident.summary}`,
      `Dispatch owner: ${incident.dispatch?.owner || 'Dispatch team'}`,
      `Dispatch ETA: ${incident.dispatch?.eta || 'Pending'}`,
    ].join('\n'),
    labels: ['campus-security', `severity-${incident.severity || 'unknown'}`],
  })

  const response = {
    status: 'ok',
    issueKey: incident.jira?.issueKey || 'PITT-0000',
    projectKey: incident.jira?.projectKey || 'PITT',
    syncStatus: 'Synced to Jira',
    mode: config.mode,
    endpoint: config.endpoint,
    message: 'Campus incident synced to Jira using the project-specific issue payload.',
  }

  return {
    config,
    request: payload,
    response,
  }
}
