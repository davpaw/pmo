/**
 * @highered/feedback: screen feedback in, approved changes out.
 *
 * Browser side:  import '@highered/feedback/install'  (see install.js)
 * Server side:   the gateway handler files notes in Jira; the reader returns
 *                approved issues as change requests for the PMO.
 */

export { ANNOTATION_SCHEMA, CATEGORIES, ENVIRONMENTS, LIMITS, clean, normalizeAnnotation } from './annotation.js'
export { createBearerAuthorizer } from './auth.js'
export { FEEDBACK_PATH, MAX_BODY, MAX_PER_MINUTE, createFeedbackHandler } from './handler.js'
export {
  ACCEPTANCE_HEADING, ACCEPTANCE_PLACEHOLDER, HANDED_OFF_LABEL, JIRA_MESSAGES,
  approvedJql, buildFeedbackIssue, createJiraClient, describeJiraConfig, parseJiraUrl,
  readChangeRequest, readDescription, resolveJiraConfig,
} from './jira.js'

export const feedbackPackage = {
  name: '@highered/feedback',
  scope: 'shared',
  title: 'Screen feedback',
  summary: 'Reviewers circle part of a pilot, demo or production screen and comment; the note is filed in Jira, and approved changes come back to the PMO as change requests.',
  approach: {
    capture: 'rubber-band-area-with-interface-landmarks-never-field-values',
    filing: 'server-side-jira-with-credentials-held-behind-a-function',
    privacy: 'masked-before-leaving-the-server-text-capture-off-in-production',
    authority: 'approval-happens-in-jira-implementation-only-through-a-pmo-step-branch',
  },
}

export default feedbackPackage
