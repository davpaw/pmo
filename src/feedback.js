import { installFeedback } from '@highered/feedback/client'

/** Runtime host supplies the existing feedback configuration for this demo audience.
 * Reviewer tokens stay in memory; Jira credentials never enter the browser.
 */
export const installSurfaceFeedback = (config = globalThis.window?.HIGHERED_FEEDBACK, doc = globalThis.document) => {
  if (config?.environment !== 'demo') return null
  return installFeedback({ ...config, environment: 'demo', module: 'root-app', captureText: false }, doc)
}
