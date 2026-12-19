/**
 * Where a person lands after logging out (step 3.4.15). Three optional public settings; none is a credential. The names must
 * match packages/setup-orchestrator/src/signout-adapter.js (a test here reads that file and fails if they differ).
 * The destination comes only from the environment, never from a request, so a link cannot send people somewhere else.
 */
import { SignInConfigError } from './sign-in.js'

export const SIGNOUT_ENV = Object.freeze({ redirect: 'HIGHERED_SIGNOUT_REDIRECT_URL', mascot: 'HIGHERED_INSTITUTION_MASCOT_URL', mascotAlt: 'HIGHERED_INSTITUTION_MASCOT_ALT' })
const SCHOOL_NAME_ENV = 'HIGHERED_INSTITUTION_NAME'
export { SIGNED_OUT_PATH } from './signed-out-page.js'
import { SIGNED_OUT_PATH } from './signed-out-page.js'
const MAX_URL = 2048
const MAX_ALT = 200

const httpsAddress = (name, raw) => {
  const text = String(raw ?? '').trim()
  if (!text) return null
  if (text.length > MAX_URL) throw new SignInConfigError(`${name} is longer than ${MAX_URL} characters.`)
  let url
  try { url = new URL(text) } catch { throw new SignInConfigError(`${name} must be a full https address.`) }
  if (url.protocol !== 'https:') throw new SignInConfigError(`${name} must start with https://.`)
  if (url.username || url.password) throw new SignInConfigError(`${name} must not contain a user name or password.`)
  if (url.hash) throw new SignInConfigError(`${name} must not contain a # fragment.`)
  return url.toString()
}

/** @returns {{ schoolName: string | null, redirectUrl: string | null, mascotUrl: string | null, mascotAlt: string | null, next: string }} */
export const signOutFromEnvironment = (env = process.env) => {
  const redirectUrl = httpsAddress(SIGNOUT_ENV.redirect, env[SIGNOUT_ENV.redirect])
  const mascotUrl = httpsAddress(SIGNOUT_ENV.mascot, env[SIGNOUT_ENV.mascot])
  const alt = String(env[SIGNOUT_ENV.mascotAlt] ?? '').trim()
  if (alt.length > MAX_ALT || /[\r\n]/.test(alt)) throw new SignInConfigError(`${SIGNOUT_ENV.mascotAlt} must be one line of at most ${MAX_ALT} characters.`)
  const schoolName = String(env[SCHOOL_NAME_ENV] ?? '').trim().slice(0, 120).replace(/[\r\n]+/g, ' ')
  return { redirectUrl, mascotUrl, mascotAlt: alt || null, schoolName: schoolName || null, next: redirectUrl ?? SIGNED_OUT_PATH }
}
