import { createTokenAuthenticator } from './auth.js'

/**
 * Development tokens are bearer tokens for demo actors, printed once at start. They are a convenience for a developer's
 * machine and the easiest way to impersonate any user, so they are accepted only in local mode:
 *
 *   local mode   NODE_ENV is not "production" and PLATFORM_HOST is a loopback address (the default)
 *   anywhere else  they are off and cannot be switched on: PLATFORM_DEV_TOKENS=true there stops the server from starting,
 *                  and so does having no sign-in provider at all, because nobody could then sign in
 *
 * In local mode they are on when no sign-in provider is set (as before), and with a provider only if
 * PLATFORM_DEV_TOKENS=true asks for them. The stand-in provider (PLATFORM_OIDC_STUB) is already refused outside local mode.
 */
export const LOOPBACK_HOSTS = Object.freeze(['127.0.0.1', 'localhost', '::1', '[::1]'])

/** Local mode: NODE_ENV is not "production" and the host is a loopback address. The one definition the start-up checks share. */
export const isLocalMode = ({ env = {}, host = '127.0.0.1' } = {}) => env.NODE_ENV !== 'production' && LOOPBACK_HOSTS.includes(String(host).trim().toLowerCase())

/**
 * @param {{ env?: object, host?: string, bearerProviderOn?: boolean, anyProviderOn?: boolean }} options
 *   `bearerProviderOn`: a sign-in provider's bearer tokens are accepted; `anyProviderOn`: that, or browser sign-in.
 * @returns {{ local: boolean, on: boolean, problems: string[] }} `problems` are reasons the server must not start.
 */
export const devTokenPolicy = ({ env = {}, host = '127.0.0.1', bearerProviderOn = false, anyProviderOn = bearerProviderOn } = {}) => {
  const local = isLocalMode({ env, host })
  const asked = env.PLATFORM_DEV_TOKENS === 'true'
  const problems = []
  if (!local && asked) {
    problems.push('PLATFORM_DEV_TOKENS=true is only for local mode (NODE_ENV not "production" and PLATFORM_HOST a loopback address). Unset it; development tokens cannot be switched on here.')
  }
  if (!local && !anyProviderOn) {
    problems.push('This is not local mode and no sign-in provider is set, so nobody could sign in. Set the PLATFORM_OIDC settings (see setup) or run locally.')
  }
  return { local, on: local && (!bearerProviderOn || asked), problems }
}

/** The development-token authenticator: it knows the tokens only when the policy lets them in, so otherwise every token is a 401. */
export const devTokenAuthenticator = ({ policy, entries = [], now } = {}) => createTokenAuthenticator({ entries: policy?.on ? entries : [], ...(now ? { now } : {}) })
