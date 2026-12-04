/**
 * The AIRouter model connection. Browser model calls reach AIRouter only through the platform server, which holds the
 * token, applies the egress allowlist and the person's consent, and refuses a restricted field. The browser has no
 * model token. Setup records where AIRouter is reached, the vault reference for its token and how the token is
 * replaced; it never holds the token. A deployment reads the token from its secret store into
 * HIGHERED_AI_AIROUTER_TOKEN on the platform server only. Setup also records whether an agreement lets AIRouter
 * receive a person's free text, and when it must be reviewed (step 3.5.8); without one, the gateway sends it none.
 */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'
import { addressProblem } from './step-up-adapter.js'
import { agreementConfig, agreementFindings, agreementPrompts, agreementResource } from './model-agreements-adapter.js'

export const AI_ROUTER_ENV_PROMPTS = Object.freeze({
  HIGHERED_AI_AIROUTER_BASE_URL: 'ai_router_base_url',
  HIGHERED_AI_AIROUTER_TOKEN: 'ai_router_token_reference',
  HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE: 'ai_router_agreement_reference',
  HIGHERED_AI_AIROUTER_AGREEMENT_REVIEW: 'ai_router_agreement_review',
})

const AGREEMENT = Object.freeze({ agreed: 'ai_router_agreement', reference: AI_ROUTER_ENV_PROMPTS.HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE, review: AI_ROUTER_ENV_PROMPTS.HIGHERED_AI_AIROUTER_AGREEMENT_REVIEW })

const CREDENTIALS = [{ id: AI_ROUTER_ENV_PROMPTS.HIGHERED_AI_AIROUTER_TOKEN, envKey: 'HIGHERED_AI_AIROUTER_TOKEN', label: 'AIRouter token' }]

/** How the credential is replaced; stated with the installation so whoever runs it later knows. */
export const AI_ROUTER_ROTATION = Object.freeze({
  HIGHERED_AI_AIROUTER_TOKEN: 'Create the new token in AIRouter, record its reference here, update the platform server\'s secret store and restart it, then revoke the old token in AIRouter. No browser build changes, because no browser holds the token.',
})

export const aiRouterSetupAdapter = {
  id: 'ai-router',
  title: 'AIRouter model connection',
  /** Reports which keys are set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    const present = Object.keys(AI_ROUTER_ENV_PROMPTS).filter((key) => String(env[key] ?? '').trim())
    const browserKeys = Object.keys(env).filter((key) => /^VITE_AIROUTER_(API_TOKEN|AUTH_SCHEME)$/.test(key) && String(env[key] ?? '').trim())
    return {
      detections: { aiRouterEnvKeysPresent: present, aiRouterBrowserTokenKeysPresent: browserKeys },
      suggestions: browserKeys.length
        ? [`Remove ${browserKeys.join(' and ')} from the browser build; the platform server holds the AIRouter token now.`]
        : [],
    }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    return [
      ...(answers[AI_ROUTER_ENV_PROMPTS.HIGHERED_AI_AIROUTER_BASE_URL] ? [] : [{
        id: AI_ROUTER_ENV_PROMPTS.HIGHERED_AI_AIROUTER_BASE_URL,
        label: 'What address does the platform server reach AIRouter at?',
        kind: 'text',
        required: true,
        placeholder: 'https://airouter.example.edu',
      }]),
      ...(answers[AI_ROUTER_ENV_PROMPTS.HIGHERED_AI_AIROUTER_TOKEN] ? [] : [{
        id: AI_ROUTER_ENV_PROMPTS.HIGHERED_AI_AIROUTER_TOKEN,
        label: 'What vault reference holds the AIRouter token?',
        kind: 'text',
        required: true,
        placeholder: 'vault://institution/airouter/token',
      }]),
      ...agreementPrompts(run, AGREEMENT, 'AIRouter'),
      ...revocationPrompts(run, CREDENTIALS),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return {
      baseUrl: answers[AI_ROUTER_ENV_PROMPTS.HIGHERED_AI_AIROUTER_BASE_URL] || '',
      tokenReference: answers[AI_ROUTER_ENV_PROMPTS.HIGHERED_AI_AIROUTER_TOKEN] || '',
      agreement: agreementConfig(run, AGREEMENT),
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['ai-router'] || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        host: new URL(config.baseUrl).host,
        heldBy: 'The platform server only. No browser build carries a model token.',
        browserPath: 'Browser model calls go to the platform completion route, which applies the egress allowlist and the person\'s consent and refuses a restricted field.',
        credentialReferences: { HIGHERED_AI_AIROUTER_TOKEN: config.tokenReference },
        agreement: agreementResource(config.agreement || {}),
        rotation: rotationSummary(run, CREDENTIALS),
        rotationGuide: { ...AI_ROUTER_ROTATION },
        envKeys: ['HIGHERED_AI_AIROUTER_ENABLED', 'HIGHERED_AI_AIROUTER_BASE_URL', 'HIGHERED_AI_AIROUTER_TOKEN', 'HIGHERED_AI_AIROUTER_AGREEMENT_REFERENCE', 'HIGHERED_AI_AIROUTER_AGREEMENT_REVIEW'],
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['ai-router'] || this.buildConfig(run)
    const findings = []
    const problem = config.baseUrl ? addressProblem(config.baseUrl) : 'is required'
    if (problem) findings.push(`AIRouter address ${problem}`)
    if (checkCredentialReference(config.tokenReference)) findings.push('AIRouter token must be a vault reference')
    findings.push(...agreementFindings(config.agreement || {}, 'AIRouter'))
    return [...findings, ...revocationFindings(run, CREDENTIALS)]
  },
}
