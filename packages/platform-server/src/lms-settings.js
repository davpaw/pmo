/**
 * The learning management system settings the platform launcher reads at start (step 8.81.12).
 *
 * Setup (setup-orchestrator, lms-grades) records only vault REFERENCES; the platform process receives the values under these
 * three names from its secret store. This reads the names, never prints or returns a value, and says plainly which are
 * missing. The address is not a secret (setup requires it to carry no credentials), but it is still shown only as a host.
 */
export const LMS_ENV = Object.freeze({ url: 'HIGHERED_LMS_URL', appKey: 'HIGHERED_LMS_APP_KEY', appSecret: 'HIGHERED_LMS_APP_SECRET' })
export const LMS_SYSTEM = 'Blackboard'

/** An HTTPS address with no credentials, query or fragment: a host and nothing that could be a secret. */
const hostOf = (value) => {
  try {
    const url = new URL(String(value))
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.hostname.includes('.') ? url.hostname : null
  } catch { return null }
}

/**
 * Returns { lmsGrades, state } where lmsGrades is what createPlatformApi takes (empty when not connected) and state holds only
 * names and a host: { connected, host, missing: [setting names], invalid: [setting names] }.
 */
export const lmsSettingsFromEnvironment = (env = process.env) => {
  const value = (name) => (typeof env[name] === 'string' ? env[name].trim() : '')
  const names = Object.values(LMS_ENV)
  const present = names.filter((name) => value(name) !== '')
  if (present.length === 0) return { lmsGrades: {}, state: { connected: false, host: null, missing: [], invalid: [], configured: false } }
  const missing = names.filter((name) => value(name) === '')
  const host = value(LMS_ENV.url) ? hostOf(value(LMS_ENV.url)) : null
  const invalid = value(LMS_ENV.url) && !host ? [LMS_ENV.url] : []
  if (missing.length || invalid.length) return { lmsGrades: {}, state: { connected: false, host: null, missing, invalid, configured: true } }
  return {
    lmsGrades: { api: { url: value(LMS_ENV.url), appKey: value(LMS_ENV.appKey), appSecret: value(LMS_ENV.appSecret) } },
    state: { connected: true, host, missing: [], invalid: [], configured: true },
  }
}

/** One plain line for the launcher log: names and a host, never a value. */
export const describeLmsSettings = (state) => {
  if (state.connected) return `Learning management system: ${LMS_SYSTEM} import connected at ${state.host} (application key and secret read; values not shown)`
  if (!state.configured) return `Learning management system: not connected (${Object.values(LMS_ENV).join(', ')} not set); instructors can still enter grades by hand`
  const why = [...(state.missing.length ? [`not set: ${state.missing.join(', ')}`] : []), ...(state.invalid.length ? [`${state.invalid.join(', ')} is not an HTTPS address without credentials`] : [])]
  return `Learning management system: not connected (${why.join('; ')})`
}
