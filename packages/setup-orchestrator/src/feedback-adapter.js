/**
 * Jira feedback connection: the site, project and issue type, the service account, the origins the
 * gateway accepts, and vault references for the Jira API token and the reviewer tokens. Setup records
 * references, never values; a deployment reads the values from its secret store into the env keys below.
 */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'
import { FEEDBACK_WORKFLOW, FEEDBACK_WORKFLOW_PROMPT_ID } from './feedback-workflow.js'

/** Each environment key of the feedback gateway and the prompt that sets it. */
export const FEEDBACK_ENV_PROMPTS = Object.freeze({
  JIRA_BASE_URL: 'feedback_jira_base_url',
  JIRA_FEEDBACK_PROJECT: 'feedback_jira_project',
  JIRA_FEEDBACK_ISSUE_TYPE: 'feedback_jira_issue_type',
  JIRA_EMAIL: 'feedback_jira_service_account',
  JIRA_API_TOKEN: 'feedback_jira_token_reference',
  FEEDBACK_ORIGINS: 'feedback_gateway_origins',
  FEEDBACK_TOKENS: 'feedback_reviewer_tokens_reference',
})

const CREDENTIALS = [
  { id: FEEDBACK_ENV_PROMPTS.JIRA_API_TOKEN, envKey: 'JIRA_API_TOKEN', label: 'Jira API token' },
  { id: FEEDBACK_ENV_PROMPTS.FEEDBACK_TOKENS, envKey: 'FEEDBACK_TOKENS', label: 'feedback reviewer tokens' },
]

const parseUrl = (value) => { try { return new URL(value) } catch { return null } }
const isJiraSiteUrl = (value) => {
  const url = parseUrl(value)
  return Boolean(url) && url.protocol === 'https:' && !url.username && !url.password
}
const isPageOrigin = (value) => {
  const url = parseUrl(value)
  if (!url || url.username || url.password || url.origin !== value) return false
  return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
}
export const parseOrigins = (value = '') => String(value).split(',').map((origin) => origin.trim()).filter(Boolean)

export const feedbackSetupAdapter = {
  id: 'feedback',
  title: 'Screen feedback (Jira)',
  /** Reports which keys are set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    const present = Object.keys(FEEDBACK_ENV_PROMPTS).filter((key) => String(env[key] ?? '').trim())
    return { detections: { feedbackEnvKeysPresent: present }, suggestions: [] }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    const ask = (key, label, placeholder) => answers[FEEDBACK_ENV_PROMPTS[key]]
      ? []
      : [{ id: FEEDBACK_ENV_PROMPTS[key], label, kind: 'text', required: true, placeholder }]
    return [
      ...ask('JIRA_BASE_URL', 'Which Jira site receives feedback?', 'https://example.atlassian.net'),
      ...ask('JIRA_FEEDBACK_PROJECT', 'Which Jira project key holds feedback issues?', 'HEDFB'),
      ...ask('JIRA_FEEDBACK_ISSUE_TYPE', 'Which issue type is used?', 'Task'),
      ...ask('JIRA_EMAIL', 'Which service account files the issues?', 'feedback-bot@example.edu'),
      ...ask('JIRA_API_TOKEN', 'What vault reference holds the Jira API token?', 'vault://institution/jira/feedback-api-token'),
      ...ask('FEEDBACK_ORIGINS', 'Which page origins may send feedback? (comma separated)', 'https://demo.example.edu'),
      ...ask('FEEDBACK_TOKENS', 'What vault reference holds the reviewer tokens?', 'vault://institution/feedback/reviewer-tokens'),
      ...(answers[FEEDBACK_WORKFLOW_PROMPT_ID] === undefined ? [{
        id: FEEDBACK_WORKFLOW_PROMPT_ID,
        label: `Is the ${answers[FEEDBACK_ENV_PROMPTS.JIRA_FEEDBACK_PROJECT] || 'feedback'} project workflow built as listed (new issues start in New; Hand off moves Approved for Build to In Delivery)?`,
        kind: 'choice',
        required: true,
        options: [{ value: 'yes', label: 'Yes, the workflow matches' }, { value: 'no', label: 'Not yet' }],
      }] : []),
      ...revocationPrompts(run, CREDENTIALS),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return {
      jiraBaseUrl: answers[FEEDBACK_ENV_PROMPTS.JIRA_BASE_URL] || '',
      project: answers[FEEDBACK_ENV_PROMPTS.JIRA_FEEDBACK_PROJECT] || '',
      issueType: answers[FEEDBACK_ENV_PROMPTS.JIRA_FEEDBACK_ISSUE_TYPE] || '',
      serviceAccount: answers[FEEDBACK_ENV_PROMPTS.JIRA_EMAIL] || '',
      jiraTokenReference: answers[FEEDBACK_ENV_PROMPTS.JIRA_API_TOKEN] || '',
      gatewayOrigins: parseOrigins(answers[FEEDBACK_ENV_PROMPTS.FEEDBACK_ORIGINS]),
      reviewerTokensReference: answers[FEEDBACK_ENV_PROMPTS.FEEDBACK_TOKENS] || '',
      workflowConfirmed: answers[FEEDBACK_WORKFLOW_PROMPT_ID] === 'yes',
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.feedback || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        jiraBaseUrl: config.jiraBaseUrl,
        project: config.project,
        issueType: config.issueType,
        serviceAccount: config.serviceAccount,
        gatewayOrigins: config.gatewayOrigins,
        workflow: FEEDBACK_WORKFLOW,
        workflowConfirmed: true,
        credentialReferences: { JIRA_API_TOKEN: config.jiraTokenReference, FEEDBACK_TOKENS: config.reviewerTokensReference },
        rotation: rotationSummary(run, CREDENTIALS),
        envKeys: Object.keys(FEEDBACK_ENV_PROMPTS),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.feedback || this.buildConfig(run)
    const findings = []
    if (!isJiraSiteUrl(config.jiraBaseUrl)) findings.push('Jira site must be an https URL without credentials')
    if (!/^[A-Z][A-Z0-9_]{1,9}$/.test(config.project || '')) findings.push('Jira project key must be 2 to 10 capital letters, digits or underscores, starting with a letter')
    if (!String(config.issueType || '').trim() || config.issueType.length > 60) findings.push('Jira issue type is required')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.serviceAccount || '')) findings.push('Jira service account must be an email address')
    if (checkCredentialReference(config.jiraTokenReference)) findings.push('Jira API token must be a vault reference')
    if (checkCredentialReference(config.reviewerTokensReference)) findings.push('Reviewer tokens must be a vault reference')
    if (!config.gatewayOrigins?.length) findings.push('At least one page origin is required')
    else if (!config.gatewayOrigins.every(isPageOrigin)) findings.push('Page origins must be https origins (http only for localhost) with no path or wildcard')
    if (!config.workflowConfirmed) findings.push('The Jira workflow must be built as listed (New, Triage, Needs Info, Approved for Build, In Delivery, Done, Declined) and confirmed')
    return [...findings, ...revocationFindings(run, CREDENTIALS)]
  },
}
