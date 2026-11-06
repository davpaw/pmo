import { createOidcAuthenticator, usableKeys } from './oidc.js'

/**
 * A preflight for signing in with the college's identity provider, run before the platform is pointed at
 * it. It answers the questions that otherwise show up as "everyone is refused":
 *
 *   configuration   the settings are well formed and every mapped role exists
 *   discovery       the provider's own description agrees on the issuer and where its keys are
 *   keys            the key set loads, and how many of the keys are ones this platform accepts
 *   token           (optional) a token from the provider is accepted, or the one check that failed
 *
 * It reports checks and counts. It never prints a token, a key, or a value from a token other than the
 * names of the claims it carries. A check is `{ id, ok, message }`; `warn` marks a finding that does not stop
 * sign-in but deserves a look.
 */

const REASONS = Object.freeze({
  no_bearer: 'The token is not in the form of a signed token (three parts).',
  malformed: 'The token could not be read.',
  algorithm: 'The token is signed with an algorithm this platform does not accept (only RS256 and ES256).',
  unknown_key: 'The token is signed with a key the provider has not published at the key address.',
  bad_signature: 'The signature does not match the provider key.',
  issuer: 'The token issuer is not the issuer set for this platform.',
  audience: 'The token is for a different audience than the one set for this platform.',
  expired: 'The token has expired. Get a fresh one and try again.',
  not_yet_valid: 'The token is not valid yet. Check the clock of this machine.',
  issued_in_future: 'The token was issued in the future. Check the clock of this machine.',
  lifetime_too_long: 'The token lives longer than a day, which this platform will not trust.',
  subject: 'The token has no usable subject.',
  no_mapped_group: 'None of the groups in the token is in the role map.',
})

const pass = (id, message, extra = {}) => ({ id, ok: true, message, ...extra })
const fail = (id, message) => ({ id, ok: false, message })

const getJson = async (fetchImpl, url, timeoutMs) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, { signal: controller.signal, redirect: 'error', headers: { accept: 'application/json' } })
    if (!response.ok) throw new Error(`answered ${response.status}`)
    return JSON.parse(await response.text())
  } finally {
    clearTimeout(timer)
  }
}

const claimsOf = (token) => {
  try { return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8')) } catch { return null }
}

export const checkOidc = async ({ issuer, audience, jwksUri, roleMap, roleClaim = 'groups', token, fetchImpl = globalThis.fetch, timeoutMs = 5000, now } = {}) => {
  const checks = []
  let authenticator
  try {
    authenticator = createOidcAuthenticator({ issuer, audience, jwksUri, roleMap, roleClaim, fetchImpl, timeoutMs, ...(now ? { now } : {}) })
    checks.push(pass('configuration', 'The settings are well formed and every mapped role exists.'))
  } catch (error) {
    checks.push(fail('configuration', error.message))
    return { ok: false, checks }
  }

  try {
    const discovery = await getJson(fetchImpl, `${issuer.replace(/\/+$/, '')}/.well-known/openid-configuration`, timeoutMs)
    if (discovery.issuer !== issuer) checks.push(fail('discovery', 'The provider names a different issuer than the one set here. Tokens carry the provider’s, so use exactly that.'))
    else if (discovery.jwks_uri !== jwksUri) checks.push({ ...pass('discovery', 'The provider names a different key address than the one set here.'), warn: true })
    else checks.push(pass('discovery', 'The provider agrees on the issuer and the key address.'))
  } catch (error) {
    checks.push({ ...pass('discovery', `The provider’s description could not be read (${error.message}); this is not needed for sign-in.`), warn: true })
  }

  try {
    const { keys } = await authenticator.refresh()
    const raw = await getJson(fetchImpl, jwksUri, timeoutMs)
    const published = Array.isArray(raw?.keys) ? raw.keys.length : 0
    checks.push(keys < published
      ? { ...pass('keys', `${keys} of ${published} published keys are accepted; the others are encryption keys, other types, or too weak.`), warn: false }
      : pass('keys', `${keys} signing keys loaded.`))
    if (!usableKeys(raw).length) checks.push(fail('keys', 'No usable signing keys.'))
  } catch (error) {
    checks.push(fail('keys', `The keys could not be loaded (${error.message}).`))
    return { ok: false, checks }
  }

  if (token) {
    const verdict = authenticator.inspect({ authorization: `Bearer ${token}` })
    const claims = claimsOf(token)
    if (verdict.ok) {
      checks.push(pass('token', `The token is accepted. It carries ${verdict.groups} groups and maps to the roles: ${verdict.actor.roles.join(', ')}.`, { roles: [...verdict.actor.roles] }))
    } else {
      let message = REASONS[verdict.reason] || 'The token was refused.'
      if (verdict.reason === 'no_mapped_group' && claims) {
        const present = Object.hasOwn(claims, roleClaim)
        message += present
          ? ` It carries ${[].concat(claims[roleClaim]).length} entries in "${roleClaim}"; compare them with the keys of the role map.`
          : ` The token has no "${roleClaim}" claim. Its claims are: ${Object.keys(claims).sort().join(', ')}.${claims._claim_names ? ' It lists too many groups to include them; configure the provider to send group names or a smaller set.' : ' Set PLATFORM_OIDC_ROLE_CLAIM to the claim that carries groups, or have the provider include it.'}`
      }
      checks.push(fail('token', message))
    }
  }
  return { ok: checks.every((item) => item.ok), checks }
}
