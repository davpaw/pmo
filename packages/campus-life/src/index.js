import { DEFAULT_CONDUCT_STANDARD, resolveConductStandard } from '../../../src/contracts/campus-policies.js'
import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

/**
 * Message screening thresholds.
 *
 * The AI pre-screen decides whether a message publishes immediately or waits
 * for Portal Admin review. These were inline literals in main.js, which made
 * the review bar invisible to anyone reading the package and impossible to tune
 * per institution.
 */
export const DEFAULT_SCREENING_CONFIG = {
  /**
   * Terms that make a message suspect. Any hit routes it to Portal Admin
   * review instead of publishing. This was an inline array in main.js, so the
   * review bar was invisible to anyone reading the package and could not be
   * tuned per institution.
   */
  ...DEFAULT_CONDUCT_STANDARD,
  /** These source/type pairs always need review, whatever the text says. */
  alwaysReview: [{ source: 'external', type: 'safety' }],
  /** Days a published message stays visible when the author sets no end date. */
  defaultVisibilityDays: 14,
  /** Composer input caps. Bounds what is stored and later rendered. */
  maxTitleLength: 140,
  maxBodyLength: 2000,
}

/**
 * @param {Partial<typeof DEFAULT_SCREENING_CONFIG>} [overrides]
 * @returns {typeof DEFAULT_SCREENING_CONFIG}
 */
export const resolveScreeningConfig = (overrides = {}) => {
  const resolved = { ...DEFAULT_SCREENING_CONFIG }
  for (const [key, value] of Object.entries(overrides || {})) {
    if (!(key in resolved)) continue
    if (['riskTerms', 'highRiskTermCount'].includes(key)) { resolved[key] = value; continue }
    if (Array.isArray(resolved[key])) {
      if (Array.isArray(value)) resolved[key] = value
    } else if (Number.isFinite(value) && value > 0) {
      resolved[key] = value
    }
  }
  return { ...resolved, ...resolveConductStandard({ riskTerms: resolved.riskTerms, highRiskTermCount: resolved.highRiskTermCount }) }
}

export const campusLifeModule = {
  name: '@highered/campus-life',
  scope: 'institution',
  title: 'Campus life',
  summary: 'Authoring, AI pre-screening, and Portal Admin approval for student-facing campus messages surfaced in the student portal message widget.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  activeWhen: ['admitted', 'enrolled', 'registered', 'active_student'],
  focusAreas: ['message_authoring', 'ai_pre_screen', 'admin_approval', 'expiry_cleanup'],
  workflow: {
    label: 'Campus message workflow',
    stages: ['compose', 'ai_pre_screen', 'admin_review', 'publish', 'expire'],
    readinessRequirements: [
      'A message declares its type, source, audience, and visibility window before it can publish.',
      'Anything the pre-screen flags as suspect waits for an explicit Portal Admin decision.',
      'Published messages carry an end date so the feed cleans itself up rather than accruing stale posts.',
    ],
    exceptionPaths: [
      'Portal Admin review when the AI pre-screen scores a message below the auto-approve threshold or matches a review trigger term.',
      'Rejection returns the message to the author with the scan summary attached.',
    ],
    owner: 'Campus experience',
    handoffFrom: 'Campus office or student org',
    handoffTo: 'Student portal message widget',
  },
  screening: DEFAULT_SCREENING_CONFIG,
  policies: [
    'Message content is author-supplied and must be escaped wherever it renders; the widget feed is a student-facing surface.',
    'The AI pre-screen advises, it does not authorise — a suspect message always needs a human decision before students see it.',
    'Screening thresholds and trigger terms are configuration, so an institution can tune the review bar without editing render code.',
    'Expiry is automatic: a message past its end date leaves the feed without anyone filing a removal request.',
  ],
}

export default campusLifeModule
export * from './service.js'

export { createCampusDirectoryFeeds } from './feeds.js'
export { createCampusMessageDelivery } from './delivery.js'
export * from './actions.js'
export * from './events.js'
export * from './decisions.js'
