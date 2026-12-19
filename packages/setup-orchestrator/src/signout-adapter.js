/**
 * Where people land after logging out (step 3.4.15). Blank means the platform's own sign-out page, which shows the college
 * mascot when one is given. All three keys are public settings, not credentials: no rotation applies. These names must match
 * packages/platform-server/src/signout-settings.js (a test there reads this file and fails if they differ).
 */
export const SIGNOUT_ENV = Object.freeze({ redirect: 'HIGHERED_SIGNOUT_REDIRECT_URL', mascot: 'HIGHERED_INSTITUTION_MASCOT_URL', mascotAlt: 'HIGHERED_INSTITUTION_MASCOT_ALT' })
export const SIGNOUT_PROMPTS = Object.freeze({ redirect: 'signout_redirect_url', mascot: 'institution_mascot_url', mascotAlt: 'institution_mascot_alt' })
export const SIGNOUT_GUIDE = 'Optional. To send people to a college page after they log out, set HIGHERED_SIGNOUT_REDIRECT_URL to a full https address. Leave it blank to use the platform\'s own sign-out page. To show the college mascot on that page, set HIGHERED_INSTITUTION_MASCOT_URL to an https image address and HIGHERED_INSTITUTION_MASCOT_ALT to a short description of the image. Put the keys in the platform server\'s environment (.env.local) and restart it; a bad value stops the server and names the key. These are public settings, not credentials: no rotation applies. To change them, rerun this setup, update the keys and restart.'

const MAX_URL = 2048
const urlOk = (value) => {
  const text = String(value ?? '').trim()
  if (!text) return true
  if (text.length > MAX_URL) return false
  try { const u = new URL(text); return u.protocol === 'https:' && !u.username && !u.password && !u.hash } catch { return false }
}
const altOk = (value) => { const t = String(value ?? '').trim(); return t.length <= 200 && !/[\r\n]/.test(t) }

export const signOutSetupAdapter = {
  id: 'sign-out', title: 'Sign-out page and mascot',
  detect({ env = {} } = {}) {
    return { detections: { signOutRedirectPresent: Boolean(env[SIGNOUT_ENV.redirect]), institutionMascotPresent: Boolean(env[SIGNOUT_ENV.mascot]) }, suggestions: [] }
  },
  getPrompts(run) {
    const a = run.answers || {}
    return [
      ...(a[SIGNOUT_PROMPTS.redirect] === undefined ? [{ id: SIGNOUT_PROMPTS.redirect, label: 'Where should people land after they log out? (a full https address; leave blank to use the platform\'s sign-out page)', kind: 'text', required: false, placeholder: 'https://www.example.edu/' }] : []),
      ...(a[SIGNOUT_PROMPTS.mascot] === undefined ? [{ id: SIGNOUT_PROMPTS.mascot, label: 'Address of the college mascot image for the sign-out page (https; optional)', kind: 'text', required: false, placeholder: 'https://www.example.edu/mascot.png' }] : []),
      ...(String(a[SIGNOUT_PROMPTS.mascot] ?? '').trim() && a[SIGNOUT_PROMPTS.mascotAlt] === undefined ? [{ id: SIGNOUT_PROMPTS.mascotAlt, label: 'Describe the mascot image in a few words (read aloud to people who cannot see it)', kind: 'text', required: false, placeholder: 'The Panther, our mascot' }] : []),
    ]
  },
  buildConfig(run) {
    const a = run.answers || {}
    return { redirectUrl: String(a[SIGNOUT_PROMPTS.redirect] ?? '').trim(), mascotUrl: String(a[SIGNOUT_PROMPTS.mascot] ?? '').trim(), mascotAlt: String(a[SIGNOUT_PROMPTS.mascotAlt] ?? '').trim() }
  },
  validate(run) {
    const c = run.moduleConfig?.[this.id] || this.buildConfig(run)
    return [
      ...(urlOk(c.redirectUrl) ? [] : ['Sign-out: the landing address must be a full https address with no user name, password or # fragment.']),
      ...(urlOk(c.mascotUrl) ? [] : ['Sign-out: the mascot image address must be a full https address with no user name, password or # fragment.']),
      ...(altOk(c.mascotAlt) ? [] : ['Sign-out: the mascot description must be one line of at most 200 characters.']),
      ...(c.mascotUrl && !c.mascotAlt ? ['Sign-out: describe the mascot image so it can be read aloud.'] : []),
    ]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const c = run.moduleConfig?.[this.id] || this.buildConfig(run)
    const publicSettings = {
      ...(c.redirectUrl ? { [SIGNOUT_ENV.redirect]: c.redirectUrl } : {}),
      ...(c.mascotUrl ? { [SIGNOUT_ENV.mascot]: c.mascotUrl, [SIGNOUT_ENV.mascotAlt]: c.mascotAlt } : {}),
    }
    return { resources: {
      connectionState: 'configured_not_activated', publicSettings,
      envKeys: Object.values(SIGNOUT_ENV), credentialReferences: {},
      instructions: SIGNOUT_GUIDE,
      changeGuide: 'Rerun this setup with the new values, update the keys in the platform server environment and restart it.',
    } }
  },
}
