/** Optional Scheduler connection. The URL and vault reference are configuration, not credentials. */
const isHttpUrl = (value = '') => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch { return false }
}

export const schedulerSetupAdapter = {
  id: 'scheduler',
  title: 'Scheduler',
  detect({ schedulerAvailable = false, schedulerApiBaseUrl = '' } = {}) {
    return { detections: { schedulerAvailable, schedulerApiBaseUrl }, suggestions: [] }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    const prompts = []
    if (!answers.scheduler_api_base_url) prompts.push({
      id: 'scheduler_api_base_url', label: 'Where is Scheduler available?', kind: 'text', required: true, placeholder: 'https://scheduler.example.edu',
    })
    if (!answers.scheduler_token_reference) prompts.push({
      id: 'scheduler_token_reference', label: 'What vault reference holds the Scheduler credential?', kind: 'text', required: true, placeholder: 'vault://institution/scheduler/token',
    })
    return prompts
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return {
      apiBaseUrl: answers.scheduler_api_base_url || '',
      tokenReference: answers.scheduler_token_reference || '',
      workflowStorage: 'ScheduledTaskCreate + FlowGraphUpdate',
    }
  },
  install(run) {
    const config = run.moduleConfig?.scheduler || this.buildConfig(run)
    return {
      resources: {
        apiBaseUrl: config.apiBaseUrl,
        credentialReference: config.tokenReference,
        connectionState: 'configured_not_activated',
        workflowStorage: config.workflowStorage,
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.scheduler || this.buildConfig(run)
    const findings = []
    if (!isHttpUrl(config.apiBaseUrl)) findings.push('Scheduler API base URL must be an HTTP(S) URL')
    if (!String(config.tokenReference || '').startsWith('vault://')) findings.push('Scheduler credential must be a vault reference')
    return findings
  },
}
