import { projectServiceResult, SERVICE_RESULT_ENTITIES } from '../../../src/contracts/data-dictionary.js'
import { scenarioGateRead, scenarioReview, SCHEDULE_APPROVAL } from './schedule-review.js'
import { SIGNED_OUT_PATH, signedOutHeaders, signedOutPage } from './signed-out-page.js'
import { LOGIN_PAGE_PATH, loginPage, loginPageHeaders, newNonce, pickLanguage } from './login-page.js'
import { createAtlasKeys } from './atlas-keys.js'
import { ATLAS_SESSION_PATH, ATLAS_ADMIN_ROLE, atlasKeyHeader } from '../../../src/contracts/atlas-access.js'
import {createInstitutionAccess} from './institution-access.js'
import {ACCESS_CONTROL_RESOURCES} from '../../../src/contracts/access-policy.js'
import {createPolicyAssurance} from './policy-assurance-monitor.js'
import { WorkflowError, createWorkflowRegistry } from './workflow-registry.js'
import { WORKFLOW_CONTROL_POLICY } from '../../../src/contracts/workflow.js'
import { LIFECYCLE_DECISION_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
import { createDictionaryApi, DictionaryApiError } from './dictionary-api.js'
import { createPersonProfileStore, ProfileError } from './person-profile-store.js'
import { AUTH_CONTEXT, withAuthContext, hasRecentStepUp } from './auth-context.js'
import { HEALTH_READ_CONSENT } from '../../../src/contracts/services-policies.js'
import { createAccessSessions, sessionLimitsFromEnvironment, REVOCATION_REASONS } from './access-sessions.js'
import { createPasskeys } from './passkeys.js'
import { createApprovedDelivery } from './approved-delivery.js'
import { createServiceEventDispatcher } from './service-events.js'
import { createActionOutbox, OUTBOX_PROPOSAL_STATUSES } from './action-outbox.js'
import { createOutboxDestination } from './outbox-destination.js'
import { NOTIFY_CHANNELS, NOTIFY_CONSENT_SCOPES, NotificationError, createNotifier } from './notifications.js'
import { createNotificationProvider } from './notification-provider.js'
import { createAuditLog, createEventLog, verifyAuditChain } from '@highered/demo-state'
import { createLtiRegistrationStore } from './lti-registrations.js'
import { createLtiToolKeys } from './lti-keys.js'
import { createLtiServiceAddressStore } from './lti-service-addresses.js'
import { createLtiLaunch, rolesFor as ltiLaunchRoles } from './lti-launch.js'
import { createLtiAccess, ltiSessionScope } from './lti-access.js'
import { createLtiLinks, LtiLinkError } from './lti-links.js'
import { CONFIRM_PATH, LINK_PATH, confirmHtml, noticeHtml, offerHtml } from './lti-link-pages.js'
import { LedgerCheckpointError, createLedgerVerifier } from './audit-checkpoint.js'
import { evaluateThresholdRead } from './threshold-facts.js'
import { evaluatePolicies } from '@highered/policy-engine'
import { ProposalError, REDACTION_REASONS, adjustSteps, createFreeTextStore, createProposalService } from '@highered/proposals'
import { asProposer, createBrowseAssist, createModelGateway, redactText, resolveModelConfig } from '@highered/model-gateway'
import { CATALOG_SEARCH_CONSENT, createCatalogRetrieval, minimizeCatalogSearch } from './catalog-retrieval.js'
import { LOCATION_CONSENT, createCampusMapService, parseNear } from './campus-map.js'
import { INTERFACE_CHANNELS, authorizeGatewayMcpRequest } from '../../../src/contracts/gw-mcp.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { getAgentForWorkUnit } from '../../../src/contracts/agent.js'
import { minimizeAIRouterRequest } from '../../../src/contracts/ai-context.js'
import { createMaskingRulesProvider } from './masking-rules.js'
import { EXPLAIN_FACTS, factsFrom } from './explain-facts.js'
import { createEvent, validateEvent } from '../../../src/contracts/event.js'
import { createIntent } from '../../../src/contracts/intent.js'
import { CROSS_SUBJECT_ROLES, PLATFORM_ROLES, hasRole, KNOWN_PLATFORM_ROLES, READ_ONLY_ROLES, NON_PROXY_WORKSPACES } from './auth.js'
import { createEventReadAccess, isUndeclared, subjectsOf } from './event-read-access.js'
import { ASSIGNED_ROLES, crossSubjectAccess } from './access-scope.js'
import { WorkspaceError, createWorkspaceRegistry } from './workspace-registry.js'
import { AssignmentError, createAssignmentStore } from './assignment-store.js'
import { AuthorizationError, createAuthorizationStore } from './authorization-store.js'
import { ConsentError, createConsentStore } from './consent-store.js'
import { IdPhotoError, createIdPhotoStore } from './id-photo-store.js'
import { RequestTypesError, createRequestTypesStore } from './request-types-store.js'
import { createAskAnswers } from './ask-answers.js'
import { ServiceTicketError, createServiceTicketStore } from './service-tickets-store.js'
import { ACCOUNT_PREFERENCES_SCOPE, AccountPreferencesError, channelChoicesFor, createAccountPreferencesStore } from './account-preferences-store.js'
import { AccessReportError, DECIDING_ROLES as ACCESS_REPORT_DECIDERS, createAccessReportReadHandlers, createAccessReportStore } from './access-reports.js'
import { ALL_DECIDING_ROLES as SUPPORT_DECIDERS, SupportAppointmentError, createSupportAppointmentStore } from './support-appointments.js'
import { BOOKING_UNIT, CANCEL_UNIT, RESCHEDULE_UNIT, SLOTS_UNIT, createSupportActionHandlers, createSupportPayloadGuards, createSupportReadHandlers } from './support-units.js'
import { unitServedStatus } from './coverage.js'
import { PolicyWorkflowError, createPolicyRegistry } from './policy-lifecycle.js'
import { createPolicyFindings } from './policy-findings.js'
import { createPolicyAssistant } from './policy-assistant.js'
import { createPolicyHistory } from './policy-history.js'
import { createPolicyCatalog } from './policy-catalog.js'
import { RetentionError } from './retention.js'
import { retentionDigest, retentionScheduleFromEnvironment } from './retention-storage.js'
import { createRetentionDisposal } from './retention-disposal.js'
import { checkEventPayload, cleanEntityRefs } from './event-payload.js'
import { countHidden, mayView, projectAuditEntry, projectFeedEvent, protectedWorkspacesOfEvent } from './ledger-feed.js'
import { ImportError, createImportStore } from './data-import.js'
import { BindingError, CATALOG_BINDING_ROLES, createCatalogReleaseBindings } from './catalog-release-bindings.js'
import { CATALOG_BROWSE_CONTRACT_ID, BROWSE_ASSIST_PATH, browseRefusal } from '../../../src/contracts/catalog-browse.js'
import { createCatalogBrowseAssist } from './catalog-browse-assist.js'
import { createIntegrationFailureRecorder } from './integration-events.js'
import { ATTENTION_FAMILIES, attentionOf } from './registrar-attention.js'
import { REGISTRATION_EVENT_TYPES } from './registration-events.js'
import { StateError, createStateStore } from './state-store.js'
import { proposalEffect } from './proposal-effects.js'
import { classById, isInstructorOf } from './educator-classes.js'
import { LmsImportError, createLmsGradeImport } from './lms-grade-import.js'
import { FINALIZE_UNIT, GradeError, UNLOCK_UNIT, createEducatorGradeReadHandlers, createGradeStore, gradeLockOf } from './educator-grades.js'
import { createPersonMatcher } from './person-match.js'
import { policyChangePayload, policyImpact, validatePolicyChange } from './policy-impact.js'
import { courseCapacity } from './registrar-capacity.js'
import { CONTEXTUAL_READ_VERSION, readParametersFor, scheduleReadProjection, validateReadQuery } from '../../../src/contracts/contextual-read.js'

/**
 * The platform API as a pure function of a request: no sockets, so it is tested
 * directly and the HTTP binding (server.js) stays thin.
 *
 * Order of every request: route match, rate limit, authenticate, fail closed if
 * the durable store is unhealthy, authorize (role, workspace scope, and whose
 * record), then handle. The caller's identity and consent always come from the
 * token and the consent store, never from the request body.
 */
const PROPOSALS_KEY = 'proposals-v1'
const FREE_TEXT_KEY = 'free-text-v1'
const AUDIT_KEY = 'audit-v1'
const EVENTS_KEY = 'events-v1'
const MAX_PAGE = 500
const RESERVED_EVENT_PREFIXES = ['profile.', 'proposal.', 'policy.', 'consent.', 'access.', 'platform.', 'import.', 'state.', 'workflow.configuration_']
/** Workspaces whose proposals only the person, the named staff (see access-scope.js), and the approvers on the task may see;
 *  admin and auditor roles do not bypass this: they see counts. */
const MAX_TRACKED_KEYS = 10_000
const ACCESS_REASON_MIN = 10

const JSON_HEADERS = Object.freeze({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })

const respond = (status, body, headers = {}) => ({ status, headers: { ...JSON_HEADERS, ...headers }, body })
const errorBody = (code, message, details) => ({ error: { code, message, ...(details ? { details } : {}) } })
const failure = (status, code, message, details, headers) => respond(status, errorBody(code, message, details), headers)

const AGENT_REQUEST_MAX = 1000
const isPlain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value, max = 500) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const intParam = (value, fallback, max) => {
  const parsed = Number.parseInt(value, 10)
  return Number.isInteger(parsed) && parsed >= 0 ? Math.min(parsed, max) : fallback
}

const PROPOSAL_STATUS = {
  PROPOSAL_NOT_FOUND: 404,
  HUMAN_REQUIRED: 403,
  APPROVER_ROLE_MISMATCH: 403,
  SEPARATION_OF_DUTIES: 403,
  APPROVAL_LIMIT_EXCEEDED: 403,
  INTENT_INVALID: 400,
  PROPOSAL_INVALID: 400,
  RATIONALE_REQUIRED: 400,
  NO_CHANGES: 400,
  AUTHORIZATION_DENIED: 403,
  STEP_UP_REQUIRED: 403,
}
const POLICY_STATUS = {
  POLICY_SCOPE_REQUIRED: 403,
  POLICY_CATALOG_CORRUPT: 503,
  ASSURANCE_STALE: 409,
  REVISION_CONFLICT: 409,
  ROLE_REQUIRED: 403,
  ASSISTANT_REFUSED: 422,
  POLICY_NOT_FOUND: 404,
  SEPARATION_OF_DUTIES: 403,
  AUTHOR_ONLY: 403,
  HUMAN_REQUIRED: 403,
  DRAFT_NOT_FOUND: 404,
  POLICY_INVALID: 400,
  OBJECTIVE_REQUIRED: 400,
  AUTHORITY_TOO_WEAK: 400,
  CHANGE_NOTE_REQUIRED: 400,
  RATIONALE_REQUIRED: 400,
  DECISION_INVALID: 400,
  IN_REVIEW: 409,
  DRAFT_EXISTS: 409,
}

const IMPORT_STATUS = {
  IMPORT_NOT_FOUND: 404,
  ENTITY_UNKNOWN: 400,
  IMPORT_INVALID: 400,
  RATIONALE_REQUIRED: 400,
  SEPARATION_OF_DUTIES: 403,
  IMPORT_STOPPED: 422,
}

const compile = (path) => new RegExp(`^${path.replace(/:([a-z]+)/g, '(?<$1>[A-Za-z0-9_.-]{1,120})')}$`)

/** Build the one executor passed through the proposal gate; each step stays with its owning domain handler. */
export const createProposalExecutor = (actionHandlers = {}, { onExecuted = () => {} } = {}) => async ({ proposal, grant, actor }) => {
  const results = []
  for (const [stepIndex, step] of proposal.steps.entries()) {
    const handler = actionHandlers[step.workUnitId]
    if (typeof handler !== 'function') throw Object.assign(new Error(`No owning service handles ${step.workUnitId}.`), { code: 'ACTION_HANDLER_MISSING' })
    if (!grant.workUnitIds.includes(step.workUnitId)) throw Object.assign(new Error('The execution grant does not cover this step.'), { code: 'GRANT_SCOPE_MISMATCH' })
    const result = await handler({ proposal, step, actor, grant })
    results.push(result)
    onExecuted({ proposal, step, stepIndex, grant, actor, result })
  }
  return { results }
}

export const createPlatformApi = ({
  storage,
  /** Built-in authenticators attach credential metadata; custom adapters must use withAuthContext. */
  authenticator,
  seedPolicies = [],
  /** Trusted startup migration for newly introduced institution policies. Never replaces an existing id. */
  additionalSeedPolicies = [],
  workUnits = GW_MCP_WORK_UNIT_REGISTRY,
  /** Whether a person may delete their own hand-off records (a demo reset does; production leaves this off). */
  allowHandoffDelete = false,
  retentionSchedule = retentionScheduleFromEnvironment,
  /** Domain read handlers keyed by work-unit id: ({ actor, subject, query, unit }) => data.
   *  A handler may instead be `{ roles, run }`: only those roles may call it, for reads that are not about the caller. */
  readHandlers = {},
  /** The catalog owner's recorded release decisions (approved `release-publication` executions), read by the browse binding (8.83.2). Never values from a request. */
  catalogReleaseDecisions = () => [],
  /** The recorded campus time zone, { zone, source } or null, copied into a catalog release binding when it is made. */
  campusTimeZone = () => null,
  /** Setup reference names of the ask feeds the launcher found connected (8.10.18); a feed whose named environment variable is set also counts. Never values. */
  connectedFeeds = [],
  // Grades from a learning management system (8.81.10). Absent means neither path is configured and nothing is read.
  lmsGrades = {},
  lmsReadApi = undefined,
  /** Names of LMS settings that are absent or unusable, supplied by the launcher so the Educator is told plainly (8.81.12). Never values. */
  lmsNotConnected = {},
  /** Trusted domain adapters for approved outbound actions; never supplied by a request. */
  deliveryHandlers = {},
  /** Where approved action packages go (outbox-destination.js). Without one set up they are created and wait, with an alert. */
  outboxDestination = createOutboxDestination(),
  /** Where approval requests and outcomes are sent as email and SMS (notification-provider.js). Without one set up they are
   *  created and wait; nobody is contacted. */
  notificationProvider = createNotificationProvider(),
  /** Domain write handlers keyed by work-unit id. They are called only from proposals.execute after approval and authorization. */
  actionHandlers = {},
  /** Checks a step's payload before it is drafted, keyed by work-unit id: ({ subject, payload, actor }) => payload, or throws an error with a code (acceptance-gate.js). */
  payloadGuards = {},
  /** Public domain helpers and trusted owning-store read-back callbacks, injected by the launcher; never request data. */
  serviceEventHelpers = {},
  ownerDecisionReaders = {},
  /** Trusted People read-back, refreshed on every request. It never accepts role changes from request data. */
  personRoles = (actor) => actor.roles,
  /** Tracked legacy dictionary drift, each item requiring an owner and due date. */
  dictionaryLegacyGaps = [],
  /** Public, document-only transcript verification. It must return no academic record content. */
  transcriptVerificationHandler = null,
  /** Reaches the configured AI models for speech and text. Without one, requests are read by the built-in rules. */
  modelGateway = createModelGateway({ config: resolveModelConfig({}) }),
  /** Model-driven agents the launcher injects, keyed by name (see agent-ask.js). The server never imports an agent package. */
  agentRunners = {},
  /** Inputs for the registrar's course-capacity read (8.23.19): () => { forecast?, needs? }. A host supplies an approved demand forecast and the graduating students' remaining required courses; without them the read says they were not available. */
  capacityInputs = () => ({}),
  /** Reaches Query for cited catalog passages (catalog-retrieval.js). It holds the Query token; without one the routes answer 501. */
  catalogRetrieval = createCatalogRetrieval(),
  campusMaps = createCampusMapService(),
  /** Keeps saved reports across restarts and wakes the report runner (report-host.js). Without one there are no report routes. */
  reportHost = null,
  /** Browser sign-in with the college's provider (sign-in.js). Without one there are no sign-in routes. */
  signIn = null,
  /** Passkey settings (see passkeys.js). Defaults to what the sign-in setup read from the environment; null leaves passkeys off. */
  passkeys: passkeySettings = signIn?.passkeySettings ?? null,
  /** Inbound text replies (sms-inbound.js): { authentic(token), handle({ from, text }) }. Without one the route does not exist. */
  inboundSms = null,
  /** The local stand-in provider (stub-idp.js); its authorize and key routes are mounted only when given. */
  stubIdentityProvider = null,
  /** LTI 1.3 (lti-registrations.js, lti-keys.js): registrations loaded at startup, and the tool signing key { privateKeyPem, keyId }. Without a key there is no key-set route. */
  ltiRegistrationSeed = [],
  ltiToolKey = null,
  /** Reaches an LMS's published key set during a launch. A test passes the simulated LMS's in-memory fetch; nothing else needs it. */
  ltiFetch = globalThis.fetch,
  /** Server-side source of facts for policy checks (may be async). Request bodies are never a source of facts. */
  factsProvider = () => ({}),
  /** People the demonstration data knows, as { kind, id, email }, matched alongside the published records (never with a database). */
  demonstrationPeople = [],
  /** Signs each audit entry (see audit-signer.js). Without one the chain is tamper-evident only against accidents. */
  auditSigner = null,
  /** Anchors the ledger head outside the data directory (audit-checkpoint.js). With one, a ledger shorter than its last checkpoint refuses to start. */
  auditCheckpoint = null,
  now = () => new Date().toISOString(),
  sessionLimits = sessionLimitsFromEnvironment(),
  rateLimit = {},
  onError = () => {},
} = {}) => {
  if (!storage || !authenticator) throw new TypeError('createPlatformApi needs storage and an authenticator.')
  const limits = { limit: 120, windowMs: 60_000, failedAuthLimit: 20, actorLimit: 300, writeLimit: 60, ...rateLimit }

  // A store that exists but cannot be parsed is a reason not to start. The shared demo-state logs would
  // otherwise reset to empty and the next write would overwrite what is on disk.
  const strictJson = (store, key, fallback) => {
    const raw = store.getItem(key)
    if (raw === null || raw === undefined) return fallback
    try { return JSON.parse(raw) } catch { throw new Error(`The ${key} store is unreadable. Restore it from backup before starting.`) }
  }
  const storedLedger = strictJson(storage.ledger, AUDIT_KEY, [])
  strictJson(storage.ledger, EVENTS_KEY, [])
  // Checked before anything can write to the ledger: a ledger cut short or restored from an older copy is not a ledger to build on.
  if (auditCheckpoint) {
    const anchored = auditCheckpoint.check(Array.isArray(storedLedger) ? storedLedger : [])
    if (!anchored.ok) throw new LedgerCheckpointError(anchored.problem)
  }
  const restoredProposals = strictJson(storage.records, PROPOSALS_KEY, [])
  const restoredFreeText = strictJson(storage.records, FREE_TEXT_KEY, [])

  // Durable, segregated stores. Ledger: audit and events. Records: people's data. Policy: rules.
  const ledger = createAuditLog({ storage: storage.ledger, key: AUDIT_KEY, signer: auditSigner })
  // Each entry is checkpointed as it is written, once the start-up check below has anchored the ledger as it stood.
  let anchoring = false
  let checkpointFailures = 0
  const audit = auditCheckpoint ? {
    ...ledger,
    append(input) {
      const entry = ledger.append(input)
      if (anchoring) {
        try { auditCheckpoint.record(entry) } catch (error) { checkpointFailures += 1; onError(error) }
      }
      return entry
    },
  } : ledger
  const verifyLedger = createLedgerVerifier({ audit: ledger, storage: storage.ledger, key: AUDIT_KEY, checkpoint: auditCheckpoint, failures: () => checkpointFailures })
  const accessSessions = createAccessSessions({ storage: storage.records, audit, now, limits: sessionLimits })
  const events = createEventLog({ storage: storage.ledger, key: EVENTS_KEY })
  const consent = createConsentStore({ storage: storage.records, audit, now })
  const accountPreferences = createAccountPreferencesStore({ storage: storage.records, audit, now })
  const idPhotos = createIdPhotoStore({ storage: storage.records, audit, now })
  const requestTypes = createRequestTypesStore({ storage: storage.records, audit, now })
  const serviceTickets = createServiceTicketStore({ storage: storage.records, audit, now, requestTypes })
  const authorizations = createAuthorizationStore({ storage: storage.records, audit, now, workUnits })
  // The entries of a person's own access log: every staff and proxy access that names them, with who, what, and why.
  // A proxy's reason is the purpose the student signed. Each entry has the id of its ledger position, so it can be reported.
  const accessEntriesOf = (personId) => audit.entries()
    .filter((entry) => ['access.cross_subject', 'access.proxy'].includes(entry.event?.type) && entry.event.entityRefs?.some((ref) => ref.type === 'person' && ref.id === personId))
    .map((entry) => {
      const { payload = {} } = entry.event
      // Newer entries hold a reference; entries written before the free-text store hold the reason itself.
      const reason = payload.reasonRef ? freeText.read(payload.reasonRef) : payload.reason
      const shown = { id: `acc-${entry.seq}`, at: entry.event.at, byActorId: payload.byPersonId ?? entry.event.actor.id, workUnitId: payload.workUnitId, mode: payload.mode, reason }
      return entry.event.type === 'access.proxy'
        ? { ...shown, reason: authorizations.purposeOf(payload.authorizationId), via: 'proxy', authorizationId: payload.authorizationId }
        : shown
    })
  const accessReports = createAccessReportStore({ storage: storage.records, audit, now, entriesOf: accessEntriesOf })
  const accessReportReads = createAccessReportReadHandlers(accessReports)
  const supportAppointments = createSupportAppointmentStore({ storage: storage.records, audit, now, consentFor: (personId) => consent.scopesFor(personId) })
  // The slot read and the three requests are registered work units (8.27.40); the store they act on is this one.
  const supportReads = createSupportReadHandlers(supportAppointments)
  const supportGuards = createSupportPayloadGuards(supportAppointments)
  const supportActions = createSupportActionHandlers(supportAppointments)
  const imports = createImportStore({ storage: storage.records, audit, now })
  // The approved catalog release is bound to the exact published snapshot browse reads; browse refuses without a verifying binding (8.83.2).
  const catalogBindings = createCatalogReleaseBindings({ storage: storage.records, imports, decisions: catalogReleaseDecisions, audit, now, campusTimeZone })
  const profiles = createPersonProfileStore({ storage: storage.records, audit, now, sourceFor: (id) => {
    const students = imports.datasetRows('students').filter(row => String(row.student_id) === id)
    const staff = imports.datasetRows('staff').filter(row => String(row.staff_id) === id)
    if (students.length + staff.length !== 1) return null
    const row = students[0] || staff[0]
    const envelope = imports.versions.current(students.length ? 'students' : 'staff', id)
    const batch = envelope?.loadId ? imports.list().find(batch => batch.id === envelope.loadId) : null
    return { kind: students.length ? 'student' : 'staff', legal: { full: students.length ? [row.first_name, row.last_name].filter(Boolean).join(' ') : row.name },
      provenance: { actorId: batch?.publishedBy ?? null, source: envelope?.sourceSystem || 'published-record', at: envelope?.updatedAt ?? null, loadId: envelope?.loadId ?? null } }
  } })
  // A student's program comes from the published student data, so a program assignment follows a change of program.
  let programIndex = { version: null, byStudent: new Map() }
  const programOf = (studentId) => {
    const version = imports.datasetVersion('students')
    if (programIndex.version !== version) programIndex = { version, byStudent: new Map(imports.datasetRows('students').map((row) => [row.student_id, row.program_code])) }
    return programIndex.byStudent.get(studentId) ?? null
  }
  const assignments = createAssignmentStore({ storage: storage.records, audit, now, programOf })
  const ltiRegistrations = createLtiRegistrationStore({ storage: storage.records, audit, now })
  ltiRegistrations.sync(ltiRegistrationSeed)
  const ltiServiceAddresses = createLtiServiceAddressStore({ storage: storage.records, now })
  const ltiKeys = ltiToolKey ? createLtiToolKeys({ storage: storage.records, audit, now, ...ltiToolKey }) : null
  // An LTI launch signs a person in through the same session store as browser sign-in, so it exists only where sign-in does.
  const ltiAccess = createLtiAccess({ registrations: ltiRegistrations, consent, now })
  const ltiLaunch = signIn?.origin ? createLtiLaunch({ registrations: ltiRegistrations, toolOrigin: signIn.origin, fetchImpl: ltiFetch, now }) : null
  // Which workspaces keep their events private: the built-in ones and any the institution added, held in the ledger.
  const privateWorkspaces = createWorkspaceRegistry({ audit, now })
  const viewersOf = privateWorkspaces.viewersOf
  let retention
  const state = createStateStore({ storage: storage.records, audit, now, allowHandoffDelete,
    canDeleteHandoff: (personId, key) => retention.canDeleteHandoff(personId, key),
    assertStateMutable: (personId, key, ruleId = 'state.handoffs') => retention.assertNotHeld({ ruleId, id: JSON.stringify([personId,key]), subjectIds: [personId] }),
  })
  // The college's free-text masking rules come from the dictionary it has published; the gateway applies them in understand and
  // complete, and this server applies them to relay and report requests. The delivered rules always apply as well.
  const masking = createMaskingRulesProvider({ storage: storage.records, now })
  modelGateway.setMaskingRules?.(masking.rules)
  const dictionary = createDictionaryApi({ storage: storage.records, audit, failed: () => storage.failed(), now, legacyGaps: dictionaryLegacyGaps })
  let policyCatalog, policyFindings
  const policies = createPolicyRegistry({ storage: storage.policy, audit, now, workUnits,
    authorizePolicy: (...args) => policyCatalog?.requireScope(...args),
    scopeRevision: () => policyCatalog?.revision() ?? null,
    scenarioRevision: id => policyFindings?.scenarioPin(id) ?? null,
    scopeForPolicy: (policy) => policyCatalog?.scopeForPolicy(policy) || {},
    validateSimulationScopes: (input) => policyCatalog?.validateSimulationScopes(input),
    readablePolicy: (actor, policy) => policyCatalog?.can(actor, policy) ?? !policy.metadata,
    simulationCatalog: (input) => policyCatalog?.simulationInputs(input) || { scopes: [{}], requirements: [], organizationSnapshot: [] },
    reviewerAuthorized: (review, policy) => {
      const reviewer = { id: review.actorId, kind: 'person', roles: personRoles({ id: review.actorId, roles: review.roles || [] }, now()) }
      return reviewer.roles.includes(PLATFORM_ROLES.POLICY_REVIEWER) && policyCatalog.can(reviewer, policy, 'review')
    },
  })
  policies.seed(seedPolicies)
  policies.seedMissing(additionalSeedPolicies)
  // Names for policy history (8.20.22): from the published staff records, and only for an administrator, who already reads them through the
  // imports. Every other role sees identifiers.
  const staffName = (actor, personId) => {
    if (!hasRole(actor, PLATFORM_ROLES.ADMIN)) return null
    const rows = imports.datasetRows('staff').filter((row) => String(row.staff_id) === personId)
    return rows.length === 1 && typeof rows[0].name === 'string' && rows[0].name.trim() ? rows[0].name.trim().slice(0, 120) : null
  }
  policyCatalog = createPolicyCatalog({ storage: storage.policy, policies, now, nameOf: staffName,
    audit: (type, actor, payload) => audit.append({ event: createEvent({ type, actor: { kind: 'person', id: actor.id }, at: now(), payload }) }),
  })
  policyFindings=createPolicyFindings({storage:storage.policy,policies,catalog:policyCatalog,now,
    proposalsFor:actor=>proposals.list().filter(record=>canSeeProposal(actor,record)&&canReadDetail(actor,record)),
    audit:(type,actor,payload)=>audit.append({event:createEvent({type,actor:{kind:actor.kind==='system'?'system':'person',id:actor.id},at:now(),payload})}),
  })
  const gateFor = (actor, subject, scope) => scenarioGateRead({ policies: policies.active(), workUnits, actor, subject, policyScope: policyCatalog.runtimeScope(subject, scope), now: now() })
  const resolveRecordFacts = async (record, actor) => {
    const snapshots = []
    const policyScopes = []
    for (const step of record.steps) {
      const unit = workUnits.find((item) => item.id === step.workUnitId)
      const facts = await factsProvider({ unit, subject: record.intent.subject.id, actor, requester: record.facts.requestedBy, payload: step.payload || {} })
      snapshots.push(facts.server || {})
      policyScopes.push(policyCatalog.runtimeScope(record.intent.subject.id, facts.policyScope))
    }
    return { ...(snapshots.length === 1 ? { server: snapshots[0], policyScope: policyScopes[0] } : { serverByStep: snapshots, policyScopeByStep: policyScopes, policyScope: {} }) }
  }
  // Personal free text (rationales, error messages, access reasons) lives here, in the records store, and the ledger holds
  // only a reference and a hash for each, so the text can be corrected or erased without breaking the chain (step 3.5.4).
  const freeText = createFreeTextStore({ now, onChange: () => storage.records.setItem(FREE_TEXT_KEY, JSON.stringify(freeText.snapshot())) })
  freeText.restore(restoredFreeText)
  const proposals = createProposalService({ policies: () => policies.active(), audit, now, freeText, factsProvider: resolveRecordFacts })
  const educatorGrades = createGradeStore({ storage: storage.records, audit, now, lockOf: (classId) => gradeLockOf(proposals.list(), classId) })
  const educatorGradeReads = createEducatorGradeReadHandlers(educatorGrades)
  const lmsImport = createLmsGradeImport({ grades: educatorGrades, storage: storage.records, audit, now, config: lmsGrades, readApi: lmsReadApi })
  proposals.restore(restoredProposals)
  const delivery = createApprovedDelivery({ storage: storage.records, proposals, handlers: deliveryHandlers, now })
  // A ledger whose chain does not verify is evidence of tampering or corruption: keep it readable for the
  // auditor, but accept no further changes until a person has looked.
  const ledgerCheck = audit.verify()
  const ledgerIntact = ledgerCheck.valid
  if (auditCheckpoint && ledgerIntact) {
    try { anchoring = auditCheckpoint.sync(ledger.entries()).ok } catch (error) { checkpointFailures += 1; onError(error); anchoring = true }
  }
  // Proofs use the exact durable ledger, including writes from another process, not this instance's cached entries.
  let workflowAuditRaw = undefined, workflowAuditIndex = new Map()
  const workflowAuditEntry = (id) => {
    const raw = storage.ledger.getItem(AUDIT_KEY)
    if (raw !== workflowAuditRaw) {
      let entries
      try { entries = raw === null || raw === undefined ? [] : JSON.parse(raw) } catch { throw new WorkflowError('WORKFLOW_AUDIT_UNAVAILABLE', 'The workflow audit ledger is unreadable.', 503) }
      if (!verifyAuditChain(entries, { signer: auditSigner }).valid || (auditCheckpoint && !auditCheckpoint.check(entries).ok)) throw new WorkflowError('WORKFLOW_AUDIT_UNAVAILABLE', 'The workflow audit authority cannot be verified.', 503)
      workflowAuditIndex = new Map(entries.map(entry => [entry.event.id, entry])); workflowAuditRaw = raw
    }
    return workflowAuditIndex.get(id)
  }
  const workflows = createWorkflowRegistry({ storage: storage.records, audit, auditEntryFor: workflowAuditEntry, workUnits, now, recentStepUp: actor => hasRecentStepUp(actor, now()) })
  const persistProposals = () => storage.records.setItem(PROPOSALS_KEY, JSON.stringify(proposals.snapshot()))
  const serviceEvents = createServiceEventDispatcher({
    audit, helpers: serviceEventHelpers, readers: ownerDecisionReaders,
    readEntries: () => strictJson(storage.ledger, AUDIT_KEY, []),
    failed: () => storage.failed() || !ledgerIntact,
    withLock: (key, run) => storage.ledger.withLock ? storage.ledger.withLock(key, run) : run(),
  })
  // An approved outbox proposal becomes exactly one action package per step, delivered, retried and reported (step 7.3.2).
  // Which units are protected is looked up when a package is made, after the workspace helpers below exist.
  const outbox = createActionOutbox({
    storage: storage.records, records: () => proposals.snapshot(), audit, destination: outboxDestination, now, failed: () => storage.failed(),
    isRestricted: (workUnitId) => Boolean(viewersOf(workspaceOfUnit(workUnitId))),
  })
  // People are told when a decision is needed or made and when an approved package fails (step 7.3.7), by the channel they
  // chose, with their consent and outside their quiet hours.
  const notifier = createNotifier({
    storage: storage.records, records: () => proposals.snapshot(), audit, provider: notificationProvider, now, failed: () => storage.failed(),
    consentFor: (personId) => consent.scopesFor(personId),
    failedPackages: () => outbox.alerts().filter((alert) => alert.kind === 'failed').map((alert) => ({ id: alert.packageId, proposalId: alert.proposalId, failedAt: alert.since, recipient: outbox.get(alert.packageId)?.recipient ?? null })),
  })

  // The ledger names the person the provider named (the subject); the platform names them by their record's id.
  const auditEvent = (type, actor, entityRefs, payload) => audit.append({
    event: createEvent({ type, entityRefs, actor: { kind: 'person', id: actor.subject ?? actor.id }, at: now(), payload }),
  })

  // Each executed step is written to the ledger with the policy versions in force and the people who approved it (step 7.3.3).
  const recordExecution = ({ proposal, step, stepIndex, actor, result }) => {
    if (result?.ownerDecision) serviceEvents.record(result.ownerDecision.owner, result.ownerDecision.id)
    return audit.append({
    event: createEvent({
      type: 'platform.action_executed',
      entityRefs: [{ type: 'proposal', id: proposal.id }, { type: 'person', id: proposal.intent?.subject?.id }].filter((ref) => ref.id),
      actor: { kind: 'person', id: actor.subject ?? actor.id }, at: now(), causedBy: { proposalId: proposal.id },
      policyVersions: proposal.decision?.policyVersions || [],
      payload: {
        workUnitId: step.workUnitId, stepIndex, recordId: result?.recordId ?? null,
        approvedBy: (proposal.approvals || []).map(({ actorId, role }) => ({ actorId, role })),
      },
    }),
    })
  }

  retention = createRetentionDisposal({ storage, audit, now,
    getSchedule: typeof retentionSchedule === 'function' ? retentionSchedule : () => retentionSchedule,
    dispose(item, actor) {
      const key = { 'proposals.terminal': PROPOSALS_KEY, 'free-text': FREE_TEXT_KEY, 'state.handoffs': 'state-v1' }[item.ruleId]
      if (!key) throw new RetentionError('RETENTION_ACTION_UNSUPPORTED', 'This class has no implemented disposal action.')
      const change = () => {
        const latest = strictJson(storage.records, key, key === 'state-v1' ? {} : [])
        const row = item.ruleId === 'state.handoffs' ? (() => { const [personId,stateKey] = JSON.parse(item.id); return latest[personId]?.[stateKey] })() : latest.find(row => (row.id || row.ref) === item.id)
        if (!row || retentionDigest(row) !== item.digest) throw new RetentionError('RETENTION_REVIEW_STALE', 'The stored record changed before disposal.')
        if (item.ruleId === 'proposals.terminal') {
          const next = latest.filter(row => row.id !== item.id)
          storage.records.setItem(PROPOSALS_KEY, JSON.stringify(next)); proposals.restore(next)
        } else if (item.ruleId === 'free-text') {
          const next = latest.map(row => row.ref === item.id ? { ...row, text: '', salt: '', redaction: { at: now(), by: actor.id, reason: 'retention' } } : row)
          storage.records.setItem(FREE_TEXT_KEY, JSON.stringify(next)); freeText.restore(next)
        } else {
          const [personId, stateKey] = JSON.parse(item.id)
          state.disposeHandoff(personId, stateKey, item.digest)
        }
      }
      return storage.records.withLock ? storage.records.withLock(key, change) : change()
    },
  })

  // ---- who a signed-in person is -------------------------------------------------
  const people = createPersonMatcher({ getImports: () => imports, extraRecords: () => demonstrationPeople })
  // Linking an LMS person to their record where the LMS does not verify email (lti-links.js).
  const ltiLinks = createLtiLinks({ storage: storage.records, people, registrations: ltiRegistrations, now })
  const lastOutcome = new Map()
  /**
   * A provider's actor becomes a person: matched to one record by verified email, their id is that record's id; otherwise they
   * are signed in with no record under an id that cannot be any record's. Each change of outcome is written to the ledger by ids
   * and reasons, never the email. Actors that did not come from a provider (development tokens) already carry a person id.
   */
  const resolvePerson = (actor) => {
    const provider = actor.provider
    if (!provider) {
      const resolved = { ...actor, roles: personRoles(actor, now()) }
      if (actor[AUTH_CONTEXT]) Object.defineProperty(resolved, AUTH_CONTEXT, { value: actor[AUTH_CONTEXT] })
      return resolved
    }
    // A session that began at an LMS is first what its link says (checked on every request, so a revoked link ends it at once); otherwise the verified email.
    const verdict = (actor.lti ? ltiLinks.sessionVerdict(provider.subject) : null) ?? people.match(provider.email)
    const person = verdict.status === 'matched' ? { status: 'matched', kind: verdict.kind } : { status: verdict.status === 'ambiguous' ? 'ambiguous' : 'no-record' }
    const resolved = { id: verdict.status === 'matched' ? verdict.id : `unmatched:${provider.subject}`, subject: provider.subject, kind: actor.kind, roles: actor.roles, person, ...(actor.lti ? { lti: actor.lti } : {}) }
    const signature = verdict.status === 'matched' ? `m:${verdict.id}` : `u:${verdict.status}:${verdict.reason ?? verdict.count}`
    if (lastOutcome.get(provider.subject) !== signature) {
      if (verdict.status === 'matched') auditEvent('platform.person_matched', resolved, [{ type: 'person', id: verdict.id }], { kind: verdict.kind, via: verdict.via ?? 'verified-email' })
      else auditEvent('platform.person_unmatched', resolved, [{ type: 'person', id: provider.subject }], { reason: verdict.status === 'ambiguous' ? 'ambiguous' : verdict.reason, records: verdict.count ?? 0 })
      if (lastOutcome.size > 10000) lastOutcome.clear()
      lastOutcome.set(provider.subject, signature)
    }
    const matched = { ...resolved, roles: personRoles(resolved, now()) }
    if (actor[AUTH_CONTEXT]) Object.defineProperty(matched, AUTH_CONTEXT, { value: actor[AUTH_CONTEXT] })
    return matched
  }

  // ---- authorization helpers -------------------------------------------------

  const requireRole = (...roles) => (actor) => (hasRole(actor, ...roles) ? null : failure(403, 'ROLE_REQUIRED', 'Your role does not permit this.'))
  const anyone = () => null

  /** Whose record is this about? Defaults to the caller; another person needs a staff role and is logged. */
  let accessFactsHead=null,accessFacts=[]
  const institutionAccess=createInstitutionAccess({storage:storage.policy,workUnits,knownRoles:KNOWN_PLATFORM_ROLES,now,
    publicationFacts:()=>{if(!ledgerIntact)return[];const head=audit.head();if(head!==accessFactsHead){accessFacts=audit.entries().filter(row=>['access_policy.published','access_policy.revoked'].includes(row.event.type)).map(row=>({...row.event.payload,type:row.event.type.endsWith('published')?'published':'revoked'}));accessFactsHead=head}return accessFacts},
    reviewerAuthorized:review=>personRoles({id:review.actorId,kind:'person',roles:review.roles},now()).some(role=>['institution-admin','policy-reviewer'].includes(role)),
    audit:(type,actor,payload)=>auditEvent(type,actor,[],payload),
  })
  const currentAccessActor=actor=>{const roles=personRoles(actor,now()),value={...actor,roles:Array.isArray(roles)?roles:[]};if(actor?.[AUTH_CONTEXT])Object.defineProperty(value,AUTH_CONTEXT,{value:actor[AUTH_CONTEXT]});return value}
  const accessContext=actor=>({issuedAt:actor?.[AUTH_CONTEXT]?.issuedAt})
  const accessFloors=(result,unit,operation)=>{
    if(!result.allowed)return result
    const roles=result.roles.filter(role=>!(!['read','inspect'].includes(operation)&&READ_ONLY_ROLES.includes(role))&&!(role===PLATFORM_ROLES.PROXY&&NON_PROXY_WORKSPACES.includes(unit.workspaceId)))
    return roles.length?{...result,roles}:{...result,allowed:false,code:'ACCESS_POLICY_DENIED',roles:[]}
  }
  const accessVerdict=(actor,unit,operation,context={})=>accessFloors(institutionAccess.decide({...accessContext(actor),...context,actor:currentAccessActor(actor),unit,operation}),unit,operation)
  const policyScopes=actor=>institutionAccess.scopes(actor,accessContext(actor),(result,unit,operation)=>accessFloors(result,unit,operation).allowed)
  const capability=(actor,unit,operation,channel='web')=>accessVerdict(actor,unit,operation,{capability:true,channel})
  const accessFailure=(actor,unit,result)=>{auditEvent('access.policy_denied',actor,[],{workUnitId:unit.id,code:result.code,policyVersion:result.policyVersion});return failure(403,result.code,'Published institution policy does not permit this operation.')}
  const recordAccess=(actor,record,operation)=>{actor=currentAccessActor(actor);return record.steps.every(step=>{const unit=workUnits.find(unit=>unit.id===step.workUnitId);return unit&&accessVerdict(actor,unit,operation,{subject:record.intent.subject.id,assigned:assignments.covers(actor.id,record.intent.subject.id).ok,purpose:requesterOf(record)===actor.id||isOnTask(actor,record)}).allowed})}
  const resolveSubject = (actor, requested, unit, reason, recordTouch = true) => {
    actor = currentAccessActor(actor)
    const subject = text(requested, 100) || actor.id
    const granted=(delegated=false)=>{const result=accessVerdict(actor,unit,unit.effect==='read'?'read':'propose',{subject,assigned:assignments.covers(actor.id,subject).ok,delegated,purpose:text(reason,500).length>=ACCESS_REASON_MIN});if(!result.allowed)return{response:accessFailure(actor,unit,result)};return{subject,grant:result}}
    if (subject === actor.id) return granted()
    // A proxy reads only what the student's signed authorization covers, only while it stands, and only to read.
    if (unit.effect === 'read' && hasRole(actor, PLATFORM_ROLES.PROXY)) {
      const verdict = authorizations.check({ proxyId: actor.id, studentId: subject, workUnitId: unit.id })
      if (verdict.ok) {
        // Logged before the record is touched, in the student's own access log; the read stops if it cannot be written.
        if (recordTouch) auditEvent('access.proxy', actor, [{ type: 'person', id: subject }], { byPersonId: actor.id, workUnitId: unit.id, mode: unit.effect, authorizationId: verdict.authorization.id })
        if (storage.failed()) return { response: failure(503, 'STORAGE_UNAVAILABLE', 'Access is paused because the access could not be recorded.') }
        return granted(true)
      }
      if (!hasRole(actor, ...CROSS_SUBJECT_ROLES)) {
        // Why it failed is for the reviewer; the proxy is only told that nothing current covers this.
        auditEvent('access.denied', actor, [{ type: 'person', id: actor.id }], { workUnitId: unit.id, attemptedSubject: subject, via: 'proxy', code: verdict.code })
        return { response: failure(403, 'PROXY_NOT_AUTHORIZED', 'No current authorization from this student covers this record.') }
      }
    }
    if (!hasRole(actor, ...CROSS_SUBJECT_ROLES)) {
      // The attempt is recorded against the caller; the person they named is not tagged by a stranger's guess.
      auditEvent('access.denied', actor, [{ type: 'person', id: actor.id }], { workUnitId: unit.id, attemptedSubject: subject })
      return { response: failure(403, 'CROSS_SUBJECT_DENIED', 'You can only act on your own record.') }
    }
    // Holding a staff role is not a legitimate educational interest: protected areas name their roles, and
    // a caseload role reaches only the students assigned to it. The refusal is recorded against the caller.
    const assigned = assignments.covers(actor.id, subject)
    // Only a role that itself works in this workspace can carry the reach into another person's record there. Roles are not
    // pooled: a student who also holds a staff role elsewhere (a student worker in parking) reaches their own finances through
    // the student role and nobody else's, because the parking role does not work in finances (security review 7.4.2, finding F1).
    const workingRoles = capability(actor,unit,unit.effect==='read'?'read':'propose').roles || []
    const access = crossSubjectAccess({ roles: workingRoles, workspaceId: unit.workspaceId, assigned: assigned.ok, lookup: viewersOf })
    if (!access.allowed) {
      auditEvent('access.denied', actor, [{ type: 'person', id: actor.id }], { workUnitId: unit.id, attemptedSubject: subject, via: 'staff', code: access.code })
      return { response: failure(403, 'CROSS_SUBJECT_DENIED', access.code === 'NOT_ASSIGNED' ? 'This student is not assigned to you.' : 'Your role does not permit reading other people\'s records in this area.') }
    }
    const why = text(reason, 500)
    if (why.length < ACCESS_REASON_MIN) return { response: failure(400, 'ACCESS_REASON_REQUIRED', `State why you need this person's record (at least ${ACCESS_REASON_MIN} characters) in accessReason.`) }
    // The record being touched is logged before it is touched, and the touch stops if the log cannot be written.
    // The reason is kept in the free-text store, owned by the person whose record it is; the ledger holds its reference and hash.
    if (recordTouch) {
    const kept = freeText.keep(why, { kind: 'access-reason', owner: { type: 'person', id: subject } })
    auditEvent('access.cross_subject', actor, [{ type: 'person', id: subject }], {
      byPersonId: actor.id, workUnitId: unit.id, mode: unit.effect, ...freeText.fields('reason', kept), basis: access.basis, ...(access.basis === 'assignment' ? { assignmentId: assigned.assignmentId } : {}),
    })
    }
    if (storage.failed()) return { response: failure(503, 'STORAGE_UNAVAILABLE', 'Access is paused because the access could not be recorded.') }
    return granted()
  }

  const gatewayCheck = (actor, unit, channel) => {
    const result=capability(actor,unit,unit.effect==='read'?'read':'propose',channel)
    if(!result.allowed)return{allowed:false,code:result.code,reason:'Published institution access policy does not permit this work unit.'}
    return authorizeGatewayMcpRequest({session:{authenticated:true,scopes:[`highered:workspace:${unit.workspaceId}:${unit.effect==='read'?'read':'propose'}`]},workspaceId:unit.workspaceId,channel,mode:unit.effect==='read'?'answer':'propose_action',now:now()})
  }

  const taskRoles = (record) => record.approvalTasks.filter((task) => task.status === 'open').flatMap((task) => [task.role, task.escalatedTo]).filter(Boolean)
  const isSubjectOf = (actor, record) => record.intent.subject.id === actor.id
  const requesterOf = (record) => record.facts?.requestedBy?.id
  const isOnTask = (actor, record) => hasRole(actor, ...record.approvalTasks.flatMap((task) => [task.role, task.escalatedTo]).filter(Boolean))
  const workspaceOfStep = (step) => workUnits.find((unit) => unit.id === step.workUnitId)?.workspaceId
  const restrictedRolesFor = (record) => record.steps.flatMap((step) => viewersOf(workspaceOfStep(step)) || [])
  const protectedWorkspacesOf = (record) => [...new Set(record.steps.map(workspaceOfStep).filter((workspaceId) => viewersOf(workspaceId)))]
  const touchesRestricted = (record) => protectedWorkspacesOf(record).length > 0
  const workspaceOfUnit = (id) => workUnits.find((unit) => unit.id === id)?.workspaceId
  /**
   * Which protected workspaces a ledger or event entry concerns, so the feeds can show a stub instead. Built from the stored
   * proposals directly: reading one through `proposals.get` would run the expiry sweep, which writes to the ledger.
   */
  const feedScope = () => {
    const byId = new Map(proposals.snapshot().map((record) => [record.id, record]))
    const lookups = { proposalWorkspaces: (id) => (byId.has(id) ? protectedWorkspacesOf(byId.get(id)) : privateWorkspaces.privateIds()), workspaceOfUnit, viewersOf }
    return (event) => protectedWorkspacesOfEvent(event, lookups)
  }
  /**
   * A protected workspace's own roles see a request there that names no approver role, as before; a caseload role among them
   * (advisor, coach, clinician) only for a student assigned to it, as for reading the student's record (security review 7.4.2, F4).
   */
  const restrictedViewer = (actor, record) => {
    const viewing = (actor.roles || []).filter((role) => restrictedRolesFor(record).includes(role))
    if (!viewing.length) return false
    return viewing.some((role) => !ASSIGNED_ROLES.includes(role)) || assignments.covers(actor.id, record.intent.subject.id).ok
  }
  const canSeeProposal = (actor, record) => {
    actor=currentAccessActor(actor)
    if(!recordAccess(actor,record,'inspect'))return false
    if (isSubjectOf(actor, record) || requesterOf(record) === actor.id || isOnTask(actor, record)) return true
    // Requests in a protected workspace are not opened to the administrator or auditor by role alone.
    if (touchesRestricted(record)) return restrictedViewer(actor, record)
    return hasRole(actor, PLATFORM_ROLES.ADMIN, PLATFORM_ROLES.AUDITOR)
  }
  // Admin and auditor see that a request exists and how it was decided, not the payload or the facts behind it.
  const canReadDetail = (actor, record) => {actor=currentAccessActor(actor);return recordAccess(actor,record,'read') && (isSubjectOf(actor, record) || requesterOf(record) === actor.id || isOnTask(actor, record))}
  // In a protected workspace the administrator does not decide; with no role named on the task, the workspace's own roles do.
  const canDecideProposal = (actor, record) => {
    actor=currentAccessActor(actor)
    if(!recordAccess(actor,record,'approve'))return false
    if (isSubjectOf(actor, record) || requesterOf(record) === actor.id) return false
    if (hasRole(actor, ...taskRoles(record))) return true
    if (touchesRestricted(record)) return !taskRoles(record).length && restrictedViewer(actor, record)
    return hasRole(actor, PLATFORM_ROLES.ADMIN)
  }
  // What approving does, for each step, so no screen has to guess or promise more than happens (step 7.3.1).
  const effectsOf = (record) => record.steps.map((step) => proposalEffect(step.workUnitId)).filter(Boolean)
  // The action packages made for an approved proposal and where each stands; absent when none was made.
  const packagesOf = (record) => { const packages = outbox.forProposal(record.id); return packages.length ? { packages } : {} }
  // An opaque token that changes whenever a proposal is revised, approved, moved or decided. A client names the one it saw
  // (`baseRevision`) so a decision made on a screen that has gone out of date is refused instead of applied to something new.
  const revisionOf = (record) => `${record.version || 1}.${record.history.length}.${record.approvals.length}.${record.evidenceVersion || 0}`
  const summarize = (record) => ({
    id: record.id, status: record.status, agentId: record.agentId, workUnitIds: record.steps.map((step) => step.workUnitId), delivery: delivery.status(record.id), effects: effectsOf(record), ...packagesOf(record),
    subjectId: record.intent.subject.id, createdAt: record.createdAt, expiresAt: record.expiresAt, decision: decisionSummary(record),
    version: record.version || 1, revision: revisionOf(record),
  })
  const projectProposal = (actor, record) => (canReadDetail(actor, record) ? { ...record, delivery: delivery.status(record.id), effects: effectsOf(record), ...packagesOf(record), revision: revisionOf(record) } : {
    ...summarize(record), approvals: record.approvals.map((item) => ({ actorId: item.actorId, role: item.role, at: item.at })),
  })

  const proposalOr404 = (actor, id) => {
    let record
    try { record = proposals.get(id) } catch { return { response: failure(404, 'NOT_FOUND', 'No such proposal.') } }
    // Not visible is indistinguishable from not existing.
    return canSeeProposal(actor, record) ? { record } : { response: failure(404, 'NOT_FOUND', 'No such proposal.') }
  }

  const decisionSummary = (record) => record.decision && {
    outcome: record.decision.outcome,
    requiredApprovals: record.decision.requiredApprovals.map((item) => ({ role: item.role, policyId: item.policyId })),
    requiredConsents: record.decision.requiredConsents,
    denials: record.decision.denials.map((item) => ({ code: item.code, reason: item.reason })),
  }

  // ---- routes ----------------------------------------------------------------

  // Approved before this start (or before a crash that lost the package): make the missing packages now. Delivery waits for
  // the next run or the operator, so starting never contacts anyone. A ledger that failed verification accepts no change.
  if (ledgerIntact && !storage.failed()) outbox.reconcile()

  const atlasKeys = createAtlasKeys({ storage: storage.records, now })
  signIn?.setAtlasCredentialVerifier?.(proof => (!proof.registry || atlasKeys.active(proof.key)) && accessSessions.check(proof.actor, withAuthContext({ ...proof.actor }, proof)).allowed)
  const routes = []
  const route = (method, path, authorize, handler, options = {}) => routes.push({ method, matcher: compile(path), authorize, handler, ...options })

  route('GET', '/v1/platform/health', null, () => respond(200, { status: storage.failed() || !ledgerIntact ? 'degraded' : 'ok' }), { public: true })

  if (transcriptVerificationHandler) {
    route('POST', '/v1/records/transcript/verify', null, async ({ body }) => {
      const checked = await transcriptVerificationHandler({ query: { document: body?.document } })
      const { audit: verificationAudit, transcript: _transcript, ...answer } = checked || {}
      if (verificationAudit) auditEvent(verificationAudit.action, { kind: 'system', id: 'transcript-verifier' }, [{ type: 'transcript-document', id: verificationAudit.documentId || 'unknown' }], { valid: verificationAudit.valid })
      return respond(200, answer)
    }, { public: true })
  }

  if (inboundSms) {
    // Called by logmap-channels. A wrong or missing token changes nothing; a right one is always answered alike, so the answer never says whether a number is on file.
    route('POST', '/v1/platform/inbound/sms', null, async ({ body, headers }) => {
      if (!inboundSms.authentic(headers?.['x-internal-token'])) return failure(401, 'UNAUTHENTICATED', 'The caller is not recognised.')
      try { await inboundSms.handle({ from: body?.from, text: body?.text }) } catch { /* the caller learns nothing either way */ }
      return respond(200, { ok: true })
    }, { public: true })
  }

  // Set once passkeys are built below: a standard login refreshes the identity and login time saved with a person's passkeys.
  let onStandardLogin = null
  let offerFaceUnlock = false
  // ---- sign-in ----------------------------------------------------------------
  // Neither a token nor a code is ever put in a response body, a log line or the ledger; the ledger records
  // who signed in and, for a refusal, only the name of the check that failed.
  if (signIn) {
    const redirect = (location, cookies = []) => respond(302, undefined, { 'content-type': 'text/plain; charset=utf-8', location, ...(cookies.length ? { 'set-cookie': cookies } : {}) })
    const system = { kind: 'system', id: 'platform' }
    route('GET', '/v1/platform/auth/login', null, ({ query }) => {
      const { location, cookies } = signIn.begin({ returnTo: query?.returnTo, loginHint: query?.login_hint })
      return redirect(location, cookies)
    }, { public: true })
    route('GET', '/v1/platform/auth/callback', null, async ({ query, headers, ip }) => {
      if (storage.failed() || !ledgerIntact) return failure(503, 'STORAGE_UNAVAILABLE', 'Sign-in is paused because the record store or audit ledger is not available.')
      const result = await signIn.complete({ query: isPlain(query) ? query : {}, headers })
      if (!result.ok) {
        // Refusals are recorded, but one address cannot fill the ledger with them.
        if (overLimit(failedAuth, ip, limits.failedAuthLimit, limits.windowMs)) return failure(429, 'RATE_LIMITED', 'Too many failed attempts.', undefined, { 'retry-after': '60' })
        audit.append({ event: createEvent({ type: 'platform.sign_in_refused', entityRefs: [{ type: 'platform', id: 'sign-in' }], actor: system, at: now(), payload: { reason: result.reason } }) })
        return failure(401, 'SIGN_IN_REFUSED', 'Sign-in could not be completed. Start again from the sign-in page.', undefined, { 'set-cookie': result.cookies })
      }
      const cookie = result.cookies.map((value) => value.split(';')[0]).join('; ')
      const browserIdentity = signIn.authenticate({ cookie })
      const browserActor = browserIdentity ? resolvePerson(browserIdentity) : null
      if (!browserActor || !accessSessions.check(browserActor, browserIdentity).allowed || storage.failed()) {
        signIn.end({ cookie })
        return failure(401, 'SIGN_IN_REFUSED', 'Sign-in could not be completed. Start again from the sign-in page.')
      }
      auditEvent('platform.sign_in', result.actor, [{ type: 'person', id: result.actor.id }], { roles: result.actor.roles })
      onStandardLogin?.({ personId: browserActor.id, subject: result.actor.provider?.subject, email: result.actor.provider?.email ?? null, groups: result.groups })
      // With face unlock on, the next page offers it on this device. A return to an API path (an LMS link, the sign-in page itself) goes straight there.
      const offer = offerFaceUnlock && !result.returnTo.startsWith('/v1/') ? `${LOGIN_PAGE_PATH}?${new URLSearchParams({ offer: '1', returnTo: result.returnTo })}` : result.returnTo
      return redirect(offer, result.cookies)
    }, { public: true })
    route('POST', '/v1/platform/auth/logout', anyone, ({ actor, headers }) => {
      const { cookies } = signIn.end(headers)
      auditEvent('platform.sign_out', actor, [{ type: 'person', id: actor.id }], {})
      return respond(200, { signedOut: true, next: signIn.signOut?.next ?? '/v1/platform/auth/signed-out' }, { 'set-cookie': cookies })
    }, { lti: { action: 'self' } })
  }

  // ---- passkeys (the front door) ----------------------------------------------
  // A passkey follows the standard login: it is enrolled only from a session the institution's login created a short time ago, and a
  // passkey sign-in starts the same kind of session. The device keeps the face, fingerprint or PIN; only a public key and a signature
  // reach this server. A refusal names only the check that failed.
  const passkeys = signIn && passkeySettings
    ? createPasskeys({ storage: storage.records, now, ...passkeySettings, onEvent: (type, personId, payload) => auditEvent(type, { kind: 'person', id: personId }, [{ type: 'person', id: personId }], payload) })
    : null
  if (passkeys) {
    offerFaceUnlock = true
    onStandardLogin = ({ personId, subject, email, groups }) => { if (subject) passkeys.refreshIdentity(personId, { subject, email, groups }) }
    const passkeyAttempts = new Map()
    const noStore = { 'cache-control': 'no-store' }
    const REFUSED = { standard_login_required: 'Sign in with your college login, then turn on face unlock.', recent_login_required: 'Sign in with your college login again, then turn on face unlock.', too_many: 'This account already has the most face unlock devices. Remove one first.' }
    const unavailable = () => failure(503, 'STORAGE_UNAVAILABLE', 'Face unlock is paused because the record store or audit ledger is not available.')
    const tooMany = (ip) => overLimit(passkeyAttempts, ip, limits.limit, limits.windowMs)
    // Refusals are audited, so one address cannot fill the ledger with them: past the failed-attempt limit it is answered 429 and nothing is recorded.
    const tooManyFailures = (ip, add = 0) => overLimit(failedAuth, ip, limits.failedAuthLimit, limits.windowMs, add)
    const jsonBody = (body) => (isPlain(body) ? body : {})
    route('GET', '/v1/platform/auth/passkeys', anyone, ({ actor }) => respond(200, { enabled: true, passkeys: passkeys.list(actor.id) }, noStore), { lti: { action: 'self' } })
    route('POST', '/v1/platform/auth/passkey/register/options', anyone, async ({ actor, headers, ip }) => {
      if (storage.failed() || !ledgerIntact) return unavailable()
      if (tooMany(ip)) return failure(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', undefined, { 'retry-after': '60' })
      const identity = signIn.authenticate(headers)
      const info = signIn.sessionInfo(headers)
      if (!identity?.provider?.subject || actor.lti) return failure(403, 'PASSKEY_REFUSED', 'Face unlock can be turned on only after you sign in with your college login.', { reason: 'standard_login_required' })
      const result = await passkeys.beginRegistration({ identity: { personId: actor.id, subject: identity.provider.subject, email: identity.provider.email ?? null, groups: info?.groups ?? [] }, session: info })
      if (!result.ok) return failure(403, 'PASSKEY_REFUSED', REFUSED[result.reason] ?? 'Face unlock could not be turned on.', { reason: result.reason }, noStore)
      return respond(200, { challengeId: result.challengeId, options: result.options }, noStore)
    }, { writes: true, lti: { action: 'self' } })
    route('POST', '/v1/platform/auth/passkey/register/verify', anyone, async ({ actor, body, ip }) => {
      if (storage.failed() || !ledgerIntact) return unavailable()
      if (tooMany(ip)) return failure(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', undefined, { 'retry-after': '60' })
      const input = jsonBody(body)
      const result = await passkeys.finishRegistration({ challengeId: input.challengeId, personId: actor.id, response: input.response, label: input.label })
      if (!result.ok) return failure(400, 'PASSKEY_REFUSED', 'Face unlock could not be turned on. Try again.', { reason: result.reason }, noStore)
      if (storage.failed()) return unavailable()
      return respond(201, { passkey: result.passkey }, noStore)
    }, { writes: true, lti: { action: 'self' } })
    route('POST', '/v1/platform/auth/passkeys/remove', anyone, ({ actor, body }) => {
      const input = jsonBody(body)
      if (!passkeys.remove(actor.id, input.id)) return failure(404, 'PASSKEY_NOT_FOUND', 'That face unlock device was not found.')
      return respond(200, { removed: true }, noStore)
    }, { writes: true, lti: { action: 'self' } })
    route('POST', '/v1/platform/auth/passkey/login/options', null, async ({ ip }) => {
      if (tooMany(ip)) return failure(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', undefined, { 'retry-after': '60' })
      const result = await passkeys.beginAuthentication()
      return respond(200, { challengeId: result.challengeId, options: result.options }, noStore)
    }, { public: true })
    route('POST', '/v1/platform/auth/passkey/login/verify', null, async ({ body, ip }) => {
      if (storage.failed() || !ledgerIntact) return unavailable()
      if (tooMany(ip)) return failure(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', undefined, { 'retry-after': '60' })
      if (tooManyFailures(ip)) return failure(429, 'RATE_LIMITED', 'Too many failed attempts.', undefined, { 'retry-after': '60' })
      const input = jsonBody(body)
      const refused = (reason) => { tooManyFailures(ip, 1); return failure(401, 'PASSKEY_SIGN_IN_REFUSED', 'Face unlock could not sign you in. Use your college login.', { reason }, noStore) }
      const result = await passkeys.finishAuthentication({ challengeId: input.challengeId, response: input.response })
      if (!result.ok) return refused(result.reason)
      const { identity } = result
      // A revocation after this passkey was made ends it, even though a new session would be newer than any cutoff.
      if (accessSessions.revokedSince(identity.personId, identity.subject, passkeys.enrolledAt(result.credentialId) ?? 0)) {
        passkeys.removeAll(identity.personId, { reason: 'revoked' })
        auditEvent('platform.passkey_sign_in_refused', { kind: 'person', id: identity.personId }, [{ type: 'person', id: identity.personId }], { reason: 'revoked' })
        return refused('revoked')
      }
      // The role map as it is today, over the provider groups saved at the last standard login.
      const roles = signIn.rolesFor(identity.groups)
      const refuse = (reason) => { auditEvent('platform.passkey_sign_in_refused', { kind: 'person', id: identity.personId }, [{ type: 'person', id: identity.personId }], { reason }); return refused(reason) }
      if (!roles.length) return refuse('no_mapped_group')
      const { cookies } = signIn.issueSession({ actor: { id: identity.subject, kind: 'person', roles, provider: { subject: identity.subject, email: identity.email ?? null } }, method: 'passkey', standardLoginAt: identity.standardLoginAt })
      const cookie = cookies.map((value) => value.split(';')[0]).join('; ')
      const browserIdentity = signIn.authenticate({ cookie })
      const browserActor = browserIdentity ? resolvePerson(browserIdentity) : null
      if (!browserActor || browserActor.id !== identity.personId || !accessSessions.check(browserActor, browserIdentity).allowed || storage.failed()) {
        signIn.end({ cookie })
        return refuse(browserActor && browserActor.id !== identity.personId ? 'identity_changed' : 'session')
      }
      auditEvent('platform.sign_in', browserActor, [{ type: 'person', id: browserActor.id }], { roles: browserActor.roles, via: 'passkey' })
      return respond(200, { authenticated: true }, { ...noStore, 'set-cookie': cookies })
    }, { public: true })
  }
  // The front door page (3.4.11). The college login on it always works; face unlock is offered only where passkeys are set up.
  if (signIn) {
    // The default landing after logging out (3.4.16): public, needs no session, and reveals nothing about the previous person.
    route('GET', SIGNED_OUT_PATH, null, ({ query, headers }) => {
      const nonce = newNonce()
      const q = isPlain(query) ? query : {}
      const settings = signIn.signOut ?? {}
      const language = pickLanguage({ lang: q.lang, acceptLanguage: headers['accept-language'] })
      return respond(200, signedOutPage({ language, schoolName: settings.schoolName, mascotUrl: settings.mascotUrl, mascotAlt: settings.mascotAlt, nonce }), signedOutHeaders(nonce, settings.mascotUrl))
    }, { public: true })
    route('GET', LOGIN_PAGE_PATH, null, ({ query, headers }) => {
      const nonce = newNonce()
      const q = isPlain(query) ? query : {}
      const page = loginPage({ returnTo: q.returnTo, passkeys: Boolean(passkeys), mode: q.offer === '1' ? 'offer' : 'signin', ask: q.ask === '1', language: pickLanguage({ lang: q.lang, acceptLanguage: headers['accept-language'] }), nonce, people: stubIdentityProvider?.people?.() ?? [] })
      return respond(200, page, loginPageHeaders(nonce))
    }, { public: true })
  }
  const atlasChallenge = () => failure(401, 'ATLAS_KEY_REQUIRED', 'Enter an administrator secret key to open Atlas.', undefined, { 'www-authenticate': 'Bearer realm="Atlas"' })
  route('POST', ATLAS_SESSION_PATH, null, ({ headers, ip }) => {
    if (overLimit(failedAuth, ip, limits.failedAuthLimit, limits.windowMs)) return failure(429, 'RATE_LIMITED', 'Too many sign-in attempts. Try again later.')
    if (storage.failed() || !ledgerIntact) return failure(503, 'STORAGE_UNAVAILABLE', 'Authentication is paused until platform integrity is restored.')
    if (!signIn?.issueSession) return failure(503, 'ATLAS_LOGIN_UNAVAILABLE', 'Configure platform session signing before using Atlas.')
    const supplied = /^Bearer (.+)$/.exec(String(headers.authorization || ''))
    if (!atlasKeyHeader(supplied?.[1])) return atlasChallenge()
    const credentialHeaders = { authorization: headers.authorization }
    accessSessions.observe(credentialHeaders)
    const identity = atlasKeys.authenticate(credentialHeaders) || authenticator.authenticate(credentialHeaders)
    const person = identity ? resolvePerson(identity) : null
    const actor = person ? currentAccessActor(person) : null
    if (!actor || identity[AUTH_CONTEXT]?.kind === 'session' || !accessSessions.check(actor, identity).allowed) return atlasChallenge()
    if (!actor.roles.includes(ATLAS_ADMIN_ROLE)) return failure(403, 'ATLAS_ADMIN_REQUIRED', 'Atlas requires an institution administrator.')
    policyScopes(actor) // Policy-integrity failures remain a refusal, even for administrators.
    const { cookies } = signIn.issueSession({ actor, atlasCredential: identity[AUTH_CONTEXT] })
    auditEvent('platform.atlas_key_sign_in', actor, [], { purpose: 'atlas' })
    if (storage.failed()) return failure(503, 'STORAGE_UNAVAILABLE', 'Authentication could not be recorded.')
    return respond(200, { authenticated: true }, { 'set-cookie': cookies, 'cache-control': 'no-store' })
  }, { public: true })
  route('GET', ATLAS_SESSION_PATH, requireRole(ATLAS_ADMIN_ROLE), ({ actor, headers }) => {
    const identity = signIn?.authenticate(headers)
    if (!identity?.[AUTH_CONTEXT]?.atlasKey || identity.id !== actor.id) return atlasChallenge()
    const viewer = currentAccessActor(actor)
    if (!viewer.roles.includes(ATLAS_ADMIN_ROLE)) return failure(403, 'ATLAS_ADMIN_REQUIRED', 'Atlas requires an institution administrator.')
    return respond(200, { actor: { id: viewer.id, roles: viewer.roles, ...(viewer.person ? { person: viewer.person } : {}) }, scopes: policyScopes(viewer), authentication: 'atlas-key' }, { 'cache-control': 'no-store' })
  })
  route('GET', '/v1/platform/auth/session', anyone, ({ actor }) => respond(200, { stepUpVerified: hasRecentStepUp(actor, now()), actor: { id: actor.id, roles: actor.roles, ...(actor.person ? { person: actor.person } : {}) }, scopes: actor.lti ? [] : policyScopes(actor), ...(actor.lti ? { lti: { course: actor.lti.contextId, roles: [...actor.lti.ltiRoles] } } : {}) }), { lti: { action: 'self' } })
  if (stubIdentityProvider) {
    // The token endpoint is reached in memory by the platform itself (stubIdentityProvider.fetch), never over HTTP.
    const prefix = '/v1/platform/stub-idp'
    const fromProvider = (result) => (result.status === 302
      ? respond(302, undefined, { 'content-type': 'text/plain; charset=utf-8', location: result.headers.location })
      : respond(result.status, result.body, result.headers))
    route('GET', `${prefix}/authorize`, null, ({ query }) => fromProvider(stubIdentityProvider.authorize(isPlain(query) ? query : {})), { public: true })
    route('GET', `${prefix}/.well-known/openid-configuration`, null, () => respond(200, stubIdentityProvider.discovery()), { public: true })
    route('GET', `${prefix}/jwks`, null, () => respond(200, stubIdentityProvider.jwks()), { public: true })
  }

  // LTI 1.3: the tool's public key set, which an LMS fetches to verify what the tool signs, and the registrations (addresses only).
  if (ltiKeys) route('GET', '/v1/platform/lti/jwks', null, () => respond(200, ltiKeys.jwks(), { 'cache-control': 'public, max-age=300' }), { public: true })
  // LTI 1.3 launch (lti-launch.js): the LMS starts a login, then posts the signed id token. Neither route is behind a session, since
  // they create one. A refusal says only that the launch could not be completed; the check that failed is written to the ledger as a
  // name, never a value from the request or the token, and the person's address never appears in either.
  if (ltiLaunch) {
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
    /** A small page the platform builds. It may be framed only by the LMS origins it is given, and by none when there are none. */
    const ltiPage = (status, title, message, { frameAncestors = [], cookies = [], link = null, extra = '' } = {}) => respond(status, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>${link ? `<p><a href="${escapeHtml(link.href)}">${escapeHtml(link.text)}</a></p>` : ''}${extra}</body></html>`, {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
      'content-security-policy': `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${frameAncestors.length ? frameAncestors.join(' ') : "'none'"}`,
      ...(frameAncestors.length ? { 'x-frame-options': undefined } : {}),
      ...(cookies.length ? { 'set-cookie': cookies } : {}),
    })
    const system = { kind: 'system', id: 'platform' }
    const refuse = (ip, reason, { status = 401, title = 'This could not be opened', message = 'The launch could not be completed. Open the tool again from your course.', ...page } = {}) => {
      if (overLimit(failedAuth, ip, limits.failedAuthLimit, limits.windowMs)) return failure(429, 'RATE_LIMITED', 'Too many failed attempts.', undefined, { 'retry-after': '60' })
      audit.append({ event: createEvent({ type: 'platform.lti_launch_refused', entityRefs: [{ type: 'platform', id: 'lti' }], actor: system, at: now(), payload: { reason } }) })
      return ltiPage(status, title, message, page)
    }
    const login = (params, ip) => {
      const result = ltiLaunch.begin(params)
      if (!result.ok) return refuse(ip, `login:${result.reason}`, { status: 400 })
      return respond(302, undefined, { 'content-type': 'text/plain; charset=utf-8', location: result.location, 'set-cookie': result.cookies })
    }
    route('GET', '/v1/platform/lti/login', null, ({ query, ip }) => login(query, ip), { public: true })
    route('POST', '/v1/platform/lti/login', null, ({ body, ip }) => login(body, ip), { public: true })
    route('POST', '/v1/platform/lti/launch', null, async ({ body, headers, ip }) => {
      if (storage.failed() || !ledgerIntact) return ltiPage(503, 'Paused', 'Sign-in is paused because the record store or audit ledger is not available.')
      const launch = await ltiLaunch.complete({ form: isPlain(body) ? body : {}, headers })
      if (!launch.ok) return refuse(ip, launch.reason, { frameAncestors: launch.frameAncestors, cookies: launch.cookies })
      const page = { frameAncestors: launch.frameAncestors, cookies: launch.cookies }
      // Only a record the person is linked to, or the verified address matches exactly once, signs them in (lti-links.js). No record, or two, is no session.
      const launched = ltiRegistrations.list().find((item) => item.issuer === launch.registration.issuer && item.clientId === launch.registration.clientId)
      const verdict = ltiLinks.resolveLaunch({ subject: launch.subject, registration: launched, email: launch.email, claimedEmail: launch.claimedEmail, emailDeniedByLms: launch.emailDeniedByLms })
      if (verdict.status !== 'matched') {
        const reason = verdict.status === 'ambiguous' ? 'ambiguous' : verdict.reason
        // A person with no record and no way to be matched is offered a one-time link through the college's own sign-in.
        const offer = verdict.status === 'none' && verdict.offer && launched ? ltiLinks.offer({ subject: launch.subject, registration: launched, displayName: launch.displayName, reason }) : null
        if (!offer) ltiLinks.wait({ subject: launch.subject, registration: launched, reason })
        return refuse(ip, `person:${reason}`, { ...page, status: 403, title: 'You were not signed in', message: 'We could not match you to a record at this college, so nothing was opened. Ask your registrar or administrator for help.', ...(offer ? { extra: offerHtml(offer) } : {}) })
      }
      if (verdict.created) auditEvent('platform.lti_link_created', { id: launch.subject }, [{ type: 'person', id: verdict.id }], { via: 'trusted-email', kind: verdict.kind })
      // The roles come from the contract's role table for the course this launch named (lti-launch.js rolesFor). The session is marked as an
      // LMS session: it holds no workspace scopes and reaches only routes that declare an LMS action, each decided by the LMS policies (lti-access.js).
      const { cookies: sessionCookies } = signIn.issueSession({ actor: { id: launch.subject, kind: 'person', roles: ltiLaunchRoles({ ltiRoles: launch.ltiRoles, context: launch.context }), lti: ltiSessionScope(launch), provider: { subject: launch.subject, email: launch.email } }, embedded: launch.embedded })
      const cookie = sessionCookies.map((value) => value.split(';')[0]).join('; ')
      const browserIdentity = signIn.authenticate({ cookie })
      const browserActor = browserIdentity ? resolvePerson(browserIdentity) : null
      if (!browserActor || !accessSessions.check(browserActor, browserIdentity).allowed || storage.failed()) {
        signIn.end({ cookie })
        return refuse(ip, 'session', page)
      }
      // The launch is recorded under the person's record id and the outcome only; no claim, address or token goes with it.
      auditEvent('platform.lti_launch', { id: browserActor.id }, [{ type: 'person', id: browserActor.id }], { outcome: 'signed-in' })
      // Keep the roster and grade addresses the LMS offered for this course, for later calls that have no browser (lti-service-client.js).
      if (launched) ltiServiceAddresses.record(launched, launch.serviceEndpoints)
      const cookies = [...sessionCookies, ...launch.cookies]
      // Framed by the LMS: a page to continue from, since the next response may not be framed. In its own window: straight to the resource.
      if (launch.embedded) return ltiPage(200, 'Signed in', 'You are signed in. Continue to open the tool.', { frameAncestors: launch.frameAncestors, cookies, link: { href: launch.targetPath, text: 'Continue' } })
      return respond(302, undefined, { 'content-type': 'text/plain; charset=utf-8', location: launch.targetPath, 'set-cookie': cookies })
    }, { public: true })

    // Linking an LMS person to their record through the college's own sign-in (lti-links.js). The launch page offered a one-time link and a code.
    // The link signs the person in with the college, shows them whose LMS account and which record, and links only when they type the code from
    // their course, from a form this session was given. The LMS session itself is never what confirms: a session from an LMS is refused here.
    const linkPage = (status, html) => respond(status, html, {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    })
    const expired = () => linkPage(410, noticeHtml('This link has expired', 'Open the tool again from your course to get a new one.'))
    route('GET', LINK_PATH, null, ({ query }) => {
      const ticket = typeof query?.ticket === 'string' ? query.ticket : ''
      if (!ltiLinks.ticketInfo(ticket)) return expired()
      const back = `${CONFIRM_PATH}?ticket=${encodeURIComponent(ticket)}`
      return respond(302, undefined, { 'content-type': 'text/plain; charset=utf-8', location: `/v1/platform/auth/login?returnTo=${encodeURIComponent(back)}`, 'referrer-policy': 'no-referrer' })
    }, { public: true })
    route('GET', CONFIRM_PATH, anyone, ({ actor, query, headers }) => {
      const identity = signIn.authenticate(headers)
      if (!identity?.provider || identity.lti) return linkPage(403, noticeHtml('College sign-in required', 'Sign in through your college to link accounts.'))
      const ticket = typeof query?.ticket === 'string' ? query.ticket : ''
      const info = ltiLinks.ticketInfo(ticket)
      if (!info) return expired()
      if (actor.person?.status !== 'matched') return linkPage(403, noticeHtml('Nothing to link', 'Your college sign-in is not matched to a student or staff record, so your accounts cannot be linked. Ask your registrar or administrator for help.'))
      const begun = ltiLinks.beginConfirm({ ticket, personId: actor.id, sessionKey: identity[AUTH_CONTEXT]?.key })
      return begun ? linkPage(200, confirmHtml({ lms: info.lms, displayName: info.displayName, kind: actor.person.kind, id: actor.id, ticket, csrf: begun.csrf })) : expired()
    })
    route('POST', CONFIRM_PATH, anyone, ({ actor, body, headers }) => {
      const identity = signIn.authenticate(headers)
      if (!identity?.provider || identity.lti) return linkPage(403, noticeHtml('College sign-in required', 'Sign in through your college to link accounts.'))
      const ticket = typeof body.ticket === 'string' ? body.ticket : ''
      if (actor.person?.status !== 'matched') return linkPage(403, noticeHtml('Nothing to link', 'Your college sign-in is not matched to a student or staff record, so your accounts cannot be linked.'))
      try {
        const link = ltiLinks.complete({ ticket, code: body.code, csrf: body.csrf, sessionKey: identity[AUTH_CONTEXT]?.key, person: { kind: actor.person.kind, id: actor.id } })
        auditEvent('platform.lti_link_created', actor, [{ type: 'person', id: actor.id }], { via: link.via, kind: link.kind })
        return linkPage(200, noticeHtml('Accounts linked', 'Your course account is now linked to your college record. Open the tool again from your course.'))
      } catch (error) {
        if (!(error instanceof LtiLinkError)) throw error
        auditEvent('platform.lti_link_refused', actor, [{ type: 'person', id: actor.id }], { via: 'first-launch', reason: error.code })
        // A wrong code leaves the form open for another try (the offer is spent after five); anything else ends it.
        const info = error.code === 'LTI_LINK_CODE_WRONG' ? ltiLinks.ticketInfo(ticket) : null
        if (info) return linkPage(403, confirmHtml({ lms: info.lms, displayName: info.displayName, kind: actor.person.kind, id: actor.id, ticket, csrf: typeof body.csrf === 'string' ? body.csrf : '', error: error.message }))
        return linkPage(error.status, noticeHtml('Nothing was linked', error.message))
      }
    }, { writes: true })
  }
  // The launching course, and what this person may do in it. The course in the address must be the one the launch named, at the same LMS
  // registration and deployment; any other is refused by the LMS policies, not by this handler.
  route('GET', '/v1/platform/lti/courses/:course', anyone, ({ actor }) => !actor.lti ? failure(404, 'NOT_AN_LTI_SESSION', 'This session did not start from a learning management system.') : respond(200, {
    course: { id: actor.lti.contextId, ...(actor.lti.contextLabel ? { label: actor.lti.contextLabel } : {}) },
    roles: [...actor.lti.ltiRoles],
    may: ltiAccess.mayDo(actor, ['view-course', 'read-course', 'read-own', 'deep-link']),
  }), { lti: { action: 'view-course', course: ({ params }) => params.course } })
  route('GET', '/v1/platform/lti/registrations', requireRole(PLATFORM_ROLES.ADMIN), () => respond(200, { registrations: ltiRegistrations.list(), toolKey: ltiKeys ? ltiKeys.status() : null }))

  // LMS people and their records (lti-links.js), for an institution administrator: who is linked, who is waiting, the trust setting per LMS.
  // Reasons are a fixed list, as for revoking a session, so no free text reaches the ledger. A link is by LMS subject, never by an address.
  const linkAdmin = (action) => {
    try { return action() } catch (error) {
      if (error instanceof LtiLinkError) return failure(error.status, error.code, error.message)
      throw error
    }
  }
  route('GET', '/v1/platform/lti/links', requireRole(PLATFORM_ROLES.ADMIN), () => respond(200, ltiLinks.list()))
  route('POST', '/v1/platform/lti/links', requireRole(PLATFORM_ROLES.ADMIN), ({ actor, body }) => linkAdmin(() => {
    const link = ltiLinks.approve({ subject: body.subject, kind: body.kind, id: body.id, reason: body.reason, actorId: actor.id })
    auditEvent('platform.lti_link_created', actor, [{ type: 'person', id: link.id }], { via: 'admin', kind: link.kind, reason: link.reason })
    return respond(201, { link })
  }), { writes: true })
  route('POST', '/v1/platform/lti/links/revoke', requireRole(PLATFORM_ROLES.ADMIN), ({ actor, body }) => linkAdmin(() => {
    const link = ltiLinks.revoke({ subject: body.subject, reason: body.reason, actorId: actor.id })
    auditEvent('platform.lti_link_revoked', actor, [{ type: 'person', id: link.id }], { kind: link.kind, reason: link.revokedReason })
    accessSessions.revoke(link.id, { actorId: actor.id, reason: 'compromised-account' })
    passkeys?.removeAll(link.id, { reason: 'compromised-account' })
    return respond(200, { link })
  }), { writes: true })
  route('PUT', '/v1/platform/lti/registrations/email-trust', requireRole(PLATFORM_ROLES.ADMIN), ({ actor, body }) => linkAdmin(() => {
    const setting = ltiLinks.setTrust({ issuer: body.issuer, clientId: body.clientId, enabled: body.enabled, domains: body.domains, emailOwnershipConfirmed: body.emailOwnershipConfirmed, actorId: actor.id })
    auditEvent('platform.lti_email_trust_changed', actor, [{ type: 'lti-registration', id: `${setting.issuer}#${setting.clientId}` }], { enabled: setting.enabled, domains: setting.domains.length })
    return respond(200, { trust: setting })
  }), { writes: true })

  route('POST', '/v1/platform/auth/revoke', requireRole(PLATFORM_ROLES.ADMIN), ({ actor, body }) => {
    if (typeof body.personId !== 'string' || !/^[A-Za-z0-9_.:|+-]{1,200}$/.test(body.personId) || !REVOCATION_REASONS.includes(body.reason)) return failure(400, 'REVOCATION_INVALID', 'Use a person id and offboarding, lost-device, compromised-account or credential-rotation as the reason.')
    const revocation = accessSessions.revoke(body.personId, { actorId: actor.id, reason: body.reason })
    passkeys?.removeAll(body.personId, { reason: body.reason })
    return respond(200, { revocation })
  }, { writes: true })

  // After a transient write failure: confirm every directory is writable, save what memory holds, and resume.
  // A ledger that fails verification is not cleared by this.
  route('POST', '/v1/platform/recover', requireRole(PLATFORM_ROLES.ADMIN), ({ actor }) => {
    if (!ledgerIntact) return failure(409, 'LEDGER_INTEGRITY', 'The audit ledger failed verification; that needs review, not a restart.')
    if (!storage.recover()) return failure(503, 'STORAGE_UNAVAILABLE', 'The record store is still not writable.')
    persistProposals()
    auditEvent('platform.recovered', actor, [{ type: 'platform', id: 'storage' }], {})
    return respond(200, { recovered: true, ledger: audit.verify(), writable: !storage.failed() })
  })

  // Profile ownership is resolved from the authenticated actor, never a body-supplied person id or audience.
  const profilePerson = (actor) => actor.kind === 'person' && (!actor.person || actor.person.status === 'matched')
    ? null : failure(403, 'PROFILE_PERSON_REQUIRED', 'A matched person must sign in.')
  const profileBody = (body, keys) => Object.keys(body).every(key => keys.includes(key))
  route('GET', '/v1/platform/profile', profilePerson, ({ actor }) => respond(200, profiles.self(actor.id)))
  route('GET', '/v1/platform/profile/history', profilePerson, ({ actor }) => respond(200, { history: profiles.history(actor.id) }))
  route('PUT', '/v1/platform/profile', profilePerson, ({ actor, body }) => {
    if (!profileBody(body, ['changes', 'expectedVersion'])) return failure(400, 'PROFILE_BODY_INVALID', 'Send changes and expectedVersion only.')
    return respond(200, profiles.updateSelf(actor.id, body.changes, { actor, expectedVersion: body.expectedVersion }))
  }, { writes: true })
  route('GET', '/v1/platform/profiles/:person', profilePerson, ({ actor, params, query }) => {
    if (actor.id === params.person) return respond(200, profiles.self(actor.id))
    // The existing records authorization gates admission; visibility further narrows the returned fields.
    const unit = workUnits.find(unit => unit.workspaceId === 'records' && unit.id.endsWith('.transcript'))
    if (!unit) return failure(503, 'PROFILE_ACCESS_UNAVAILABLE', 'Record access is not configured.')
    // The view asked for is checked before the access is logged, so the student's access log never shows a read that was refused (7.4.2, F3).
    const legal = query.context === 'transcript'
    if (query.context && !['transcript', 'advising', 'proxy-portal'].includes(query.context)) return failure(400, 'PROFILE_CONTEXT_INVALID', 'Choose an available profile context.')
    if (legal && !hasRole(actor, 'registrar')) return failure(403, 'PROFILE_VIEW_DENIED', 'A legal-record view needs the registrar role.')
    const access = resolveSubject(actor, params.person, unit, query.accessReason)
    if (access.response) return access.response
    const proxy = hasRole(actor, PLATFORM_ROLES.PROXY)
    return respond(200, profiles.view(access.subject, { viewer: proxy ? 'proxy' : 'staff-with-need', context: proxy ? 'proxy-portal' : legal ? 'transcript' : 'advising' }))
  })
  route('PUT', '/v1/platform/profiles/:person/legal', requireRole('registrar', 'hr-office'), ({ actor, params, body }) => {
    if (!profileBody(body, ['changes', 'expectedVersion', 'evidenceRef'])) return failure(400, 'PROFILE_BODY_INVALID', 'Send changes, expectedVersion and an evidence reference only.')
    if (actor.kind !== 'person') return failure(403, 'PROFILE_PERSON_REQUIRED', 'A person must adopt the legal correction.')
    // Separation of duties: the office corrects other people's legal records, never the corrector's own (security review 7.4.2, F2).
    if (params.person === actor.id) return failure(403, 'SEPARATION_OF_DUTIES', 'Your own legal record is corrected by someone else in the office.')
    return respond(200, profiles.updateLegal(params.person, body.changes, { actor, writer: hasRole(actor, 'hr-office') ? 'hr' : 'registrar', expectedVersion: body.expectedVersion, evidenceRef: body.evidenceRef }))
  }, { writes: true })

  // Who has looked at my record: every staff and proxy access entry that names me, with who, what, and why.
  // A proxy's reason is the purpose the student signed.
  route('GET', '/v1/platform/access-log', anyone, ({ actor, query }) => respond(200, { accesses: accessEntriesOf(actor.id).slice(-intParam(query.limit, 100, MAX_PAGE)) }))

  // Access reports (8.27.33): a student challenges one entry of their own log; the privacy office (access administrator) decides it.
  // The student reads only their own reports. The deciding role sees the one reported entry and the student's note, never another person's record.
  route('GET', '/v1/platform/access-reports', anyone, ({ actor }) => respond(200, {
    reports: accessReports.listFor(actor.id),
    ...(hasRole(actor, ...ACCESS_REPORT_DECIDERS) ? { queue: accessReports.queue(actor.id) } : {}),
  }))
  route('POST', '/v1/platform/access-reports', requireRole('student'), ({ actor, body }) => respond(201, { report: accessReports.file(actor.id, { entryId: body.entryId, note: body.note }) }), { writes: true })
  route('POST', '/v1/platform/access-reports/:id/decide', requireRole(...ACCESS_REPORT_DECIDERS), ({ actor, params, body }) => respond(200, { report: accessReports.decide(actor.id, params.id, { decision: body.decision, rationale: body.rationale }) }), { writes: true })

  /** The registered unit's gateway check (published access policy and workspace scope) for a request on the student's own route; null when allowed. */
  const supportGate = (actor, unitId, channel) => { const gate = gatewayCheck(actor, workUnits.find((unit) => unit.id === unitId), channel); return gate.allowed ? null : failure(403, gate.code, gate.reason) }
  // Support appointments (8.27.30): server-held slots, and a governed booking, reschedule and cancel the student confirms and the owning staff role decides.
  // A student reads only their own appointments and only the slots nobody holds; staff see what waits for their kind of support.
  // The slot read answers through the registered work unit's gate (access policy, role, audit) and keeps this route's shape.
  route('GET', '/v1/platform/support-slots', requireRole('student'), async ({ actor, query, channel }) => {
    const read = await performRead(workUnits.find((unit) => unit.id === SLOTS_UNIT), { actor, channel, query, body: {} })
    return read.status === 200 ? respond(200, read.body.data) : read
  })
  route('GET', '/v1/platform/support-appointments', anyone, ({ actor }) => respond(200, {
    appointments: hasRole(actor, 'student') ? supportAppointments.listFor(actor.id) : [],
    ...(hasRole(actor, ...SUPPORT_DECIDERS) ? { queue: supportAppointments.queue(actor.roles ?? [], actor.id) } : {}),
  }))
  route('POST', '/v1/platform/support-appointments', requireRole('student'), ({ actor, body, channel }) => supportGate(actor, BOOKING_UNIT, channel) ?? respond(201, { appointment: supportAppointments.book(actor.id, { type: body.type, slotId: body.slotId, confirmed: body.confirmed }) }), { writes: true })
  route('POST', '/v1/platform/support-appointments/:id/reschedule', requireRole('student'), ({ actor, params, body, channel }) => supportGate(actor, RESCHEDULE_UNIT, channel) ?? respond(202, { appointment: supportAppointments.reschedule(actor.id, params.id, { slotId: body.slotId, confirmed: body.confirmed }) }), { writes: true })
  route('POST', '/v1/platform/support-appointments/:id/cancel', requireRole('student'), ({ actor, params, body, channel }) => supportGate(actor, CANCEL_UNIT, channel) ?? respond(202, { appointment: supportAppointments.cancel(actor.id, params.id, { confirmed: body.confirmed }) }), { writes: true })
  route('POST', '/v1/platform/support-appointments/:id/decide', requireRole(...SUPPORT_DECIDERS), ({ actor, params, body }) => respond(200, { appointment: supportAppointments.decide(actor.id, actor.roles ?? [], params.id, { decision: body.decision, confirmed: body.confirmed, reason: body.reason }) }), { writes: true })

  // authorizations: the student signs one for a parent, guardian or sponsor; the proxy can see what they were given
  route('GET', '/v1/platform/authorizations', anyone, ({ actor }) => respond(200, {
    given: authorizations.listGiven(actor.id), received: authorizations.listReceived(actor.id), coverable: authorizations.coverable(),
  }))
  // The student is always the signed-in actor; a body cannot name another student, and a proxy cannot sign for anyone.
  route('POST', '/v1/platform/authorizations', requireRole('student'), ({ actor, body }) => respond(201, { authorization: authorizations.create(actor.id, body) }), { writes: true })
  route('POST', '/v1/platform/authorizations/:id/withdraw', requireRole('student'), ({ actor, params }) => respond(200, { authorization: authorizations.withdraw(params.id, actor.id) }), { writes: true })

  // assignments: which students a caseload role (advisor, coach, clinician) works with. The registrar or an administrator
  // sets them, never for themselves; anyone can see their own.
  const ASSIGNERS = ['registrar', PLATFORM_ROLES.ADMIN]
  route('GET', '/v1/platform/assignments', anyone, ({ actor, query }) => {
    const managing = hasRole(actor, ...ASSIGNERS)
    const list = assignments.list({ staffId: managing ? text(query.staffId, 128) || undefined : actor.id })
    return respond(200, { assignments: list.slice(-intParam(query.limit, 100, MAX_PAGE)), counts: assignments.counts() })
  })
  route('POST', '/v1/platform/assignments', requireRole(...ASSIGNERS), ({ actor, body }) => respond(201, {
    assignments: assignments.assign({ actor, staffId: body.staffId, studentIds: body.studentIds, programCode: body.programCode, endsAt: body.endsAt }),
  }), { writes: true })
  route('POST', '/v1/platform/assignments/:id/end', requireRole(...ASSIGNERS), ({ actor, params }) => respond(200, { assignment: assignments.end(params.id, actor) }), { writes: true })

  route('GET', '/v1/platform/work-units', anyone, () => respond(200, {
    workUnits: workUnits.map((unit) => {
      const status = unitServedStatus(unit, { readHandlers })
      return {
        id: unit.id, workspaceId: unit.workspaceId, label: unit.label, effect: unit.effect, method: unit.api.method, path: unit.api.path,
        status, implemented: status === 'served',
      }
    }),
  }))

  // Speech or text to the service it is for. The platform builds the list of services (the ones this person's role can reach);
  // the model only picks from it, and the pick is a suggestion: calling the service still goes through its own route and policy.
  // What goes to a model is gated on the caller's own consent: text on ai-context:guidance, audio also on ai-context:voice.
  route('GET', '/v1/platform/ai', requireRole(PLATFORM_ROLES.ADMIN, PLATFORM_ROLES.AUDITOR), () => respond(200, { ...modelGateway.status(), masking: masking.status() }))
  route('POST', '/v1/platform/ai/route', anyone, async ({ actor, body, channel }) => {
    const held = new Set(consent.scopesFor(actor.id))
    const hasAudio = body.audio !== undefined && body.audio !== null
    if (hasAudio && !held.has('ai-context:voice')) {
      return failure(409, 'CONSENT_REQUIRED', 'Voice needs your consent before audio is sent to a speech model.', { requiredConsents: ['ai-context:voice'] })
    }
    const reachable = workUnits.filter((unit) => gatewayCheck(actor, unit, channel).allowed)
    const requestedAll = body?.catalogScope === 'all-workspaces'
    const canBrowseAll = hasRole(actor, PLATFORM_ROLES.ADMIN, PLATFORM_ROLES.POLICY_AUTHOR)
    const catalogUnits = requestedAll && canBrowseAll ? workUnits : reachable
    const done = await modelGateway.route({
      text: typeof body.text === 'string' ? body.text : undefined,
      audio: hasAudio ? body.audio : undefined,
      mime: body.mime,
      language: body.language,
      catalog: catalogUnits.map((unit) => ({ id: unit.id, label: unit.label, effect: unit.effect, examples: unit.examples })),
      useModel: held.has('ai-context:guidance'),
    })
    if (!done.ok) {
      const status = done.code === 'AI_INPUT_INVALID' ? 400 : done.code === 'AI_NOT_CONFIGURED' ? 501 : 503
      return failure(status, done.code, done.message)
    }
    const reading = done.data.understanding
    const chosen = catalogUnits.find((unit) => unit.id === reading.workUnitId)
    // Who asked, how, and what was chosen are recorded, and so is what left the building: whether a model was called
    // and in what form. What was said is not recorded.
    // A model that was tried and failed still received the request, so this counts attempts, not the answer's source.
    const reached = (leg) => Boolean(leg?.attempts?.some((attempt) => !attempt.skipped))
    const sent = [reached(done.route.transcribe) && 'audio', reached(done.route.understand) && 'text'].filter(Boolean)
    auditEvent('platform.ai_routed', actor, [{ type: 'person', id: actor.id }], {
      input: hasAudio ? 'speech' : 'text', source: reading.source, workUnitId: chosen?.id ?? null,
      connection: done.route.understand.connection, fallbackUsed: Boolean(done.route.understand.fallbackUsed || done.route.transcribe?.fallbackUsed),
      egress: { sent, consentScopes: [...held].filter((scope) => scope.startsWith('ai-context:')).sort() },
    })
    return respond(200, {
      transcript: done.data.transcript,
      source: reading.source,
      confidence: reading.confidence,
      service: chosen ? { workUnitId: chosen.id, label: chosen.label, effect: chosen.effect, method: chosen.api.method, path: chosen.api.path, ...(chosen.effect === 'read' && readParametersFor(chosen.id).length ? { parameters: readParametersFor(chosen.id), parameterContract: CONTEXTUAL_READ_VERSION } : {}) } : null,
      candidate: reading.candidate && catalogUnits.some((unit) => unit.id === reading.candidate) ? reading.candidate : null,
      clarify: reading.clarify,
      modelUsed: reading.source === 'model',
    })
  }, { writes: true })

  // Explain this screen (step 8.2.66). The sources are the read services this person's role may reach, chosen here and never by the page;
  // the model sees only the screen name, those labels and the closed list of the person's own facts (explain-facts.js), writes a short explanation and names the sources it used. It changes nothing.
  // Like routing, it needs the caller's ai-context:guidance consent. Who asked, which screen and which sources are audited, not the text.
  route('POST', '/v1/platform/ai/explain', anyone, async ({ actor, body, channel }) => {
    if (!consent.scopesFor(actor.id).includes('ai-context:guidance')) {
      return failure(409, 'CONSENT_REQUIRED', 'An explanation needs your consent before the screen name and the services you can read are sent to a model.', { requiredConsents: ['ai-context:guidance'] })
    }
    const screenId = typeof body?.route === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(body.route) ? body.route : null
    const screen = typeof body?.screen === 'string' ? body.screen.trim().slice(0, 80) : ''
    if (!screenId || !screen) return failure(400, 'AI_INPUT_INVALID', 'Send the screen id and its name.')
    const readable = workUnits.filter((unit) => unit.effect === 'read' && gatewayCheck(actor, unit, channel).allowed)
    // The units that can give values come first, so the model's short list of sources always includes them.
    const sources = [...readable].sort((a, b) => Number(Object.hasOwn(EXPLAIN_FACTS, b.id)) - Number(Object.hasOwn(EXPLAIN_FACTS, a.id))).map((unit) => ({ id: unit.id, label: unit.label }))
    if (!sources.length) return failure(409, 'EXPLAIN_NO_SOURCES', 'There is nothing this role may read to explain the screen from.')
    // The person's own values: each listed read goes through the same governed read as the person's own request (role, subject, consent
    // and policy), and only the closed list of facts in explain-facts.js is taken from it, and only with the person's own consent.
    // A read that is refused, missing or empty adds no facts, and the source is still named.
    const held = consent.scopesFor(actor.id)
    const facts = [], factNames = [], withheldFacts = []
    for (const unit of readable.filter((item) => Object.hasOwn(EXPLAIN_FACTS, item.id))) {
      let response
      try { response = await performRead(unit, { actor, channel, query: {}, body: {} }) } catch { response = null }
      if (response?.status !== 200) continue
      const taken = factsFrom(unit.id, response.body?.data, held)
      if (taken.withheld) withheldFacts.push(unit.id)
      for (const fact of taken.facts) { facts.push({ source: unit.id, label: fact.label, value: fact.value }); factNames.push(`${unit.id}#${fact.name}`) }
    }
    const done = await modelGateway.explain({ screen, sources, facts, language: body.language === 'es-US' ? 'es-US' : 'en-US' })
    if (!done.ok) return failure(done.code === 'AI_INPUT_INVALID' ? 400 : done.code === 'AI_NOT_CONFIGURED' ? 501 : 503, done.code, 'The explanation is not available right now.')
    auditEvent('platform.ai_explained', actor, [{ type: 'person', id: actor.id }], {
      screen: screenId, sources: done.data.used.map((item) => item.id), facts: factNames, withheldFacts, connection: done.route.connection, fallbackUsed: Boolean(done.route.fallbackUsed),
      egress: { sent: ['screen-name', 'service-labels', ...(facts.length ? ['record-facts'] : [])], consentScopes: [...new Set(['ai-context:guidance', ...held.filter((scope) => facts.length && Object.values(EXPLAIN_FACTS).some((entry) => entry.consentScope === scope))])].sort() },
    })
    return respond(200, { explanation: done.data.text, sources: done.data.used, modelUsed: true })
  }, { writes: true })

  // Governed conversational catalog queries (step 8.83.5). The sentence becomes a proposed typed change to the search on screen, with
  // its sources; this route changes nothing, and every read in it is the governed read as the signed-in student or advisor. A model, when
  // used, sees the sentence without a name and the current search only, and only with the person's guidance consent (catalog-browse-assist.js).
  const BROWSE_SEARCH_UNIT = 'highered.catalog.course-search', BROWSE_DETAIL_UNIT = 'highered.catalog.course-detail', DEGREE_PROGRESS_UNIT = 'highered.academics.degree-progress'
  const browseAssist = createCatalogBrowseAssist({
    assist: createBrowseAssist({ complete: (request) => modelGateway.complete(request), rules: () => masking.rules() }),
    readBrowse: ({ actor, channel, unit, query }) => performRead(workUnits.find((item) => item.id === (unit === 'detail' ? BROWSE_DETAIL_UNIT : BROWSE_SEARCH_UNIT)), { actor, channel, query, body: {} }),
    readPlan: ({ actor, channel, learnerId }) => {
      const unit = workUnits.find((item) => item.id === DEGREE_PROGRESS_UNIT)
      return unit ? performRead(unit, { actor, channel, query: learnerId ? { subject: learnerId, accessReason: 'Catalog search help: read the selected student plan.' } : {}, body: {} }) : { status: 501, body: {} }
    },
    consentScopesFor: (personId) => consent.scopesFor(personId),
    retrieve: catalogRetrieval.configured ? async ({ query }) => {
      const { request, problem } = minimizeCatalogSearch({ query: redactText(query), limit: 3 })
      return problem ? { ok: false } : catalogRetrieval.search(request)
    } : null,
    audit: auditEvent,
  })
  route('POST', BROWSE_ASSIST_PATH, anyone, async ({ actor, body, channel }) => { const done = await browseAssist.handle({ actor, channel, body }); return respond(done.status, done.body) }, { writes: true })

  // A browser's whole AIRouter request, posted as the body and answered with AIRouter's reply as it is. The token is held here,
  // never by the page. The request is cut down to the allowlist and to the consent this person holds on the server (what the page
  // says it holds is ignored); a request that carries a protected record is refused outright rather than trimmed. What was said
  // is not recorded, only which fields were sent or withheld.
  const MAX_AUDITED_PATHS = 25
  const auditedPath = (path) => String(path).slice(0, 80)
  route('POST', '/v1/platform/ai/complete', anyone, async ({ actor, body }) => {
    if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length) return failure(400, 'AI_INPUT_INVALID', 'Send the AIRouter request as the body.')
    const { request: outbound, withheld, consentApplied } = minimizeAIRouterRequest(body, { consentScopes: consent.scopesFor(actor.id), rules: masking.rules() })
    const restricted = withheld.filter((item) => item.reason === 'protected_record').map((item) => auditedPath(item.path))
    if (restricted.length) {
      auditEvent('platform.ai_refused', actor, [{ type: 'person', id: actor.id }], { reason: 'restricted_field', paths: restricted.slice(0, MAX_AUDITED_PATHS), pathCount: restricted.length })
      return failure(422, 'RESTRICTED_FIELD', 'The request names a protected record, so nothing was sent.', { paths: restricted.slice(0, MAX_AUDITED_PATHS) })
    }
    // Who the request is about is the signed-in person, not whoever the page claims to be.
    if (outbound.clientProfile && outbound.clientProfile.id !== 'withheld') outbound.clientProfile = { ...outbound.clientProfile, id: actor.id }
    const done = await modelGateway.relay({ request: outbound })
    const reached = Boolean(done.route?.attempts?.some((attempt) => !attempt.skipped))
    if (done.ok || reached) {
      auditEvent('platform.ai_completed', actor, [{ type: 'person', id: actor.id }], {
        operation: typeof outbound.operation === 'string' ? outbound.operation.slice(0, 60) : null,
        task: typeof outbound.task === 'string' ? outbound.task.slice(0, 60) : null,
        outcome: done.ok ? 'answered' : 'failed',
        connection: done.route?.connection ?? null,
        egress: { sent: ['text'], consentScopes: [...consentApplied].sort() },
        withheld: withheld.slice(0, MAX_AUDITED_PATHS).map((item) => ({ path: auditedPath(item.path), reason: item.reason })),
        withheldCount: withheld.length,
      })
    }
    if (!done.ok) return failure(done.code === 'AI_INPUT_INVALID' ? 400 : done.code === 'AI_NOT_CONFIGURED' ? 501 : 503, done.code, done.message)
    return respond(200, done.data)
  }, { writes: true })

  // Catalog retrieval through Query. The token is held here; the browser sends its platform session only. Discovery sends
  // nothing about the person. A search sends the person's question, so it needs the guidance consent they hold on the server,
  // is masked for identifiers and is cut down to the allowlist. Refusals and outcomes are audited without the question.
  const retrievalFailure = (done) => done.code === 'NOT_CONFIGURED'
    ? failure(501, 'CATALOG_RETRIEVAL_NOT_CONFIGURED', 'Catalog retrieval is not set up on this platform.')
    : failure(done.code === 'UPSTREAM_TIMEOUT' ? 504 : 502, 'CATALOG_RETRIEVAL_UNAVAILABLE', 'The catalog retrieval service did not answer. Try again.')
  route('GET', '/v1/platform/catalog-knowledge/documents', anyone, async () => {
    const done = await catalogRetrieval.documents()
    return done.ok ? respond(200, { documents: done.documents }) : retrievalFailure(done)
  })
  route('POST', '/v1/platform/catalog-knowledge/search', anyone, async ({ actor, body }) => {
    const { request, problem, withheld } = minimizeCatalogSearch(body)
    if (problem) {
      auditEvent('platform.catalog_retrieval_refused', actor, [{ type: 'person', id: actor.id }], { reason: problem, withheld })
      return failure(400, problem, 'Send a catalog question of up to 500 characters, with optional document ids.')
    }
    if (!catalogRetrieval.configured) return retrievalFailure({ code: 'NOT_CONFIGURED' })
    const held = new Set(consent.scopesFor(actor.id))
    if (!held.has(CATALOG_SEARCH_CONSENT)) {
      auditEvent('platform.catalog_retrieval_refused', actor, [{ type: 'person', id: actor.id }], { reason: 'consent_required', consentScope: CATALOG_SEARCH_CONSENT, withheld })
      return failure(403, 'CONSENT_REQUIRED', 'Turn on guidance in your AI settings to search the catalog with your question.', { consentScope: CATALOG_SEARCH_CONSENT })
    }
    const masked = redactText(request.query)
    const done = await catalogRetrieval.search({ ...request, query: masked })
    auditEvent('platform.catalog_retrieval_completed', actor, [{ type: 'person', id: actor.id }], {
      outcome: done.ok ? 'answered' : done.code, resultCount: done.ok ? done.results.length : 0, masked: masked !== request.query,
      documentScoped: Boolean(request.documentIds), withheld, egress: { sent: ['text'], consentScopes: [CATALOG_SEARCH_CONSENT] },
    })
    return done.ok ? respond(200, { results: done.results }) : retrievalFailure(done)
  }, { writes: true })

  // campus maps (step 5.3.5): layers and features are filtered by the caller's roles before they leave; a restricted layer
  // answers like an unknown one. Searching near a point needs the caller's own location consent. Layer reads and refusals
  // are audited by campus, layer and outcome, never by coordinates. Every answer says when the data is simulated.
  const CAMPUS_MESSAGES = {
    CAMPUS_NOT_FOUND: 'There is no campus map with that id.',
    LAYER_NOT_FOUND: 'There is no layer with that id on this campus for your role.',
    NEAR_INVALID: 'Send near as latitude,longitude.',
    RADIUS_INVALID: 'Send radius as whole metres from 1 to 2000.',
    CONSENT_REQUIRED: 'Turn on precise location in your settings to search near a place.',
  }
  const campusFailure = (done) => failure(done.status, done.code, CAMPUS_MESSAGES[done.code] ?? 'The campus map could not be read.', done.code === 'CONSENT_REQUIRED' ? { consentScope: LOCATION_CONSENT } : undefined)
  route('GET', '/v1/platform/campus-maps', anyone, async () => respond(200, (await campusMaps.campuses()).body))
  route('GET', '/v1/platform/campus-maps/:campus', anyone, async ({ actor, params }) => {
    const done = await campusMaps.campus(params.campus, actor.roles)
    return done.status === 200 ? respond(200, done.body) : campusFailure(done)
  })
  route('GET', '/v1/platform/campus-maps/:campus/layers/:layer', anyone, async ({ actor, params, query }) => {
    const done = await campusMaps.layer(params.campus, params.layer, actor.roles, parseNear(query ?? {}), consent.scopesFor(actor.id))
    if (done.audit) {
      const where = { campus: params.campus, layer: params.layer }
      if (done.status === 200) auditEvent('platform.campus_map_read', actor, [{ type: 'person', id: actor.id }], { ...where, ...done.audit })
      else auditEvent('platform.campus_map_refused', actor, [{ type: 'person', id: actor.id }], { ...where, reason: done.audit.refused })
    }
    return done.status === 200 ? respond(200, done.body) : campusFailure(done)
  })

  // reports: design, save and run a report. A model may draft the definition only with the author's guidance consent and only from
  // the sentence (identifiers masked); publishing and subscribing are work-unit proposals, executed by the report action handlers
  // after the policy and a data steward's approval, never by a route here.
  if (reportHost) {
    const REPORT_AUTHORS = ['institutional-research', PLATFORM_ROLES.ADMIN]
    const REPORT_VIEWERS = [...REPORT_AUTHORS, PLATFORM_ROLES.DATA_STEWARD]
    const MAX_QUESTION = 600
    const seesAll = (actor) => hasRole(actor, PLATFORM_ROLES.DATA_STEWARD, PLATFORM_ROLES.ADMIN)
    const reportFailure = (result) => failure(
      result.code === 'storage_unavailable' ? 503 : result.code === 'dataset_unavailable' ? 409 : 422,
      result.code === 'storage_unavailable' ? 'REPORT_STORE_UNAVAILABLE' : result.code === 'dataset_unavailable' ? 'REPORT_DATA_NOT_LOADED' : 'REPORT_INVALID',
      result.errors?.[0] || 'The report could not be used.', { problems: result.errors || [] },
    )
    const visibleTo = (actor, id) => {
      const found = reportHost.get(id)
      return found.ok && (found.report.owner === actor.id || seesAll(actor)) ? found.report : null
    }

    route('POST', '/v1/platform/reports/design', requireRole(...REPORT_AUTHORS), async ({ actor, body }) => {
      const question = text(body.question, MAX_QUESTION)
      if (question.length < 8) return failure(400, 'REPORT_QUESTION_INVALID', 'Describe the report in a sentence.')
      const held = new Set(consent.scopesFor(actor.id))
      const useModel = held.has('ai-context:guidance') && (modelGateway.status().coverage?.complete?.length ?? 0) > 0
      const designed = await reportHost.design({
        question: redactText(question, { rules: masking.rules() }),
        propose: useModel ? asProposer(modelGateway) : null,
        timezone: typeof body.timezone === 'string' ? body.timezone : undefined,
      })
      auditEvent('platform.report_designed', actor, [{ type: 'person', id: actor.id }], {
        status: designed.status, source: designed.source ?? 'rules', attempts: designed.attempts ?? 0, kind: designed.kind ?? null, preferredModel: designed.preferredModel ?? null,
        egress: { sent: useModel ? ['text'] : [], consentScopes: [...held].filter((scope) => scope.startsWith('ai-context:')).sort() },
      })
      return respond(200, { design: designed, modelUsed: designed.source === 'model' })
    }, { writes: true })

    route('GET', '/v1/platform/reports', requireRole(...REPORT_VIEWERS), ({ actor }) => respond(200, { reports: reportHost.list({ owner: seesAll(actor) ? null : actor.id }) }))
    route('GET', '/v1/platform/reports/:id', requireRole(...REPORT_VIEWERS), ({ actor, params }) => {
      const report = visibleTo(actor, params.id)
      return report ? respond(200, { report }) : failure(404, 'REPORT_NOT_FOUND', 'No such report.')
    })
    route('POST', '/v1/platform/reports', requireRole(...REPORT_AUTHORS), ({ actor, body }) => {
      const source = ['model', 'rules', 'manual'].includes(body.designer?.source) ? body.designer.source : 'manual'
      const saved = reportHost.saveDraft({
        definition: body.definition, author: actor.id, designer: { source }, id: typeof body.id === 'string' ? body.id : null,
      })
      if (!saved.ok) return reportFailure(saved)
      auditEvent('platform.report_saved', actor, [{ type: 'report', id: saved.report.id }], { version: saved.report.version, fingerprint: saved.report.fingerprint, source })
      return respond(201, { report: saved.report })
    }, { writes: true })
    route('POST', '/v1/platform/reports/:id/run', requireRole(...REPORT_VIEWERS), ({ actor, params }) => {
      if (!visibleTo(actor, params.id)) return failure(404, 'REPORT_NOT_FOUND', 'No such report.')
      const result = reportHost.runNow({ id: params.id })
      if (!result.ok) return reportFailure(result)
      auditEvent('platform.report_run', actor, [{ type: 'report', id: params.id }], { trigger: 'manual', stale: Boolean(result.stale) })
      return respond(200, { result })
    }, { writes: true })
  }

  // state: a person's own preferences and hand-offs, kept across devices; the key must be in the storage registry
  route('GET', '/v1/platform/state', anyone, ({ actor }) => respond(200, { actorId: actor.id, entries: state.list(actor.id) }))
  route('PUT', '/v1/platform/state/:key', anyone, ({ actor, params, body }) => {
    if (!Object.hasOwn(body, 'value')) return failure(400, 'STATE_VALUE_INVALID', 'Send a value, or null to delete.')
    return respond(200, { entry: state.put(actor.id, params.key, body).entry })
  }, { writes: true })

  // consent: self-service only
  // The person's own history rides with their current choices: each grant and withdrawal the ledger holds for them, newest first (8.27.33).
  const consentHistoryOf = (personId) => audit.entries()
    .filter((entry) => ['consent.granted', 'consent.withdrawn'].includes(entry.event?.type) && entry.event.entityRefs?.some((ref) => ref.type === 'person' && ref.id === personId))
    .flatMap((entry) => (entry.event.payload?.scopes ?? []).map((scope) => ({ at: entry.event.at, scope, enabled: entry.event.type === 'consent.granted' })))
    .reverse().slice(0, 50)
  route('GET', '/v1/platform/consent', anyone, ({ actor }) => respond(200, { ...consent.get(actor.id), history: consentHistoryOf(actor.id) }), { lti: { action: 'self' } })
  route('PUT', '/v1/platform/educator/grades/:id', requireRole('educator'), ({ actor, params, body }) => respond(200, educatorGrades.write(actor.id, { classId: params.id, entries: body.entries, source: 'educator', assignmentId: body.assignmentId })), { writes: true })
  route('POST', '/v1/platform/educator/grades/:id/assignments', requireRole('educator'), ({ actor, params, body }) => respond(201, educatorGrades.addAssignment(actor.id, { classId: params.id, title: body.title })), { writes: true })
  route('GET', '/v1/platform/educator/lms', requireRole('educator'), ({ actor }) => respond(200, lmsImport.status(actor.id, lmsNotConnected)))
  // Grades from the learning management system: stage for review, then the instructor confirms row by row.
  route('POST', '/v1/platform/educator/lms/:id/file', requireRole('educator'), ({ actor, params, body }) => respond(200, lmsImport.stageFile(actor.id, { classId: params.id, kind: body.kind, csv: body.csv })), { writes: true })
  route('POST', '/v1/platform/educator/lms/:id/api', requireRole('educator'), async ({ actor, params }) => respond(200, await lmsImport.stageApi(actor.id, { classId: params.id })), { writes: true })
  route('POST', '/v1/platform/educator/lms/:id/confirm', requireRole('educator'), ({ actor, params, body }) => respond(200, lmsImport.confirm(actor.id, { classId: params.id, importId: body.importId, confirm: body.confirm })), { writes: true })
  // An export discloses education records: the instructor states a reason, only their own classes are allowed, and it is audited.
  route('POST', '/v1/platform/educator/grades/:id/export', requireRole('educator'), ({ actor, params, body }) => respond(200, educatorGrades.exportCsv(actor.id, { classId: params.id, assignmentId: body.assignmentId, reason: body.reason })), { writes: true })
  // The registrar's decision view: each waiting finalize or unlock request with the class's grade summary and what changed since the last decision.
  route('GET', '/v1/platform/educator/grade-requests', requireRole('registrar'), ({ actor }) => {
    const gradeStep = (record) => record.steps.find((step) => [FINALIZE_UNIT, UNLOCK_UNIT].includes(step.workUnitId) && classById(step.payload?.classId))
    const all = proposals.list().filter(gradeStep)
    const requests = all.filter((record) => record.status === 'awaiting_approval' && canSeeProposal(actor, record)).map((record) => {
      const step = gradeStep(record), classId = step.payload.classId
      const decidedBefore = all.filter((other) => other.id !== record.id && gradeStep(other).payload.classId === classId)
        .flatMap((other) => other.history.filter((entry) => ['approved', 'rejected', 'executed'].includes(entry.status)).map((entry) => entry.at)).sort().at(-1) ?? null
      return { id: record.id, kind: step.workUnitId === FINALIZE_UNIT ? 'finalize' : 'unlock', status: record.status, revision: revisionOf(record), createdAt: record.createdAt, requestedBy: requesterOf(record), ...educatorGrades.decisionSummary(classId, decidedBefore) }
    })
    return respond(200, { requests })
  })
  // Required-course capacity (8.23.19): seats from the published sections, a forecast and graduating needs only when a host supplied them. Counts only; no student is named.
  route('GET', '/v1/platform/registrar/course-capacity', requireRole('registrar'), ({ query }) => {
    const inputs = capacityInputs() ?? {}
    return respond(200, courseCapacity({ sectionRows: imports.datasetRows('sections'), enrollmentRows: imports.datasetRows('enrollments'), term: typeof query?.term === 'string' ? query.term : null, forecast: inputs.forecast ?? null, needs: inputs.needs ?? null }))
  })
  // The registrar's attention items from the events the platform recorded (8.23.24). Counts only; no student is named, and the read says which event families it could not evaluate.
  route('GET', '/v1/platform/registrar/attention', requireRole('registrar'), ({ actor }) => {
    const known = new Set([...ATTENTION_FAMILIES.map((family) => family.type), REGISTRATION_EVENT_TYPES.holdRemoved])
    const out = attentionOf(audit.entries().map((entry) => entry.event).filter((event) => known.has(event.type)), { now: Date.parse(now()) })
    auditEvent('platform.registrar_attention_read', actor, [], { items: out.items.length })
    return respond(200, out)
  })
  // Projection of a proposed academic-rule change for the Provost (8.16.9). Counts only; no student is named.
  route('GET', '/v1/platform/provost/policy-impact', requireRole('executive'), ({ query }) => {
    const checked = validatePolicyChange(query)
    if (checked.error) return failure(400, checked.error.code, checked.error.message)
    const out = policyImpact({ change: checked.change, sectionRows: imports.datasetRows('sections'), enrollmentRows: imports.datasetRows('enrollments'), term: typeof query?.term === 'string' ? query.term : null })
    return out.error ? failure(404, out.error.code, out.error.message) : respond(200, out)
  })
  // The students a proposed change would affect, for the registrar who received the request (8.16.10). Named, so it is the registrar's alone.
  route('GET', '/v1/platform/registrar/policy-impact/students', requireRole('registrar'), ({ actor, query }) => {
    const checked = validatePolicyChange(query)
    if (checked.error) return failure(400, checked.error.code, checked.error.message)
    const out = policyImpact({ change: checked.change, sectionRows: imports.datasetRows('sections'), enrollmentRows: imports.datasetRows('enrollments'), term: typeof query?.term === 'string' && query.term ? query.term : null, withStudents: true })
    if (out.error) return failure(404, out.error.code, out.error.message)
    auditEvent('platform.policy_impact_list_read', actor, [], { course: checked.change.courseId })
    return respond(200, { change: out.change, term: out.term, label: out.label, students: out.students ?? null, count: out.affected.value, reason: out.affected.reason ?? null })
  })
  route('PUT', '/v1/platform/consent', anyone, ({ actor, body }) => {
    const done = consent.set(actor.id, body.scopes)
    // Withdrawing the agreement to keep preferences on the account deletes the stored copy, whichever way it was withdrawn.
    if (done.withdrawn.includes(ACCOUNT_PREFERENCES_SCOPE)) accountPreferences.remove(actor.id)
    return respond(200, done)
  }, { writes: true, lti: { action: 'self' } })

  // A person's display and notification choices kept on their account (step 8.27.48). The person is the signed-in actor and nothing in the
  // request names another. Saving is the person's agreement (recorded as consent); reading needs that agreement to still hold; removing
  // withdraws it and deletes the copy. Nothing outside the closed shape is accepted.
  const accountPreferencesFor = (actor) => (actor.kind === 'person' ? null : failure(403, 'ACCOUNT_PREFERENCES_PERSON_REQUIRED', 'A signed-in person keeps their own preferences.'))
  route('GET', '/v1/platform/account-preferences', accountPreferencesFor, ({ actor }) => {
    const held = consent.scopesFor(actor.id).includes(ACCOUNT_PREFERENCES_SCOPE) ? accountPreferences.get(actor.id) : null
    return respond(200, { kept: held !== null, ...(held ?? {}) })
  })
  route('PUT', '/v1/platform/account-preferences', accountPreferencesFor, ({ actor, body }) => {
    if (!body || typeof body !== 'object' || Object.keys(body).some((key) => key !== 'preferences')) return failure(400, 'ACCOUNT_PREFERENCES_INVALID', 'Send preferences only.')
    try {
      const saved = accountPreferences.set(actor.id, body.preferences)
      consent.set(actor.id, [...consent.scopesFor(actor.id), ACCOUNT_PREFERENCES_SCOPE])
      return respond(200, { kept: true, ...saved })
    } catch (error) {
      if (error instanceof AccountPreferencesError) return failure(error.status, error.code, error.message)
      throw error
    }
  }, { writes: true, lti: { action: 'self' } })
  route('DELETE', '/v1/platform/account-preferences', accountPreferencesFor, ({ actor }) => {
    const removed = accountPreferences.remove(actor.id)
    consent.set(actor.id, consent.scopesFor(actor.id).filter((scope) => scope !== ACCOUNT_PREFERENCES_SCOPE))
    return respond(200, { kept: false, removed })
  }, { writes: true, lti: { action: 'self' } })

  // The request types the college published (8.10.20). A student reads only the active ones; the administrator reads and publishes the whole list.
  route('GET', '/v1/platform/request-types', requireRole('student', PLATFORM_ROLES.ADMIN), ({ actor }) => {
    const whole = hasRole(actor, PLATFORM_ROLES.ADMIN)
    return respond(200, whole ? requestTypes.all() : { types: requestTypes.active() }, { 'cache-control': 'no-store' })
  })
  route('PUT', '/v1/platform/request-types', requireRole(PLATFORM_ROLES.ADMIN), ({ actor, body }) => {
    if (!body || typeof body !== 'object' || Object.keys(body).some((key) => key !== 'types')) return failure(400, 'REQUEST_TYPES_INVALID', 'Send types only.')
    try {
      return respond(200, requestTypes.publish(body.types, actor.id))
    } catch (error) {
      if (error instanceof RequestTypesError) return failure(error.status, error.code, error.message)
      throw error
    }
  }, { writes: true })

  // Service tickets (8.10.19): a student raises one; only that student and the owning office read it. No model or agent route reaches it (G-006).
  const ticketRoute = (run) => (context) => {
    try { return run(context) } catch (error) {
      if (error instanceof ServiceTicketError) return failure(error.status, error.code, error.message)
      throw error
    }
  }
  const NO_STORE = { 'cache-control': 'no-store' }
  route('GET', '/v1/platform/service-tickets', anyone, ticketRoute(({ actor }) => respond(200, {
    tickets: hasRole(actor, 'student') ? serviceTickets.listOwn(actor) : [],
    ...(hasRole(actor, ...serviceTickets.staffRoles()) ? { queue: serviceTickets.queue(actor) } : {}),
    retentionMonths: serviceTickets.settings().retentionMonths,
  }, NO_STORE)))
  route('POST', '/v1/platform/service-tickets', requireRole('student'), ticketRoute(({ actor, body }) => respond(201, { ticket: serviceTickets.create(actor, body) }, NO_STORE)), { writes: true, lti: { action: 'self' } })
  route('GET', '/v1/platform/service-tickets/:id', anyone, ticketRoute(({ actor, params }) => respond(200, { ticket: serviceTickets.read(actor, params.id) }, NO_STORE)))
  route('POST', '/v1/platform/service-tickets/:id/note', anyone, ticketRoute(({ actor, params, body }) => respond(200, { ticket: serviceTickets.note(actor, params.id, body?.text) }, NO_STORE)), { writes: true })
  route('POST', '/v1/platform/service-tickets/:id/close', anyone, ticketRoute(({ actor, params, body }) => respond(200, { ticket: serviceTickets.close(actor, params.id, body?.text) }, NO_STORE)), { writes: true })
  route('GET', '/v1/platform/service-ticket-settings', requireRole(PLATFORM_ROLES.ADMIN), () => respond(200, serviceTickets.settings(), NO_STORE))
  route('PUT', '/v1/platform/service-ticket-settings', requireRole(PLATFORM_ROLES.ADMIN), ticketRoute(({ actor, body }) => {
    if (!body || typeof body !== 'object' || Object.keys(body).some((key) => !['offices', 'retentionMonths'].includes(key))) return failure(400, 'SERVICE_TICKET_SETTINGS_INVALID', 'Send offices and retentionMonths only.')
    return respond(200, serviceTickets.configure(body, actor.id))
  }), { writes: true })

  // The student's ID card photo (8.27.58). Only the signed-in person's own copy; the reference it returns is what the card request carries.
  const idPhotoFor = (actor) => (actor.kind === 'person' ? null : failure(403, 'ID_PHOTO_PERSON_REQUIRED', 'A signed-in person keeps their own ID photo.'))
  const photoAnswer = (held) => (held ? { held: true, photoRef: held.ref, contentType: held.contentType, size: held.size, storedAt: held.storedAt, locked: held.locked } : { held: false })
  route('GET', '/v1/platform/id-photo', idPhotoFor, ({ actor }) => {
    const held = idPhotos.get(actor.id)
    return respond(200, { ...photoAnswer(held), ...(held ? { data: held.data } : {}) }, { 'cache-control': 'no-store' })
  })
  route('PUT', '/v1/platform/id-photo', idPhotoFor, ({ actor, body }) => {
    if (!body || typeof body !== 'object' || Object.keys(body).some((key) => !['contentType', 'data'].includes(key))) return failure(400, 'ID_PHOTO_INVALID', 'Send contentType and data only.')
    try {
      const saved = idPhotos.put(actor.id, body)
      return respond(201, { held: true, photoRef: saved.ref, contentType: saved.contentType, size: saved.size, storedAt: saved.storedAt, locked: false })
    } catch (error) {
      if (error instanceof IdPhotoError) return failure(error.status, error.code, error.message)
      throw error
    }
  }, { writes: true, lti: { action: 'self' } })
  route('DELETE', '/v1/platform/id-photo', idPhotoFor, ({ actor }) => {
    try {
      return respond(200, { held: false, removed: idPhotos.remove(actor.id) })
    } catch (error) {
      if (error instanceof IdPhotoError) return failure(error.status, error.code, error.message)
      throw error
    }
  }, { writes: true, lti: { action: 'self' } })

  // notifications: a person chooses how, where and when to be told (step 7.3.7). Consent for the channel is given through
  // the consent route above; a choice without that consent sends nothing.
  const notificationChoice = (personId) => ({
    preferences: notifier.preferences.get(personId), channels: NOTIFY_CHANNELS, consentScopes: NOTIFY_CONSENT_SCOPES,
    consentHeld: Object.values(NOTIFY_CONSENT_SCOPES).filter((scope) => consent.scopesFor(personId).includes(scope)),
  })
  route('GET', '/v1/platform/notifications/preferences', anyone, ({ actor }) => respond(200, notificationChoice(actor.id)))
  route('PUT', '/v1/platform/notifications/preferences', anyone, ({ actor, body }) => {
    notifier.preferences.set(actor.id, body, { roles: actor.roles })
    return respond(200, notificationChoice(actor.id))
  }, { writes: true })
  route('GET', '/v1/platform/notifications/inbox', anyone, ({ actor }) => { const notices = notifier.inbox(actor.id); return respond(200, { notices: notices.slice(-100), total: notices.length }) })
  route('POST', '/v1/platform/notifications/inbox/:id/read', anyone, ({ actor, params, body }) => {
    if (actor.kind !== 'person' || Object.keys(body).length) return failure(400, 'NOTIFICATION_INPUT_INVALID', 'Read receipts belong to the signed-in person and accept no other subject.')
    return respond(200, { notice: notifier.markRead(actor.id, params.id) })
  }, { writes: true })
  const NOTIFICATION_READERS = [PLATFORM_ROLES.ADMIN, PLATFORM_ROLES.AUDITOR]
  route('GET', '/v1/platform/notifications', requireRole(...NOTIFICATION_READERS), ({ query }) => respond(200, {
    providerConfigured: notifier.configured(), counts: notifier.counts(),
    messages: notifier.list({ status: text(query.status, 20) || undefined }).slice(-intParam(query.limit, 100, MAX_PAGE)),
  }))
  route('POST', '/v1/platform/notifications/run', requireRole(PLATFORM_ROLES.ADMIN), async () => {
    notifier.sweep()
    return respond(200, { notifications: await notifier.runDue(), counts: notifier.counts() })
  }, { writes: true })

  // events: the store answers who may read an event about a student (event-read-access.js)
  const eventStore = createEventReadAccess({
    log: events,
    workspaceRoles:(actor,workspace,subject)=>accessVerdict(actor?.kind?actor:{...actor,kind:'person'},workspace?{id:`event-feed:${workspace}`,workspaceId:workspace}:ACCESS_CONTROL_RESOURCES.find(unit=>unit.id==='platform.events-unclassified'),'inspect',{subject,assigned:assignments.covers(actor?.id,subject).ok,purpose:false}).roles||[],
    resolveSubscriber: (headers, { initial }) => {
      if (storage.failed() || !ledgerIntact) return null
      accessSessions.observe(headers)
      const identity = authenticator.authenticate(headers)
      if (!identity || identity.lti) return null // An LMS session has no event-stream action.
      const actor = resolvePerson(identity)
      return accessSessions.check(actor, identity, { touch: initial }).allowed ? actor : null
    },
    assignments,
    workspaces: privateWorkspaces,
    lookups: () => {
      const records = new Map(proposals.snapshot().map((record) => [record.id, record]))
      return {
        scopeOf: feedScope(),
        unitKnown: (id) => Boolean(workspaceOfUnit(id)),
        subjectOfProposal: (id) => records.get(id)?.intent?.subject?.id,
        workspaceOfUnit,
        workspacesOfProposal: (id) => (records.has(id) ? records.get(id).steps.map(workspaceOfStep) : []),
        approvalWorkspaces: (id, actor) => (records.has(id)
          ? records.get(id).approvalTasks.filter((task) => hasRole(actor, task.role, task.escalatedTo)).map((task) => workspaceOfUnit(task.workUnitId))
          : []),
      }
    },
  })
  route('POST', '/v1/platform/events', requireRole(PLATFORM_ROLES.SERVICE), ({ actor, body }) => {
    // Event types the platform itself writes cannot be reported by a service.
    const type = typeof body.type === 'string' ? body.type.trim() : ''
    if (!type) return failure(400, 'EVENT_INVALID', 'type must be a non-empty string.')
    if (RESERVED_EVENT_PREFIXES.some((prefix) => type.toLowerCase().startsWith(prefix))) return failure(400, 'EVENT_TYPE_RESERVED', 'That event type is written by the platform only.')
    // An event cannot be corrected once written and is read by auditors for years: identifiers, codes, counts and hashes
    // only, never prose. The refusal names the fields, not their values (event-payload.js).
    const checked = checkEventPayload(body.payload)
    if (!checked.ok) return failure(400, 'EVENT_PAYLOAD_REJECTED', 'An event payload carries identifiers, codes, counts and hashes, not free text or nested data.', { fields: checked.fields })
    const refs = cleanEntityRefs(body.entityRefs)
    if (!refs.ok) return failure(400, 'EVENT_INVALID', 'entityRefs must be a short list of { type, id } with plain identifiers.')
    // The service names the workspace the event belongs to; it is kept with the event as its workspace marker, which the
    // store reads to decide who may see it. Until declaration is required, an event about a person with none is counted.
    const about = subjectsOf({ entityRefs: refs.refs, payload: body.payload })
    const declared = privateWorkspaces.declare({ workspace: body.workspace, payload: body.payload, aboutSomeone: about.subjects.length > 0 || about.unresolved })
    if (!declared.ok) return failure(400, declared.code, declared.message, { fields: declared.fields })
    const event = createEvent({
      type,
      entityRefs: refs.refs,
      actor: { kind: 'system', id: actor.id }, // the reporting service, from the token
      at: now(), // server time, not the sender's
      payload: declared.payload,
    })
    const problems = validateEvent(event)
    if (problems.length) return failure(400, 'EVENT_INVALID', problems.join('; '))
    return respond(201, { seq: eventStore.append(event).seq, id: event.id, ...(declared.undeclared ? { undeclared: true, warning: { code: 'EVENT_WORKSPACE_UNDECLARED', field: 'workspace' } } : {}) })
  }, { writes: true })
  // Which workspaces are private, and whether an event about a person must name its workspace (workspace-registry.js).
  route('GET', '/v1/platform/workspaces/private', requireRole(PLATFORM_ROLES.ADMIN, PLATFORM_ROLES.AUDITOR), () => respond(200, {
    ...privateWorkspaces.describe(), undeclaredEvents: events.all({}).filter(isUndeclared).length,
  }))
  route('POST', '/v1/platform/workspaces/private', requireRole(PLATFORM_ROLES.ADMIN), ({ actor, body }) => respond(201, {
    workspace: privateWorkspaces.addPrivate({ actor, workspaceId: body.workspaceId, roles: body.roles }),
  }), { writes: true })
  route('PUT', '/v1/platform/workspaces/declaration', requireRole(PLATFORM_ROLES.ADMIN), ({ actor, body }) => respond(200, {
    declarationRequired: privateWorkspaces.setDeclarationRequired({ actor, required: body.required }),
  }), { writes: true })
  route('GET', '/v1/platform/events', requireRole(PLATFORM_ROLES.AUDITOR, PLATFORM_ROLES.ADMIN), ({ actor, query }) => {
    const entity = query.entityType && query.entityId ? { type: query.entityType, id: query.entityId } : undefined
    // Events about a student the reader may not see are not in the list at all; they are counted, not described.
    const { events: list, withheld } = eventStore.read({ actor, type: query.type || undefined, entity, until: query.until || undefined })
    // Events about a protected workspace are stubs unless the reader holds one of that workspace's roles.
    const scopeOf = feedScope()
    const shown = list.slice(-intParam(query.limit, 100, MAX_PAGE)).map((event) => {
      const workspaces = scopeOf(event)
      const projected = projectFeedEvent(event, { actor, workspaces, viewersOf })
      return { projected, workspaces, hidden: projected.restricted === true }
    })
    const protectedCounts = countHidden(shown)
    // The read is recorded as counts only, in the reader's own access log: who read the feed, how much, how much was withheld.
    auditEvent('access.event_feed_read', actor, [{ type: 'person', id: actor.id }], { returnedCount: shown.length, withheldCount: withheld, filtered: Boolean(entity || query.type || query.until) })
    return respond(200, { events: shown.map((item) => item.projected), total: list.length, ...(withheld && !entity ? { withheld } : {}), ...(Object.keys(protectedCounts).length ? { protectedCounts } : {}) })
  })

  route('GET','/v1/platform/access-policy',requireRole(PLATFORM_ROLES.ADMIN,PLATFORM_ROLES.POLICY_REVIEWER,PLATFORM_ROLES.AUDITOR),({actor})=>respond(200,institutionAccess.list(actor)))
  route('POST','/v1/platform/access-policy/drafts',requireRole(PLATFORM_ROLES.ADMIN),({actor,body})=>respond(201,{draft:institutionAccess.draft(actor,body)}),{writes:true})
  route('PUT','/v1/platform/access-policy/drafts/:id',requireRole(PLATFORM_ROLES.ADMIN),({actor,params,body})=>respond(200,{draft:institutionAccess.draft(actor,{...body,id:params.id})}),{writes:true})
  route('POST','/v1/platform/access-policy/drafts/:id/review',requireRole(PLATFORM_ROLES.ADMIN,PLATFORM_ROLES.POLICY_REVIEWER),({actor,params,body})=>respond(200,{draft:institutionAccess.review(actor,params.id,body)}),{writes:true})
  route('POST','/v1/platform/access-policy/drafts/:id/publish',requireRole(PLATFORM_ROLES.ADMIN),({actor,params,body})=>respond(200,{publication:institutionAccess.publish(actor,params.id,body)}),{writes:true})
  route('POST','/v1/platform/access-policy/revoke',requireRole(PLATFORM_ROLES.ADMIN),({actor,body})=>respond(200,{publication:institutionAccess.revoke(actor,body)}),{writes:true})

  // audit ledger
  route('GET', '/v1/platform/audit', requireRole(PLATFORM_ROLES.AUDITOR, PLATFORM_ROLES.ADMIN), ({ actor, query }) => {
    const after = intParam(query.after, 0, Number.MAX_SAFE_INTEGER)
    const scopeOf = feedScope()
    const shown = audit.entries().filter((entry) => entry.seq > after).slice(0, intParam(query.limit, 100, MAX_PAGE)).map((entry) => {
      const workspaces = scopeOf(entry.event)
      const projected = projectAuditEntry(entry, { actor, workspaces, viewersOf })
      return { projected, workspaces, hidden: projected.restricted === true }
    })
    const protectedCounts = countHidden(shown)
    return respond(200, { entries: shown.map((item) => item.projected), head: audit.head(), ...(Object.keys(protectedCounts).length ? { protectedCounts } : {}) })
  })
  route('GET', '/v1/platform/audit/verify', actor=>{if(hasRole(actor,PLATFORM_ROLES.AUDITOR,PLATFORM_ROLES.ADMIN))return null;const unit=ACCESS_CONTROL_RESOURCES[0],result=accessVerdict(actor,unit,'read',{subject:actor.id});return result.allowed?null:accessFailure(actor,unit,result)}, () => respond(200, verifyLedger()))

  // free text: kept outside the ledger by reference. A reader gets the text only if they could read what it belongs to;
  // an auditor or administrator gets what the ledger needs (kind, time, hash, whether it was redacted) and whether it still matches.
  const REDACTORS = [PLATFORM_ROLES.ADMIN, 'registrar']
  const ownerAllows = (actor, owner) => {
    if (owner?.type === 'person') return owner.id === actor.id
    if (owner?.type === 'proposal') {
      const record = proposals.snapshot().find((item) => item.id === owner.id)
      return Boolean(record) && canReadDetail(actor, record)
    }
    return false
  }
  const ownerWorkspaces = (owner) => {
    if (owner?.type !== 'proposal') return []
    const record = proposals.snapshot().find((item) => item.id === owner.id)
    return record ? protectedWorkspacesOf(record) : []
  }
  route('GET', '/v1/platform/free-text/:ref', anyone, ({ actor, params }) => {
    const held = freeText.describe(params.ref)
    if (!held) return failure(404, 'NOT_FOUND', 'No such entry.')
    if (ownerAllows(actor, held.owner)) {
      const { owner, ...rest } = held
      return respond(200, { entry: { ...rest, text: freeText.read(params.ref) } })
    }
    // Not the owner's reader: the audit readers see the entry's standing (not its owner or text), unless it belongs to a protected workspace.
    if (hasRole(actor, PLATFORM_ROLES.AUDITOR, PLATFORM_ROLES.ADMIN) && mayView(actor, ownerWorkspaces(held.owner), viewersOf)) {
      const { owner, ...rest } = held
      return respond(200, { entry: { ...rest, integrity: freeText.verify(params.ref, held.hash).status } })
    }
    return failure(404, 'NOT_FOUND', 'No such entry.')
  })
  // Correcting or erasing what a record says. The text and its salt are deleted and the ledger gets a new entry saying who
  // did it and under which reason code; the entry that carried the reference is not touched, so the chain still verifies.
  route('POST', '/v1/platform/free-text/:ref/redact', requireRole(...REDACTORS), ({ actor, params, body }) => {
    const held = freeText.describe(params.ref)
    // Redaction destroys text and discloses none, so it does not depend on being allowed to read it.
    if (!held) return failure(404, 'NOT_FOUND', 'No such entry.')
    if (!REDACTION_REASONS.includes(body.reason)) return failure(400, 'REDACTION_REASON_INVALID', `Use ${REDACTION_REASONS.join(', ')} as the reason.`)
    retention.assertNotHeld({ ruleId: 'free-text', id: params.ref, subjectIds: held.owner?.type === 'person' ? [held.owner.id] : [], subjectUnknown: held.owner?.type !== 'person' })
    if (body.reason === 'retention') throw new RetentionError('RETENTION_REVIEW_REQUIRED', 'Retention disposal must run from an approved disposal list.')
    const tombstone = proposals.redactText(params.ref, { actor: { id: actor.id }, reason: body.reason })
    if (held.status === 'kept') auditEvent('platform.free_text_redacted', actor, [{ type: 'free_text', id: params.ref }], { freeTextRef: params.ref, hash: held.hash, kind: held.kind, reasonCode: body.reason })
    return respond(200, { entry: tombstone })
  }, { writes: true, proposals: true })

  // retention
  route('GET', '/v1/platform/retention', requireRole(PLATFORM_ROLES.AUDITOR, PLATFORM_ROLES.ADMIN, 'registrar'), () => respond(200, retention.report()), { proposals: true })
  route('GET', '/v1/platform/retention/control', requireRole(PLATFORM_ROLES.AUDITOR, PLATFORM_ROLES.ADMIN, 'registrar'), () => respond(200, retention.control()), { proposals: true })
  route('POST', '/v1/platform/retention/holds', requireRole(PLATFORM_ROLES.ADMIN, 'registrar'), ({ actor, body }) => respond(201, { hold: retention.hold(actor, body) }), { writes: true })
  route('POST', '/v1/platform/retention/holds/:id/release', requireRole('registrar'), ({ actor, params }) => respond(200, { hold: retention.release(actor, params.id) }), { writes: true })
  route('POST', '/v1/platform/retention/disposal', requireRole(PLATFORM_ROLES.ADMIN, 'registrar'), ({ actor, body }) => respond(201, { job: retention.prepare(actor, body.items) }), { writes: true, proposals: true })
  route('POST', '/v1/platform/retention/disposal/:id/approve', requireRole('registrar'), ({ actor, params, body }) => respond(200, { job: retention.approve(actor, params.id, body.digest) }), { writes: true, proposals: true })
  route('POST', '/v1/platform/retention/disposal/:id/run', requireRole(PLATFORM_ROLES.ADMIN, 'registrar'), ({ actor, params }) => respond(200, { job: retention.run(actor, params.id) }), { writes: true, proposals: true })

  // Delivery is an explicit retryable handoff to the GW MCP, not a claim that the channel has sent it.
  // Canonical execution API: approval, live consent and verified recent MFA are independent gates.
  route('POST', '/v1/platform/proposals/:id/execute', anyone, async ({ actor, params, body, channel }) => {
    const found = proposalOr404(actor, params.id)
    if (found.response) return found.response
    const record = found.record
    const ownLifecycle = requesterOf(record) === actor.id && record.intent?.subject?.id === actor.id && record.steps.length > 0
      && record.steps.every(step => LIFECYCLE_DECISION_UNITS.some(unit => unit.id === step.workUnitId && unit.selfService))
    if (actor.kind !== 'person' || !canReadDetail(actor, record) || (!ownLifecycle && !hasRole(actor, ...record.approvals.map(a => a.role)))) return failure(403, 'NOT_AN_APPROVER', 'Only an approving role or the owner of a self-service lifecycle action can execute this action.')
    const stale = staleRevision(actor, record, body)
    if (stale) return stale
    if (!hasRecentStepUp(actor, now())) return failure(403, 'STEP_UP_REQUIRED', 'Sign in with recent multi-factor verification before executing.')
    const lost = consentLost(record)
    if (lost.length) return failure(409, 'CONSENT_WITHDRAWN', 'Consent was withdrawn after approval.', { scopes: lost })
    const held = policyScopes(actor)
    const writable = record.steps.map(workspaceOfStep).filter(id => id && record.steps.some(step=>{const unit=workUnits.find(unit=>unit.id===step.workUnitId);return unit?.workspaceId===id&&capability(actor,unit,'execute').allowed})).map(id => `highered:workspace:${id}:write`)
    try {
      const done = await api.executeApprovedProposal(params.id, { actor, channel,
        session: { authenticated: true, subjectId: actor.id, roles: actor.roles, scopes: [...held, ...writable], stepUpVerified: true } })
      return respond(200, { proposal: projectProposal(actor, done) })
    } catch (error) {
      if (error?.code === 'ACTION_HANDLER_MISSING') return failure(501, error.code, 'Nothing is connected to carry this out yet.')
      if (error instanceof ProposalError) throw error
      return failure(409, 'EXECUTION_FAILED', 'The owning executor refused the action; review its status before retrying.', { code: /^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code || '') ? error.code : 'EXECUTOR_FAILED' })
    }
  }, { writes: true, proposals: true })

  route('POST', '/v1/platform/proposals/:id/deliver', anyone, async ({ actor, params }) => {
    const found = proposalOr404(actor, params.id)
    if (found.response) return found.response
    if (!canReadDetail(actor, found.record) || !hasRole(actor, ...found.record.approvals.map((a) => a.role))) return failure(403, 'NOT_AN_APPROVER', 'Only an approving role can deliver this action.')
    const result = await delivery.deliver(params.id)
    auditEvent('platform.delivery_attempted', actor, [{ type: 'proposal', id: params.id }], { status: result.status || result.code })
    return respond(result.status === 'accepted' ? 200 : 409, { delivery: result })
  }, { writes: true, proposals: true })

  // proposals
  route('GET', '/v1/platform/proposals', anyone, ({ actor, query }) => {
    const status = text(query.status, 40) || undefined
    const visible = proposals.list({ status }).filter((record) => canSeeProposal(actor, record))
    // An administrator or auditor is told how many requests in each protected workspace they cannot open, not whose.
    const hidden = {}
    if (hasRole(actor, PLATFORM_ROLES.ADMIN, PLATFORM_ROLES.AUDITOR)) {
      for (const record of proposals.list({ status })) {
        if (canSeeProposal(actor, record)) continue
        for (const workspaceId of protectedWorkspacesOf(record)) hidden[workspaceId] = (hidden[workspaceId] || 0) + 1
      }
    }
    return respond(200, { proposals: visible.slice(-intParam(query.limit, 100, MAX_PAGE)).map(summarize), ...(Object.keys(hidden).length ? { protectedCounts: hidden } : {}),
      // A student's own service tickets (8.10.19) ride on the one read the Requests screen already makes.
      ...(hasRole(actor, 'student') ? { serviceTickets: serviceTickets.listOwn(actor), serviceTicketRetentionMonths: serviceTickets.settings().retentionMonths } : {}) })
  }, { proposals: true })
  route('GET', '/v1/platform/proposals/:id', anyone, ({ actor, params }) => {
    const found = proposalOr404(actor, params.id)
    return found.response || respond(200, { proposal: projectProposal(actor, found.record) })
  }, { proposals: true })
  // Workflow definitions use their own configuration-review lifecycle; no route executes a graph effect.
  const workflowAuthors = requireRole(...WORKFLOW_CONTROL_POLICY.authorRoles)
  const workflowReviewers = requireRole(...WORKFLOW_CONTROL_POLICY.reviewerRoles)
  route('GET', '/v1/platform/workflows/drafts', workflowAuthors, ({ actor }) => respond(200, workflows.list(actor)))
  route('POST', '/v1/platform/workflows/drafts', workflowAuthors, ({ actor, body }) => respond(201, workflows.create(actor, body)), { writes: true })
  route('GET', '/v1/platform/workflows/drafts/:id', workflowAuthors, ({ actor, params, query }) => {
    const result = workflows.get(actor, params.id)
    if (query.node !== undefined && !result.draft.workspace.graph.nodes.some(node => node.id === query.node)) return failure(400, 'WORKFLOW_NODE_UNKNOWN', 'Choose a step in the current definition.')
    return respond(200, { ...result, selectedNodeId: query.node || result.draft.workspace.graph.nodes[0].id, structureOpen: query.node !== undefined })
  })
  route('PUT', '/v1/platform/workflows/drafts/:id', workflowAuthors, ({ actor, params, body }) => respond(200, workflows.edit(actor, params.id, body)), { writes: true })
  for (const [operation, handler] of [['simulate', 'simulate'], ['changes', 'propose'], ['submit', 'submit'], ['activate', 'activate']]) {
    route('POST', `/v1/platform/workflows/drafts/:id/${operation}`, workflowAuthors, ({ actor, params, body }) => respond(operation === 'submit' ? 202 : 200, workflows[handler](actor, params.id, body)), { writes: true })
  }
  for (const operation of ['apply', 'discard']) route('POST', `/v1/platform/workflows/drafts/:id/changes/:changeid/${operation}`, workflowAuthors, ({ actor, params, body }) => respond(200, workflows[operation](actor, params.id, params.changeid, body)), { writes: true })
  route('GET', '/v1/platform/workflows/reviews/:id', requireRole(...WORKFLOW_CONTROL_POLICY.authorRoles, ...WORKFLOW_CONTROL_POLICY.reviewerRoles), ({ actor, params }) => respond(200, workflows.review(actor, params.id)))
  for (const decision of ['approve', 'reject']) route('POST', `/v1/platform/workflows/reviews/:id/${decision}`, workflowReviewers, ({ actor, params, body }) => respond(200, workflows.decide(actor, params.id, decision, body)), { writes: true })

  // The approver inbox: the decisions waiting on this person's role, and the ones they can see that were recently settled.
  // It is read from the same stored proposals every session reads, so two people on the same role see the same queue.
  const RECENT_DECIDED = new Set(['approved', 'executed', 'observed', 'rejected', 'expired', 'rolled_back'])
  route('GET', '/v1/platform/inbox', anyone, ({ actor, query }) => {
    const all = proposals.list()
    const waiting = all.filter((record) => record.status === 'awaiting_approval' && canDecideProposal(actor, record) && hasRole(actor, ...taskRoles(record)))
    const recent = all.filter((record) => RECENT_DECIDED.has(record.status) && canSeeProposal(actor, record)).slice(-intParam(query.recent, 5, 20)).reverse()
    const workflow = workflows.inbox(actor)
    return respond(200, {
      actorId: actor.id,
      queue: waiting.map((record) => projectProposal(actor, record)),
      // The privacy office's reports of an access a student did not expect (8.27.33): the deciding role sees them with its other waiting work.
      ...(hasRole(actor, ...ACCESS_REPORT_DECIDERS) ? { accessReportQueue: accessReports.queue(actor.id) } : {}),
      // Support appointment requests waiting on this person's role (8.27.41): the advisor's advising, the support coach's learning center and tutoring.
      ...(hasRole(actor, ...SUPPORT_DECIDERS) ? { supportAppointmentQueue: supportAppointments.queue(actor.roles ?? [], actor.id) } : {}),
      // Service tickets of the offices this person's role reads (8.10.19); each read is audited.
      ...(hasRole(actor, ...serviceTickets.staffRoles()) ? { ticketQueue: serviceTickets.queue(actor) } : {}),
      recent: recent.map((record) => projectProposal(actor, record)),
      ...(workflow.queue.length || workflow.recent.length ? { workflowQueue: workflow.queue, workflowRecent: workflow.recent, workflowDictionary: workflow.dictionary } : {}),
    })
  }, { proposals: true })
  for (const action of ['approve', 'reject']) {
    route('POST', `/v1/platform/proposals/:id/${action}`, anyone, async ({ actor, params, body }) => {
      const found = proposalOr404(actor, params.id)
      if (found.response) return found.response
      // Optional so existing callers keep working; a client that names what it saw is told when that is no longer what is stored.
      // Checked first: after someone else's decision the caller may no longer be an approver, and "it changed" is the useful answer.
      if (body.baseRevision !== undefined) {
        if (typeof body.baseRevision !== 'string' || body.baseRevision.length > 64) return failure(400, 'BASE_REVISION_INVALID', 'baseRevision must be the revision string the proposal was read with.')
        if (body.baseRevision !== revisionOf(found.record)) {
          return failure(409, 'PROPOSAL_CHANGED', 'This proposal changed after you opened it. Review the current version before deciding.', { current: projectProposal(actor, found.record) })
        }
      }
      const withdrawal = action === 'reject' && (isSubjectOf(actor, found.record) || requesterOf(found.record) === actor.id)
      if (!withdrawal && !canDecideProposal(actor, found.record)) return failure(403, 'NOT_AN_APPROVER', 'You are not an approver for this proposal.')
      if (action === 'approve') {
        // Consent was snapshotted when the request was drafted. If any of it has been withdrawn since, the request ends.
        const held = new Set(consent.scopesFor(found.record.intent.subject.id))
        const lost = (found.record.intent.consentScopes || []).filter((scope) => !held.has(scope))
        if (lost.length && found.record.status === 'awaiting_approval') {
          proposals.reject(params.id, { actor: { kind: 'system', id: 'consent-store' }, rationale: `Consent withdrawn: ${lost.join(', ')}.` })
          return failure(409, 'CONSENT_WITHDRAWN', 'The person withdrew consent after this was requested; the request has been closed.', { scopes: lost })
        }
      }
      // the service matches approver roles by `actor.role`; use the role this proposal is waiting on
      let current = found.record
      if (action === 'approve') {
        current = proposals.refreshFacts(params.id, await resolveRecordFacts(found.record, actor))
        persistProposals()
        // Refresh can change the evidence or another request can decide while the source is read.
        // A revision-aware caller must review that new state before providing an approval.
        if (body.baseRevision !== undefined && body.baseRevision !== revisionOf(current)) {
          return failure(409, 'PROPOSAL_CHANGED', 'The proposal or its evidence changed after you opened it. Review the current version before deciding.', { current: projectProposal(actor, current) })
        }
        if (current.status === 'rejected') return failure(403, 'POLICY_DENIED', 'Current authoritative evidence does not permit approval; submit a new request.')
      }
      actor=currentAccessActor(actor)
      if(!withdrawal&&!canDecideProposal(actor,current))return failure(403,'ACCESS_POLICY_DENIED','Current access or approval authority changed; reload the request.')
      const role = actor.roles.find((item) => taskRoles(current).includes(item)) || actor.roles[0]
      const record = proposals[action](params.id, { actor: { ...actor, role }, rationale: text(body.rationale, 2000) })
      if (action === 'approve' && OUTBOX_PROPOSAL_STATUSES.includes(record.status)) {
        // The approval is stored first: a package must never outlive an approval that a restart would forget.
        persistProposals()
        if (!storage.failed()) {
          for (const made of outbox.enqueue(record)) await outbox.dispatch(made.id)
        }
      }
      return respond(200, { proposal: projectProposal(actor, record) })
    }, { writes: true, proposals: true })
  }

  // Revising and running carry the checks approving carries: the revision the caller saw, the caller's role on this
  // proposal, and the consent the request rests on. Each is answered before anything is changed.
  const staleRevision = (actor, record, body) => {
    if (body.baseRevision === undefined) return null
    if (typeof body.baseRevision !== 'string' || body.baseRevision.length > 64) return failure(400, 'BASE_REVISION_INVALID', 'baseRevision must be the revision string the proposal was read with.')
    return body.baseRevision === revisionOf(record) ? null : failure(409, 'PROPOSAL_CHANGED', 'This proposal changed after you opened it. Review the current version before going on.', { current: projectProposal(actor, record) })
  }
  const consentLost = (record) => {
    const held = new Set(consent.scopesFor(record.intent.subject.id))
    return (record.intent.consentScopes || []).filter((scope) => !held.has(scope))
  }

  // An approver adjusts an awaiting proposal within the limits the proposal contract sets. It keeps its id, earlier approvals
  // are discarded, and policy is evaluated again on the new steps. The server has no simulator, so the earlier simulation is cleared.
  route('POST', '/v1/platform/proposals/:id/revise', anyone, async ({ actor, params, body }) => {
    const found = proposalOr404(actor, params.id)
    if (found.response) return found.response
    const stale = staleRevision(actor, found.record, body)
    if (stale) return stale
    if (isSubjectOf(actor, found.record) || requesterOf(found.record) === actor.id || !isOnTask(actor, found.record)) return failure(403, 'NOT_AN_APPROVER', 'You are not an approver for this proposal.')
    if (found.record.status !== 'awaiting_approval') return failure(409, 'NOT_REVISABLE', `A proposal that is ${found.record.status.replace(/_/g, ' ')} cannot be revised; only one awaiting approval can.`)
    if (!hasRole(actor, ...taskRoles(found.record))) return failure(403, 'NOT_AN_APPROVER', 'You are not an approver for this proposal.')
    const rationale = text(body.rationale, 2000)
    if (!rationale) return failure(400, 'RATIONALE_REQUIRED', 'Record a rationale to revise.')
    const adjusted = adjustSteps(found.record.steps, body.changes, { actorId: actor.id })
    if (!adjusted.ok) return failure(400, adjusted.code, adjusted.message)
    const lost = consentLost(found.record)
    if (lost.length) {
      proposals.reject(params.id, { actor: { kind: 'system', id: 'consent-store' }, rationale: `Consent withdrawn: ${lost.join(', ')}.` })
      return failure(409, 'CONSENT_WITHDRAWN', 'The person withdrew consent after this was requested; the request has been closed.', { scopes: lost })
    }
    // Evidence is read again first, as for approval; if it changed, the caller reviews the new version before adjusting it.
    const current = proposals.refreshFacts(params.id, await resolveRecordFacts(found.record, actor))
    persistProposals()
    if (body.baseRevision !== undefined && body.baseRevision !== revisionOf(current)) {
      return failure(409, 'PROPOSAL_CHANGED', 'The proposal or its evidence changed after you opened it. Review the current version before going on.', { current: projectProposal(actor, current) })
    }
    if (current.status === 'rejected') return failure(403, 'POLICY_DENIED', 'Current authoritative evidence does not permit this; submit a new request.')
    const role = actor.roles.find((item) => taskRoles(current).includes(item)) || actor.roles[0]
    const record = proposals.revise(params.id, { actor: { ...actor, role }, rationale, steps: adjusted.steps, label: 'Adjusted' })
    return respond(200, { proposal: projectProposal(actor, record) })
  }, { writes: true, proposals: true })

  // Carry out an approved proposal through the proposal gate, which checks policy again and the gateway's write scope for every
  // workspace it touches. The person who ran it is recorded on the proposal and in the ledger. It is run by someone who asked for
  // it or decided it, and only by a role the owning workspace admits. Legacy local-only developer tokens retain demo behavior;
  // browser/OIDC sessions need the same verified MFA as /execute, so the legacy URL cannot bypass the production gate.
  route('POST', '/v1/platform/proposals/:id/run', anyone, async ({ actor, params, body, channel }) => {
    const found = proposalOr404(actor, params.id)
    if (found.response) return found.response
    const stale = staleRevision(actor, found.record, body)
    if (stale) return stale
    const record = found.record
    const legacyLocalToken = actor[AUTH_CONTEXT]?.kind === 'token'
    if (!legacyLocalToken && !hasRecentStepUp(actor, now())) return failure(403, 'STEP_UP_REQUIRED', 'Sign in with recent multi-factor verification before executing.')
    const involved = requesterOf(record) === actor.id || isOnTask(actor, record) || hasRole(actor, ...record.approvals.map((item) => item.role))
    if (!involved) return failure(403, 'NOT_AN_APPROVER', 'You are not an approver for this proposal.')
    if (record.status !== 'approved') return failure(409, 'NOT_APPROVED', `The proposal is ${record.status.replace(/_/g, ' ')}; only an approved proposal can run.`)
    const lost = consentLost(record)
    if (lost.length) return failure(409, 'CONSENT_WITHDRAWN', 'The person withdrew consent after this was approved; it will not be carried out.', { scopes: lost })
    try {
      // A role that reaches a workspace is admitted to write there only through this approved grant; no other route gives the write scope.
      const held = policyScopes(actor)
      const writable = record.steps.map(workspaceOfStep).filter((workspaceId) => workspaceId && record.steps.some(step=>{const unit=workUnits.find(unit=>unit.id===step.workUnitId);return unit?.workspaceId===workspaceId&&capability(actor,unit,'execute').allowed})).map((workspaceId) => `highered:workspace:${workspaceId}:write`)
      const done = await api.executeApprovedProposal(params.id, {
        actor,
        channel,
        session: { authenticated: true, subjectId: actor.id, roles: actor.roles, scopes: [...held, ...writable], stepUpVerified: channel === 'web' && (legacyLocalToken || hasRecentStepUp(actor, now())) },
      })
      return respond(200, { proposal: projectProposal(actor, done) })
    } catch (error) {
      if (error?.code === 'ACTION_HANDLER_MISSING') return failure(501, error.code, 'Nothing is connected to carry this out yet.')
      if (error?.code === 'GRANT_SCOPE_MISMATCH') return failure(409, error.code, 'The approval does not cover every step; it needs a new review.')
      throw error
    }
  }, { writes: true, proposals: true })

  // Action packages (step 7.3.2): what was handed to the owning office after approval, and what is still waiting or failed.
  const OUTBOX_READERS = [PLATFORM_ROLES.ADMIN, PLATFORM_ROLES.AUDITOR]
  route('GET', '/v1/platform/outbox', requireRole(...OUTBOX_READERS), ({ query }) => respond(200, {
    destinationConfigured: outbox.configured(), alerts: outbox.alerts(), packages: outbox.list({ status: text(query.status, 20) || undefined }).slice(-intParam(query.limit, 100, MAX_PAGE)),
  }))
  route('POST', '/v1/platform/outbox/run', requireRole(PLATFORM_ROLES.ADMIN), async () => respond(200, { outbox: await outbox.runDue(), alerts: outbox.alerts() }), { writes: true, notify: true })
  route('GET', '/v1/platform/outbox/:id', requireRole(...OUTBOX_READERS), ({ params }) => {
    const found = outbox.get(params.id)
    return found ? respond(200, { package: found }) : failure(404, 'NOT_FOUND', 'No such action package.')
  })
  route('POST', '/v1/platform/outbox/:id/retry', requireRole(PLATFORM_ROLES.ADMIN), async ({ actor, params }) => {
    const requeued = outbox.retry(params.id, actor)
    if (!requeued) return failure(404, 'NOT_FOUND', 'No such action package.')
    if (requeued.error) return failure(409, 'NOT_FAILED', 'Only a package that failed can be retried.')
    return respond(200, { package: await outbox.dispatch(params.id) })
  }, { writes: true, notify: true })

  // data imports: a new customer's records go in staged, and a second person publishes them
  const IMPORTERS = [PLATFORM_ROLES.ADMIN, PLATFORM_ROLES.DATA_STEWARD]
  route('GET', '/v1/platform/imports/entities', requireRole(...IMPORTERS), () => respond(200, { entities: imports.entities() }))
  route('GET', '/v1/platform/imports/reconciliation', requireRole(PLATFORM_ROLES.AUDITOR, ...IMPORTERS), () => respond(200, { asOf: now(), entities: imports.reconciliation(), identity: { ambiguousEmails: people.ambiguous() } }))
  route('GET', '/v1/platform/imports', requireRole(PLATFORM_ROLES.AUDITOR, ...IMPORTERS), ({ query }) => respond(200, {
    imports: imports.list({ status: text(query.status, 40) || undefined, entity: text(query.entity, 40) || undefined }).slice(-intParam(query.limit, 100, MAX_PAGE)),
  }))
  route('POST', '/v1/platform/imports', requireRole(...IMPORTERS), ({ actor, body }) => respond(201, {
    import: imports.stage({ actor, entity: body.entity, rows: body.rows, headers: body.headers, approvedMappings: body.approvedMappings, source: body.source }),
  }), { writes: true })
  route('GET', '/v1/platform/imports/:id', requireRole(PLATFORM_ROLES.AUDITOR, ...IMPORTERS), ({ params }) => respond(200, { import: imports.get(params.id) }))
  route('POST', '/v1/platform/imports/:id/publish', requireRole(...IMPORTERS), ({ actor, params, body }) => respond(200, {
    import: imports.publish(params.id, { actor, rationale: body.rationale, acknowledgeRejected: body.acknowledgeRejected }),
  }), { writes: true })
  route('POST', '/v1/platform/imports/:id/discard', requireRole(...IMPORTERS), ({ actor, params, body }) => respond(200, {
    import: imports.discard(params.id, { actor, rationale: body.rationale }),
  }), { writes: true })

  // Catalog browse binding (8.83.2): the registrar binds one approved release decision to the data published now, and can revoke it.
  const BINDERS = [...CATALOG_BINDING_ROLES]
  route('GET', '/v1/platform/catalog-release-bindings', requireRole(PLATFORM_ROLES.AUDITOR, ...BINDERS, PLATFORM_ROLES.DATA_STEWARD), () => {
    const check = catalogBindings.verify()
    return respond(200, { bindings: catalogBindings.list(), verification: check.ok ? { ok: true, bindingId: check.binding.id } : { ok: false, reason: check.reason }, evidence: catalogBindings.evidence() })
  })
  route('POST', '/v1/platform/catalog-release-bindings', requireRole(...BINDERS), ({ actor, body }) => respond(201, {
    binding: catalogBindings.bind({ actor, catalogReleaseId: body.catalogReleaseId, releaseDecisionId: body.releaseDecisionId, termCode: body.termCode, rationale: body.rationale }),
  }), { writes: true })
  route('POST', '/v1/platform/catalog-release-bindings/:id/revoke', requireRole(...BINDERS), ({ actor, params, body }) => respond(200, {
    binding: catalogBindings.revoke(params.id, { actor, rationale: body.rationale }),
  }), { writes: true })

  // Definition-only dictionary boundary. No source records are read by these handlers.
  const DICTIONARY_READERS = [PLATFORM_ROLES.DATA_STEWARD, PLATFORM_ROLES.ADMIN]
  route('GET', '/v1/platform/dictionary', requireRole(...DICTIONARY_READERS), ({ query }) => respond(200, { data: dictionary.list(query) }))
  route('GET', '/v1/platform/dictionary/entities/:id', requireRole(...DICTIONARY_READERS), ({ params }) => respond(200, { data: dictionary.detail(params.id) }))
  route('GET', '/v1/platform/dictionary/governance-report', requireRole(...DICTIONARY_READERS), () => respond(200, { data: dictionary.governanceReport() }))
  route('GET', '/v1/platform/dictionary/drafts', requireRole(...DICTIONARY_READERS), () => respond(200, dictionary.listDrafts()))
  route('POST', '/v1/platform/dictionary/drafts', requireRole(...DICTIONARY_READERS), ({ actor, body }) => {
    if (actor.kind !== 'person') return failure(403, 'DICTIONARY_PERSON_REQUIRED', 'A person must propose a dictionary change.')
    const result = dictionary.createDraft(actor, body)
    return respond(result.replay ? 200 : 201, result)
  }, { writes: true })

  // policy lifecycle
  const AUTHORS = [PLATFORM_ROLES.POLICY_AUTHOR, PLATFORM_ROLES.POLICY_REVIEWER, PLATFORM_ROLES.AUDITOR, PLATFORM_ROLES.ADMIN]
  route('GET','/v1/platform/policy-assurance',requireRole(...AUTHORS),({actor})=>respond(200,{...policyAssurance.overview(actor),canPropose:actor.kind==='person'&&actor.roles.includes(PLATFORM_ROLES.POLICY_AUTHOR)}))
  route('GET','/v1/platform/policy-assurance/configuration',requireRole(PLATFORM_ROLES.ADMIN),({actor})=>respond(200,policyAssurance.configuration(actor)))
  route('POST','/v1/platform/policy-assurance/configuration',requireRole(PLATFORM_ROLES.ADMIN),({actor,body})=>respond(200,policyAssurance.configure(actor,body.configuration)),{writes:true})
  route('POST','/v1/platform/policy-assurance/reassess',requireRole(PLATFORM_ROLES.POLICY_AUTHOR,PLATFORM_ROLES.POLICY_REVIEWER),({actor})=>respond(200,policyAssurance.reassess(actor)),{writes:true})
  route('POST','/v1/platform/policy-assurance/run',requireRole(PLATFORM_ROLES.ADMIN),({actor})=>respond(200,policyAssurance.run(actor)),{writes:true})
  route('POST', '/v1/platform/policy-catalog/configuration', requireRole(PLATFORM_ROLES.ADMIN), ({ actor, body }) => respond(200, policyCatalog.configure({ actor, config: body.configuration })), { writes: true })
  route('GET', '/v1/platform/policy-catalog', requireRole(...AUTHORS), ({ actor, query }) => respond(200, policyCatalog.list({ actor, filters: query })))
  route('GET', '/v1/platform/policy-catalog/requirements', requireRole(...AUTHORS), ({ actor, query }) => respond(200, policyCatalog.requirements({ actor, institutionId: query.institutionId, organizationId: query.organizationId })))
  route('GET', '/v1/platform/policy-catalog/effective', requireRole(...AUTHORS), ({ actor, query }) => respond(200, policyCatalog.explain({ actor, scope: { ...query, roles: actor.roles }, at: query.at || now() })))
  route('GET', '/v1/platform/policies', requireRole(...AUTHORS), ({ actor, query }) => respond(200, {
    active: policies.active().filter((p) => policyCatalog.can(actor, p)), history: query.history === 'true' ? policies.history(text(query.id, 80) || null).filter((p) => policyCatalog.can(actor, p)) : undefined,
  }))
  // The case sets a caller can run a policy change against: their saved synthetic scenarios always, and the authorised historical requests only when they can read some.
  const caseSetsFor=readable=>[{id:'synthetic'},...(readable.length?[{id:'history',count:readable.length}]:[])]
  route('GET', '/v1/platform/policies/drafts', requireRole(...AUTHORS), ({actor,query})=>{const related=policyFindings.list(actor).rows,caseSets=caseSetsFor(proposals.list().filter(record=>canSeeProposal(actor,record)&&canReadDetail(actor,record))),openPolicies=new Set(policies.listDrafts().filter(d=>['proposed','draft','in_review','approved'].includes(d.status)).map(d=>d.policy.id));return respond(200,{context:policyCatalog.context(actor),drafts:policies.listDrafts({status:text(query.status,40)||undefined}).filter(d=>policyCatalog.can(actor,d.policy)).map(d=>{
    const write=actor.kind==='person'&&actor.roles.includes(PLATFORM_ROLES.POLICY_AUTHOR)&&d.author.id===actor.id&&policyCatalog.can(actor,d.policy,'write')
    const review=actor.kind==='person'&&actor.roles.includes(PLATFORM_ROLES.POLICY_REVIEWER)&&d.author.id!==actor.id&&policyCatalog.can(actor,d.policy,'review')
    const fresh=Boolean(d.simulation)&&!d.assuranceStale&&!d.simulation.analysis?.blocking
    const adopt=d.status==='proposed'&&actor.kind==='person'&&actor.roles.includes(PLATFORM_ROLES.POLICY_AUTHOR)&&policyCatalog.can(actor,d.policy,'write')
    const mine=write&&d.status!=='proposed',actions=[...(adopt?['adopt']:[]),...(mine&&['draft','rejected'].includes(d.status)?['discard']:[]),...(mine&&!openPolicies.has(d.policy.id)?['duplicate']:[]),...(write&&!['published','discarded'].includes(d.status)?['revise']:[]),...(write&&['draft','in_review','approved'].includes(d.status)?['simulate']:[]),...(write&&d.status==='draft'&&fresh?['submit']:[]),...(write&&d.status==='approved'&&fresh?['publish']:[]),...(review&&d.status==='in_review'&&fresh&&!(d.reviews||[]).some(r=>r.actorId===actor.id)?['review']:[])]
    return{...d,relatedFindings:related.filter(f=>f.draftId===d.id),predecessor:policies.history(d.policy.id).filter(p=>p.version<d.policy.version&&policyCatalog.can(actor,p)).at(-1)||null,scenarioRevision:write?policyFindings.scenarioSummary(d.id).revision:undefined,capabilities:{write,review,actions},caseSets:write?caseSets:[]}
  })})})
  route('POST', '/v1/platform/policies/drafts', requireRole(PLATFORM_ROLES.POLICY_AUTHOR), ({ actor, body }) => {
    const policy = isPlain(body.policy) ? body.policy : {}
    policyCatalog.requireScope(actor, policy, 'write')
    return respond(201, { draft: policies.draft({ actor, policy, changeNote: body.changeNote }) })
  }, { writes: true })
  const policyAssurance=createPolicyAssurance({storage:storage.policy,policies,catalog:policyCatalog,findings:policyFindings,now,audit:(type,actor,payload)=>audit.append({event:createEvent({type,actor:{kind:actor.kind==='system'?'system':'person',id:actor.id},at:now(),payload})})})
  // The policy assistant (8.20.17): a sentence becomes a proposal that waits for a person. It never adopts, simulates, submits, reviews or publishes.
  const policyAssistant = createPolicyAssistant({ policies, catalog: policyCatalog, now, audit: (type, actor, payload) => auditEvent(type, actor, [], payload) })
  route('POST', '/v1/platform/policy-assistant/proposals', requireRole(PLATFORM_ROLES.POLICY_AUTHOR), ({ actor, body }) => respond(201, policyAssistant.propose(actor, isPlain(body) ? body : {})), { writes: true })
  const policyHistory = createPolicyHistory({ policies, catalog: policyCatalog, now, audit: (type, actor, payload) => auditEvent(type, actor, [], payload), nameOf: staffName })
  route('GET', '/v1/platform/policy-catalog/:id/history-export', requireRole(...AUTHORS), ({ actor, params, query }) => respond(200, policyHistory.export(actor, params.id, { format: text(query.format, 10) || 'json' })))
  route('POST', '/v1/platform/policy-assistant/as-of', requireRole(...AUTHORS), ({ actor, body }) => respond(200, { asOf: policyHistory.asOf(actor, isPlain(body) ? body : {}) }))
  const scopeDraft = (actor, id, action = 'write') => policyCatalog.requireScope(actor, policies.getDraft(id).policy, action)
  route('POST', '/v1/platform/policies/drafts/:id/revise', requireRole(PLATFORM_ROLES.POLICY_AUTHOR), ({ actor, params, body }) => respond(200, { draft: policies.revise(params.id, { actor, policy: body.policy, changeNote: body.changeNote, expectedRevision: body.expectedRevision }) }), { writes: true })
  route('POST', '/v1/platform/policies/rollback', requireRole(PLATFORM_ROLES.POLICY_AUTHOR), ({ actor, body }) => respond(201, { draft: policies.rollback(body.policyId, { actor, version: body.version, effectiveFrom: body.effectiveFrom, effectiveUntil: body.effectiveUntil, changeNote: body.changeNote }) }), { writes: true })
  route('POST', '/v1/platform/policies/drafts/:id/discard', requireRole(PLATFORM_ROLES.POLICY_AUTHOR), ({ actor, params, body }) => { scopeDraft(actor, params.id); return respond(200, { draft: policies.discard(params.id, { actor, reason: body?.reason }) }) }, { writes: true })
  route('POST', '/v1/platform/policies/drafts/:id/duplicate', requireRole(PLATFORM_ROLES.POLICY_AUTHOR), ({ actor, params, body }) => { scopeDraft(actor, params.id); return respond(201, { draft: policies.duplicate(params.id, { actor, changeNote: body?.changeNote }) }) }, { writes: true })
  route('POST', '/v1/platform/policies/drafts/:id/adopt', requireRole(PLATFORM_ROLES.POLICY_AUTHOR), ({ actor, params }) => { scopeDraft(actor, params.id); return respond(200, { draft: policies.adopt(params.id, { actor }) }) }, { writes: true })
  route('GET','/v1/platform/policy-findings',requireRole(...AUTHORS),({actor})=>respond(200,{...policyFindings.list(actor),canCollect:policyCatalog.context(actor).canCreate}))
  route('POST','/v1/platform/policy-findings/refresh',requireRole(PLATFORM_ROLES.POLICY_AUTHOR),({actor})=>respond(200,policyFindings.refresh(actor)),{writes:true})
  route('POST','/v1/platform/policy-findings/:id/decision',requireRole(PLATFORM_ROLES.POLICY_AUTHOR),({actor,params,body})=>respond(200,{finding:policyFindings.decide(actor,params.id,body)}),{writes:true})
  route('POST','/v1/platform/policy-findings/:id/draft',requireRole(PLATFORM_ROLES.POLICY_AUTHOR),({actor,params,body})=>respond(201,policyFindings.startDraft(actor,params.id,body)),{writes:true})
  route('POST','/v1/platform/policy-findings/:id/actions',requireRole(...AUTHORS),({actor,params,body})=>respond(200,{finding:policyFindings.act(actor,params.id,body)}),{writes:true})
  route('GET','/v1/platform/policies/drafts/:id/scenarios',requireRole(PLATFORM_ROLES.POLICY_AUTHOR),({actor,params})=>respond(200,{scenarioSet:policyFindings.scenarios(actor,params.id)}))
  route('POST','/v1/platform/policies/drafts/:id/scenarios',requireRole(PLATFORM_ROLES.POLICY_AUTHOR),({actor,params,body})=>respond(200,{scenarioSet:policyFindings.saveScenarios(actor,params.id,body)}),{writes:true})
  route('POST', '/v1/platform/policies/drafts/:id/simulate', requireRole(PLATFORM_ROLES.POLICY_AUTHOR), ({ actor, params, body }) => {
    scopeDraft(actor,params.id)
    const readable=proposals.list().filter(record=>canSeeProposal(actor,record)&&canReadDetail(actor,record)),sets=caseSetsFor(readable)
    if(body.caseSet!==undefined&&!sets.some(set=>set.id===body.caseSet))throw new PolicyWorkflowError('CASE_SET_UNAVAILABLE','That case set is not available to you.')
    let inputs
    if(body.useSavedScenarios===true){
      inputs=policyFindings.scenarios(actor,params.id)
      if(body.expectedScenarioRevision!==inputs.revision)throw new PolicyWorkflowError('REVISION_CONFLICT','Scenario inputs changed; reload them.')
    } else {
      const saved=policyFindings.scenarios(actor,params.id),current=policies.listDrafts().find(d=>d.id===params.id)
      inputs=policyFindings.saveScenarios(actor,params.id,{expectedRevision:saved.revision,expectedDraftRevision:current.revision,scenarios:body.scenarios||[],at:body.at||current.policy.effectiveFrom,replay:body.replay===true})
    }
    const caseSet=body.caseSet===undefined?(inputs.replay&&sets.some(set=>set.id==='history')?'history':'synthetic'):body.caseSet
    const simulation=policies.simulate(params.id,{actor,scenarios:inputs.scenarios,at:inputs.at,scenarioPin:inputs.pin,expectedRevision:body.expectedDraftRevision,caseSet,proposals:caseSet==='history'?readable:[]})
    policyFindings.ingest(actor,params.id)
    return respond(200,{simulation})
  }, { writes: true, proposals: true })
  route('POST', '/v1/platform/policies/compare', requireRole(PLATFORM_ROLES.POLICY_AUTHOR), ({ actor, body }) => respond(200, { report: policies.compare(body.draftIds, { actor, scenarios: body.scenarios || [], at: body.at, expectedRevisions:body.expectedRevisions }) }))
  route('POST', '/v1/platform/policies/drafts/:id/submit', requireRole(PLATFORM_ROLES.POLICY_AUTHOR), ({ actor, params }) => { scopeDraft(actor, params.id); return respond(200, { draft: policies.submit(params.id, { actor }) }) }, { writes: true })
  route('POST', '/v1/platform/policies/drafts/:id/review', requireRole(PLATFORM_ROLES.POLICY_REVIEWER), ({ actor, params, body }) => respond(200, {
    draft: (scopeDraft(actor, params.id, 'review'), policies.review(params.id, { actor, decision: body.decision, rationale: body.rationale })),
  }), { writes: true })
  route('POST', '/v1/platform/policies/drafts/:id/publish', requireRole(PLATFORM_ROLES.POLICY_AUTHOR), ({ actor, params }) => { scopeDraft(actor, params.id); return respond(200, { policy: policies.publish(params.id, { actor }) }) }, { writes: true })

  /** One read, with every gate the read route applies. The agent's reads call this too, as the person who asked. */
  const performRead = async (unit, context) => {
    const gate = gatewayCheck(context.actor, unit, context.channel)
    if (!gate.allowed) return failure(403, gate.code, gate.reason)
    // A read with declared typed inputs accepts only those inputs, within their bounds. Refused fields are named, never echoed.
    const projection = unit.id === 'highered.schedule-optimizer.scenario' ? scheduleReadProjection(context.query ?? {}) : { ok: true, view: 'scenario' }
    if (!projection.ok) return failure(400, 'READ_PARAMETER_INVALID', 'The scheduling read projection is not supported.')
    const typed = validateReadQuery(unit.id, context.query ?? {})
    if (!typed.ok) return failure(400, 'READ_PARAMETER_INVALID', 'One or more inputs for this read are missing or not allowed.', { fields: typed.errors })
    const entry = readHandlers[unit.id] ?? educatorGradeReads[unit.id] ?? accessReportReads[unit.id] ?? supportReads[unit.id]
    // A role-restricted read is refused before anything is resolved or logged about another person.
    if (Array.isArray(entry?.roles) && !hasRole(context.actor, ...entry.roles)) return failure(403, 'ROLE_REQUIRED', 'Your role does not permit this.')
    const resolved = resolveSubject(context.actor, context.query.subject, unit, context.query.accessReason)
    if (resolved.response) return resolved.response
    const requiredConsent = HEALTH_READ_CONSENT[unit.id]
    if (requiredConsent && !consent.scopesFor(resolved.subject).includes(requiredConsent)) return failure(403, 'CONSENT_REQUIRED', 'The student’s consent is required before health status is read.', { requiredConsents:[requiredConsent] })
    const handler = typeof entry === 'function' ? entry : entry?.run
    if (typeof handler !== 'function' && projection.view !== 'gate') return failure(501, 'NOT_IMPLEMENTED', `${unit.label} is planned; no service provides this data yet.`, { workUnitId: unit.id })
    let data = projection.view === 'gate' ? gateFor(context.actor, resolved.subject) : await handler({ actor: context.actor, subject: resolved.subject, query: context.query, unit, includeRoomDetails: true, consentScopes: consent.scopesFor(resolved.subject) })
    // The catalog browse contract (8.83.2) refuses rather than answering from unverified data: its refusal becomes its own status and code.
    if (context.query?.contract === CATALOG_BROWSE_CONTRACT_ID && data?.notLoaded) {
      const proof = catalogBindings.verify()
      data = browseRefusal('BROWSE_UNAVAILABLE', { reason: proof.ok ? 'not_loaded' : proof.reason })
    }
    if (data?.contract === CATALOG_BROWSE_CONTRACT_ID && data.available === false && data.refusal) {
      const { status, code, message, details, ...rest } = data.refusal
      return failure(status, code, message, { contract: CATALOG_BROWSE_CONTRACT_ID, ...rest, ...(details || {}) })
    }
    const governedReads = policies.active().filter((p) => p.metadata && p.effect !== 'flag')
    if (governedReads.length) {
      const facts = await factsProvider({ unit, subject: resolved.subject, actor: context.actor, payload: {}, data })
      const decision = evaluatePolicies({ policies: governedReads, workUnits, now: now(), proposal: { steps: [{ workUnitId: unit.id, payload: {} }] }, context: { ...facts, policyScope: policyCatalog.runtimeScope(resolved.subject, facts.policyScope), actor: context.actor, subject: { id: resolved.subject }, consent: { scopes: consent.scopesFor(resolved.subject) } } })
      if (decision.outcome !== 'allow') {
        auditEvent('policy.read_denied', context.actor, [{ type: 'work-unit', id: unit.id }], { outcome: decision.outcome, policyVersions: decision.policyVersions })
        return failure(403, 'POLICY_DENIED', 'Scoped policy does not permit this read.', { outcome: decision.outcome })
      }
    }
    const flags = policies.active().filter((policy) => policy.effect === 'flag' && policy.appliesTo?.workUnitIds?.includes(unit.id))
    let policy
    if (flags.length) {
      const facts = await factsProvider({ unit, subject: resolved.subject, actor: context.actor, payload: {}, data })
      const classified = evaluateThresholdRead({ unit, data, facts: { ...facts, policyScope: policyCatalog.runtimeScope(resolved.subject, facts.policyScope) }, policies: flags, actor: context.actor, subject: resolved.subject, now: now(), workUnits })
      data = classified.data
      policy = classified.policy
    }
    const finalActor = currentAccessActor(context.actor)
    if (Array.isArray(entry?.roles) && !hasRole(finalActor, ...entry.roles)) return failure(403, 'ROLE_REQUIRED', 'Your role does not permit this.')
    const finalAccess = resolveSubject(finalActor, resolved.subject, unit, context.query.accessReason, false)
    if (finalAccess.response) return finalAccess.response
    if (requiredConsent && !consent.scopesFor(resolved.subject).includes(requiredConsent)) return failure(403, 'CONSENT_REQUIRED', 'The student’s consent is required before health status is read.')
    const resultEntity = SERVICE_RESULT_ENTITIES[unit.id]
    if (resultEntity) data = projectServiceResult(unit.id, data, finalAccess.grant, context.query, dictionary.serviceAttributes(resultEntity))
    return respond(200, { workUnitId: unit.id, data, ...(policy ? { policy } : {}) })
  }

  // An ask type answered at once from its source (8.10.18): a read through the work unit the type names, with nothing created or kept about the student.
  const askAnswers = createAskAnswers({ requestTypes, performRead, workUnits, connectedFeeds, env: process.env, audit, now })
  route('GET', '/v1/platform/ask-answers/:id', requireRole('student'), async ({ actor, channel, params, query }) => {
    const answered = await askAnswers.answer({ actor, channel, typeId: params.id, query })
    return answered.status === 200 ? respond(200, answered.body, { 'cache-control': 'no-store' }) : answered.body?.code ? failure(answered.status, answered.body.code, answered.body.message) : answered
  })

  /**
   * Drafts a proposal and sends it through policy to approval. A person's request and an agent's draft both end here, so
   * the same gates apply to both: consent, policy, the approver rules and the audit entry.
   */
  const POLICY_CHANGE_UNIT = 'highered.academics.policy-change'
  const CLASS_GRADE_UNITS = ['highered.records.grade-finalization', 'highered.records.grade-unlock']
  const draftForReview = async ({ context, unit, resolved, agent, intent, steps, rationale, citations = [], payload }) => {
    const serverFacts = await factsProvider({ unit, subject: resolved.subject, actor: context.actor, requester: context.actor, payload })
    const finalActor = currentAccessActor(context.actor)
    const finalAccess = resolveSubject(finalActor, resolved.subject, unit, context.body?.accessReason ?? context.query?.accessReason, false)
    if (finalAccess.response) return finalAccess.response
    const staffOnly = { 'highered.student-aid.package-release': ['financial_aid_reviewer', 'aid-director'], 'highered.registration.hold-clearance': ['registrar', 'institution-admin'], 'highered.records.grade-finalization': ['educator'], 'highered.records.grade-unlock': ['educator'], 'highered.academics.policy-change': ['executive'], [BOOKING_UNIT]: ['student'], [RESCHEDULE_UNIT]: ['student'], [CANCEL_UNIT]: ['student'] }
    if (staffOnly[unit.id] && !hasRole(finalActor, ...staffOnly[unit.id])) return failure(403, 'ROLE_REQUIRED', 'This operation belongs to the owning office.')
    // An instructor finalizes or unlocks only a class they teach (8.81.7); another instructor's class is refused like a missing one.
    if (CLASS_GRADE_UNITS.includes(unit.id) && !isInstructorOf(context.actor.id, payload?.classId)) return failure(403, 'NOT_YOUR_CLASS', 'That class is not one you teach.')
    const scheduleReview = unit.id === SCHEDULE_APPROVAL ? scenarioReview({ measured: serverFacts.server?.schedule, payload, descriptor: gateFor(context.actor, resolved.subject, serverFacts.policyScope), now: now() }) : null
    const drafted = proposals.draft({
      intent,
      agentId: agent.id,
      steps,
      rationale,
      citations,
      // requestedBy is set last so no provider or client value can replace it; approval excludes this person.
      facts: { ...serverFacts, ...(scheduleReview ? { scheduleReview } : {}), requestedBy: { id: context.actor.id }, ...(policyCatalog.configured() ? { policyScope: policyCatalog.runtimeScope(resolved.subject, serverFacts.policyScope) } : {}) },
    })
    auditEvent('proposal.requested', context.actor, [{ type: 'proposal', id: drafted.id }, { type: 'person', id: resolved.subject }], { workUnitId: unit.id })
    const checked = proposals.checkPolicy(drafted.id)
    if (checked.status === 'rejected') {
      return failure(403, 'POLICY_DENIED', checked.decision.denials[0]?.reason || 'Policy does not permit this.', { proposalId: checked.id })
    }
    try {
      const submitted = proposals.submitForApproval(drafted.id)
      return respond(submitted.status === 'approved' ? 200 : 202, { proposal: { id: submitted.id, status: submitted.status, decision: decisionSummary(submitted), expiresAt: submitted.expiresAt } })
    } catch (error) {
      if (error instanceof ProposalError && ['CONSENT_REQUIRED', 'RECOMMEND_ONLY'].includes(error.code)) {
        return failure(409, error.code, error.message, { proposalId: checked.id, requiredConsents: checked.decision.requiredConsents })
      }
      throw error
    }
  }

  // work-unit routes from the registry: the planned API paths
  const seen = new Set(routes.map((item) => `${item.method} ${item.matcher.source}`))
  for (const unit of workUnits) {
    const { method, path } = unit.api
    if (!path.startsWith('/v1/') || path.startsWith('/v1/platform/')) throw new Error(`Work unit ${unit.id} has an unmountable path ${path}.`)
    const key = `${method} ${compile(path).source}`
    if (seen.has(key)) throw new Error(`Duplicate route ${method} ${path}.`)
    seen.add(key)

    if (unit.effect === 'read') {
      route(method, path, anyone, (context) => performRead(unit, context))
    } else {
      route(method, path, anyone, async (context) => {
        const gate = gatewayCheck(context.actor, unit, context.channel)
        if (!gate.allowed) return failure(403, gate.code, gate.reason)
        const resolved = resolveSubject(context.actor, context.body.subject, unit, context.body.accessReason)
        if (resolved.response) return resolved.response
        const staffOnly = { 'highered.student-aid.package-release': ['financial_aid_reviewer', 'aid-director'], 'highered.registration.hold-clearance': ['registrar', 'institution-admin'], [POLICY_CHANGE_UNIT]: ['executive'], [BOOKING_UNIT]: ['student'], [RESCHEDULE_UNIT]: ['student'], [CANCEL_UNIT]: ['student'] }
        if (staffOnly[unit.id] && !hasRole(context.actor, ...staffOnly[unit.id])) return failure(403, 'ROLE_REQUIRED', 'This operation belongs to the owning office.')
        const agent = getAgentForWorkUnit(unit.id)
        if (!agent) return failure(500, 'NO_OWNING_AGENT', 'No agent owns this work unit.')
        // Entities a client names are a hint, not a fact: a plain type, and never another person.
        const targetEntities = (Array.isArray(context.body.targetEntities) ? context.body.targetEntities.slice(0, 20) : [])
          .map((item) => ({ type: text(item?.type, 40), id: text(item?.id, 100) }))
          .filter((item) => /^[a-z][a-z_-]{0,39}$/.test(item.type) && item.id)
          .filter((item) => !['person', 'student'].includes(item.type) || item.id === resolved.subject)
        const intent = createIntent({
          subject: { id: resolved.subject, roles: resolved.subject === context.actor.id ? context.actor.roles : [] },
          channel: context.channel,
          utterance: text(context.body.utterance, 4000),
          goal: text(context.body.goal, 500) || unit.label,
          targetEntities,
          consentScopes: consent.scopesFor(resolved.subject), // from the store, never from the request
          createdAt: now(),
        })
        let payload = isPlain(context.body.payload) ? context.body.payload : {}
        const guardFor = Object.hasOwn(payloadGuards, unit.id) ? payloadGuards[unit.id] : unit.id === POLICY_CHANGE_UNIT ? (({ payload: input }) => policyChangePayload({ input, sectionRows: imports.datasetRows('sections'), enrollmentRows: imports.datasetRows('enrollments') })) : supportGuards[unit.id]
        if (guardFor) {
          try { payload = guardFor({ subject: resolved.subject, payload, actor: context.actor }) }
          catch (error) { if (!error?.code) throw error; return failure(409, error.code, error.message) }
        }
        return draftForReview({
          context, unit, resolved, agent, intent,
          steps: [{ workUnitId: unit.id, payload }],
          rationale: text(context.body.rationale, 2000) || `Requested through ${unit.api.path}`,
          payload,
        })
      }, { writes: true, proposals: true })
    }
  }

  // ---- model-driven agents (agent-ask.js) --------------------------------------
  // The launcher injects each runner; this route holds every rule that does not belong to the model:
  // the person must be allowed to propose what the agent proposes, the agent's reads go through performRead as that
  // person, and what it drafts goes through draftForReview, so policy, consent and the approver rules are unchanged.
  const AGENT_REFUSALS = new Set(['READ_NOT_ALLOWED', 'ARGS_INVALID', 'UNSUPPORTED_PROPOSAL', 'RATIONALE_REQUIRED', 'MODEL_REPLY_INVALID', 'MODEL_ACTION_UNKNOWN', 'READ_LIMIT', 'STEP_PAYLOAD_INVALID', 'AGENT_NO_ANSWER', 'AGENT_SCOPE', 'TOOL_NOT_BOUND', 'NO_STEPS', 'CITATIONS_REQUIRED'])
  route('POST', '/v1/platform/agents/:name/ask', anyone, async (context) => {
    const runner = Object.hasOwn(agentRunners, context.params.name) ? agentRunners[context.params.name] : null
    if (!runner) return failure(404, 'AGENT_NOT_FOUND', 'No such agent.')
    const request = text(context.body?.request, AGENT_REQUEST_MAX)
    if (!request) return failure(400, 'REQUEST_REQUIRED', 'Say what you want the agent to do.')
    const unit = workUnits.find((item) => item.id === runner.proposes)
    const owner = unit && getAgentForWorkUnit(unit.id)
    if (!unit || !owner || owner.id !== runner.agentId) return failure(500, 'AGENT_MISCONFIGURED', 'This agent is not set up to propose a work unit it owns.')
    // Before any model is asked: the agent declares who may ask it (no list, no asking), and the person must be allowed to
    // propose what the agent would propose.
    if (!Array.isArray(runner.roles) || !runner.roles.length) return failure(500, 'AGENT_MISCONFIGURED', 'This agent does not say who may ask it.')
    if (!hasRole(context.actor, ...runner.roles)) return failure(403, 'ROLE_REQUIRED', 'Your role does not permit asking this agent.')
    const gate = gatewayCheck(context.actor, unit, context.channel)
    if (!gate.allowed) return failure(403, gate.code, gate.reason)
    const resolved = resolveSubject(context.actor, undefined, unit, undefined)
    if (resolved.response) return resolved.response
    const intent = createIntent({
      subject: { id: resolved.subject, roles: context.actor.roles },
      channel: context.channel,
      utterance: request,
      goal: unit.label,
      targetEntities: [],
      consentScopes: consent.scopesFor(resolved.subject), // from the store, never from the request
      createdAt: now(),
    })
    const readAs = async (workUnitId, query) => {
      const readUnit = workUnits.find((item) => item.id === workUnitId)
      if (!readUnit || !runner.reads.includes(workUnitId)) throw Object.assign(new Error('The agent may not read that.'), { code: 'READ_REFUSED', status: 403, refusal: 'READ_NOT_ALLOWED' })
      const response = await performRead(readUnit, { actor: context.actor, channel: context.channel, query, body: {} })
      if (response.status !== 200) throw Object.assign(new Error(response.body?.error?.message || 'That read was refused.'), { code: 'READ_REFUSED', status: response.status, refusal: response.body?.error?.code })
      return response.body.data
    }
    const record = (outcome, extra = {}, entityRefs = []) => auditEvent('agent.asked', context.actor, [{ type: 'agent', id: runner.agentId }, ...entityRefs], { agent: context.params.name, outcome, ...extra })
    let result
    try {
      result = await runner.ask({ intent, request, readAs })
    } catch (error) {
      if (error?.code === 'READ_REFUSED') { record('read_refused', { code: error.refusal || error.code }); return failure(error.status === 403 ? 403 : 409, error.refusal || 'READ_REFUSED', error.message) }
      if (error?.name === 'AgentRuntimeError' && error.code === 'MODEL_UNAVAILABLE') { record('model_unavailable', { code: error.details?.code ?? null }); return failure(503, 'AGENT_UNAVAILABLE', 'The agent could not get an answer from its model, so it drafted nothing.', { code: error.details?.code ?? null }) }
      if (error?.name === 'AgentRuntimeError' && AGENT_REFUSALS.has(error.code)) { record('refused', { code: error.code }); return failure(422, 'AGENT_OUTPUT_REFUSED', 'The agent\'s answer was refused by the rules that bound it, so nothing was drafted.', { code: error.code, reason: error.message }) }
      throw error
    }
    // What an approver may see about how this was drafted. No prompt text and no request text.
    const info = { agent: context.params.name, mode: result.trace.route?.mode ?? null, label: result.trace.route?.label ?? null, reads: result.trace.reads, promptVersion: result.trace.promptVersion, durationMs: result.trace.durationMs }
    const auditTrace = { mode: info.mode, source: result.trace.route?.source ?? null, connection: result.trace.route?.connection ?? null, fallbackUsed: Boolean(result.trace.route?.fallbackUsed), promptVersion: info.promptVersion, reads: info.reads, durationMs: info.durationMs }
    if (result.declined) { record('declined', auditTrace); return respond(200, { declined: true, reason: result.reason, agent: info }) }
    if (!result.steps.length) { record('refused', { code: 'NO_STEPS' }); return failure(422, 'AGENT_OUTPUT_REFUSED', 'The agent drafted nothing.', { code: 'NO_STEPS' }) }
    if (!hasRole(currentAccessActor(context.actor), ...runner.roles)) return failure(403, 'ROLE_REQUIRED', 'Your role no longer permits asking this agent.')
    const response = await draftForReview({ context, unit, resolved, agent: owner, intent, steps: result.steps, rationale: result.rationale, citations: result.citations, payload: result.steps[0].payload })
    const proposalId = response.body?.proposal?.id
    record(response.status < 300 ? 'drafted' : 'not_submitted', { ...auditTrace, ...(response.status < 300 ? {} : { code: response.body?.error?.code }) }, proposalId ? [{ type: 'proposal', id: proposalId }] : [])
    if (response.status < 300) response.body.agent = info
    return response
  }, { writes: true, proposals: true })

  // ---- request handling ------------------------------------------------------

  const buckets = new Map()
  const actorBuckets = new Map()
  const writeBuckets = new Map()
  const failedAuth = new Map()
  const overLimit = (map, key, limit, windowMs, add = 1) => {
    const stamp = Date.parse(now())
    if (map.size >= MAX_TRACKED_KEYS) {
      // bounded memory: drop expired windows, and if an attacker is rotating keys, start over rather than grow
      for (const [existing, value] of map) if (stamp - value.start >= windowMs) map.delete(existing)
      if (map.size >= MAX_TRACKED_KEYS) map.clear()
    }
    const bucket = map.get(key)
    if (!bucket || stamp - bucket.start >= windowMs) { map.set(key, { start: stamp, count: add }); return false }
    bucket.count += add
    return bucket.count > limit
  }

  const mapError = (error, requestId) => {
    if (error instanceof WorkflowError) return failure(error.status, error.code, error.message, error.details)
    if (/^(OWNER_|CARD_EVIDENCE_|INTAKE_|CASE_|CONSENT_REQUIRED$|PAYMENT_|ROLE_SOURCE_|ROLE_REQUEST_|ROLE_REQUEST_NOT_FOUND$|DEPARTMENT_SCOPE_|CERTIFICATION_|CREDENTIAL_NOT_LOADED$|PREFERENCES_NOT_LOADED$|SUBJECT_MISMATCH$|ALREADY_MATCHED$|MATCH_REFUSED$|MAINTENANCE_NOT_LOADED$|ALREADY_SCHEDULED$|ALREADY_ROUTED$|CITATION_NOT_LOADED$|DISCLOSURE_NOT_LOADED$|TARGET_|MODERATION_NOT_DUE$|SELF_APPROVAL$)/.test(error?.code || '')) {
      const unavailable = /STORAGE|STORE_CORRUPT|AUDIT_UNAVAILABLE/.test(error.code)
      return failure(unavailable ? 503 : 409, error.code, unavailable ? 'The owning record or audit store is unavailable; do not assume completion.' : 'The owning service refused this decision. Review the current source, consent and approval before retrying.')
    }
    if (error instanceof ProposalError) return failure(PROPOSAL_STATUS[error.code] || 409, error.code, error.message, error.details)
    if (error.code === 'SIMULATION_INVALID') return failure(400, error.code, error.message)
    if (error instanceof PolicyWorkflowError && error.code.startsWith('ACCESS_POLICY_')) return failure(error.code==='ACCESS_POLICY_CORRUPT'?503:error.code==='ACCESS_POLICY_INVALID'?400:error.code==='ACCESS_POLICY_NOT_FOUND'?404:403,error.code,error.message)
    if (error instanceof PolicyWorkflowError) return failure(POLICY_STATUS[error.code] || 409, error.code, error.message, error.reason)
    if (error instanceof RetentionError) return failure(error.status, error.code, error.message)
    if (error instanceof DictionaryApiError) return failure(error.status, error.code, error.message)
    if (error instanceof ProfileError) return failure(error.status, error.code, error.message)
    if (error instanceof LmsImportError) return failure({ NOT_YOUR_CLASS: 403, CLASS_LOCKED: 409, LMS_NOT_CONFIGURED: 409, IMPORT_NOT_FOUND: 404, LMS_READ_FAILED: 502, LMS_STORE_CORRUPT: 503 }[error.code] ?? 400, error.code, error.message)
    if (error instanceof GradeError) return failure(error.code === 'NOT_YOUR_CLASS' ? 403 : error.code === 'CLASS_LOCKED' ? 409 : error.code === 'GRADE_STORE_CORRUPT' ? 503 : 400, error.code, error.message)
    if (error instanceof ConsentError) return failure(400, error.code, error.message)
    if (error instanceof SupportAppointmentError) return failure(error.status, error.code, error.message)
    if (error instanceof AccessReportError) return failure(error.status, error.code, error.message)
    if (error instanceof NotificationError) return failure(error.code === 'NOTIFICATION_NOT_FOUND' ? 404 : error.code === 'NOTIFICATION_STORAGE_UNAVAILABLE' ? 503 : 400, error.code, error.message)
    if (error instanceof AuthorizationError) return failure(error.status, error.code, error.message)
    if (error instanceof AssignmentError) return failure(error.status, error.code, error.message)
    if (error instanceof WorkspaceError) return failure(error.status, error.code, error.message, error.details)
    if (error instanceof StateError) return failure(error.status, error.code, error.message, error.details)
    if (error instanceof ImportError) return failure(IMPORT_STATUS[error.code] || 409, error.code, error.message, error.details)
    if (error instanceof BindingError) return failure({ BINDING_INVALID: 400, RATIONALE_REQUIRED: 400, PERSON_REQUIRED: 403, NOT_FOUND: 404, BINDING_STORE_UNREADABLE: 503 }[error.code] ?? 409, error.code, error.message, error.details)
    onError(error, requestId)
    return failure(500, 'INTERNAL_ERROR', 'The request could not be completed.', { requestId })
  }

  const executionsInFlight = new Set()
  const api = {
    audit, eventStore, dictionary, consent, authorizations, accessReports, supportAppointments, assignments, privateWorkspaces, policies, policyCatalog, policyFindings, policyAssurance, institutionAccess, proposals, imports, catalogBindings, profiles, state, freeText, retention, workflows, notifications: notifier,
    /** An owner calls after its successful decision is persisted. Disconnected owners are refused, not simulated. */
    recordOwnerDecision: (owner, id) => serviceEvents.record(owner, id),
    /** A connected system failed or sent inconsistent data (8.23.26): recorded once per system and kind in a quiet period, with no record content. */
    recordIntegrationFailure: createIntegrationFailureRecorder({ audit, now }),
    /** Consent a server-side caller (for example an AIRouter egress) must use for this person. */
    consentFor: (subjectId) => consent.scopesFor(subjectId),
    /** The notification channels a person kept on their account (8.27.49), or null; the reminder service reads it. */
    channelChoicesFor: channelChoicesFor(accountPreferences),
    /** Trusted gateway seam for an approved action; the proposal service records execution or failure in the audit chain. */
    async executeApprovedProposal(id, { actor, session, channel = 'web' }) {
      const accessRecord=proposals.snapshot().find(row=>row.id===id)
      if(!accessRecord||!recordAccess(actor,accessRecord,'execute'))throw new PolicyWorkflowError('ACCESS_POLICY_DENIED','Current institution policy does not permit execution.')
      if (executionsInFlight.has(id)) throw new ProposalError('EXECUTION_IN_PROGRESS', 'This proposal is already being executed.')
      executionsInFlight.add(id)
      try {
        return await proposals.execute(id, { actor, session, channel,
          executor: ({ proposal, grant }) => {if(!recordAccess(actor,proposal,'execute'))throw new PolicyWorkflowError('ACCESS_POLICY_DENIED','Access changed before dispatch.');return createProposalExecutor({ ...supportActions, ...actionHandlers }, { onExecuted: recordExecution })({ proposal, grant, actor })} })
      } finally { executionsInFlight.delete(id) }
    },

    async handle({ method = 'GET', path = '/', query = {}, headers = {}, body = null, ip = 'unknown' } = {}) {
      const requestId = globalThis.crypto.randomUUID()
      const out = (response) => ({ ...response, headers: { ...response.headers, 'x-request-id': requestId } })
      try {
        const verb = String(method).toUpperCase()
        let matched = null
        for (const candidate of routes) {
          if (candidate.method !== verb) continue
          const match = candidate.matcher.exec(path)
          if (match) { matched = { candidate, params: { ...match.groups } }; break }
        }
        if (!matched) return out(failure(404, 'NOT_FOUND', 'No such route.'))
        const { candidate, params } = matched

        if (overLimit(buckets, ip, limits.limit, limits.windowMs)) return out(failure(429, 'RATE_LIMITED', 'Too many requests.', undefined, { 'retry-after': '60' }))
        if (candidate.public) return out(await candidate.handler({ query: isPlain(query) ? query : {}, body: isPlain(body) ? body : {}, headers, ip }))

        // Expiries are observable even after a native cookie/token authenticator starts returning null.
        accessSessions.observe(headers)
        const signedIn = authenticator.authenticate(headers)
        const actor = signedIn ? resolvePerson(signedIn) : null
        if (!actor) {
          if (overLimit(failedAuth, ip, limits.failedAuthLimit, limits.windowMs)) return out(failure(429, 'RATE_LIMITED', 'Too many failed attempts.', undefined, { 'retry-after': '60' }))
          return out(failure(401, 'AUTHENTICATION_REQUIRED', 'Sign in to continue.', undefined, { 'www-authenticate': 'Bearer' }))
        }
        const access = accessSessions.check(actor, signedIn, { touch: path !== '/v1/platform/recover' && !storage.failed() })
        if (!access.allowed) return out(failure(401, 'AUTHENTICATION_REQUIRED', 'Sign in again to continue.', undefined, { 'www-authenticate': 'Bearer' }))
        // Per person as well as per address: one account cannot flood the ledger from many addresses.
        if (overLimit(actorBuckets, actor.id, limits.actorLimit, limits.windowMs)) return out(failure(429, 'RATE_LIMITED', 'Too many requests.', undefined, { 'retry-after': '60' }))
        if (candidate.writes && overLimit(writeBuckets, actor.id, limits.writeLimit, limits.windowMs)) return out(failure(429, 'RATE_LIMITED', 'Too many changes; slow down.', undefined, { 'retry-after': '60' }))
        if (candidate.writes && storage.failed()) return out(failure(503, 'STORAGE_UNAVAILABLE', 'Changes are paused because the record store is unavailable.'))
        if (candidate.writes && !ledgerIntact) return out(failure(503, 'LEDGER_INTEGRITY', 'Changes are paused: the audit ledger failed verification and needs review.'))

        // A session that came from an LMS launch reaches only routes that declare an LMS action, each decided by the LMS policies (lti-access.js).
        if (actor.lti) {
          const limited = ltiAccess.gate({ actor, declared: candidate.lti, request: { params, query: isPlain(query) ? query : {} } })
          if (limited) return out(failure(limited.status, limited.code, limited.message, limited.details))
        }
        const denied = candidate.authorize(actor)
        if (denied) return out(denied)
        if (candidate.writes && !isPlain(body)) return out(failure(400, 'BODY_INVALID', 'Send a JSON object.'))

        const channel = INTERFACE_CHANNELS.includes(headers['x-channel']) ? headers['x-channel'] : 'web'
        const response = await candidate.handler({ actor, params, query: isPlain(query) ? query : {}, body: isPlain(body) ? body : {}, channel, headers })
        if (candidate.proposals) persistProposals()
        // Whatever this change made worth telling someone is queued now and sent without holding up the answer.
        if ((candidate.proposals || candidate.notify) && !storage.failed()) {
          try { notifier.sweep(); notifier.runDue().catch(() => {}) } catch (error) { onError(error, requestId) }
        }
        // A change that could not be written to the ledger or store must not look successful.
        if (candidate.writes && storage.failed()) return out(failure(503, 'STORAGE_UNAVAILABLE', 'The change could not be recorded; do not assume it took effect.'))
        return out(response)
      } catch (error) {
        try { if (storage.failed()) return out(failure(503, 'STORAGE_UNAVAILABLE', 'The record store is unavailable.')) } catch { /* fall through */ }
        return out(mapError(error, requestId))
      }
    },
  }
  return api
}
