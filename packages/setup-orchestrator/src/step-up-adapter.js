/**
 * Step-up for SMS and voice decisions: which provider sends the one-time codes, where it is reached, the vault
 * reference for its key, and whether a particular model writes the notice. Setup records references, never values;
 * a deployment reads the key from its secret store into HIGHERED_STEPUP_PROVIDER_KEY.
 *
 * Route "airouter" sends through AIRouter when it is enabled for the models (HIGHERED_AI_AIROUTER_*); route "direct"
 * posts to the provider's own address. When the provider cannot be reached the decision is denied, so the platform
 * never approves because a code could not be sent. A model only writes the notice from the language and channel;
 * the code and the phone number never reach a model.
 */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

/** Each environment key of step-up and the prompt that sets it. */
export const STEP_UP_ENV_PROMPTS = Object.freeze({
  HIGHERED_STEPUP_PROVIDER: 'step_up_provider_route',
  HIGHERED_STEPUP_PROVIDER_URL: 'step_up_provider_url',
  HIGHERED_STEPUP_PROVIDER_KEY: 'step_up_provider_key_reference',
  HIGHERED_STEPUP_MESSAGE_MODEL: 'step_up_message_model',
})

export const STEP_UP_MODEL_CHOICE_PROMPT = 'step_up_message_model_choice'
export const STEP_UP_ROUTES = Object.freeze(['airouter', 'direct'])
export const STEP_UP_AIROUTER_REQUIRES = Object.freeze(['HIGHERED_AI_AIROUTER_ENABLED', 'HIGHERED_AI_AIROUTER_BASE_URL'])

const CREDENTIALS = [{ id: STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_PROVIDER_KEY, envKey: 'HIGHERED_STEPUP_PROVIDER_KEY', label: 'step-up provider key' }]

/** How the credential is replaced; stated with the installation so whoever runs it later knows. */
export const STEP_UP_ROTATION = Object.freeze({
  HIGHERED_STEPUP_PROVIDER_KEY: 'Create the new key at the provider (or in AIRouter), record its reference here, redeploy, then revoke the old key at the provider. Codes already sent keep working until they expire.',
})

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/

/** https, or http on this machine; no credentials, query or fragment. Returns a problem, or null. */
export const addressProblem = (value) => {
  let url
  try { url = new URL(String(value).trim()) } catch { return 'is not an address' }
  if (url.username || url.password) return 'must not carry a user name or password'
  if (url.search || url.hash) return 'must not carry a query or fragment'
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname))) return 'must use https'
  return null
}

export const stepUpSetupAdapter = {
  id: 'step-up',
  title: 'SMS and voice step-up',
  /** Reports which keys are set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    const present = Object.keys(STEP_UP_ENV_PROMPTS).filter((key) => String(env[key] ?? '').trim())
    const airouterReady = String(env.HIGHERED_AI_AIROUTER_ENABLED ?? '') === 'true' && Boolean(String(env.HIGHERED_AI_AIROUTER_BASE_URL ?? '').trim())
    return {
      detections: { stepUpEnvKeysPresent: present, stepUpAirouterAvailable: airouterReady },
      suggestions: airouterReady && !present.includes('HIGHERED_STEPUP_PROVIDER')
        ? ['AIRouter is enabled for the models here, so it can also deliver the codes. Choose the AIRouter route to use it.']
        : [],
    }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    const route = answers[STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_PROVIDER]
    return [
      ...(route ? [] : [{
        id: STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_PROVIDER,
        label: 'How are the confirmation codes sent?',
        kind: 'choice',
        required: true,
        options: [
          { value: 'airouter', label: `Through AIRouter (needs ${STEP_UP_AIROUTER_REQUIRES.join(' and ')})` },
          { value: 'direct', label: 'Through the SMS or voice provider directly' },
        ],
      }]),
      ...(route === 'direct' && !answers[STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_PROVIDER_URL]
        ? [{ id: STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_PROVIDER_URL, label: 'What address does the provider accept messages at?', kind: 'text', required: true, placeholder: 'https://sms.example.edu/send' }]
        : []),
      ...(route && !answers[STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_PROVIDER_KEY]
        ? [{ id: STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_PROVIDER_KEY, label: 'What vault reference holds the provider key?', kind: 'text', required: true, placeholder: 'vault://institution/step-up/provider-key' }]
        : []),
      ...(route && !answers[STEP_UP_MODEL_CHOICE_PROMPT] ? [{
        id: STEP_UP_MODEL_CHOICE_PROMPT,
        label: 'Which model writes the code notice?',
        kind: 'choice',
        required: true,
        options: [
          { value: 'gateway', label: 'Let the model gateway choose one suited to conversation and many languages (built-in notices if none answers)' },
          { value: 'named', label: 'Use a model I name' },
        ],
      }] : []),
      ...(answers[STEP_UP_MODEL_CHOICE_PROMPT] === 'named' && !answers[STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_MESSAGE_MODEL]
        ? [{ id: STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_MESSAGE_MODEL, label: 'What is the model called?', kind: 'text', required: true, placeholder: 'chat-multilingual' }]
        : []),
      ...revocationPrompts(run, CREDENTIALS),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    const route = answers[STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_PROVIDER] || ''
    return {
      route,
      providerUrl: route === 'direct' ? answers[STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_PROVIDER_URL] || '' : '',
      keyReference: answers[STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_PROVIDER_KEY] || '',
      messageModel: answers[STEP_UP_MODEL_CHOICE_PROMPT] === 'named' ? answers[STEP_UP_ENV_PROMPTS.HIGHERED_STEPUP_MESSAGE_MODEL] || '' : '',
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['step-up'] || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        route: config.route,
        providerHost: config.route === 'direct' ? new URL(config.providerUrl).host : null,
        messageModel: config.messageModel || null,
        requiresEnvKeys: config.route === 'airouter' ? [...STEP_UP_AIROUTER_REQUIRES] : [],
        failureBehaviour: 'A decision is denied when the code cannot be sent; it is never approved by default.',
        modelInput: 'Language, channel and minutes left only. The code and the phone number are never sent to a model.',
        credentialReferences: { HIGHERED_STEPUP_PROVIDER_KEY: config.keyReference },
        rotation: rotationSummary(run, CREDENTIALS),
        rotationGuide: { ...STEP_UP_ROTATION },
        envKeys: Object.keys(STEP_UP_ENV_PROMPTS).filter((key) => {
          if (key === 'HIGHERED_STEPUP_PROVIDER_URL') return config.route === 'direct'
          if (key === 'HIGHERED_STEPUP_MESSAGE_MODEL') return Boolean(config.messageModel)
          return true
        }),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['step-up'] || this.buildConfig(run)
    const findings = []
    if (!STEP_UP_ROUTES.includes(config.route)) findings.push('Choose AIRouter or the provider directly')
    if (config.route === 'direct') {
      const problem = config.providerUrl ? addressProblem(config.providerUrl) : 'is required'
      if (problem) findings.push(`Provider address ${problem}`)
    }
    if (checkCredentialReference(config.keyReference)) findings.push('Provider key must be a vault reference')
    if (config.messageModel && !MODEL_NAME.test(config.messageModel)) findings.push('Model name may use letters, digits and . _ : / - only')
    return [...findings, ...revocationFindings(run, CREDENTIALS)]
  },
}
