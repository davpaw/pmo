import { installFeedback } from '@highered/feedback/client'

/** Runtime host supplies the existing feedback configuration for this pilot audience.
 * Reviewer tokens stay in memory; Jira credentials never enter the browser.
 */
export const installSurfaceFeedback = (config = globalThis.window?.HIGHERED_FEEDBACK, doc = globalThis.document) => {
  if (config?.environment !== 'pilot') return null
  return installFeedback({ ...config, environment: 'pilot', module: 'ui-prototype', captureText: false }, doc)
}
