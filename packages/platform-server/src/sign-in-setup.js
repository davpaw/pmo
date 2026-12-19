import { sessionLimitsFromEnvironment } from './access-sessions.js'
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { idpProfile } from './idp-profiles.js'
import { createOidcAuthenticator } from './oidc.js'
import { passkeySettingsFromEnvironment } from './passkeys.js'
import { signOutFromEnvironment } from './signout-settings.js'
import { SignInConfigError, createSignIn, discoverEndpoints } from './sign-in.js'
import { GOOGLE_ISSUER, createStubIdentityProvider } from './stub-idp.js'
import { GOOGLE_ROLE_MAP, GOOGLE_SEED_PEOPLE } from './simulated-google.js'

/**
 * Turns the environment into the platform's sign-in pieces, so the startup script holds no policy and the
 * rules below are testable.
 *
 *   off       no provider settings: only the development tokens work (the default).
 *   provider  PLATFORM_OIDC_PROVIDER_PROFILE (which provider the college chose; it sets the issuer pattern, the default role claim
 *             and the role-map style), PLATFORM_OIDC_ISSUER, _AUDIENCE, _JWKS_URI and _ROLE_MAP_FILE: bearer tokens from the college's provider are
 *             accepted. With PLATFORM_OIDC_CLIENT_ID, _REDIRECT_URI and PLATFORM_SESSION_SECRET as well, people can sign in
 *             from a browser (the authorization-code flow); _CLIENT_SECRET is added if the provider issued one.
 *   stub      PLATFORM_OIDC_STUB=true (or google): the local stand-in provider answers, for working offline, demos and acceptance
 *             tests. It simulates Google OAuth with seed people and roles (simulated-google.js); PLATFORM_OIDC_STUB=generic keeps the
 *             older group-based flavor. It is refused in production, on any address but this machine's, and beside real provider
 *             settings, so it cannot become the issuer by accident. Replacing it with the college's provider is configuration only.
 */
// One college per deployment (see tenancy.js): one identity provider and one role map for the whole deployment.
export const STUB_CLIENT_ID = 'highered-local'
export const STUB_ISSUER = 'https://stub-idp.localhost'
export const STUB_PATH = '/v1/platform/stub-idp'
const CALLBACK_PATH = '/v1/platform/auth/callback'

/** The people the stub can sign in, and the table that turns their groups into platform roles. */
export const STUB_USERS = Object.freeze([
  { login: 'student', sub: 'stub-student', groups: ['stub-students'] },
  { login: 'advisor', sub: 'stub-advisor', groups: ['stub-advisors'] },
  { login: 'registrar', sub: 'stub-registrar', groups: ['stub-registrar'] },
  { login: 'auditor', sub: 'stub-auditor', groups: ['stub-auditors'] },
  { login: 'admin', sub: 'stub-admin', groups: ['stub-admins'] },
])
export const STUB_ROLE_MAP = Object.freeze({
  'stub-students': 'student',
  'stub-advisors': 'advisor',
  'stub-registrar': 'registrar',
  'stub-auditors': 'auditor',
  'stub-admins': 'institution-admin',
})

const OIDC_NAMES = ['ISSUER', 'AUDIENCE', 'JWKS_URI', 'ROLE_MAP_FILE']
const SIGN_IN_NAMES = ['CLIENT_ID', 'REDIRECT_URI']
const loopbackHost = (host) => ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)
const read = (env, name) => (env[name] === undefined || env[name] === '' ? undefined : env[name])

/**
 * @returns {Promise<{ mode: 'off'|'provider'|'stub', bearer: object|null, signIn: object|null, stub: object|null }>}
 *   `bearer` is the authenticator for provider tokens sent as bearer tokens (it needs `refresh()` at startup and on a timer).
 */
export const signInFromEnvironment = async ({
  env = process.env,
  host = '127.0.0.1',
  port = 8787,
  readFile = (file) => fs.readFileSync(path.resolve(file), 'utf8'),
  fetchImpl = globalThis.fetch,
} = {}) => {
  const get = (name) => read(env, `PLATFORM_OIDC_${name}`)
  const roleMapJson = read(env, 'PLATFORM_OIDC_ROLE_MAP_JSON')
  const roleMapFile = get('ROLE_MAP_FILE')
  if (roleMapJson && roleMapFile) throw new SignInConfigError('Choose PLATFORM_OIDC_ROLE_MAP_JSON or PLATFORM_OIDC_ROLE_MAP_FILE, not both.')
  const providerSettings = OIDC_NAMES.map(name => name === 'ROLE_MAP_FILE' ? roleMapFile || roleMapJson : get(name))
  // true and google are the Google simulation; generic is the older group-based stand-in; anything else is off.
  const stubFlavor = ({ true: 'google', google: 'google', generic: 'generic' })[env.PLATFORM_OIDC_STUB]
  const stubWanted = Boolean(stubFlavor)

  if (stubWanted) {
    if (env.NODE_ENV === 'production') throw new SignInConfigError('The stub identity provider is for local runs and cannot be started in production.')
    if (providerSettings.some(Boolean)) throw new SignInConfigError('The stub identity provider cannot sit beside real provider settings. Unset PLATFORM_OIDC_STUB, or unset the issuer settings.')
    if (!loopbackHost(host)) throw new SignInConfigError('The stub identity provider signs in whoever asks, so it can only run on this machine (PLATFORM_HOST must be a loopback address).')
    const origin = `http://${host.includes(':') && !host.startsWith('[') ? `[${host}]` : host}:${port}`
    const clientId = get('CLIENT_ID') || STUB_CLIENT_ID
    const redirectUri = get('REDIRECT_URI') || `${origin}${CALLBACK_PATH}`
    const google = stubFlavor === 'google'
    const stubIssuer = google ? GOOGLE_ISSUER : STUB_ISSUER
    const stub = createStubIdentityProvider({
      issuer: stubIssuer,
      baseUrl: `${origin}${STUB_PATH}`,
      flavor: stubFlavor,
      clients: [{ clientId, redirectUris: [redirectUri], ...(get('CLIENT_SECRET') ? { clientSecret: get('CLIENT_SECRET') } : {}) }],
      users: google ? GOOGLE_SEED_PEOPLE.map((user) => ({ ...user })) : STUB_USERS.map((user) => ({ ...user, groups: [...user.groups] })),
    })
    const authenticator = createOidcAuthenticator({
      issuer: stubIssuer, audience: [clientId], jwks: stub.jwks(),
      ...(google ? { roleMap: { ...GOOGLE_ROLE_MAP }, roleMapStyle: 'email-or-domain' } : { roleMap: { ...STUB_ROLE_MAP } }),
    })
    const signIn = createSignIn({
      sessionTtlSeconds: sessionLimitsFromEnvironment(env).maxSeconds,
      issuer: stubIssuer,
      clientId,
      clientSecret: get('CLIENT_SECRET'),
      redirectUri,
      authorizationEndpoint: `${origin}${STUB_PATH}/authorize`,
      tokenEndpoint: `${origin}${STUB_PATH}/token`,
      authenticator,
      // Sessions in a local run need no stable secret; a restart signs everyone out either way.
      sessionSecret: read(env, 'PLATFORM_SESSION_SECRET') || randomBytes(32).toString('base64url'),
      fetchImpl: stub.fetch,
      allowLoopbackHttp: true,
    })
    signIn.passkeySettings = passkeySettingsFromEnvironment(env, { origin: signIn.origin })
    signIn.signOut = signOutFromEnvironment(env)
    return { mode: 'stub', bearer: null, signIn, stub }
  }

  if (providerSettings.some(Boolean) && !providerSettings.every(Boolean)) {
    throw new SignInConfigError('Sign-in is half set up: PLATFORM_OIDC_ISSUER, _AUDIENCE, _JWKS_URI and either _ROLE_MAP_FILE or _ROLE_MAP_JSON must all be given.')
  }
  const browserSettings = [...SIGN_IN_NAMES.map(get), read(env, 'PLATFORM_SESSION_SECRET')]
  if (!providerSettings.every(Boolean)) {
    if (browserSettings.some(Boolean)) throw new SignInConfigError('Browser sign-in needs the provider settings too: PLATFORM_OIDC_ISSUER, _AUDIENCE, _JWKS_URI and _ROLE_MAP_FILE.')
    return { mode: 'off', bearer: null, signIn: null, stub: null }
  }
  if (browserSettings.some(Boolean) && !browserSettings.every(Boolean)) {
    throw new SignInConfigError('Browser sign-in is half set up: PLATFORM_OIDC_CLIENT_ID, _REDIRECT_URI and PLATFORM_SESSION_SECRET must all be given.')
  }

  const [issuer, audience, jwksUri] = providerSettings
  let roleMap
  try { roleMap = JSON.parse(roleMapJson || readFile(roleMapFile)) } catch { throw new SignInConfigError('The configured OpenID Connect role map must be valid JSON; its contents are not logged.') }
  // The provider is a choice made at setup. An unknown or missing profile stops sign-in from starting; it never falls
  // back to accepting a token because it looks plausible.
  const profileId = read(env, 'PLATFORM_OIDC_PROVIDER_PROFILE')
  const profile = idpProfile(profileId)
  if (!profile) throw new SignInConfigError(`PLATFORM_OIDC_PROVIDER_PROFILE must name the college's identity provider (entra-id, adfs, okta, google-workspace, keycloak or oidc); ${profileId ? `"${profileId}" is not one` : 'it is not set'}, so sign-in is not started.`)
  if (!profile.issuerPattern.test(issuer)) throw new SignInConfigError(`PLATFORM_OIDC_ISSUER is not an issuer address for the ${profile.id} profile.`)
  const roleClaim = profile.roleClaim ? get('ROLE_CLAIM') || profile.roleClaim : undefined
  const clientId = get('CLIENT_ID')
  let bearer
  try { bearer = createOidcAuthenticator({
    issuer,
    audience: clientId ? [audience, clientId] : audience,
    jwksUri,
    roleMap,
    roleMapStyle: profile.roleMapStyle,
    ...(roleClaim ? { roleClaim } : {}),
  }) } catch (error) {
    if (roleMapJson) throw new SignInConfigError('The environment role map or provider configuration is invalid. Verify the reviewed mapping and settings; map contents are not logged.')
    throw error
  }
  if (!clientId) return { mode: 'provider', bearer, signIn: null, stub: null }

  const endpoints = await discoverEndpoints({ issuer, fetchImpl })
  const signIn = createSignIn({
    sessionTtlSeconds: sessionLimitsFromEnvironment(env).maxSeconds,
    issuer,
    clientId,
    clientSecret: get('CLIENT_SECRET'),
    redirectUri: get('REDIRECT_URI'),
    ...endpoints,
    authenticator: bearer,
    sessionSecret: read(env, 'PLATFORM_SESSION_SECRET'),
    fetchImpl,
  })
  // Passkeys are on only when PLATFORM_PASSKEY_RP_ID is set; they follow the standard login, so they need this browser sign-in.
  signIn.passkeySettings = passkeySettingsFromEnvironment(env, { origin: signIn.origin })
  signIn.signOut = signOutFromEnvironment(env)
  return { mode: 'provider', bearer, signIn, stub: null }
}
