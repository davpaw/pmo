import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

export const SOLVER_ENV_PROMPTS = Object.freeze({
  SCHEDULE_SOLVER_URL: 'solver_service_url',
  SCHEDULE_SOLVER_TOKEN_REFERENCE: 'solver_token_reference',
})
const CREDENTIALS = [{ id: SOLVER_ENV_PROMPTS.SCHEDULE_SOLVER_TOKEN_REFERENCE, envKey: 'SCHEDULE_SOLVER_TOKEN_REFERENCE', label: 'solver token' }]
export const SOLVER_ROTATION = 'Issue a replacement token at the solver service, store it under a new vault reference, record SCHEDULE_SOLVER_TOKEN_REFERENCE in setup and redeploy the server. Check the connection, revoke the old token at the solver service, and confirm revocation in setup.'
const validUrl = (value) => {
  try {
    const url = new URL(value)
    return !url.username && !url.password && !url.search && !url.hash && (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  } catch { return false }
}

/** Server-side only: resolves a credential transiently; returns no token or remote error text. */
export const checkSolverConnection = async (config, { resolveSecret, fetch: fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}) => {
  if (!validUrl(config?.url) || checkCredentialReference(config?.tokenReference)) return { state: 'unreachable' }
  try {
    const token = await resolveSecret(config.tokenReference)
    if (typeof token !== 'string' || !token) return { state: 'unauthorised' }
    const response = await fetchImpl(new URL('/health', config.url), {
      headers: { authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
    })
    return { state: [401, 403].includes(response.status) ? 'unauthorised' : response.ok ? 'reachable' : 'unreachable' }
  } catch { return { state: 'unreachable' } }
}

export const solverSetupAdapter = {
  id: 'solver', title: 'Schedule solver service (optional)',
  detect() { return { detections: {}, suggestions: ['The external solver is optional; the in-process engine needs no service configuration.'] } },
  getPrompts(run) {
    return [
      ...Object.entries(SOLVER_ENV_PROMPTS).filter(([, id]) => !run.answers?.[id]).map(([key, id]) => ({
        id, label: key === 'SCHEDULE_SOLVER_URL' ? 'What is the solver service URL (SCHEDULE_SOLVER_URL)?' : 'What vault reference holds the solver token (SCHEDULE_SOLVER_TOKEN_REFERENCE)?', kind: 'text', required: true,
      })),
      ...revocationPrompts(run, CREDENTIALS),
    ]
  },
  buildConfig(run) { return { url: run.answers?.solver_service_url || '', tokenReference: run.answers?.solver_token_reference || '' } },
  validate(run) {
    const config = run.moduleConfig?.solver || this.buildConfig(run)
    return [
      ...(validUrl(config.url) ? [] : ['Solver URL must use HTTPS (HTTP is allowed on loopback only), with no credentials, query or fragment']),
      ...(checkCredentialReference(config.tokenReference) ? ['Solver token must be a vault reference'] : []),
      ...revocationFindings(run, CREDENTIALS),
    ]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const config = run.moduleConfig?.solver || this.buildConfig(run)
    return { resources: {
      connectionState: 'configured_not_activated', settings: { SCHEDULE_SOLVER_URL: config.url, SCHEDULE_SOLVER_TOKEN_REFERENCE: config.tokenReference },
      credentialReferences: { SCHEDULE_SOLVER_TOKEN_REFERENCE: config.tokenReference },
      envKeys: Object.keys(SOLVER_ENV_PROMPTS), rotationGuide: SOLVER_ROTATION, rotation: rotationSummary(run, CREDENTIALS),
      connectionCheck: 'Run checkSolverConnection on the server with a vault resolver. GET /health must return 2xx; 401/403 is unauthorised; other responses or connection failures are unreachable.',
    } }
  },
}
