import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export * from './setup-run.js'
export * from './catalog-adapter.js'
export * from './scheduler-adapter.js'
export * from './credential-references.js'
export * from './feedback-adapter.js'
export * from './feedback-workflow.js'
export * from './pmo-agent-adapter.js'
export * from './sign-in-adapter.js'
export * from './passkey-adapter.js'
export * from './lti-adapter.js'
export * from './idp-profiles.js'
export * from './step-up-adapter.js'
export * from './ai-router-adapter.js'
export * from './model-agreements-adapter.js'
export * from './query-retrieval-adapter.js'
export * from './database-adapter.js'
export * from './certificate-adapter.js'
export * from './reports-adapter.js'
export * from './audit-adapter.js'
export * from './record-encryption-adapter.js'
export * from './column-protection-adapter.js'
export * from './audit-checkpoint-adapter.js'
export * from './catalog-import.js'
export * from './catalog-browse-readiness.js'
export * from './catalog-source-setup.js'
export * from './atlas-setup.js'
export * from './installation-registry.js'
export * from './entity-metadata.js'

export const setupOrchestratorModule = {
  name: '@highered/setup-orchestrator',
  scope: 'institution',
  title: 'Setup orchestrator',
  summary: 'Resumable institution setup runs that install and configure selected HigherEd modules through minimal, approval-aware prompts.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  focusAreas: ['platform_bootstrap', 'institution_configuration', 'module_readiness', 'activation_governance'],
  policies: [
    'Setup asks only for decisions that are missing or materially affect configuration; safe defaults and detected values remain visible for review.',
    'Inferred configuration is always labeled and must be approved before module activation.',
    'Setup records secret references, never secret values, in its durable run state.',
    'A module can be installed and configured independently; an optional external integration must not block unrelated module readiness.',
    'Activation is explicit, validation-gated, and audit recorded. A setup run never activates modules silently.'
  ],
}

export default setupOrchestratorModule

export * from './policy-data-adapter.js'

export * from './edfi-adapter.js'
export * from './solver-adapter.js'

export * from './pmo-upstream-adapter.js'
export { campusConnectionsSetupAdapter, CAMPUS_CONNECTION_ROTATION } from './campus-connections-adapter.js'
export { lmsGradesSetupAdapter, LMS_GRADES_ENV, LMS_GRADES_ROTATION } from './lms-grades-adapter.js'
export { NOTIFY_CONSENT_SCOPES, NOTIFY_ENV, NOTIFY_MESSAGE_SCHEMA, NOTIFY_PROMPTS, NOTIFY_ROTATION, notificationsSetupAdapter } from './notifications-adapter.js'
export { REMINDER_ENV, REMINDER_PROMPTS, REMINDER_ROTATION, remindersSetupAdapter } from './reminders-adapter.js'
export { OUTBOX_ENV, OUTBOX_PACKAGE_SCHEMA, OUTBOX_PROMPTS, OUTBOX_ROTATION, outboxSetupAdapter } from './outbox-adapter.js'

export * from './retention-adapter.js'
export { workflowSetupAdapter, WORKFLOW_SETUP_GUIDE } from './workflow-adapter.js'
export * from './policy-catalog-adapter.js'

export { institutionSetupAdapter, INSTITUTION_SETUP_ENV, INSTITUTION_SETUP_GUIDE } from './institution-adapter.js'

export { REGISTRATION_CALENDAR_CHANGE, REGISTRATION_CALENDAR_ENV, REGISTRATION_CALENDAR_PROMPTS, REGISTRATION_CALENDAR_RULE_KINDS, REGISTRATION_CALENDAR_SHAPE, registrationCalendarSetupAdapter } from './registration-calendar-adapter.js'

export * from './access-policy-adapter.js'
export { CCAC_CATALOG_SOURCE, createCatalogExtractionProfile } from './catalog-extraction-setup.js'
export { SIGNOUT_ENV, SIGNOUT_GUIDE, SIGNOUT_PROMPTS, signOutSetupAdapter } from './signout-adapter.js'
export { CAMPUS_TIME_ZONE_ENV, CAMPUS_TIME_ZONE_GUIDE, CAMPUS_TIME_ZONE_PROMPTS, campusTimeZoneSetupAdapter } from './campus-time-zone-adapter.js'

export { REQUEST_FEED_ROTATION, REQUEST_TYPES_CHANGE, REQUEST_TYPES_PROMPTS, REQUEST_TYPES_SHAPE, requestTypesSetupAdapter } from './request-types-adapter.js'
