/** Automatic entry for hosts that opt in with window.HIGHERED_FEEDBACK. */
import { installFeedback } from './client.js'
export { installFeedback, createSender } from './client.js'

if (typeof window !== 'undefined' && window.HIGHERED_FEEDBACK) {
  const start = () => installFeedback(window.HIGHERED_FEEDBACK, document)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true })
  else start()
}
