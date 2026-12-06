export {
  STORE_KEY, STORE_VERSION, emptyState, normalizeState,
  readState, writeState, update, subscribe, clearState,
} from './store.js'

export {
  getStudentOverride, applyStudentOverride,
  acceptOfferAndMatriculate, confirmAid, placeAidHold, selectRegistrationPlan, respondToWaitlistOffer,
  submitRegistration, startTerm,
  getRoster, getRosters,
  publishCampusMessages, getCampusMessages,
  getEvents,
} from './actions.js'

export { SCENARIOS, getScenario, loadScenario, resetScenario } from './scenarios.js'

export {
  PERSONAS, definePersona, getPersona, personaShort, SHOWCASE_APPLICATION_SEED, getShowcaseSeed,
} from './personas.js'

export {
  EVENT_LOG_KEY, matchesEventType, createEventLog, createEventBus, createEventBackbone,
  getEventBackbone, subscribeToEvents, getEventLog,
} from './event-backbone.js'

export { MODULE_WORKSPACE_OPENED, EXPERIENCE_EVENT_TYPES, recordModuleWorkspaceOpened } from './experience-events.js'

export {
  AUDIT_LOG_KEY, AUDIT_GENESIS_HASH, createAuditLog, createMemoryStorage, getAuditLog,
  verifyAuditChain, sha256Hex, canonicalJson,
} from './audit-log.js'

export {
  STORAGE_CLASSES, STORAGE_REGISTRY, getStorageEntry, isRegisteredKey, keysByClass,
  resetPreferences, resetDemo, isSyncableEntry, syncableEntries, defaultStorageBackends,
} from './storage-registry.js'

export {
  SYNC_META_KEY, StateSyncError, createStateSync, getActiveStateSync, startStateSyncIfConfigured,
} from './state-sync.js'

export const demoStatePackage = {
  name: '@highered/demo-state',
  scope: 'shared',
  title: 'Demo state',
  summary: 'Shared, seeded, resettable state so an action on one surface is visible on the others, standing in for a backend the repo does not have.',
  policies: [
    'The lifecycle stage is derived from status flags by the lifecycle contract, never stored here; actions set the flags the contract already reads.',
    'Every surface merges overrides over its sample data through applyStudentOverride, so no surface keeps its own copy of student state.',
    'A scenario is a complete starting state, not a diff, so loading one twice gives the same result.',
    'Reads go through selectors and writes through named actions, so this can be swapped for HTTP without touching a caller.',
    'Only messages that cleared campus-life review are published; a student surface can never read an unapproved one.',
    'The audit log is append-only and hash-chained, kept apart from the capped UI trace, and scenario resets never touch it.',
    'Every browser-storage key is registered as a preference, a hand-off or a system key; resetDemo clears hand-offs, resetPreferences clears preferences, and neither touches the other or the audit and event logs.',
    'Preferences and hand-offs sync to the platform server when it is configured: preferences keep the newest write, hand-offs keep the server record in a conflict and are audited by digest, and nothing syncs by default.',
    'Every named action also emits an event envelope to an uncapped event log; a scenario load or reset is recorded as an event rather than deleting history.',
    'Opening a module workspace to do a task is recorded as an experience event, so the screens-avoided metric reads what happened instead of assuming it.',
  ],
}

export default demoStatePackage
