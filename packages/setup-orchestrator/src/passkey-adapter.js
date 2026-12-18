/**
 * Face unlock (passkeys) at the front door (step 3.4.10, for the platform side in step 3.4.9). A person signs back in with the
 * device's own face, fingerprint or PIN; the device keeps the biometric and the platform keeps only a public key. A passkey
 * is enrolled only after the college's standard sign-in, so this module needs browser sign-in set up first.
 *
 * Setup records four settings and, optionally, a display name. None of them is a credential, so there is nothing to put in a
 * vault and nothing to rotate: a passkey has no shared secret. A passkey ends when its owner removes it, or when an
 * administrator revokes the person. The relying-party id is different: every passkey is tied to it, so changing it makes every
 * enrolled passkey unusable until people enroll again, and setup asks for a confirmation first.
 *
 * The environment names below must match packages/platform-server/src/passkeys.js (a test here reads that file and fails if
 * they differ).
 */
import { SIGN_IN_CALLBACK_PATH, signInSetupAdapter } from './sign-in-adapter.js'

export const PASSKEY_ENV_PROMPTS = Object.freeze({
  PLATFORM_PASSKEY_RP_ID: 'passkey_rp_id',
  PLATFORM_PASSKEY_ORIGINS: 'passkey_origins',
  PLATFORM_PASSKEY_RP_NAME: 'passkey_rp_name',
  PLATFORM_PASSKEY_RECENT_LOGIN_SECONDS: 'passkey_recent_login_seconds',
  PLATFORM_PASSKEY_RELOGIN_DAYS: 'passkey_relogin_days',
})
export const PASSKEY_PROMPTS = Object.freeze({
  enabled: 'passkey_enabled',
  rpId: 'passkey_rp_id',
  origins: 'passkey_origins',
  rpName: 'passkey_rp_name',
  recentLogin: 'passkey_recent_login_seconds',
  reloginDays: 'passkey_relogin_days',
  existing: 'passkey_existing',
  previousRpId: 'passkey_previous_rp_id',
  changeConfirmed: 'passkey_rp_id_change_confirmed',
})
export const PASSKEY_DEFAULTS = Object.freeze({ rpName: 'HigherEd', recentLoginSeconds: 600, reloginDays: 30 })
export const PASSKEY_ROTATION = 'A passkey has no shared secret to rotate. To end one, the person removes it on their Preferences page, or an administrator revokes the person (POST /v1/platform/auth/revoke), which removes all of that person\u2019s passkeys. Changing the relying-party id makes every enrolled passkey unusable until people enroll again, so setup asks for a confirmation before it accepts a new id.'
export const PASSKEY_GUIDE = 'Set the five PLATFORM_PASSKEY_* keys in the platform server environment and restart it. Passkeys stay off when PLATFORM_PASSKEY_RP_ID is not set. A person can turn face unlock on only straight after signing in with the college login, and must use the college login again after the number of days set here.'

const RP_ID = /^(?=.{4,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/
const whole = (value) => (/^\d+$/.test(String(value ?? '').trim()) ? Number(value) : NaN)
const originsOf = (value) => String(value ?? '').split(',').map((item) => item.trim()).filter(Boolean)
const rpIdOk = (value) => typeof value === 'string' && RP_ID.test(value) && !IPV4.test(value)
const originOk = (origin, rpId) => {
  try {
    const url = new URL(origin)
    return url.protocol === 'https:' && url.origin === origin && !url.username && !url.password && (url.hostname === rpId || url.hostname.endsWith(`.${rpId}`))
  } catch { return false }
}
const redirectOrigin = (uri) => { try { return new URL(uri).origin } catch { return '' } }

export const passkeySetupAdapter = {
  id: 'passkeys',
  title: 'Face unlock (passkeys)',
  detect({ env = {} } = {}) {
    const present = Object.keys(PASSKEY_ENV_PROMPTS).filter((key) => String(env[key] ?? '').trim())
    return {
      detections: { passkeyEnvKeysPresent: present },
      suggestions: present.length && !present.includes('PLATFORM_PASSKEY_RP_ID') ? ['Some face unlock settings are present but PLATFORM_PASSKEY_RP_ID is not, so passkeys stay off. Set the relying-party id to turn them on.'] : [],
    }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    const has = (id) => Object.hasOwn(answers, id)
    const need = (id) => !answers[id]
    return [
      ...(need(PASSKEY_PROMPTS.enabled) ? [{
        id: PASSKEY_PROMPTS.enabled, kind: 'choice', required: true,
        label: 'Turn on face unlock for sign-in? People can sign back in with their device\u2019s own face, fingerprint or PIN after using the college login once; the face stays on the device.',
        options: [{ value: 'yes', label: 'Yes, turn on face unlock' }, { value: 'no', label: 'No, keep the college login only' }],
      }] : []),
      ...(answers[PASSKEY_PROMPTS.enabled] === 'yes' ? [
        ...(need(PASSKEY_PROMPTS.rpId) ? [{ id: PASSKEY_PROMPTS.rpId, kind: 'text', required: true, label: 'What is the relying-party id? It is the college sign-in domain, such as login.college.edu, with no https:// and no path. Every passkey is tied to it.', placeholder: 'login.college.edu' }] : []),
        ...(need(PASSKEY_PROMPTS.origins) ? [{ id: PASSKEY_PROMPTS.origins, kind: 'text', required: true, label: 'Which https origins serve the sign-in page? Separate several with commas. They must be that domain or its subdomains, and include the origin of the sign-in return address.', placeholder: 'https://login.college.edu' }] : []),
        ...(has(PASSKEY_PROMPTS.rpName) ? [] : [{ id: PASSKEY_PROMPTS.rpName, kind: 'text', required: false, label: `What name should the device show? (default ${PASSKEY_DEFAULTS.rpName})`, placeholder: PASSKEY_DEFAULTS.rpName }]),
        ...(need(PASSKEY_PROMPTS.recentLogin) ? [{ id: PASSKEY_PROMPTS.recentLogin, kind: 'text', required: true, label: `How many seconds after the college login can a person turn on face unlock? (60\u20133600; default ${PASSKEY_DEFAULTS.recentLoginSeconds})`, placeholder: String(PASSKEY_DEFAULTS.recentLoginSeconds) }] : []),
        ...(need(PASSKEY_PROMPTS.reloginDays) ? [{ id: PASSKEY_PROMPTS.reloginDays, kind: 'text', required: true, label: `After how many days must a person use the college login again, even with face unlock? (1\u2013365; default ${PASSKEY_DEFAULTS.reloginDays})`, placeholder: String(PASSKEY_DEFAULTS.reloginDays) }] : []),
        ...(need(PASSKEY_PROMPTS.existing) ? [{
          id: PASSKEY_PROMPTS.existing, kind: 'choice', required: true,
          label: 'Have people already turned on face unlock on this platform?',
          options: [{ value: 'no', label: 'No, this is the first time' }, { value: 'yes', label: 'Yes, some people already use it' }],
        }] : []),
        ...(answers[PASSKEY_PROMPTS.existing] === 'yes' ? [
          ...(need(PASSKEY_PROMPTS.previousRpId) ? [{ id: PASSKEY_PROMPTS.previousRpId, kind: 'text', required: true, label: 'What relying-party id did their passkeys use?', placeholder: 'login.college.edu' }] : []),
          ...(need(PASSKEY_PROMPTS.changeConfirmed) ? [{
            id: PASSKEY_PROMPTS.changeConfirmed, kind: 'choice', required: true,
            label: 'Every enrolled passkey is tied to its relying-party id. If the id above is not the one they use, every passkey stops working until people turn face unlock on again. Do you confirm?',
            options: [{ value: 'confirmed', label: 'Confirmed: the id is the same, or people will turn it on again' }, { value: 'not_confirmed', label: 'Not confirmed' }],
          }] : []),
        ] : []),
      ] : []),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    const text = (id) => String(answers[id] ?? '').trim()
    const enabled = answers[PASSKEY_PROMPTS.enabled] === 'yes'
    return {
      enabled,
      rpId: enabled ? text(PASSKEY_PROMPTS.rpId).toLowerCase() : '',
      origins: enabled ? originsOf(answers[PASSKEY_PROMPTS.origins]) : [],
      rpName: enabled ? text(PASSKEY_PROMPTS.rpName) || PASSKEY_DEFAULTS.rpName : '',
      recentLoginSeconds: enabled ? whole(answers[PASSKEY_PROMPTS.recentLogin]) : null,
      reloginDays: enabled ? whole(answers[PASSKEY_PROMPTS.reloginDays]) : null,
      existing: answers[PASSKEY_PROMPTS.existing] === 'yes',
      previousRpId: answers[PASSKEY_PROMPTS.existing] === 'yes' ? text(PASSKEY_PROMPTS.previousRpId).toLowerCase() : '',
      changeConfirmed: answers[PASSKEY_PROMPTS.changeConfirmed] === 'confirmed',
    }
  },
  validate(run) {
    const config = run.moduleConfig?.passkeys || this.buildConfig(run)
    if (!config.enabled) return []
    const findings = []
    // A passkey is enrolled only after the standard login, so browser sign-in has to be set up first.
    const signInSelected = (run.selectedModules || []).includes(signInSetupAdapter.id)
    const signInFindings = signInSelected ? signInSetupAdapter.validate(run) : ['browser sign-in is not part of this setup']
    if (signInFindings.length) findings.push(`Face unlock needs the college\u2019s sign-in set up first (${signInFindings[0]}).`)
    if (!rpIdOk(config.rpId)) findings.push('The relying-party id must be the college sign-in domain, such as login.college.edu: lower-case letters, digits, hyphens and dots, at least one dot, no https://, no path and not an IP address.')
    if (!config.origins.length) findings.push('Name at least one https origin that serves the sign-in page.')
    else if (rpIdOk(config.rpId)) {
      const bad = config.origins.filter((origin) => !originOk(origin, config.rpId))
      if (bad.length) findings.push('Each origin must be an https origin with no path, such as https://login.college.edu, on the relying-party id or one of its subdomains.')
      else if (signInSelected && !signInFindings.length) {
        const returnOrigin = redirectOrigin(signInSetupAdapter.buildConfig(run).redirectUri)
        if (returnOrigin && !config.origins.includes(returnOrigin)) findings.push(`The origin of the sign-in return address (${returnOrigin}) must be one of the face unlock origins, because the sign-in page is served from there (${SIGN_IN_CALLBACK_PATH}).`)
      }
    }
    if (config.rpName.length > 60 || /[\r\n<>]/.test(config.rpName)) findings.push('The name the device shows must be at most 60 characters, on one line, without < or >.')
    if (!Number.isInteger(config.recentLoginSeconds) || config.recentLoginSeconds < 60 || config.recentLoginSeconds > 3600) findings.push('The time allowed after the college login must be 60 to 3600 whole seconds.')
    if (!Number.isInteger(config.reloginDays) || config.reloginDays < 1 || config.reloginDays > 365) findings.push('The days before the college login is needed again must be 1 to 365 whole days.')
    if (config.existing) {
      if (!rpIdOk(config.previousRpId)) findings.push('Name the relying-party id the existing passkeys use, as a domain such as login.college.edu.')
      else if (config.previousRpId !== config.rpId && !config.changeConfirmed) findings.push(`The relying-party id changes from ${config.previousRpId} to ${config.rpId || 'the new id'}: every enrolled passkey stops working until people turn face unlock on again. Confirm that, or keep the old id.`)
    }
    return findings
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.passkeys || this.buildConfig(run)
    if (!config.enabled) {
      return { resources: { connectionState: 'configured_not_activated', enabled: false, envKeys: [], credentialReferences: {}, rotationGuide: { passkeys: PASSKEY_ROTATION }, instructions: 'Face unlock is off. Leave PLATFORM_PASSKEY_RP_ID unset; people sign in with the college login only.' } }
    }
    return {
      resources: {
        connectionState: 'configured_not_activated',
        enabled: true,
        publicSettings: {
          PLATFORM_PASSKEY_RP_ID: config.rpId,
          PLATFORM_PASSKEY_ORIGINS: config.origins.join(','),
          PLATFORM_PASSKEY_RP_NAME: config.rpName,
          PLATFORM_PASSKEY_RECENT_LOGIN_SECONDS: String(config.recentLoginSeconds),
          PLATFORM_PASSKEY_RELOGIN_DAYS: String(config.reloginDays),
        },
        relyingPartyId: config.rpId,
        origins: [...config.origins],
        recentLoginSeconds: config.recentLoginSeconds,
        reloginDays: config.reloginDays,
        rpIdChangeConfirmed: config.existing && config.previousRpId !== config.rpId && config.changeConfirmed,
        envKeys: Object.keys(PASSKEY_ENV_PROMPTS),
        credentialReferences: {},
        rotationGuide: { passkeys: PASSKEY_ROTATION },
        instructions: PASSKEY_GUIDE,
        changeGuide: 'Rerun this setup with the new values, update the five keys in the platform server environment and restart it. Changing the relying-party id needs the confirmation above.',
      },
    }
  },
}
