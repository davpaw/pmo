/**
 * LTI 1.3: connecting a learning management system (LMS) that launches the platform as a tool. Setup records the
 * LMS registration (its issuer, the client id and deployment ids it gave this tool, and its three https addresses),
 * the tool's signing key by id, and vault references for the tool private key and any client secret. Setup records
 * references, never values; a deployment reads the values from its secret store into the env keys below.
 *
 * The platform publishes the tool's public key set at /v1/platform/lti/jwks; the LMS is given that address when the
 * tool is registered there (per-LMS console steps are the onboarding step 3.7.9).
 */
import { LTI_LMS_PRODUCTS, validateLtiRegistration } from '../../../src/contracts/lti.js'
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

export const LTI_EMAIL_TRUST_WARNING = 'Leave email trust off unless the LMS prevents users from claiming an address they do not own. A user-editable address can give someone another person’s records. First-launch college sign-in and administrator-approved links work without email trust. An institution administrator must activate trust through PUT /v1/platform/lti/registrations/email-trust with issuer, clientId, enabled, domains and emailOwnershipConfirmed; setup records the requested setting only. Turn it off through the same route; existing links must be revoked separately.'

export const LTI_KEY_SET_PATH = '/v1/platform/lti/jwks'

/** Each environment key of LTI and the prompt that sets it. */
export const LTI_ENV_PROMPTS = Object.freeze({
  PLATFORM_LTI_TOOL_PRIVATE_KEY: 'lti_tool_private_key_reference',
  PLATFORM_LTI_TOOL_KEY_ID: 'lti_tool_key_id',
  PLATFORM_LTI_REGISTRATIONS_FILE: 'lti_registrations_file',
})
const REGISTRATION_PROMPTS = Object.freeze({
  lmsProduct: 'lti_lms_product', issuer: 'lti_issuer', clientId: 'lti_client_id', deploymentIds: 'lti_deployment_ids',
  authorizationEndpoint: 'lti_authorization_endpoint', tokenEndpoint: 'lti_token_endpoint', jwksUri: 'lti_jwks_uri',
})
export const LTI_CLIENT_SECRET_ISSUED_PROMPT = 'lti_client_secret_issued'
export const LTI_CLIENT_SECRET_PROMPT = 'lti_client_secret_reference'

const CREDENTIALS = [
  { id: LTI_ENV_PROMPTS.PLATFORM_LTI_TOOL_PRIVATE_KEY, envKey: 'PLATFORM_LTI_TOOL_PRIVATE_KEY', label: 'LTI tool private key' },
  { id: LTI_CLIENT_SECRET_PROMPT, envKey: 'LTI_CLIENT_SECRET', label: 'LTI client secret' },
]

/** How each credential is replaced; stated with the installation so whoever runs it later knows. */
export const LTI_ROTATION = Object.freeze({
  PLATFORM_LTI_TOOL_PRIVATE_KEY: 'Generate a new RSA key pair (at least 2048 bits) into the vault, record its new reference and a NEW key id here, and redeploy. The previous public key stays in the published key set for seven days so an LMS with a cached key set still verifies what was signed before; after that it drops out. Then destroy the old private key. Never reuse a key id for a new key.',
  LTI_CLIENT_SECRET: 'Create the new secret in the LMS, record its reference here, redeploy, then revoke the old secret in the LMS.',
})

const KEY_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const FILE = /^[^\0]{1,300}\.json$/

const splitIds = (value) => String(value || '').split(/[\s,]+/).map((item) => item.trim()).filter(Boolean)

export const ltiSetupAdapter = {
  id: 'lti',
  title: 'LMS connection (LTI 1.3)',
  /** Reports which keys are set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    const present = Object.keys(LTI_ENV_PROMPTS).filter((key) => String(env[key] ?? '').trim())
    return { detections: { ltiEnvKeysPresent: present }, suggestions: [] }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    const text = (id, label, placeholder) => (answers[id] ? [] : [{ id, label, kind: 'text', required: true, placeholder }])
    return [
      ...(answers[REGISTRATION_PROMPTS.lmsProduct] ? [] : [{
        id: REGISTRATION_PROMPTS.lmsProduct, label: 'Which learning management system is this?', kind: 'choice', required: true,
        options: LTI_LMS_PRODUCTS.map((value) => ({ value, label: value === 'other' ? 'Another LMS that supports LTI 1.3' : value[0].toUpperCase() + value.slice(1) })),
      }]),
      ...text(REGISTRATION_PROMPTS.issuer, 'What issuer address does the LMS use? (https)', 'https://canvas.instructure.com'),
      ...text(REGISTRATION_PROMPTS.clientId, 'What client id did the LMS give this tool?', '10000000000001'),
      ...text(REGISTRATION_PROMPTS.deploymentIds, 'Which deployment ids does the LMS use for this tool? (separate with commas)', '1:abc123'),
      ...text(REGISTRATION_PROMPTS.authorizationEndpoint, 'What is the LMS authorization (login) address? (https)', 'https://lms.example.edu/api/lti/authorize_redirect'),
      ...text(REGISTRATION_PROMPTS.tokenEndpoint, 'What is the LMS token address? (https)', 'https://lms.example.edu/login/oauth2/token'),
      ...text(REGISTRATION_PROMPTS.jwksUri, 'What is the LMS public key set address? (https)', 'https://lms.example.edu/api/lti/security/jwks'),
      ...text(LTI_ENV_PROMPTS.PLATFORM_LTI_TOOL_KEY_ID, 'What key id names the tool signing key? (give a new id for each new key)', 'tool-2026-11'),
      ...text(LTI_ENV_PROMPTS.PLATFORM_LTI_TOOL_PRIVATE_KEY, 'What vault reference holds the tool private key? (an RSA key, at least 2048 bits)', 'vault://institution/lti/tool-private-key'),
      ...text(LTI_ENV_PROMPTS.PLATFORM_LTI_REGISTRATIONS_FILE, 'Where is the registrations file the platform loads at start? (a .json path on the server)', '/etc/highered/lti-registrations.json'),
      ...(answers[LTI_CLIENT_SECRET_ISSUED_PROMPT] ? [] : [{
        id: LTI_CLIENT_SECRET_ISSUED_PROMPT, label: 'Did the LMS issue a client secret for this tool?', kind: 'choice', required: true,
        options: [{ value: 'yes', label: 'Yes, there is a client secret' }, { value: 'no', label: 'No, the tool authenticates with its key pair only' }],
      }]),
      ...(answers[LTI_CLIENT_SECRET_ISSUED_PROMPT] === 'yes'
        ? text(LTI_CLIENT_SECRET_PROMPT, 'What vault reference holds the client secret?', 'vault://institution/lti/client-secret')
        : []),
      ...(answers.lti_email_trust ? [] : [{ id: 'lti_email_trust', label: LTI_EMAIL_TRUST_WARNING, kind: 'choice', required: true, options: [{ value: 'off', label: 'Off (recommended)' }, { value: 'on', label: 'Request administrator activation' }] }]),
      ...(answers.lti_email_trust === 'on' ? text('lti_email_domains', 'Which college-owned email domains must this registration name?', 'college.edu') : []),
      ...(answers.lti_email_trust === 'on' && !answers.lti_email_ownership ? [{ id: 'lti_email_ownership', label: 'Does the LMS prevent users from claiming email addresses they do not own?', kind: 'choice', required: true, options: [{ value: 'yes', label: 'Yes, confirmed with the LMS administrator' }, { value: 'no', label: 'No or unknown; keep trust off' }] }] : []),
      ...revocationPrompts(run, CREDENTIALS.filter(({ id }) => id !== LTI_CLIENT_SECRET_PROMPT || answers[LTI_CLIENT_SECRET_ISSUED_PROMPT] === 'yes')),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    const hasClientSecret = answers[LTI_CLIENT_SECRET_ISSUED_PROMPT] === 'yes'
    const value = (id) => String(answers[id] || '').trim()
    return {
      lmsProduct: value(REGISTRATION_PROMPTS.lmsProduct),
      issuer: value(REGISTRATION_PROMPTS.issuer),
      clientId: value(REGISTRATION_PROMPTS.clientId),
      deploymentIds: splitIds(answers[REGISTRATION_PROMPTS.deploymentIds]),
      authorizationEndpoint: value(REGISTRATION_PROMPTS.authorizationEndpoint),
      tokenEndpoint: value(REGISTRATION_PROMPTS.tokenEndpoint),
      jwksUri: value(REGISTRATION_PROMPTS.jwksUri),
      toolKeyId: value(LTI_ENV_PROMPTS.PLATFORM_LTI_TOOL_KEY_ID),
      toolKeyReference: value(LTI_ENV_PROMPTS.PLATFORM_LTI_TOOL_PRIVATE_KEY),
      registrationsFile: value(LTI_ENV_PROMPTS.PLATFORM_LTI_REGISTRATIONS_FILE),
      emailTrust: answers.lti_email_trust === 'on',
      emailDomains: splitIds(answers.lti_email_domains).map((domain) => domain.toLowerCase()),
      emailOwnershipConfirmed: answers.lti_email_ownership === 'yes',
      hasClientSecret,
      clientSecretReference: hasClientSecret ? value(LTI_CLIENT_SECRET_PROMPT) : '',
    }
  },
  validate(run) {
    const config = run.moduleConfig?.lti || this.buildConfig(run)
    const findings = validateLtiRegistration({
      issuer: config.issuer, clientId: config.clientId, deploymentIds: config.deploymentIds, authorizationEndpoint: config.authorizationEndpoint,
      tokenEndpoint: config.tokenEndpoint, jwksUri: config.jwksUri, lmsProduct: config.lmsProduct,
    }).map((problem) => problem[0].toUpperCase() + problem.slice(1))
    if (!KEY_ID.test(config.toolKeyId || '')) findings.push('Tool key id must be 1 to 64 letters, digits, dots, dashes or underscores')
    if (checkCredentialReference(config.toolKeyReference)) findings.push('Tool private key must be a vault reference')
    if (!FILE.test(config.registrationsFile || '')) findings.push('Registrations file must be a path ending .json')
    if (config.hasClientSecret && checkCredentialReference(config.clientSecretReference)) findings.push('Client secret must be a vault reference')
    if (config.emailTrust && (!config.emailDomains?.length || config.emailDomains.some((domain) => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(domain)))) findings.push('Email trust needs college email domains on the registration')
    if (config.emailTrust && !config.emailOwnershipConfirmed) findings.push('Email trust requires confirmed LMS email ownership controls')
    const used = CREDENTIALS.filter(({ id }) => id !== LTI_CLIENT_SECRET_PROMPT || config.hasClientSecret)
    return [...findings, ...revocationFindings(run, used)]
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.lti || this.buildConfig(run)
    const used = CREDENTIALS.filter(({ id }) => id !== LTI_CLIENT_SECRET_PROMPT || config.hasClientSecret)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        registration: {
          lmsProduct: config.lmsProduct, issuer: config.issuer, clientId: config.clientId, deploymentIds: [...config.deploymentIds],
          authorizationEndpoint: config.authorizationEndpoint, tokenEndpoint: config.tokenEndpoint, jwksUri: config.jwksUri,
          ...(config.emailDomains?.length ? { emailDomains: [...config.emailDomains] } : {}),
        },
        personLinking: { methods: ['first-launch', 'admin'], emailTrustRequested: config.emailTrust === true, emailOwnershipConfirmed: config.emailOwnershipConfirmed === true, activation: 'institution-admin-api', warning: LTI_EMAIL_TRUST_WARNING },
        toolKeyId: config.toolKeyId,
        keySetPath: LTI_KEY_SET_PATH,
        registrationsFile: config.registrationsFile,
        credentialReferences: {
          PLATFORM_LTI_TOOL_PRIVATE_KEY: config.toolKeyReference,
          ...(config.hasClientSecret ? { LTI_CLIENT_SECRET: config.clientSecretReference } : {}),
        },
        rotation: rotationSummary(run, used),
        rotationGuide: Object.fromEntries(used.map(({ envKey }) => [envKey, LTI_ROTATION[envKey]])),
        envKeys: Object.keys(LTI_ENV_PROMPTS),
      },
    }
  },
}
