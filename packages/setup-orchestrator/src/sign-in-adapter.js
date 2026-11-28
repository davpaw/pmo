/**
 * Browser sign-in with the college's identity provider: the client id the provider registered for this platform,
 * the address it returns people to, and vault references for the session signing secret and, if the provider
 * issued one, the client secret. Setup records references, never values; a deployment reads the values from its
 * secret store into the env keys below.
 *
 * The provider's issuer, audience, key address and group-to-role map are the identity connection recorded
 * during onboarding (the identity.idp step); this adapter adds what browser sign-in needs on top of them.
 */
import { IDP_PROFILES, idpProfile } from './idp-profiles.js'
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

/** Each environment key of browser sign-in and the prompt that sets it. */
export const SIGN_IN_ENV_PROMPTS = Object.freeze({
  PLATFORM_OIDC_PROVIDER_PROFILE: 'sign_in_provider_profile',
  PLATFORM_OIDC_ISSUER: 'sign_in_issuer',
  PLATFORM_OIDC_ROLE_CLAIM: 'sign_in_role_claim',
  PLATFORM_OIDC_CLIENT_ID: 'sign_in_client_id',
  PLATFORM_OIDC_REDIRECT_URI: 'sign_in_redirect_uri',
  PLATFORM_OIDC_CLIENT_SECRET: 'sign_in_client_secret_reference',
  PLATFORM_SESSION_SECRET: 'sign_in_session_secret_reference',
  PLATFORM_SESSION_IDLE_SECONDS: 'sign_in_idle_seconds',
  PLATFORM_SESSION_MAX_SECONDS: 'sign_in_max_seconds',
})

/** Set only on a developer's machine; never recorded for a deployment, and the platform refuses it in production. */
export const SIGN_IN_LOCAL_ONLY_ENV_KEYS = Object.freeze(['PLATFORM_OIDC_STUB'])
export const SIGN_IN_CLIENT_SECRET_ISSUED_PROMPT = 'sign_in_client_secret_issued'
/**
 * Until the college's own provider is known (it is chosen at pilot or beta delivery), demos and acceptance tests sign in
 * through a local simulation of Google OAuth with seed people and roles. It is a developer-machine setting, never
 * recorded for a deployment, and replacing it is configuration only.
 */
export const SIGN_IN_SIMULATOR = Object.freeze({
  env: 'PLATFORM_OIDC_STUB',
  values: Object.freeze({ true: 'the Google simulation (the default)', google: 'the Google simulation', generic: 'the older group-based stand-in' }),
  people: 'seed people for each beta role, plus four that must be refused; the chooser page at /v1/platform/auth/login lists them',
  swapAtDelivery: 'Unset PLATFORM_OIDC_STUB and answer the prompts here: the identity provider profile (google-workspace or another), its issuer, role claim and role map file. The simulation already uses the google-workspace profile and its email-or-domain role map, so nothing else changes.',
})
/**
 * A local authentik (https://goauthentik.io) in Docker, for developing and verifying role-mapped sign-in before the
 * college's provider is chosen (deploy/authentik). A developer-machine stack: its secrets are generated into the
 * git-ignored .env.local by deploy/authentik/local.sh and are never recorded here as values, nor for a deployment.
 * It signs in through the generic oidc profile (group names in the groups claim).
 */
export const SIGN_IN_LOCAL_AUTHENTIK = Object.freeze({
  start: 'deploy/authentik/local.sh up, then local.sh trust and local.sh env; verify each seed person with npm run check:oidc (--expect-roles)',
  profile: 'oidc',
  issuer: 'https://localhost:9443/application/o/highered/',
  roleMapFile: 'deploy/authentik/roles.json',
  secrets: Object.freeze({
    AUTHENTIK_SECRET_KEY: 'Generated into .env.local. Authentik signs sessions with it at first start; to rotate, delete the line, run local.sh up, and recreate the stack with local.sh down --volumes.',
    AUTHENTIK_PG_PASS: 'Generated into .env.local. The database is created with it at first start; rotate by recreating the stack with local.sh down --volumes.',
    AUTHENTIK_BOOTSTRAP_PASSWORD: 'Generated into .env.local. It is the akadmin password only at first start; change it in authentik afterwards, or recreate the stack.',
    AUTHENTIK_BOOTSTRAP_TOKEN: 'Generated into .env.local. It is the initial API token only at first start; revoke it in authentik afterwards, or recreate the stack.',
    AUTHENTIK_SEED_PASSWORD: 'Generated into .env.local. It is the shared password of the seed people; delete the line, run local.sh up, and recreate the stack to change it.',
  }),
  swapAtDelivery: 'Stop the stack and answer the prompts here for the college\'s own provider; nothing in the platform changes. Never deploy this stack.',
})
export const SIGN_IN_CALLBACK_PATH = '/v1/platform/auth/callback'

const CREDENTIALS = [
  { id: SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_CLIENT_SECRET, envKey: 'PLATFORM_OIDC_CLIENT_SECRET', label: 'sign-in client secret' },
  { id: SIGN_IN_ENV_PROMPTS.PLATFORM_SESSION_SECRET, envKey: 'PLATFORM_SESSION_SECRET', label: 'session signing secret' },
]

/** How each credential is replaced; stated with the installation so whoever runs it later knows. */
export const SIGN_IN_ROTATION = Object.freeze({
  PLATFORM_OIDC_CLIENT_SECRET: 'Create the new secret at the identity provider, record its reference here, redeploy, then revoke the old secret at the provider.',
  PLATFORM_SESSION_SECRET: 'Record a new reference and redeploy. Everyone is signed out once, and the old secret stops being used at once.',
})

export const SIGN_IN_SESSION_ROUTINE = 'Set PLATFORM_SESSION_IDLE_SECONDS (default 1800) and PLATFORM_SESSION_MAX_SECONDS (default 28800) on the server; limits apply to browser sessions and bearer tokens, survive restarts, and are independent of cookie age. For offboarding disable the provider account and revoke its refresh tokens first. As an institution-admin POST /v1/platform/auth/revoke with { personId: <record id>, reason: <offboarding|lost-device|compromised-account|credential-rotation> }; never use an email or free-text reason. Existing sessions and tokens fail on their next request, including on other devices and after restart. For a lost device or compromise revoke provider sessions/refresh tokens too, rotate the affected provider credentials, verify the person through the college recovery procedure and require fresh sign-in. Only credentials verifiably issued after the cutoff can return; legacy tokens without an issuance time must be replaced. To rotate the platform signing secret, record a new vault reference, redeploy, then retire the old secret; everyone signs in again. Preserve and back up the access-session store with the other platform records; never delete it to clear a revocation. Do not put tokens, cookies or emails in the audit log.'

const ROLE_CLAIM = /^[A-Za-z0-9][A-Za-z0-9_:./-]{0,99}$/
const hasRoleClaim = (profile) => Boolean(profile?.roleClaim)

const isRedirectUri = (value) => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash && !url.search && url.pathname === SIGN_IN_CALLBACK_PATH
  } catch { return false }
}

export const signInSetupAdapter = {
  id: 'sign-in',
  title: 'Browser sign-in',
  /** Reports which keys are set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    const present = Object.keys(SIGN_IN_ENV_PROMPTS).filter((key) => String(env[key] ?? '').trim())
    const stubOn = SIGN_IN_LOCAL_ONLY_ENV_KEYS.some((key) => env[key] === 'true')
    return {
      detections: { signInEnvKeysPresent: present, signInStubOn: stubOn },
      suggestions: stubOn ? ['The simulated Google sign-in is switched on here. It is for a developer machine and acceptance tests only and is refused in production; replace it with the college\u2019s provider at delivery.'] : [],
    }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    const ask = (key, label, placeholder) => (answers[SIGN_IN_ENV_PROMPTS[key]]
      ? []
      : [{ id: SIGN_IN_ENV_PROMPTS[key], label, kind: 'text', required: true, placeholder }])
    const profile = idpProfile(answers[SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_PROVIDER_PROFILE])
    return [
      ...(answers[SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_PROVIDER_PROFILE] ? [] : [{
        id: SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_PROVIDER_PROFILE,
        label: 'Which identity provider does the college sign in with?',
        kind: 'choice',
        required: true,
        options: IDP_PROFILES.map((item) => ({ value: item.id, label: item.title })),
      }]),
      ...(profile ? ask('PLATFORM_OIDC_ISSUER', `What is the ${profile.title} issuer address?`, profile.issuerExample) : []),
      ...(hasRoleClaim(profile) ? ask('PLATFORM_OIDC_ROLE_CLAIM', 'Which claim in the token carries the person\u2019s groups?', profile.roleClaim) : []),
      ...ask('PLATFORM_OIDC_CLIENT_ID', 'What client id did the identity provider register for this platform?', 'highered-web'),
      ...ask('PLATFORM_OIDC_REDIRECT_URI', 'Which address does the provider return people to? (it must be registered at the provider)', `https://platform.example.edu${SIGN_IN_CALLBACK_PATH}`),
      ...(answers[SIGN_IN_CLIENT_SECRET_ISSUED_PROMPT] ? [] : [{
        id: SIGN_IN_CLIENT_SECRET_ISSUED_PROMPT,
        label: 'Did the provider issue a client secret for this platform?',
        kind: 'choice',
        required: true,
        options: [{ value: 'yes', label: 'Yes, there is a client secret' }, { value: 'no', label: 'No, it is a public client (PKCE only)' }],
      }]),
      ...(answers[SIGN_IN_CLIENT_SECRET_ISSUED_PROMPT] === 'yes'
        ? ask('PLATFORM_OIDC_CLIENT_SECRET', 'What vault reference holds the client secret?', 'vault://institution/sign-in/client-secret')
        : []),
      ...ask('PLATFORM_SESSION_SECRET', 'What vault reference holds the session signing secret? (at least 32 random characters)', 'vault://institution/sign-in/session-secret'),
      ...ask('PLATFORM_SESSION_IDLE_SECONDS', 'After how many idle seconds must a person sign in again? (60–86400; default 1800)', '1800'),
      ...ask('PLATFORM_SESSION_MAX_SECONDS', 'What is the absolute lifetime in seconds? (at least idle, at most 604800; default 28800)', '28800'),
      ...(!Object.hasOwn(answers, 'experience_api_url') ? [{ id: 'experience_api_url', label: 'Which HTTPS platform address should the experiences use? Leave blank for offline demos.', kind: 'text', required: false, placeholder: 'https://platform.example.edu' }] : []),
      ...revocationPrompts(run, CREDENTIALS.filter(({ id }) => id !== SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_CLIENT_SECRET || answers[SIGN_IN_CLIENT_SECRET_ISSUED_PROMPT] === 'yes')),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    const hasClientSecret = answers[SIGN_IN_CLIENT_SECRET_ISSUED_PROMPT] === 'yes'
    const profile = idpProfile(answers[SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_PROVIDER_PROFILE])
    return {
      experienceApiUrl: String(answers.experience_api_url || '').trim(),
      idleSeconds: Number(answers.sign_in_idle_seconds ?? 1800),
      maxSeconds: Number(answers.sign_in_max_seconds ?? 28800),
      providerProfile: answers[SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_PROVIDER_PROFILE] || '',
      issuer: String(answers[SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_ISSUER] || '').trim(),
      roleClaim: hasRoleClaim(profile) ? String(answers[SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_ROLE_CLAIM] || '').trim() : '',
      roleMapStyle: profile?.roleMapStyle || '',
      clientId: answers[SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_CLIENT_ID] || '',
      redirectUri: answers[SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_REDIRECT_URI] || '',
      hasClientSecret,
      clientSecretReference: hasClientSecret ? answers[SIGN_IN_ENV_PROMPTS.PLATFORM_OIDC_CLIENT_SECRET] || '' : '',
      sessionSecretReference: answers[SIGN_IN_ENV_PROMPTS.PLATFORM_SESSION_SECRET] || '',
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['sign-in'] || this.buildConfig(run)
    const used = CREDENTIALS.filter(({ envKey }) => envKey !== 'PLATFORM_OIDC_CLIENT_SECRET' || config.hasClientSecret)
    return {
      resources: {
        experience: { apiUrl: config.experienceApiUrl, environment: 'VITE_PLATFORM_API_URL', signIn: 'Use the college session and server role mapping. Host behind the same origin or an approved credentialed CORS origin.', development: 'VITE_PLATFORM_DEV_TOKEN is optional and local-only; never set it for production. Replace it by restarting the local server and removing the old local reference. Do not record its value in setup.' },
        sessionLimits: { idleSeconds: config.idleSeconds, maxSeconds: config.maxSeconds },
        sessionSecurityRoutine: SIGN_IN_SESSION_ROUTINE,
        connectionState: 'configured_not_activated',
        providerProfile: config.providerProfile,
        issuer: config.issuer,
        roleClaim: config.roleClaim || null,
        roleMapStyle: config.roleMapStyle,
        clientId: config.clientId,
        redirectUri: config.redirectUri,
        credentialReferences: {
          PLATFORM_SESSION_SECRET: config.sessionSecretReference,
          ...(config.hasClientSecret ? { PLATFORM_OIDC_CLIENT_SECRET: config.clientSecretReference } : {}),
        },
        rotation: rotationSummary(run, used),
        rotationGuide: Object.fromEntries(used.map(({ envKey }) => [envKey, SIGN_IN_ROTATION[envKey]])),
        envKeys: Object.keys(SIGN_IN_ENV_PROMPTS).filter((key) => (key !== 'PLATFORM_OIDC_CLIENT_SECRET' || config.hasClientSecret) && (key !== 'PLATFORM_OIDC_ROLE_CLAIM' || config.roleClaim)),
        localOnlyEnvKeys: [...SIGN_IN_LOCAL_ONLY_ENV_KEYS],
        simulator: { ...SIGN_IN_SIMULATOR, values: { ...SIGN_IN_SIMULATOR.values } },
        localAuthentik: { ...SIGN_IN_LOCAL_AUTHENTIK, secrets: { ...SIGN_IN_LOCAL_AUTHENTIK.secrets } },
        localAuthentikEnvKeys: Object.keys(SIGN_IN_LOCAL_AUTHENTIK.secrets),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['sign-in'] || this.buildConfig(run)
    const findings = []
    if (config.experienceApiUrl) {
      try { const url = new URL(config.experienceApiUrl); if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) findings.push('Experience API address must use HTTPS without credentials, query or fragment') } catch { findings.push('Experience API address must be a URL') }
    }
    if (!Number.isInteger(config.idleSeconds) || config.idleSeconds < 60 || config.idleSeconds > 86400) findings.push('Idle timeout must be 60–86400 whole seconds')
    if (!Number.isInteger(config.maxSeconds) || config.maxSeconds < config.idleSeconds || config.maxSeconds > 604800) findings.push('Maximum lifetime must be at least idle and at most 604800 whole seconds')
    const profile = idpProfile(config.providerProfile)
    if (!profile) findings.push('Choose one of the supported identity providers')
    else {
      if (!profile.issuerPattern.test(config.issuer || '')) findings.push(`Issuer is not a ${profile.title} issuer address (for example ${profile.issuerExample})`)
      if (hasRoleClaim(profile) && !ROLE_CLAIM.test(config.roleClaim || '')) findings.push('Role claim is required and may use letters, digits and : . / _ - only')
      if (config.roleMapStyle !== profile.roleMapStyle) findings.push(`Role-map style for ${profile.title} must be ${profile.roleMapStyle}`)
    }
    if (!/^[\x21-\x7e]{1,200}$/.test(config.clientId || '')) findings.push('Client id is required and cannot contain spaces')
    if (!isRedirectUri(config.redirectUri)) findings.push(`Return address must be an https address ending ${SIGN_IN_CALLBACK_PATH}, with no credentials, query or fragment`)
    if (config.hasClientSecret && checkCredentialReference(config.clientSecretReference)) findings.push('Client secret must be a vault reference')
    if (checkCredentialReference(config.sessionSecretReference)) findings.push('Session signing secret must be a vault reference')
    const used = CREDENTIALS.filter(({ envKey }) => envKey !== 'PLATFORM_OIDC_CLIENT_SECRET' || config.hasClientSecret)
    return [...findings, ...revocationFindings(run, used)]
  },
}
