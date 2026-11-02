/**
 * Ed-Fi SIS connection: base URL plus vault references for the client id and secret.
 * Setup records references, never values; rotation is recorded when a reference changes.
 */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

export const EDFI_ENV_PROMPTS = Object.freeze({
  EDFI_BASE_URL: 'edfi_base_url',
  EDFI_CLIENT_ID: 'edfi_client_id_reference',
  EDFI_CLIENT_SECRET: 'edfi_client_secret_reference',
})

const CREDENTIALS = [
  { id: EDFI_ENV_PROMPTS.EDFI_CLIENT_ID, envKey: 'EDFI_CLIENT_ID', label: 'Ed-Fi client id' },
  { id: EDFI_ENV_PROMPTS.EDFI_CLIENT_SECRET, envKey: 'EDFI_CLIENT_SECRET', label: 'Ed-Fi client secret' },
]

const parseUrl = (value) => { try { return new URL(value) } catch { return null } }
export const isEdFiBaseUrl = (value) => {
  const url = parseUrl(value)
  if (!url || url.username || url.password || url.search || url.hash) return false
  if (url.protocol === 'https:') return true
  if (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return true
  return false
}

export const EDFI_ACCESS = 'read-only: students, student associations, sessions, sections and section associations'
export const EDFI_ROTATION = 'Create a new key and secret in the Ed-Fi Admin App, store them in the secret store or .env.local under the same names, '
  + 'call client.invalidate() or restart the process, run one sync to confirm, then delete the old key.'
export const EDFI_RESOURCES = Object.freeze(['students', 'studentEducationOrganizationAssociations', 'studentSchoolAssociations', 'studentProgramAssociations', 'sessions', 'sections', 'studentSectionAssociations'])

/** Server-only probe. Resolves references transiently, never returns response bodies or credentials.
 * GET probes confirm read access; the administrator separately confirms a read-only role in the Admin App.
 */
export const checkEdFiConnection = async (config, { resolveSecret, fetch: fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}) => {
  if (!isEdFiBaseUrl(config?.baseUrl) || checkCredentialReference(config?.clientIdReference) || checkCredentialReference(config?.clientSecretReference)) return { state: 'invalid_configuration' }
  try {
    const signal = AbortSignal.timeout(timeoutMs)
    const clientId = await resolveSecret(config.clientIdReference)
    const clientSecret = await resolveSecret(config.clientSecretReference)
    if (typeof clientId !== 'string' || !clientId || typeof clientSecret !== 'string' || !clientSecret) return { state: 'unauthorised' }
    const base = config.baseUrl.replace(/\/+$/, '')
    const auth = await fetchImpl(`${base}/oauth/token`, {
      method: 'POST', redirect: 'error', signal,
      headers: { authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: 'grant_type=client_credentials',
    })
    if ([400, 401, 403].includes(auth.status)) return { state: 'unauthorised' }
    if (!auth.ok) return { state: 'unreachable' }
    const token = (await auth.json()).access_token
    if (typeof token !== 'string' || !token) return { state: 'unreachable' }
    for (const resource of EDFI_RESOURCES) {
      const response = await fetchImpl(`${base}/data/v3/ed-fi/${resource}?limit=1&offset=0`, { headers: { authorization: `Bearer ${token}` }, redirect: 'error', signal })
      await response.body?.cancel()
      if ([401, 403].includes(response.status)) return { state: 'unauthorised', resource }
      if (!response.ok) return { state: 'unreachable', resource }
    }
    return { state: 'reachable', access: EDFI_ACCESS }
  } catch { return { state: 'unreachable' } }
}

export const edfiSetupAdapter = {
  id: 'edfi',
  title: 'Ed-Fi SIS connection',
  detect({ env = {} } = {}) {
    const present = Object.keys(EDFI_ENV_PROMPTS).filter((key) => String(env[key] ?? '').trim())
    return { detections: { edfiEnvKeysPresent: present }, suggestions: [] }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    const ask = (key, label, placeholder) => answers[EDFI_ENV_PROMPTS[key]]
      ? []
      : [{ id: EDFI_ENV_PROMPTS[key], label, kind: 'text', required: true, placeholder }]
    return [
      ...ask('EDFI_BASE_URL', 'What is the Ed-Fi ODS/API base URL?', 'https://sis.example.edu/api'),
      ...ask('EDFI_CLIENT_ID', 'What vault reference holds the Ed-Fi client id?', 'vault://institution/edfi/client-id'),
      ...ask('EDFI_CLIENT_SECRET', 'What vault reference holds the Ed-Fi client secret?', 'vault://institution/edfi/client-secret'),
      ...(answers.edfi_read_only_access === undefined ? [{ id: 'edfi_read_only_access', label: 'Has the Ed-Fi administrator restricted this key to read-only access to students, associations, sessions and sections?', kind: 'choice', required: true, options: [{ value: 'yes', label: 'Yes, read-only access is configured' }, { value: 'no', label: 'Not yet' }] }] : []),
      ...revocationPrompts(run, CREDENTIALS),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return {
      baseUrl: answers[EDFI_ENV_PROMPTS.EDFI_BASE_URL] || '',
      readOnlyConfirmed: answers.edfi_read_only_access === 'yes',
      clientIdReference: answers[EDFI_ENV_PROMPTS.EDFI_CLIENT_ID] || '',
      clientSecretReference: answers[EDFI_ENV_PROMPTS.EDFI_CLIENT_SECRET] || '',
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.edfi || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        access: EDFI_ACCESS, readOnlyConfirmed: config.readOnlyConfirmed,
        rotationGuide: EDFI_ROTATION,
        connectionCheck: 'On the server run checkEdFiConnection with a vault resolver before activation: OAuth client credentials and GET of each allow-listed resource. Live verification is separate from configuration.',
        baseUrl: config.baseUrl,
        credentialReferences: { EDFI_CLIENT_ID: config.clientIdReference, EDFI_CLIENT_SECRET: config.clientSecretReference },
        rotation: rotationSummary(run, CREDENTIALS),
        envKeys: Object.keys(EDFI_ENV_PROMPTS),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.edfi || this.buildConfig(run)
    const findings = []
    if (!config.readOnlyConfirmed) findings.push('Confirm read-only Ed-Fi permissions in the Admin App before continuing')
    if (!isEdFiBaseUrl(config.baseUrl)) findings.push('Ed-Fi base URL must be https (or http for localhost/127.0.0.1)')
    if (checkCredentialReference(config.clientIdReference)) findings.push('Ed-Fi client id must be a vault reference')
    if (checkCredentialReference(config.clientSecretReference)) findings.push('Ed-Fi client secret must be a vault reference')
    return [...findings, ...revocationFindings(run, CREDENTIALS)]
  },
}