/**
 * Keeps an eye on a store that has reported a failure. The API already pauses changes while `failed()` is set
 * (503, and health reads "degraded"); this tries `recover()` on a timer, which succeeds only when the store accepts a
 * write again, and stops the server if the store stays failed longer than `graceMs`, so whatever supervises the
 * process restarts it onto a working connection instead of leaving it paused for good.
 */
export const DEFAULT_GRACE_MS = 60_000
export const DEFAULT_INTERVAL_MS = 5_000

export const watchStorage = ({
  storage, onGiveUp, log = () => {}, graceMs = DEFAULT_GRACE_MS, intervalMs = DEFAULT_INTERVAL_MS, now = () => Date.now(),
  setTimer = setInterval, clearTimer = clearInterval,
} = {}) => {
  if (typeof storage?.failed !== 'function') throw new TypeError('watchStorage needs a store with failed().')
  let since = null
  let gaveUp = false
  const check = () => {
    if (gaveUp) return
    if (!storage.failed()) {
      if (since !== null) log('The store accepts writes again.')
      since = null
      return
    }
    if (since === null) { since = now(); log('The store reported a failure; changes are paused while it is retried.') }
    if (typeof storage.recover === 'function' && storage.recover()) { since = null; log('The store recovered.'); return }
    if (now() - since >= graceMs) {
      gaveUp = true
      log(`The store has been failing for ${Math.round((now() - since) / 1000)} seconds; stopping so it can be restarted.`)
      onGiveUp?.()
    }
  }
  const timer = setTimer(check, intervalMs)
  timer?.unref?.()
  return { check, stop: () => clearTimer(timer) }
}
