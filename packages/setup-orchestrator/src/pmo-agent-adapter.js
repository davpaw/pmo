/**
 * PMO Agent connection: the model endpoint, the model name and a vault reference for the API key.
 * Setup records the reference, never the key; a deployment reads the key into PMO_AGENT_API_KEY.
 */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

/** Each environment key of the PMO Agent and the prompt that sets it. */
export const PMO_AGENT_ENV_PROMPTS = Object.freeze({
  PMO_AGENT_BASE_URL: 'pmo_agent_base_url',
  PMO_AGENT_MODEL: 'pmo_agent_model',
  PMO_AGENT_API_KEY: 'pmo_agent_key_reference',
})

const CREDENTIALS = [{ id: PMO_AGENT_ENV_PROMPTS.PMO_AGENT_API_KEY, envKey: 'PMO_AGENT_API_KEY', label: 'PMO Agent API key' }]

const isModelEndpoint = (value) => {
  try {
    const url = new URL(value)
    if (url.username || url.password) return false
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
  } catch { return false }
}

export const pmoAgentSetupAdapter = {
  id: 'pmo-agent',
  title: 'PMO Agent',
  /** Reports which keys are set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    const present = Object.keys(PMO_AGENT_ENV_PROMPTS).filter((key) => String(env[key] ?? '').trim())
    return { detections: { pmoAgentEnvKeysPresent: present }, suggestions: [] }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    const ask = (key, label, placeholder) => answers[PMO_AGENT_ENV_PROMPTS[key]]
      ? []
      : [{ id: PMO_AGENT_ENV_PROMPTS[key], label, kind: 'text', required: true, placeholder }]
    return [
      ...ask('PMO_AGENT_BASE_URL', 'Where is the model endpoint?', 'https://api.openai.com/v1'),
      ...ask('PMO_AGENT_MODEL', 'Which model answers?', 'gpt-4.1'),
      ...ask('PMO_AGENT_API_KEY', 'What vault reference holds the PMO Agent API key?', 'vault://institution/pmo-agent/api-key'),
      ...revocationPrompts(run, CREDENTIALS),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return {
      baseUrl: answers[PMO_AGENT_ENV_PROMPTS.PMO_AGENT_BASE_URL] || '',
      model: answers[PMO_AGENT_ENV_PROMPTS.PMO_AGENT_MODEL] || '',
      keyReference: answers[PMO_AGENT_ENV_PROMPTS.PMO_AGENT_API_KEY] || '',
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['pmo-agent'] || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        baseUrl: config.baseUrl,
        model: config.model,
        credentialReferences: { PMO_AGENT_API_KEY: config.keyReference },
        rotation: rotationSummary(run, CREDENTIALS),
        envKeys: Object.keys(PMO_AGENT_ENV_PROMPTS),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['pmo-agent'] || this.buildConfig(run)
    const findings = []
    if (!isModelEndpoint(config.baseUrl)) findings.push('Model endpoint must be an https URL (http only for localhost) without credentials')
    if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/.test(config.model || '')) findings.push('Model name is required')
    if (checkCredentialReference(config.keyReference)) findings.push('PMO Agent API key must be a vault reference')
    return [...findings, ...revocationFindings(run, CREDENTIALS)]
  },
}
