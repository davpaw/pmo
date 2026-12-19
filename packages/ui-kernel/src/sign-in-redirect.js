// Sending a signed-out page straight to the college login (step 3.4.14).
//
// The page asks the platform who is signed in. A 401 on that first question means nobody is, so the person should be taken to
// the login page rather than shown a notice and a link. The risk is a loop: a browser that does not keep the sign-in cookie
// would come back signed out, be sent again, and so on. So the redirect remembers, for this tab only, when it last sent the
// person, and does not send them again within the window; the page then shows its ordinary sign-in notice.
export const SIGN_IN_REDIRECT_KEY = 'highered.signInRedirectAt'
export const SIGN_IN_REDIRECT_WINDOW_MS = 30000

/**
 * @param {{ location?: { replace: (url: string) => void }, storage?: Storage, now?: () => number, windowMs?: number }} [env]
 *   Defaults to the page's own location and tab storage; each is replaceable for a test.
 * @returns {{ navigate: (url: string) => void, recentlyRedirected: () => boolean, mark: () => void, clear: () => void }}
 */
export const browserSignInRedirect = ({
  location = globalThis.location,
  storage = (() => { try { return globalThis.sessionStorage } catch { return undefined } })(),
  now = () => Date.now(),
  windowMs = SIGN_IN_REDIRECT_WINDOW_MS,
} = {}) => {
  // Storage that cannot be read or written means the guard cannot work, so treat that as "just redirected": never redirect blind.
  const read = () => { try { return Number(storage.getItem(SIGN_IN_REDIRECT_KEY)) || 0 } catch { return Number.POSITIVE_INFINITY } }
  return Object.freeze({
    navigate: (url) => location.replace(url),
    recentlyRedirected: () => { const at = read(); return at === Number.POSITIVE_INFINITY || (at > 0 && now() - at < windowMs) },
    mark: () => { try { storage.setItem(SIGN_IN_REDIRECT_KEY, String(now())) } catch { /* the guard reads this as "just redirected" */ } },
    clear: () => { try { storage.removeItem(SIGN_IN_REDIRECT_KEY) } catch { /* nothing to clear */ } },
  })
}
