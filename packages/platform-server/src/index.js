export { createServiceEventDispatcher, SERVICE_EVENT_DECISIONS } from './service-events.js'
export { createOwnerDecisionStore, ownerFailure } from './owner-decision-store.js'
export { GATED_UNITS, createAcceptanceGate } from './acceptance-gate.js'
export { STORAGE_KEY_PATTERN, createFileStorage, createPlatformStorage } from './file-storage.js'
export { MIGRATIONS, createPlatformPostgresStorage, migratePostgres } from './postgres-storage.js'
export { createSyncConnection } from './sync-connection.js'
export { DATABASE_URL_ENV, StorageStartError, createPlatformStorageFromEnvironment, migratePlatformDatabase, openPlatformStorage } from './storage-select.js'
export { watchStorage } from './storage-watch.js'
export { createPlatformApi } from './api.js'
export { LOOPBACK_HOSTS, devTokenAuthenticator, devTokenPolicy, isLocalMode } from './dev-tokens.js'
export { auditKeyPolicy } from './audit-key-policy.js'
export { RECORD_KEY_ENV, RETIRED_RECORD_KEYS_ENV, RecordKeyError, applyRecordEncryption, createRecordKeyring, createSealedStorage, keyringFromEnvironment, recordKeyPolicy, resealRecords, sealingStatus } from './record-encryption.js'
export { auditCheckpointPolicy } from './audit-checkpoint-policy.js'
export { TENANCY, TENANCY_MARKER } from './tenancy.js'
export { PROXY_IDENTITY } from './proxy-identity.js'
export { EFFECT_KINDS, PROPOSAL_EFFECTS, WRITE_BACK, approvalNotice, proposalEffect } from './proposal-effects.js'
export { createPlatformServer } from './server.js'
export {
  OUTBOX_ACK_WINDOW_MS, OUTBOX_BACKOFF_MS, OUTBOX_MAX_ATTEMPTS, OUTBOX_PROPOSAL_STATUSES, OUTBOX_STATUSES, createActionOutbox, outboxPackageId, packageFields,
} from './action-outbox.js'
export { OUTBOX_ENV_KEYS, OUTBOX_SCHEMA, createOutboxDestination, isOutboxEndpoint } from './outbox-destination.js'
export {
  DEFAULT_QUIET_HOURS, NOTIFY_BACKOFF_MS, NOTIFY_CHANNELS, NOTIFY_CONSENT_SCOPES, NOTIFY_KINDS, NOTIFY_MAX_ATTEMPTS, NotificationError, OWNER_ROLE, createNotifier, quietWindow,
} from './notifications.js'
export { NOTIFY_ENV_KEYS, NOTIFY_SCHEMA, createNotificationProvider, isDestinationFor, isNotificationEndpoint } from './notification-provider.js'
export { CROSS_SUBJECT_ROLES, KNOWN_PLATFORM_ROLES, PLATFORM_ROLES, READ_ONLY_WORKSPACE_ACCESS_BY_ROLE, WORKSPACE_ACCESS_BY_ROLE, createTokenAuthenticator, hashToken, issueToken, rolesForPilotRole, scopesForRoles } from './auth.js'
export { ConsentError, createConsentStore } from './consent-store.js'
export { AuthorizationError, createAuthorizationStore } from './authorization-store.js'
export { AssignmentError, createAssignmentStore } from './assignment-store.js'
export { LTI_REGISTRATIONS_KEY, LtiRegistrationError, createLtiRegistrationStore, parseLtiRegistrationsFile } from './lti-registrations.js'
export { LTI_TOOL_KEYS_KEY, LTI_KEY_OVERLAP_SECONDS, LtiKeyError, createLtiToolKeys, ltiToolKeySettingsFromEnvironment } from './lti-keys.js'
export { CERTIFICATE_DOCUMENTS_KEY, CERTIFICATE_ISSUED_EVENT, CERTIFICATE_REVOKED_EVENT, CertificateDocumentError, createCertificateDocumentStore } from './certificate-documents.js'
export { DEFAULT_SCHEDULER_INTERVAL_MS, REPORT_ACTION_WORK_UNITS, REPORTS_STATE_KEY, ReportHostError, createReportActionHandlers, createReportHost } from './report-host.js'
export { ASSIGNED_ROLES, PROTECTED_WORKSPACES, crossSubjectAccess, viewersOf } from './access-scope.js'
export { SUBJECT_REF_TYPES, createEventReadAccess, isUndeclared, subjectsOf } from './event-read-access.js'
export { KNOWN_WORKSPACE_IDS, PRIVATE_WORKSPACE_ADDED, WORKSPACE_DECLARATION_SET, WorkspaceError, createWorkspaceRegistry } from './workspace-registry.js'
export { MAX_STATE_VALUE_BYTES, STATE_KEY, StateError, createStateStore } from './state-store.js'
export { ImportError, MAX_ROWS_PER_BATCH, createImportStore } from './data-import.js'
export { IDP_PROFILES, ROLE_MAP_STYLES, idpProfile } from './idp-profiles.js'
export { OidcConfigError, combineAuthenticators, createOidcAuthenticator } from './oidc.js'
export { checkOidc } from './oidc-check.js'
export { LOGIN_COOKIE, SESSION_COOKIE, SignInConfigError, createSignIn, discoverEndpoints, safeReturnTo } from './sign-in.js'
export { STUB_CLIENT_ID, STUB_ISSUER, STUB_PATH, STUB_ROLE_MAP, STUB_USERS, signInFromEnvironment } from './sign-in-setup.js'
export { DEFAULT_AIROUTER_PATH, NOTICES as STEP_UP_NOTICES, StepUpConfigError, stepUpProviderFromEnvironment } from './step-up-provider.js'
export { createStubIdentityProvider } from './stub-idp.js'
export { liveReadHandlers } from './live-handlers.js'
export { demonstrationMode, notLoadedHandlers } from './demonstration-mode.js'
export { unitServedStatus, workUnitCoverage } from './coverage.js'
export { MIN_AUDIT_KEY_LENGTH, createAuditSigner } from './audit-signer.js'
export {
  CHECKPOINT_RECOVERY, LedgerCheckpointError, createAuditCheckpoint, createFileCheckpointSink, createMemoryCheckpointSink,
} from './audit-checkpoint.js'
export { MIN_DOCUMENT_KEY_LENGTH, createDocumentSigner } from './document-signer.js'
export { DEFAULT_FACT_SOURCES, createServerFactsProvider } from './server-facts.js'
export {
  POLICY_AUTHOR_ROLE, POLICY_REVIEWER_ROLE, PolicyWorkflowError, createPolicyRegistry, requiredReviewsFor,
} from './policy-lifecycle.js'
export { replayPolicyChange } from './policy-replay.js'
export { INVARIANTS, checkInvariants, policyNodes, requalificationReport } from './policy-assurance.js'
export { RETENTION_SCHEDULE, RetentionError, retentionReport, validateRetentionSchedule } from './retention.js'

export const platformServerPackage = {
  name: '@highered/platform-server',
  scope: 'shared',
  title: 'Platform server',
  summary: 'File-backed platform API holding the ledger, consent, policy changes and cross-surface state behind bearer-token identity.',
  approach: {
    storage: 'file-backed-behind-localstorage-compatible-interface-segregated-ledger-records-policy',
    durableStorage: 'postgres-behind-the-same-interface-via-sync-worker-connection-advisory-lock-per-key-file-store-stays-selectable',
    identity: 'bearer-token-hash-actor-from-token',
    consent: 'server-held-self-service-never-from-request',
    proxyAccess: 'student-signed-authorization-read-only-checked-every-request-audited-in-student-access-log',
    staffAccess: 'protected-workspaces-name-roles-caseload-roles-need-assignment-refusals-audited',
    policyChanges: 'draft-simulate-review-by-others-publish-no-backdating',
  },
}

export default platformServerPackage
export { GOOGLE_SEED_RECORDS } from './simulated-google.js'
export { comparableEmail, createPersonMatcher } from './person-match.js'
export { LTI_BINDING_COOKIE, createLtiLaunch, toolTarget } from './lti-launch.js'
export { LTI_SERVICE_ADDRESSES_KEY, LtiServiceAddressError, acceptableAddress, createLtiServiceAddressStore, serviceEndpointsFromClaims } from './lti-service-addresses.js'
export { ASSERTION_TYPE, createLtiServiceClient } from './lti-service-client.js'

export { loadInstitutionPolicyData } from './institution-policy-data.js'

export { createThresholdFactsProvider, readThresholdContexts } from './threshold-facts.js'
export { ACCESS_SESSIONS_KEY, SESSION_DEFAULTS, REVOCATION_REASONS, createAccessSessions, sessionLimitsFromEnvironment } from './access-sessions.js'
export { credentialHash, withAuthContext } from './auth-context.js'
export { FileStoreMigrationError, migratePilotFileStores } from './file-store-migration.js'
export { createCampusConnections } from './campus-connections.js'

export { retentionScheduleFromEnvironment } from './retention-storage.js'
export { createRetentionDisposal } from './retention-disposal.js'
export { createDictionaryStore, DictionaryStoreError, loadDictionaryLayer, resolveDictionaryEntity, queryDictionaryEntity } from './dictionary-store.js'
export {
  INSTITUTION_SHARED_ENTITIES,
  REPOSITORY_SERVICE_TABLES,
  coverageForServiceTable,
  coverageForWorkUnit,
  institutionCoverageReport,
} from './dictionary-coverage.js'

export { INSTITUTION_BINDING_RECORD, InstitutionBindingError, institutionFromEnvironment, bindInstitutionStore } from './institution-binding.js'
