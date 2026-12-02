/**
 * The Query catalog retrieval connection. Browser catalog retrieval reaches Query only through the platform server,
 * which holds the token, applies the person's guidance consent and the egress allowlist, masks identifiers and audits
 * refusals without the question. The browser has no Query token. Setup records where Query is reached, the vault
 * reference for its token and how the token is replaced; it never holds the token. A deployment reads the token from
 * its secret store into HIGHERED_QUERY_ACCESS_TOKEN on the platform server only.
 */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'
import { addressProblem } from './step-up-adapter.js'

export const QUERY_RETRIEVAL_ENV_PROMPTS = Object.freeze({
  HIGHERED_QUERY_SERVICE_URL: 'query_service_url',
  HIGHERED_QUERY_ACCESS_TOKEN: 'query_access_token_reference',
})

const CREDENTIALS = [{ id: QUERY_RETRIEVAL_ENV_PROMPTS.HIGHERED_QUERY_ACCESS_TOKEN, envKey: 'HIGHERED_QUERY_ACCESS_TOKEN', label: 'Query access token' }]

/** How the credential is replaced; stated with the installation so whoever runs it later knows. */
export const QUERY_RETRIEVAL_ROTATION = Object.freeze({
  HIGHERED_QUERY_ACCESS_TOKEN: 'Create the new token in Query, record its reference here, update the platform server\'s secret store and restart it, then revoke the old token in Query. No browser build changes, because no browser holds the token.',
})

const BROWSER_KEYS = /^VITE_QUERY_(ACCESS_TOKEN|SERVICE_URL|AI_PROXY_URL)$/

export const queryRetrievalSetupAdapter = {
  id: 'query-retrieval',
  title: 'Query catalog retrieval',
  /** Reports which keys are set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    const present = Object.keys(QUERY_RETRIEVAL_ENV_PROMPTS).filter((key) => String(env[key] ?? '').trim())
    const browserKeys = Object.keys(env).filter((key) => BROWSER_KEYS.test(key) && String(env[key] ?? '').trim()).sort()
    return {
      detections: { queryRetrievalEnvKeysPresent: present, queryRetrievalBrowserKeysPresent: browserKeys },
      suggestions: browserKeys.length
        ? [`Remove ${browserKeys.join(' and ')} from the browser build; the platform server holds the Query address and token now (HIGHERED_QUERY_SERVICE_URL, HIGHERED_QUERY_ACCESS_TOKEN).`]
        : [],
    }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    return [
      ...(answers[QUERY_RETRIEVAL_ENV_PROMPTS.HIGHERED_QUERY_SERVICE_URL] ? [] : [{
        id: QUERY_RETRIEVAL_ENV_PROMPTS.HIGHERED_QUERY_SERVICE_URL,
        label: 'What address does the platform server reach Query at?',
        kind: 'text',
        required: true,
        placeholder: 'https://query.example.edu',
      }]),
      ...(answers[QUERY_RETRIEVAL_ENV_PROMPTS.HIGHERED_QUERY_ACCESS_TOKEN] ? [] : [{
        id: QUERY_RETRIEVAL_ENV_PROMPTS.HIGHERED_QUERY_ACCESS_TOKEN,
        label: 'What vault reference holds the Query access token?',
        kind: 'text',
        required: true,
        placeholder: 'vault://institution/query/token',
      }]),
      ...revocationPrompts(run, CREDENTIALS),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return {
      baseUrl: answers[QUERY_RETRIEVAL_ENV_PROMPTS.HIGHERED_QUERY_SERVICE_URL] || '',
      tokenReference: answers[QUERY_RETRIEVAL_ENV_PROMPTS.HIGHERED_QUERY_ACCESS_TOKEN] || '',
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['query-retrieval'] || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        host: new URL(config.baseUrl).host,
        heldBy: 'The platform server only. No browser build carries a Query token.',
        browserPath: 'Browser catalog retrieval goes to the platform catalog-knowledge routes, which apply the person\'s guidance consent and the egress allowlist and audit refusals without the question.',
        credentialReferences: { HIGHERED_QUERY_ACCESS_TOKEN: config.tokenReference },
        rotation: rotationSummary(run, CREDENTIALS),
        rotationGuide: { ...QUERY_RETRIEVAL_ROTATION },
        envKeys: ['HIGHERED_QUERY_SERVICE_URL', 'HIGHERED_QUERY_ACCESS_TOKEN'],
        browserSetting: 'VITE_CATALOG_RETRIEVAL_ENABLED=true turns on the browser path. It carries no secret.',
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['query-retrieval'] || this.buildConfig(run)
    const findings = []
    const problem = config.baseUrl ? addressProblem(config.baseUrl) : 'is required'
    if (problem) findings.push(`Query address ${problem}`)
    if (checkCredentialReference(config.tokenReference)) findings.push('Query access token must be a vault reference')
    return [...findings, ...revocationFindings(run, CREDENTIALS)]
  },
}
