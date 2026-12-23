#!/usr/bin/env node
import { createEvent } from '../src/contracts/event.js'
import { createComplianceRecords, createComplianceService, createComplianceActionRecords, createComplianceActionHandlers } from '../packages/compliance/src/index.js'
import { createCampusConnections } from '../packages/platform-server/src/campus-connections.js'
import { createOwnerDecisionStore } from '../packages/platform-server/src/owner-decision-store.js'
import { createEducatorReadHandlers } from '../packages/platform-server/src/educator-classes.js'
import { createSupportDecisionOwner, createSupportService } from '../packages/student-support/src/index.js'
import { createIdDecisionOwner, idTablesFromPublished, createStudentIdService, createIdReadHandlers } from '../packages/student-id/src/index.js'
import { createPeopleActionRecords, createPeopleActionHandlers, createPeopleDecisionOwner, recordAccessCertification } from '../packages/people/src/index.js'
import { createHousingDecisionOwner } from '../packages/dorms/src/index.js'
import { createParkingDecisionOwner } from '../packages/parking/src/index.js'
import { createSafetyDecisionOwner } from '../packages/safety/src/index.js'
import { createCampusLifeDecisionOwner } from '../packages/campus-life/src/index.js'
import { createDiningBalanceFeed } from '../packages/food-plans/src/balance-feed.js'
import { createParkingCountFeed } from '../packages/parking/src/count-feed.js'
import { createCampusDirectoryFeeds } from '../packages/campus-life/src/feeds.js'
import { createCampusMessageDelivery } from '../packages/campus-life/src/delivery.js'
import { createMarketCircleDelivery, createRecruitingAudienceFeed } from '../packages/recruiting/src/marketcircle.js'
// Starts the HigherEd platform API for development and pilots.
//
//   PLATFORM_DATA_DIR  where the ledger, records and policy stores live when there is no database (default .data/platform)
//   HIGHERED_DATABASE_URL  a postgres:// connection string: with it the stores live in Postgres instead of files. Keep the value in a
//                          secret store and .env.local, never in a committed file. Run `npm run platform:migrate` first; the server
//                          refuses to start on a database that has not been migrated. Unset, the file store is used as before.
//   PLATFORM_PORT      default 8787
//   PLATFORM_HOST      default 127.0.0.1 (loopback). Put TLS in front before exposing it.
//   PLATFORM_ORIGINS   comma-separated browser origins allowed by CORS (default none)
//   PLATFORM_ALLOW_STATE_DELETE  true lets a person delete their own hand-off records, so a demo reset sticks (default off)
//   PLATFORM_AUDIT_HMAC_KEY      at least 32 characters; signs every audit entry so a rewritten ledger fails verification.
//                                Keep it outside the data directory (a secret store). Required outside local mode (NODE_ENV
//                                production or a non-loopback PLATFORM_HOST): the server does not start without it. In local
//                                mode a missing key only warns, and the ledger is hash-chained but not signed.
//   PLATFORM_AUDIT_CHECKPOINT_FILE  an absolute path outside the data directory where the newest ledger position is
//                                kept (append only), so a ledger cut back to an earlier state is refused at start.
//                                The server account should be able to append to it but not rewrite it. Required outside
//                                local mode: the server does not start without it. In local mode a missing path only warns.
//   PLATFORM_SESSION_IDLE_SECONDS / PLATFORM_SESSION_MAX_SECONDS  idle and absolute session limits (defaults 1800 and 28800).
//   HIGHERED_CERTIFICATE_SIGNING_KEY  at least 32 characters; the Records credential used for signed legal documents,
//                                     including official transcripts. Keep it in the configured secret store.
//
// LTI 1.3 (a learning management system launches the platform as a tool). Both are optional and off until set:
//   PLATFORM_LTI_TOOL_PRIVATE_KEY  the tool's RSA private key (PEM, at least 2048 bits), filled from the secret store; never
//                                  stored by the platform. PLATFORM_LTI_TOOL_KEY_ID names it; give a new id for a new key and the
//                                  old public key stays published for an overlap. Both are needed, and the key set is at
//                                  /v1/platform/lti/jwks.
//   PLATFORM_LTI_REGISTRATIONS_FILE  a JSON file of LMS registrations (issuer, clientId, deploymentIds, three https addresses),
//                                  loaded into the records store at start: added or replaced, never deleted.
//   The launch itself (login at /v1/platform/lti/login, launch at /v1/platform/lti/launch) is served whenever browser sign-in
//   below is on, because it signs people in through the same sessions; it needs no further setting. Give the LMS these two
//   addresses at this platform's own origin (the one in PLATFORM_OIDC_REDIRECT_URI). A launch signs a person in only when the
//   LMS sends a verified email that matches exactly one student or staff record, and grants no role (step 3.7.5 maps roles).
//
// Sign-in with the college's identity provider (OpenID Connect). Set all of these to turn it on:
//   PLATFORM_OIDC_ISSUER         the provider's issuer address (https)
//   PLATFORM_OIDC_AUDIENCE       the audience this platform is registered as
//   PLATFORM_OIDC_JWKS_URI       where the provider publishes its signing keys (https)
//   PLATFORM_OIDC_ROLE_MAP_FILE  a JSON file mapping provider groups to platform roles, e.g. {"Registrar Office": "registrar"}
//   PLATFORM_OIDC_ROLE_CLAIM     the claim that carries groups (default "groups")
// Browser sign-in (the authorization-code flow) is added when these are set as well:
//   PLATFORM_OIDC_CLIENT_ID      the client id the provider registered for this platform
//   PLATFORM_OIDC_REDIRECT_URI   the https address the provider returns to: <platform address>/v1/platform/auth/callback
//   PLATFORM_SESSION_SECRET      at least 32 characters; signs the session cookie. Rotating it signs everyone out.
//   PLATFORM_OIDC_CLIENT_SECRET  only if the provider issued one (give a reference from your secret store, never the value in a file)
// Working offline, demos and acceptance tests: PLATFORM_OIDC_STUB=true simulates Google sign-in on this machine, with seed people for each role
// (PLATFORM_OIDC_STUB=generic keeps the older group-based stand-in). It is refused in production, off
// loopback, and beside real provider settings.
// With sign-in on, the development tokens below are neither accepted nor printed unless PLATFORM_DEV_TOKENS=true. They are for local
// mode only (NODE_ENV not production, PLATFORM_HOST loopback): anywhere else they are off, PLATFORM_DEV_TOKENS=true stops the start,
// and so does having no sign-in provider.
//
// Scheduling agent (step 7.10.8):
//   PLATFORM_AGENT_MODE        replay (answer from the committed recordings; the default when no model is configured), live (ask the model),
//                              record (ask the model and keep each answer as a live recording) or author (write demo fixtures from a
//                              built-in stand-in; demonstration data only). With no model and no demonstration data there is no agent.
//   PLATFORM_AGENT_RECORDINGS  another recordings file than packages/agent-runtime/recordings/scheduling-agent.json
//
// AI models (server side only; put keys in .env.local, which is not committed):
//   HIGHERED_AI_PRIMARY_*   a direct, keyed, OpenAI-compatible connection (BASE_URL, API_KEY, MODEL, SPEECH_MODEL, VOICE_MODEL)
//   HIGHERED_AI_BACKUP_*    the same shape, used when the primary fails
//   HIGHERED_AI_AIROUTER_*  AIRouter as one more option (ENABLED=true, BASE_URL, TOKEN); HIGHERED_AI_ORDER sets the order
//
// Tokens are generated at startup and printed once. They are development
// credentials for demo actors, not a substitute for the institution's identity provider.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createModelGateway, resolveModelConfig, describeModelConfig } from '../packages/model-gateway/src/index.js'
import { createRecordedGateway } from '../packages/model-gateway/src/index.js'
import { asAgentModel, createSchedulingAskRunner, createAuthorGateway } from '../packages/agent-runtime/src/index.js'
import {
  LedgerCheckpointError, auditCheckpointPolicy, createAuditCheckpoint, createFileCheckpointSink,
  combineAuthenticators, createAuditSigner, createDocumentSigner, createPlatformApi, createPlatformServer, openPlatformStorage, watchStorage,
  createThresholdFactsProvider, devTokenAuthenticator, devTokenPolicy, auditKeyPolicy, GOOGLE_SEED_RECORDS,
  issueToken, liveReadHandlers, signInFromEnvironment, demonstrationMode, notLoadedHandlers,
  ltiToolKeySettingsFromEnvironment, parseLtiRegistrationsFile,
  createReportHost, createReportActionHandlers, ReportHostError,
} from '../packages/platform-server/src/index.js'
import { seedDemonstrationAccessPolicy } from '../packages/platform-server/src/demo-access-policy.js'
import { NOTIFY_CONSENT_SCOPES } from '../packages/platform-server/src/notifications.js'
import * as reportsModule from '../packages/reports/src/index.js'
import { PROGRAM_CHANGE_POLICIES } from '../packages/agent-runtime/src/index.js'
import { FRONT_DOOR_POLICIES } from '../src/contracts/front-door-policies.js'
import { ACADEMIC_POLICIES, SUPERSEDED_DEMO_POLICY_IDS } from '../src/contracts/academic-policies.js'
import { MONEY_POLICIES, MONEY_SUPERSEDED_DEMO_POLICY_IDS } from '../src/contracts/money-policies.js'
import { SERVICES_POLICIES } from '../src/contracts/services-policies.js'
import { CAMPUS_POLICIES } from '../src/contracts/campus-policies.js'
import { REPORTS_POLICIES } from '../src/contracts/reports-policies.js'
import { COMPLIANCE_POLICIES } from '../src/contracts/compliance-policies.js'
import { REPORTS_PUBLISHED_ENTITIES, createReportsReadHandlersFromPublished } from '../packages/reports/src/index.js'
import { createHousingActionHandlers, createHousingReadHandlers, createHousingService, recordRoommatesMatched, recordMaintenanceScheduled } from '../packages/dorms/src/index.js'
import { createDiningActionHandlers, createDiningDecisionOwner, createDiningReadHandlers, createDiningService } from '../packages/food-plans/src/index.js'
import { createAcceptanceGate } from '../packages/platform-server/src/acceptance-gate.js'
import { createEmailAdapter, createLogmapSmsAdapter, createSimulatedOutbox, REMINDER_ENV } from '../packages/platform-server/src/reminder-channels.js'
import { createReminderService } from '../packages/platform-server/src/reminders.js'
import { describeLmsSettings, lmsSettingsFromEnvironment } from '../packages/platform-server/src/lms-settings.js'
import { createInboundSms } from '../packages/platform-server/src/sms-inbound.js'
import { createParkingReadHandlers, createParkingPermitView, recordFinePaid } from '../packages/parking/src/index.js'
import { createSafetyReadHandlers, createSafetyService, recordDisclosureDecided } from '../packages/safety/src/index.js'
import { createCampusLifeActionHandlers, createCampusLifeReadHandlers, recordContentDecided } from '../packages/campus-life/src/index.js'
import { createAdmissionsLifecycleOwner, createAdmissionsReadHandlers } from '../packages/admissions/src/index.js'
import { createRecruitingReadHandlers } from '../packages/recruiting/src/index.js'
import { createEnrollmentLifecycleOwner, createEnrollmentReadHandlers, createForecastSentenceReader } from '../packages/enrollment/src/index.js'
import { createProgramsReadHandlers } from '../packages/programs/src/index.js'
import { REGISTRATION_PUBLISHED_ENTITIES, createRegistrationLifecycleOwner, createRegistrationActionRecords, createRegistrationActionHandlers, createRegistrationReadHandlersFromPublished, registrationTablesFromPublished, holdsFromPublished } from '../packages/student-registration/src/index.js'
import { ACADEMICS_PUBLISHED_ENTITIES, createAcademicsActionRecords, createAcademicsActionHandlers, createAcademicsReadHandlersFromPublished } from '../packages/student-academics/src/index.js'
import { CATALOG_PUBLISHED_ENTITIES, createCatalogActionRecords, createCatalogActionHandlers, createCatalogReadHandlersFromPublished, createCatalogService } from '../packages/catalog/src/index.js'
import { createScheduleReadHandlers, generateStudentOptions, studentRulesFromCalendar } from '../packages/schedule-optimizer/src/index.js'
import { withGeneratedRegistrationOptions } from '../packages/platform-server/src/registration-options.js'
import { REGISTRATION_CALENDAR_ENV } from '../packages/student-registration/src/index.js'
import { campusTimeZoneFromEnvironment } from '../packages/student-registration/src/campus-time-zone.js'
import { RECORDS_PUBLISHED_ENTITIES, createRecordsActionHandlers, createRecordsReadHandlersFromPublished, createRecordsService, createTranscriptExporter, createTranscriptVerificationHandler, recordsTablesFromPublished } from '../packages/student-records/src/index.js'
import { FINANCE_PUBLISHED_ENTITIES, createFinanceActionHandlers, createFinanceReadHandlersFromPublished, financeTablesFromPublished } from '../packages/finance-operations/src/index.js'
import { AID_PUBLISHED_ENTITIES, createAidLifecycleOwner, aidTablesFromPublished, createStudentAidReadHandlers, createStudentAidService, createStudentAidActionHandlers, createStudentAidReadHandlersFromPublished } from '../packages/student-aid/src/index.js'
import { ELIGIBILITY_PUBLISHED_ENTITIES, createEligibilityReadHandlers, createEligibilityReadHandlersFromPublished, sapReviewsFromPublished, eligibilityTablesFromPublished, createEligibilityService } from '../packages/aid-eligibility/src/index.js'
import { createSupportActionHandlers, createSupportReadHandlers, recordCaseRouting, recordConsentEvent } from '../packages/student-support/src/index.js'
import { createHealthActionHandlers, createStudentHealthReadHandlers, createStudentHealthService, createHealthPilotDataset } from '../packages/student-health/src/index.js'
import { ID_PUBLISHED_ENTITIES, createStudentIdActionHandlers, createIdReadHandlersFromPublished, recordCardAdvance } from '../packages/student-id/src/index.js'
import { PEOPLE_PUBLISHED_ENTITIES, createPeopleReadHandlersFromPublished, createPeopleService, createPeopleDirectory, createPeopleReadHandlers, peopleTablesFromPublished, roleAssignmentsFromPublished, recordRoleChanges } from '../packages/people/src/index.js'
import { createOperationsReadHandlers, createOperationsService } from '../packages/business-operations/src/index.js'
import { defaultDataset, demonstrationApplicants } from '../packages/synthetic-data/src/index.js'
import { COMPLIANCE_PUBLISHED_ENTITIES, complianceTablesFromPublished, createComplianceReadHandlersFromPublished } from '../packages/compliance/src/index.js'

import { loadInstitutionPolicyData } from '../packages/platform-server/src/institution-policy-data.js'
import { createInstitutionSapPolicies, sapEligibilityOptions } from '../src/contracts/money-policies.js'
import { createAdmissionsService } from '../packages/admissions/src/index.js'
import { createCaseSummary, createReviewHandlers, createReviewWorkspace } from '../packages/review-workspace/src/index.js'
import { exampleDocket } from '../src/contracts/review-workspace.js'
import { createCampusLifeService } from '../packages/campus-life/src/index.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
if (fs.existsSync(path.join(root, '.env.local'))) process.loadEnvFile(path.join(root, '.env.local'))
const institutionPolicyData = loadInstitutionPolicyData({ root })
const modelConfig = resolveModelConfig(process.env)
const modelGateway = createModelGateway({ config: modelConfig })

// The scheduling agent (step 7.10.8). With a model connection configured it asks the model; with none it answers from the committed
// recordings and says so on every proposal. PLATFORM_AGENT_MODE overrides: replay, live, record (live, and keep each answer as a
// live recording) or author (write demo fixtures from a built-in stand-in, never shown as a live model). PLATFORM_AGENT_RECORDINGS
// names another recordings file (the recording commands use it).
const agentRecordingsFile = process.env.PLATFORM_AGENT_RECORDINGS || path.join(root, 'packages/agent-runtime/recordings/scheduling-agent.json')
const agentMode = process.env.PLATFORM_AGENT_MODE || (modelConfig.connections?.length ? 'live' : 'replay')
if (!['replay', 'live', 'record', 'author'].includes(agentMode)) throw new Error(`PLATFORM_AGENT_MODE must be replay, live, record or author, not ${agentMode}.`)
if (agentMode === 'live' && !modelConfig.connections?.length) throw new Error('PLATFORM_AGENT_MODE=live needs a model connection (HIGHERED_AI_AIROUTER_* or HIGHERED_AI_PRIMARY_*).')
const agentRecordings = fs.existsSync(agentRecordingsFile) ? JSON.parse(fs.readFileSync(agentRecordingsFile, 'utf8')) : { version: 1, entries: {} }
const keepRecording = (key, entry) => {
  agentRecordings.entries[key] = entry
  fs.mkdirSync(path.dirname(agentRecordingsFile), { recursive: true })
  fs.writeFileSync(agentRecordingsFile, `${JSON.stringify(agentRecordings, null, 2)}\n`)
}
const agentGateway = agentMode === 'author'
  ? createRecordedGateway({ recordings: agentRecordings, gateway: createAuthorGateway(), mode: 'record', onRecord: (key, entry) => keepRecording(key, { source: 'authored-fixture', model: 'author stand-in', text: entry.text }) })
  : createRecordedGateway({ recordings: agentRecordings, gateway: agentMode === 'replay' ? null : modelGateway, mode: agentMode, onRecord: agentMode === 'record' ? keepRecording : null })
const dataDir = path.resolve(process.env.PLATFORM_DATA_DIR || path.join(root, '.data', 'platform'))
const port = Number(process.env.PLATFORM_PORT || 8787)
const host = process.env.PLATFORM_HOST || '127.0.0.1'
// Whether demonstration data may answer is decided first, so a refused request stops the start before anything else is set up.
const demonstration = demonstrationMode({ env: process.env })
if (demonstration.problems.length) {
  for (const problem of demonstration.problems) console.error(problem)
  process.exit(1)
}
if (demonstration.on) console.warn('Demonstration data is on (this machine only): modules with nothing published answer from made-up records. Do not load a real college here.')
// The agent exists only where it can be honest: with a live model, or on demonstration data (recorded or authored). A real college
// with no model has no agent endpoint at all, and authored fixtures can never be switched on there.
if (agentMode === 'author' && !demonstration.on) throw new Error('PLATFORM_AGENT_MODE=author writes demo fixtures and needs PLATFORM_DEMONSTRATION_DATA=true.')
const agentRunners = (demonstration.on || agentMode === 'live' || agentMode === 'record')
  ? { scheduling: createSchedulingAskRunner({ model: asAgentModel(agentGateway) }) }
  : {}
// Outside local mode the audit signing key is required, so a missing one stops the start before anything else is set up.
const auditPolicy = auditKeyPolicy({ env: process.env, host })
if (auditPolicy.problems.length) {
  for (const problem of auditPolicy.problems) console.error(problem)
  process.exit(1)
}
// Likewise the checkpoint location: outside local mode the server does not start without one.
const checkpointPolicy = auditCheckpointPolicy({ env: process.env, host, dataDir })
if (checkpointPolicy.problems.length) {
  for (const problem of checkpointPolicy.problems) console.error(problem)
  process.exit(1)
}
const origins = (process.env.PLATFORM_ORIGINS || '').split(',').map((item) => item.trim()).filter(Boolean)

const actors = [
  { id: 'student-full', roles: ['student'] },
  { id: 'advisor-demo', roles: ['advisor'] },
  { id: 'registrar-demo', roles: ['registrar'] },
  { id: 'aid-demo', roles: ['financial_aid_reviewer'] },
  { id: 'admin-demo', roles: ['institution-admin'] },
  { id: 'operations-demo', roles: ['operations-manager'] },
  { id: 'access-demo', roles: ['access-admin'] },
  { id: 'auditor-demo', roles: ['auditor'] },
  { id: 'service-demo', roles: ['service'] },
  { id: 'author-demo', roles: ['policy-author'] },
  { id: 'reviewer-1', roles: ['policy-reviewer'] },
  { id: 'reviewer-2', roles: ['policy-reviewer'] },
  { id: 'reader-demo', roles: ['admissions-reader'] },
  { id: 'director-demo', roles: ['admissions-director'] },
  { id: 'recruiter-demo', roles: ['recruiter'] },
  { id: 'yield-demo', roles: ['enrollment-manager'] },
  { id: 'curriculum-demo', roles: ['curriculum-lead'] },
  { id: 'committee-demo', roles: ['curriculum-committee'] },
  { id: 'dean-demo', roles: ['dean'] },
  { id: 'catalog-demo', roles: ['catalog-manager'] },
  { id: 'scheduler-demo', roles: ['scheduler'] },
  { id: 'educator-demo', roles: ['educator'] },
  { id: 'educator-2-demo', roles: ['educator'] },
  { id: 'accounts-demo', roles: ['student-accounts'] },
  { id: 'aid-director-demo', roles: ['aid-director'] },
  { id: 'coach-demo', roles: ['support-coach'] },
  { id: 'id-office-demo', roles: ['id-office'] },
  { id: 'dept-admin-demo', roles: ['department-admin'] },
  { id: 'health-demo', roles: ['health-staff'] },
  { id: 'housing-demo', roles: ['housing-coordinator'] },
  { id: 'dining-demo', roles: ['dining-manager'] },
  { id: 'parking-demo', roles: ['parking-manager'] },
  { id: 'safety-demo', roles: ['safety-responder'] },
  { id: 'safety-lead-demo', roles: ['safety-lead'] },
  { id: 'moderator-demo', roles: ['events-moderator'] },
  { id: 'affairs-demo', roles: ['student-affairs'] },
  { id: 'research-demo', roles: ['institutional-research'] },
  { id: 'steward-demo', roles: ['data-steward'] },
  { id: 'exec-demo', roles: ['executive'] },
]
const issued = actors.map((actor) => ({ actor, ...issueToken({ ...actor, expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString() }) }))

let signInSetup
try {
  signInSetup = await signInFromEnvironment({ env: process.env, host, port })
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
const { bearer: oidc, signIn, stub: stubIdentityProvider } = signInSetup
if (signInSetup.mode === 'stub') console.warn(`Simulated sign-in is on (this machine only, no real accounts): open http://${host}:${port}/v1/platform/auth/login to choose a person, or add ?login_hint=registrar (also student, advisor, bursar, admin, auditor and others). It signs in whoever is chosen; the people who must be refused are marked on the page.`)
// Development tokens work only in local mode; anywhere else they are off, and asking for them, or having no provider, stops the start.
const devTokens = devTokenPolicy({ env: process.env, host, bearerProviderOn: Boolean(oidc), anyProviderOn: Boolean(oidc || signIn) })
if (devTokens.problems.length) {
  for (const problem of devTokens.problems) console.error(problem)
  process.exit(1)
}
const devTokensOn = devTokens.on
const devAuthenticator = devTokenAuthenticator({ policy: devTokens, entries: issued.map((item) => item.entry) })
if (oidc) {
  await oidc.refresh()
  setInterval(() => oidc.refresh().catch(() => console.error('Could not refresh the sign-in keys; the keys already held stay in use.')), 60 * 60 * 1000).unref()
}

let store
try {
  store = openPlatformStorage({ env: process.env, root: dataDir })
} catch (error) {
  console.error(`${error.message}${error.name === 'StorageStartError' ? '' : ' (the store could not be opened)'}`)
  process.exit(1)
}
const storage = store.storage
// Only each owning module interprets or writes its decision records. Reuse onboarded storage, with separate locked keys.
let academicActions
// The catalog owner's recorded release decisions: the authority a browse binding must cite (8.83.2). Read-only from here.
let catalogActionRecords
try {
  const options = { storage: storage.records, failed: () => storage.failed() }
  catalogActionRecords = createCatalogActionRecords(options)
  academicActions = {
    ...createRegistrationActionHandlers({ records: createRegistrationActionRecords(options) }),
    ...createAcademicsActionHandlers({ records: createAcademicsActionRecords(options) }),
    ...createCatalogActionHandlers({ records: createCatalogActionRecords(options) }),
  }
} catch (error) {
  console.error(error.message)
  store.close()
  process.exit(1)
}
// No new configuration or storage location: the already-onboarded records store holds segregated owner keys.
const createStore = (options) => createOwnerDecisionStore({ storage: storage.records, failed: () => storage.failed(), ...options })
const peopleOwner = createPeopleDecisionOwner({ createStore, dutyMatrix: institutionPolicyData.dutyMatrix, source: () => {
  const source = api?.imports
  if (!source) return {}
  const tables = peopleTablesFromPublished(source)
  return { ...(source.datasetRows('staff').length ? { staff: tables.staff } : {}), ...(source.datasetRows('role_assignments').length ? { roleAssignments: tables.roleAssignments } : {}) }
} })
const idOwner = createIdDecisionOwner({ createStore, source: () => api?.imports ? idTablesFromPublished(api.imports) || {} : {} })
const supportOwner = createSupportDecisionOwner({ createStore, consentForStudent: (id) => api?.consentFor(id) || [] })
const housingOwner = createHousingDecisionOwner({ createStore, roommateRule: institutionPolicyData.campusRules.roommate })
const parkingOwner = createParkingDecisionOwner({ createStore, fineRule: institutionPolicyData.campusRules.fine })
const safetyOwner = createSafetyDecisionOwner({ createStore, disclosureRule: institutionPolicyData.campusRules.disclosure })
const campusOwner = createCampusLifeDecisionOwner({ createStore, moderationRule: institutionPolicyData.campusRules.moderation })
const decisionOwners = { 'student-support': supportOwner, 'student-id': idOwner, people: peopleOwner, dorms: housingOwner, parking: parkingOwner, safety: safetyOwner, 'campus-life': campusOwner }
// While the store is failing the API refuses changes; if it stays failed the server stops so it is restarted onto a working connection.
const watcher = watchStorage({ storage, log: (line) => console.error(line), onGiveUp: () => process.exit(1) })
// Every module's reads come from what a customer has published. Demonstration data answers only when it is asked for
// (PLATFORM_DEMONSTRATION_DATA=true, refused in production or with a database); otherwise a module with nothing published
// says it is not loaded, and so does one that has no published-data reader yet.
let api
const live = (entities, build, loadedWhen, always) => liveReadHandlers({ getImports: () => api?.imports, entities, build, demonstration: demonstration.on, loadedWhen, always })
const demonstrationOnly = (handlers) => (demonstration.on ? handlers : notLoadedHandlers(handlers))
const liveRegistration = live(REGISTRATION_PUBLISHED_ENTITIES, createRegistrationReadHandlersFromPublished, ['sections', 'enrollments'])
// Browse reads only through a verified binding of an approved release to the published snapshot (8.83.2); `api` is created after the handlers.
const catalogBrowseBindings = { verify: () => (api?.catalogBindings ? api.catalogBindings.verify() : { ok: false, reason: 'release_not_bound' }) }
const liveCatalog = live(CATALOG_PUBLISHED_ENTITIES, (source, options) => createCatalogReadHandlersFromPublished(source, { ...options, bindings: catalogBrowseBindings }), ['courses'])
const liveRecords = live(RECORDS_PUBLISHED_ENTITIES, createRecordsReadHandlersFromPublished, ['grades'])
const liveFinance = live(FINANCE_PUBLISHED_ENTITIES, createFinanceReadHandlersFromPublished, ['charges'])
const currentSapRule = () => {
  const active = api?.policies.active() || []
  const threshold = (id, fallback) => active.find((item) => item.id === `institution.sap.${id}`)?.conditions[0]?.value ?? fallback
  return { ...institutionPolicyData.sap, minGpa: threshold('gpa', institutionPolicyData.sap.minGpa), minPace: threshold('pace', institutionPolicyData.sap.minPace) }
}
const eligibilityOptions = { ...sapEligibilityOptions(institutionPolicyData.sap), rule: currentSapRule }
const currentEligibilityService = (source) => {
  const tables = source ? eligibilityTablesFromPublished(source) : null
  if (!tables && !demonstration.on) return null
  const base = defaultDataset()
  return createEligibilityService(tables ? { ...base, tables: { ...base.tables, ...tables } } : base, eligibilityOptions)
}
const liveEligibility = live(ELIGIBILITY_PUBLISHED_ENTITIES, (source, options) => {
  const service = currentEligibilityService(source)
  return service ? createEligibilityReadHandlers(service) : createEligibilityReadHandlersFromPublished(source, { ...options, demonstration: false })
}, ['grades', 'aid_awards', 'sap_reviews'])
const liveAcademics = live(ACADEMICS_PUBLISHED_ENTITIES, createAcademicsReadHandlersFromPublished, ['students', 'grades'])
const peopleReads = (source, options) => {
  const reads = createPeopleReadHandlersFromPublished(source, { ...options, dutyMatrix: institutionPolicyData.dutyMatrix })
  const base = defaultDataset()
  const tables = source ? peopleTablesFromPublished(source) : null
  const dataset = tables ? { ...base, meta: { ...base.meta, asOf: new Date().toISOString() }, tables: { ...base.tables, ...tables } } : base
  const directory = createPeopleDirectory(createPeopleService(dataset, { dutyMatrix: institutionPolicyData.dutyMatrix }), { dutyMatrix: institutionPolicyData.dutyMatrix, reviewRule: institutionPolicyData.reviewCadence })
  const schedule = createPeopleReadHandlers(directory)['highered.people.review-schedule']
  return { ...reads, 'highered.people.review-schedule': { ...schedule, run: (context) => {
    if (!options.demonstration && !source?.datasetRows('role_assignments').length) return { found: false, notRecorded: true, rule: institutionPolicyData.reviewCadence, message: 'Role assignments are not recorded yet, so there is no access review schedule to show.' }
    return schedule.run(context)
  } } }
}
// The rule is available even before staff is loaded; absence of a role table is not an empty, certified schedule.
const livePeople = live(PEOPLE_PUBLISHED_ENTITIES, peopleReads, ['staff', 'role_assignments', 'advising_relationships'], ['highered.people.review-schedule'])
const liveCompliance = live(COMPLIANCE_PUBLISHED_ENTITIES, createComplianceReadHandlersFromPublished, ['compliance_obligations', 'compliance_attestations'], ['highered.compliance.policy'])
// Reports reads tables owned by other packages; each owner builds its own from the published rows and reports only composes them.
const liveReports = live(
  [...new Set([...REPORTS_PUBLISHED_ENTITIES, ...REGISTRATION_PUBLISHED_ENTITIES, ...FINANCE_PUBLISHED_ENTITIES, ...COMPLIANCE_PUBLISHED_ENTITIES, 'sap_reviews'])],
  (imports, options) => createReportsReadHandlersFromPublished(imports, {
    ...options,
    tables: imports ? { ...registrationTablesFromPublished(imports), ...financeTablesFromPublished(imports), ...complianceTablesFromPublished(imports), sapReviews: sapReviewsFromPublished(imports) } : {},
  }),
  ['enrollments', 'sections', 'holds', 'charges', 'payment_plans', 'aid_verifications', 'compliance_obligations', 'compliance_attestations', 'sap_reviews'],
)
const liveId = live(ID_PUBLISHED_ENTITIES, createIdReadHandlersFromPublished, ['id_credentials'])
const liveAid = live(AID_PUBLISHED_ENTITIES, createStudentAidReadHandlersFromPublished, ['aid_awards', 'aid_verifications'])
// Durable lifecycle owners read the same published records used by their public read handlers.
const admissionsLifecycle = createAdmissionsLifecycleOwner({ createStore, criteria: institutionPolicyData.admissions, source: () => ({ terms: api?.imports.datasetRows('terms') || [], ...(demonstration.on ? { applications: demonstrationApplicants().applications } : {}) }) })
const enrollmentLifecycle = createEnrollmentLifecycleOwner({ createStore, source: () => ({ applications: admissionsLifecycle.tables().applications || [], ...(demonstration.on ? { offers: demonstrationApplicants().offers } : {}) }) })
const aidLifecycle = createAidLifecycleOwner({ createStore, source: () => api?.imports ? { ...(aidTablesFromPublished(api.imports) || { aidAwards: [], aidVerifications: [], students: [] }), terms: api.imports.datasetRows('terms').map(row => ({ id: row.term_code, start: row.start_date, end: row.end_date })), accountLedger: [] } : {} })
const registrationLifecycle = createRegistrationLifecycleOwner({ createStore, source: () => ({ holds: api?.imports ? holdsFromPublished(api.imports) : [] }) })
// The meal-plan choice is a student's own request, so it is a lifecycle owner (self-service, no approver) like the offer it follows.
const diningLifecycle = createDiningDecisionOwner({ createStore })
const lifecycleOwners = [admissionsLifecycle, enrollmentLifecycle, aidLifecycle, registrationLifecycle, diningLifecycle]
// A first-card request or a plan choice needs an accepted offer. The ID and dining owners cannot read enrollment, so this gate does,
// before the request is routed and again before it runs, and passes the owners the verified offer reference and deadline.
// Housing, first-ID and meal-plan tasks finish only on the owner's own record, so the gate looks the evidence up from each owner.
const TASK_EVIDENCE = { housing: [housingOwner, 'housing-preference:'], 'student-id': [idOwner, 'student-id-request:'], 'meal-plan': [diningLifecycle, 'meal-plan-choice:'] }
const evidenceFor = (taskId, subject) => {
  const [owner, prefix] = TASK_EVIDENCE[taskId] || []
  if (!owner) return null
  if (taskId === 'housing' && housingOwner.readHandlers['highered.housing.housing-request']({ subject }).status !== 'requested') return null
  return owner.evidenceRefs(`${prefix}${subject}:`).at(-1) ?? null
}
const acceptanceGate = createAcceptanceGate({ offerFor: (subject) => enrollmentLifecycle.readHandlers['highered.enrollment.offer']({ subject }), evidenceFor })
// The offer read also says which open tasks the owning office has already recorded (flags only, no references), so the screen can offer to finish them.
const offerRead = enrollmentLifecycle.readHandlers['highered.enrollment.offer']
const offerWithEvidence = (context) => {
  const offer = offerRead(context)
  if (!offer.found || offer.status !== 'accepted') return offer
  // The plans a student can choose are the same list the dining owner checks a choice against.
  return { ...offer, plans: createDiningService().planCatalog(), ownerEvidence: Object.fromEntries(Object.keys(TASK_EVIDENCE).filter((id) => ['open', 'overdue'].includes(offer.tasks?.[id]?.status) && evidenceFor(id, context.subject)).map((id) => [id, true])) }
}
const auditKey = process.env.PLATFORM_AUDIT_HMAC_KEY
let auditSigner = null
if (auditPolicy.set) {
  try { auditSigner = createAuditSigner(auditKey) } catch (error) { console.error(error.message); process.exit(1) }
} else if (auditPolicy.warning) {
  console.warn(auditPolicy.warning)
}

// Checkpoints are signed with the audit key when there is one; the server only ever appends to the file.
let auditCheckpoint = null
if (checkpointPolicy.set) {
  try { auditCheckpoint = createAuditCheckpoint({ sink: createFileCheckpointSink({ file: checkpointPolicy.file }), signer: auditSigner }) } catch (error) { console.error(`PLATFORM_AUDIT_CHECKPOINT_FILE cannot be used: ${error.message}`); process.exit(1) }
} else if (checkpointPolicy.warning) {
  console.warn(checkpointPolicy.warning)
}

// Records document signing uses the existing Records credential configured by setup-orchestrator. It is deliberately
// separate from the audit key; without it the server can verify nothing and cannot issue an unsigned official record.
let transcriptSigner = null
if (process.env.HIGHERED_CERTIFICATE_SIGNING_KEY) {
  try { transcriptSigner = createDocumentSigner(process.env.HIGHERED_CERTIFICATE_SIGNING_KEY) } catch (error) { console.error(error.message); process.exit(1) }
} else {
  console.warn('HIGHERED_CERTIFICATE_SIGNING_KEY is not set: official transcript export and verification are unavailable.')
}
const currentRecordsService = () => {
  const tables = api ? recordsTablesFromPublished(api.imports) : null
  const base = defaultDataset()
  return createRecordsService(tables ? { ...base, meta: { ...base.meta, asOf: new Date().toISOString() }, tables: { ...base.tables, ...tables } } : base)
}
const transcriptExporter = createTranscriptExporter({
  service: {
    transcript: (studentId) => currentRecordsService().transcript(studentId),
    requestRecord: (requestId) => currentRecordsService().requestRecord(requestId),
  },
  sign: transcriptSigner?.sign,
  verify: transcriptSigner?.verify,
  newId: (prefix) => `${prefix}-${randomUUID()}`,
})

const housingService = createHousingService(defaultDataset(), { roommateRule: institutionPolicyData.campusRules.roommate })
const parkingService = createParkingPermitView(defaultDataset(), { fineRule: institutionPolicyData.campusRules.fine })
const campusReads = {
  ...createHousingReadHandlers(housingService),
  ...createParkingReadHandlers(parkingService),
  ...createSafetyReadHandlers(),
  ...createCampusLifeReadHandlers(createCampusLifeService(defaultDataset(), { conductStandard: institutionPolicyData.conduct }), { rule: institutionPolicyData.campusRules.moderation }),
}
const configuredCampusReads = { ...demonstrationOnly(campusReads) }
// Optional outcome tables have no publication path yet (4.7.27). Expose the approved rule, never sample outcomes or zeros.
for (const [id, rule] of Object.entries({
  'highered.housing.roommate-matches': institutionPolicyData.campusRules.roommate,
  'highered.parking.fine-balance': institutionPolicyData.campusRules.fine,
  'highered.safety.disclosure-requests': institutionPolicyData.campusRules.disclosure,
  'highered.campus-life.moderation-queue': institutionPolicyData.campusRules.moderation,
})) {
  const entry = configuredCampusReads[id]
  const run = typeof entry === 'function' ? entry : entry.run
  const wrapped = (context) => ({ ...run(context), rule })
  if (entry.loaded) wrapped.loaded = entry.loaded
  configuredCampusReads[id] = typeof entry === 'function' ? wrapped : { ...entry, run: wrapped }
}
// The review workspace (step 4.8.15): committee dockets, cases, scores, posts and decisions, acting only as the signed-in actor. Every
// ledger entry goes to the platform audit with the actor, the case and the outcome, never a comment, a message or a reason.
const reviewAudit = (entry) => {
  if (!api?.audit) return
  api.audit.append({ event: createEvent({ type: String(entry.action).replaceAll('-', '_'), actor: { kind: 'person', id: entry.actorId }, at: entry.at,
    entityRefs: [{ type: 'review_case', id: entry.subject }], payload: { summary: entry.summary } }) })
}
const reviewWorkspace = createReviewWorkspace({ record: reviewAudit })
// The summary is a model answer through the server's gateway (the key never leaves the server, G-023); artifact content reaches it only for a
// docket that allows it (G-006), and free text the gateway judges restricted is refused. With no model connection the unit is not served.
const reviewSummary = modelConfig.connections?.length ? createCaseSummary(reviewWorkspace, {
  audit: reviewAudit,
  complete: async ({ instructions, artifacts }) => {
    const done = await modelGateway.complete({ system: instructions, user: JSON.stringify({ artifacts }), task: 'conversation', freeText: true })
    if (!done.ok) throw new Error(done.code)
    const text = String(done.data?.text ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/g, '')
    return JSON.parse(text)
  },
}) : null
const reviewHandlers = createReviewHandlers(reviewWorkspace, { summary: reviewSummary })
// A demonstration college gets one synthetic docket so the units have something to answer with; a real one starts empty.
if (demonstration.on) {
  const sample = exampleDocket()
  const names = { 'p-chair': 'director-demo', 'p-one': 'reader-demo', 'p-two': 'reader-two-demo', 'p-adv': 'advisor-demo' }
  sample.id = 'docket-demonstration'; sample.title = 'Demonstration incoming class (synthetic)'
  sample.panel = { ...sample.panel, members: sample.panel.members.map((member) => ({ ...member, personId: names[member.personId] ?? member.personId })) }
  const opened = reviewWorkspace.openDocket({ ...sample, actorId: 'director-demo' })
  const made = opened.ok ? reviewWorkspace.addCase({ docketId: sample.id, subject: { type: 'applicant', ref: 'synthetic-applicant-1', preparedBy: 'reader-prep-demo' }, actorId: 'director-demo',
    artifacts: [{ label: 'Personal essay (synthetic)', visibleTo: ['chair', 'member'], content: 'A synthetic essay about a first lab course.' }] }) : null
  for (const stage of made?.ok ? ['assignment', 'scoring'] : []) reviewWorkspace.advance(made.caseId, stage, { actorId: 'director-demo', chairOverride: true })
}
const readHandlers = {
  ...demonstrationOnly(createAdmissionsReadHandlers(createAdmissionsService(defaultDataset(), { criteria: institutionPolicyData.admissions }))),
  ...demonstrationOnly(createRecruitingReadHandlers()),
  ...demonstrationOnly(createEnrollmentReadHandlers()),
  ...demonstrationOnly(createProgramsReadHandlers()),
  ...liveRegistration,
  ...liveAcademics,
  ...liveCatalog,
  ...demonstrationOnly(createScheduleReadHandlers()),
  ...liveRecords,
  // 8.81.6: an instructor's classes and rosters, from a synthetic registrar fixture until a college publishes its own.
  ...demonstrationOnly(createEducatorReadHandlers()),
  ...liveFinance,
  ...liveAid,
  ...liveEligibility,
  ...demonstrationOnly(createSupportReadHandlers()),
  ...demonstrationOnly(createStudentHealthReadHandlers(createStudentHealthService(demonstration.on ? createHealthPilotDataset() : undefined))),
  ...liveId,
  ...livePeople,
  ...configuredCampusReads,
  ...demonstrationOnly(createDiningReadHandlers()),
  ...liveReports,
  // Space answers come from the class timetable in the demonstration data; a college has no way to publish its own yet.
  ...demonstrationOnly(createOperationsReadHandlers(createOperationsService(defaultDataset()))),
  ...liveCompliance,
}
Object.assign(readHandlers, admissionsLifecycle.readHandlers, enrollmentLifecycle.readHandlers, housingOwner.readHandlers, reviewHandlers.readHandlers)
// 8.16.5: the executive's scenario sentence is read by the model on the server (G-023); only the sentence and the three numbers reach it
// (G-006), the answer is a suggestion kept to the limits, and with no model connection the unit answers ASSISTANT_OFFLINE (the screen falls back to its own reading).
{
  readHandlers['highered.enrollment.forecast-sentence'] = createForecastSentenceReader({
    audit: (entry) => api?.audit?.append({ event: createEvent({ type: String(entry.action).replaceAll('-', '_'), actor: { kind: 'person', id: entry.actorId }, at: entry.at,
      entityRefs: [{ type: 'enrollment_forecast', id: 'scenario' }], payload: { outcome: entry.outcome, code: entry.code ?? null, controls: entry.controls ?? [] } }) }),
    complete: !modelConfig.connections?.length ? null : async ({ instructions, sentence, current }) => {
      const done = await modelGateway.complete({ system: instructions, user: JSON.stringify({ sentence, current }), task: 'conversation', freeText: true })
      if (!done.ok) throw Object.assign(new Error(done.code), { code: done.code === 'ASSISTANT_OFFLINE' ? done.code : 'MODEL_REFUSED' })
      return JSON.parse(String(done.data?.text ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/g, ''))
    },
  })
}
readHandlers['highered.enrollment.offer'] = offerWithEvidence
const baseAidReads = { ...liveAid }
for (const id of Object.keys(baseAidReads)) {
  readHandlers[id] = context => {
    const tables = aidLifecycle.tables()
    if (!tables.aidAwards?.length) return baseAidReads[id](context)
    const source = { meta: { id: 'published-lifecycle-aid', asOf: new Date().toISOString() }, tables: { staff: [], sections: [], rooms: [], applications: [], transcripts: [], enrollments: [], ...tables } }
    const result = createStudentAidReadHandlers(createStudentAidService(source))[id](context)
    return { ...result, revision: aidLifecycle.read(context.subject).revision }
  }
}
for (const [id, entry] of Object.entries(liveRegistration)) {
  const run = context => {
    if (!entry.loaded?.() || !(registrationLifecycle.tables().holds || []).some(row => row.clearedAt)) return (typeof entry === 'function' ? entry : entry.run)(context)
    const target = createRegistrationReadHandlersFromPublished(api.imports, { holdDecisions: () => registrationLifecycle.tables().holds || [] })[id]
    return (typeof target === 'function' ? target : target.run)(context)
  }
  run.loaded = entry.loaded
  readHandlers[id] = typeof entry === 'function' ? run : { ...entry, run }
}
// A hold revision is readable only through the already-authorized personal schedule route.
const scheduleRead = readHandlers['highered.registration.schedule']
readHandlers['highered.registration.schedule'] = context => {
  const result = (typeof scheduleRead === 'function' ? scheduleRead : scheduleRead.run)(context)
  const holds = registrationLifecycle.holdsFor(context.subject)
  if (!holds.length) return result
  return { ...result, found: true, ...(result.notLoaded ? { notLoaded: false, partial: true, missing: ['schedule'] } : {}), holds, canRegister: !holds.some(row => row.blocksRegistration) }
}
// Generated registration options (8.27.50): each student's options come from the published sections, the college's recorded rules
// (REGISTRATION_CALENDAR_JSON) and the student's own classes. Credits are the published courses'; a course without them has none, and
// with no recorded credit limit, no rules or a rule that cannot be checked the read says generation is unavailable and why.
const courseCode = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const publishedCredits = (courseId) => {
  const row = (api?.imports?.datasetRows?.('courses') || []).find((course) => courseCode(course.course_code) === courseCode(courseId))
  return row && Number.isFinite(Number(row.credits)) && row.credits !== '' && row.credits !== null ? Number(row.credits) : null
}
Object.assign(readHandlers, withGeneratedRegistrationOptions(readHandlers, {
  generate: generateStudentOptions, rulesFrom: studentRulesFromCalendar, calendarSource: () => process.env[REGISTRATION_CALENDAR_ENV], creditsOf: publishedCredits,
}))
// A connected system that fails or sends inconsistent data is told to the platform ledger (8.23.32): the system and the code only, never a payload.
// `api` is built later in this file; a failure before it exists is dropped, and a ledger fault never changes what a feed returns.
const campusConnections = createCampusConnections({ onFailure: (failure) => api?.recordIntegrationFailure?.(failure) })
const diningFeed = createDiningBalanceFeed({ read: () => campusConnections.read('dining') })
const parkingFeed = createParkingCountFeed({ read: () => campusConnections.read('parking') })
const campusFeeds = createCampusDirectoryFeeds({ read: (kind) => campusConnections.read(kind) })
if (campusConnections.enabled('dining')) readHandlers['highered.dining.meal-plan-balance'] = ({ subject }) => diningFeed.balanceFor(subject)
if (campusConnections.enabled('parking')) readHandlers['highered.parking.availability'] = () => parkingFeed.availability()
if (campusConnections.enabled('calendar')) readHandlers['highered.campus-life.event-search'] = ({ query }) => campusFeeds.events(query?.q)
if (campusConnections.enabled('organizations')) readHandlers['highered.campus-life.club-directory'] = ({ query }) => campusFeeds.clubs(query || {})
const recruitingService = createRecruitingAudienceFeed({ read: () => campusConnections.read('audiences') })
const deliveryHandlers = {
  'highered.campus-life.campus-message': createCampusMessageDelivery({ send: campusConnections.send }),
  'highered.recruiting.campaign': createMarketCircleDelivery({ service: recruitingService, send: campusConnections.send }),
}
// Saved reports live in the platform store. The key that seals them is separate from the audit and certificate keys; an unreadable
// saved library stops the start, so reports are never silently replaced by an empty one.
const reportSealKey = process.env.HIGHERED_REPORTS_SEAL_KEY || null
if (reportSealKey && Buffer.byteLength(reportSealKey) < 32) { console.error('HIGHERED_REPORTS_SEAL_KEY must be at least 32 bytes.'); process.exit(1) }
if (!reportSealKey) console.warn('HIGHERED_REPORTS_SEAL_KEY is not set: saved reports are checked for accidental change but not sealed against edits to the store.')
let reportBase
const reportDataset = () => {
  const imports = api?.imports
  const available = imports ? reportsModule.reportTablesFromPublished(imports, { ...registrationTablesFromPublished(imports), ...financeTablesFromPublished(imports), ...complianceTablesFromPublished(imports), sapReviews: sapReviewsFromPublished(imports) }) : {}
  const asOf = new Date().toISOString()
  if (demonstration.on) {
    reportBase ||= defaultDataset()
    return { ...reportBase, meta: { ...reportBase.meta, asOf }, tables: { ...reportBase.tables, ...available } }
  }
  // A college's reports run only on what it published; a table nothing was published for is reported as not loaded, never read as empty.
  if (!Object.keys(available).length) return null
  reportBase ||= defaultDataset()
  return { ...reportBase, meta: { ...reportBase.meta, asOf, id: 'published-by-the-college' }, tables: available }
}
// A report addressed to a role goes to the people who hold it in the published role assignments: active, granted by now
// and not yet expired. Nothing is read from demonstration data.
const reportRoleHolders = (role, at) => {
  return peopleOwner.roleHolders(role, at)
}
let reportHost
try {
  reportHost = createReportHost({ reports: reportsModule, storage: storage.records, sealKey: reportSealKey, dataset: reportDataset, roleHolders: reportRoleHolders, log: (line) => console.error(line) })
} catch (error) {
  if (!(error instanceof ReportHostError)) throw error
  console.error(error.message)
  process.exit(1)
}
// A report goes out only to a named person who agreed to that channel. A role audience is expanded to its current holders first, and each one is checked here.
const reportRecipientConsent = (to, channel) => {
  if (to?.kind !== 'person') return false
  if (channel === 'inbox') return true
  const scope = NOTIFY_CONSENT_SCOPES[channel]
  return Boolean(scope) && (api?.consentFor(to.id) || []).includes(scope)
}
// The owners interpret their private receipts; the platform supplies storage and audit only.
const officeAudit = entry => {
  const { type, actorId, proposalId, recordId, at, ...payload } = entry
  if (!api?.audit) throw new Error('The execution audit is unavailable.')
  return api.audit.append({ event: createEvent({ type, actor: { kind: 'person', id: actorId }, at,
    causedBy: { proposalId }, entityRefs: [{ type: 'proposal', id: proposalId }, { type: 'record', id: recordId }], payload }) })
}
let officeActions
try {
  const options = { storage: storage.records, failed: () => storage.failed() }
  officeActions = {
    ...createPeopleActionHandlers({ records: createPeopleActionRecords(options), audit: officeAudit }),
    ...createComplianceActionHandlers({ records: createComplianceActionRecords(options), complianceRecords: createComplianceRecords({ storage: storage.records }), audit: officeAudit,
      context: () => ({ consent: api.consent, audit: api.audit, service: { completion: () => {
        const tables = complianceTablesFromPublished(api.imports)
        if (!tables && !demonstration.on) throw Object.assign(new Error('Compliance obligations are not loaded; no evidence export is prepared.'), { code: 'DATA_NOT_LOADED' })
        const base = defaultDataset()
        return createComplianceService(tables ? { ...base, tables: { ...base.tables, ...tables } } : base).completion()
      } } }),
    }),
    ...createReportActionHandlers({ host: reportHost, records: reportsModule.createReportActionRecords(options), audit: officeAudit }),
  }
} catch (error) {
  console.error(error.message)
  store.close()
  process.exit(1)
}
const actionHandlers = acceptanceGate.guardHandlers({
  ...reviewHandlers.actionHandlers,
  ...officeActions,
  ...academicActions,
  ...createRecordsActionHandlers(),
  ...createFinanceActionHandlers(),
  ...createStudentAidActionHandlers(),
  ...createSupportActionHandlers(),
  ...createHealthActionHandlers(),
  ...createStudentIdActionHandlers(),
  ...createHousingActionHandlers(),
  ...createDiningActionHandlers(),
  ...createCampusLifeActionHandlers(),
  ...Object.assign({}, ...Object.values(decisionOwners).map((owner) => owner.actionHandlers)),
  ...Object.assign({}, ...lifecycleOwners.map(owner => owner.actionHandlers)),
})
// Dynamic reads must recompose owner changes on every call, not just when the published import revision changes.
const ownedRead = (id, owner, required, build) => {
  const original = readHandlers[id]
  const run = (context) => {
    const tables = owner.tables()
    if (!required.every((key) => Array.isArray(tables[key]))) return (typeof original === 'function' ? original : original.run)(context)
    const base = defaultDataset()
    const emptyTables = Object.fromEntries(Object.entries(base.tables).map(([name, rows]) => [name, Array.isArray(rows) ? [] : rows]))
    const dataset = { ...base, meta: { ...base.meta, asOf: new Date().toISOString() }, tables: { ...emptyTables, ...tables } }
    const entry = build(dataset, tables)[id]
    return (typeof entry === 'function' ? entry : entry.run)(context)
  }
  run.loaded = () => required.every((key) => Array.isArray(owner.tables()[key])) || (typeof original.loaded === 'function' ? original.loaded() : true)
  readHandlers[id] = typeof original === 'function' ? run : { ...original, run, loaded: run.loaded }
}
for (const id of ['highered.people.directory', 'highered.people.profile', 'highered.people.review-schedule']) ownedRead(id, peopleOwner, ['staff', 'roleAssignments'], (dataset) => createPeopleReadHandlers(createPeopleDirectory(createPeopleService(dataset, { dutyMatrix: institutionPolicyData.dutyMatrix }), { reviewRule: institutionPolicyData.reviewCadence })))
for (const id of ['highered.identity.credential-status', 'highered.identity.card-production']) ownedRead(id, idOwner, ['credentials'], (dataset) => createIdReadHandlers(createStudentIdService(dataset)))
for (const [id, required] of [['highered.housing.roommate-matches', ['roommatePreferences']], ['highered.housing.maintenance-status', ['maintenanceRequests']]]) ownedRead(id, housingOwner, required, (dataset) => createHousingReadHandlers(createHousingService(dataset, { roommateRule: institutionPolicyData.campusRules.roommate })))
ownedRead('highered.parking.fine-balance', parkingOwner, ['parkingCitations'], (dataset) => createParkingReadHandlers(createParkingPermitView(dataset, { fineRule: institutionPolicyData.campusRules.fine })))
ownedRead('highered.safety.disclosure-requests', safetyOwner, ['disclosureRequests'], (dataset) => createSafetyReadHandlers(createSafetyService(dataset)))
ownedRead('highered.campus-life.moderation-queue', campusOwner, ['contentReports'], (dataset) => createCampusLifeReadHandlers(createCampusLifeService(dataset), { rule: institutionPolicyData.campusRules.moderation }))
// Filter the actual public feed, never replace it with sample events merely because a moderation record exists.
const publicEventRead = readHandlers['highered.campus-life.event-search']
readHandlers['highered.campus-life.event-search'] = (context) => {
  const answer = (typeof publicEventRead === 'function' ? publicEventRead : publicEventRead.run)(context)
  const tables = campusOwner.tables()
  const targets = tables.contentTargets || []
  const events = answer.events?.filter((event) => !targets.some((target) => target.kind === 'event' && target.targetId === event.id && target.visibility === 'hidden')
    && !(tables.contentReports || []).some((report) => report.targetKind === 'event' && report.targetId === event.id && report.reason === 'safety' && !report.decision))
  return events ? { ...answer, events, found: events.length > 0 } : answer
}
if (publicEventRead.loaded) readHandlers['highered.campus-life.event-search'].loaded = publicEventRead.loaded
const roommateRead = readHandlers['highered.housing.roommate-matches']
readHandlers['highered.housing.roommate-matches'] = { ...roommateRead, run: (context) => {
  const answer = roommateRead.run(context)
  if (answer.notLoaded) return answer
  const accepted = housingOwner.tables().acceptedRoommates || []
  const taken = new Set(accepted.flatMap(({ a, b }) => [a, b]))
  const pairs = (answer.pairs || []).filter(({ a, b }) => !taken.has(a) && !taken.has(b))
  return { ...answer, pairs, pairCount: pairs.length, acceptedPairs: accepted.map(({ a, b, score, acceptedAt }) => ({ a, b, score, acceptedAt })) }
} }
for (const id of ['highered.support.case-routing', 'highered.support.case-status']) ownedRead(id, supportOwner, ['supportCases'], (dataset, tables) => {
  const service = createSupportService({ ...dataset, tables: { ...dataset.tables, supportCases: tables.supportCases.map((row) => ({ ...row, consentToShare: [...(tables.caseConsents || [])].reverse().find((record) => record.caseId === row.id)?.granted || false })) } })
  return createSupportReadHandlers(service)
})
// Grades from the learning management system (8.81.12): the settings arrive from the secret store under HIGHERED_LMS_*; names and a host are
// reported, values never. Without them the import reports 'not connected' to the instructor and nothing fails.
const lms = lmsSettingsFromEnvironment(process.env)
// A ledger shorter than its checkpoint stops the start, before anything is written, with the recovery step.
try {
api = createPlatformApi({
  storage,
  lmsGrades: lms.lmsGrades,
  lmsNotConnected: { missing: lms.state.missing, invalid: lms.state.invalid },
  ltiToolKey: ltiToolKeySettingsFromEnvironment(process.env),
  ltiRegistrationSeed: process.env.PLATFORM_LTI_REGISTRATIONS_FILE ? parseLtiRegistrationsFile(fs.readFileSync(process.env.PLATFORM_LTI_REGISTRATIONS_FILE, 'utf8')) : [],
  authenticator: combineAuthenticators(...[oidc, signIn, devAuthenticator].filter(Boolean)),
  signIn,
  // STOP replies forwarded by logmap-channels (8.27.8): authenticated with the proxy token, and only mounted when it is set.
  inboundSms: process.env[REMINDER_ENV.token]
    ? createInboundSms({
      token: process.env[REMINDER_ENV.token],
      offers: () => enrollmentLifecycle.tables().offers || [],
      stop: (studentId) => reminders.stop(studentId),
      log: (type, payload) => { try { api.audit.append({ event: createEvent({ type, actor: { kind: 'system', id: 'reminders' }, at: new Date().toISOString(), payload }) }) } catch { /* nothing to learn from a ledger that cannot be written */ } },
    })
    : null,
  stubIdentityProvider,
  // Demonstration mode knows the simulated Google people's records; otherwise only published students and staff are matched.
  demonstrationPeople: demonstration.on ? GOOGLE_SEED_RECORDS : [],
  additionalSeedPolicies: createInstitutionSapPolicies(institutionPolicyData.sap),
  seedPolicies: [
    ...PROGRAM_CHANGE_POLICIES.filter((item) => ![...SUPERSEDED_DEMO_POLICY_IDS, ...MONEY_SUPERSEDED_DEMO_POLICY_IDS].includes(item.id)),
    ...FRONT_DOOR_POLICIES, ...ACADEMIC_POLICIES, ...MONEY_POLICIES, ...SERVICES_POLICIES, ...CAMPUS_POLICIES, ...REPORTS_POLICIES, ...COMPLIANCE_POLICIES,
  ],
  modelGateway,
  agentRunners,
  allowHandoffDelete: process.env.PLATFORM_ALLOW_STATE_DELETE === 'true',
  auditSigner,
  auditCheckpoint,
  readHandlers,
  catalogReleaseDecisions: () => catalogActionRecords.read(),
  campusTimeZone: () => campusTimeZoneFromEnvironment(process.env),
  deliveryHandlers,
  actionHandlers,
  payloadGuards: acceptanceGate.payloadGuards,
  serviceEventHelpers: { recordCaseRouting, recordConsentEvent, recordCardAdvance, recordRoleChanges, recordAccessCertification, recordRoommatesMatched, recordMaintenanceScheduled, recordFinePaid, recordDisclosureDecided, recordContentDecided },
  ownerDecisionReaders: Object.fromEntries(Object.entries(decisionOwners).map(([name, owner]) => [name, owner.read])),
  personRoles: peopleOwner.rolesFor,
  reportHost,
  transcriptVerificationHandler: createTranscriptVerificationHandler(transcriptExporter),
  // Policy checks read their figures from the same handlers as the read paths, never from the request.
  factsProvider: createThresholdFactsProvider({
    readHandlers,
    eligibilityRule: currentSapRule,
    reportVersion: (id, version) => reportHost?.get(id, version)?.report || null,
    catalogPublication: () => api?.catalogBindings?.publicationFacts() ?? null,
    services: {
      catalog: () => demonstration.on && !api?.imports.datasetRows('courses').length ? createCatalogService() : null,
      housing: () => demonstration.on ? housingService : null,
      dining: () => demonstration.on ? createDiningService() : null,
      safety: () => demonstration.on ? createSafetyService() : null,
      eligibility: () => currentEligibilityService(api?.imports),
    },
    onError: (_error, { source }) => console.error(`Could not read server facts for ${source}; the policy check treats them as missing.`) }),
  onError: (error, requestId) => console.error(`[${requestId}] ${error?.name || "Error"} (details withheld from logs; see the ledger and request id)`),
})
} catch (error) {
  if (!(error instanceof LedgerCheckpointError)) throw error
  console.error(error.message)
  process.exit(1)
}
// Local demonstration mode only (the guards are in demo-access-policy.js): a labelled demonstration policy, drafted, second-reviewed and published.
seedDemonstrationAccessPolicy({ api, env: process.env, demonstration, log: console.warn })
// Recover missing audit entries only. Never replay a mutation, approval, read answer or outbox acknowledgement.
for (const [name, owner] of Object.entries(decisionOwners)) for (const id of owner.pending()) api.recordOwnerDecision(name, id)
// A spoken request is sent as base64 in the body, so the body limit has to cover the audio the gateway accepts.
// Data imports send up to 5,000 rows at a time; PLATFORM_BODY_LIMIT_BYTES raises the limit for them.
const configuredLimit = Number.parseInt(process.env.PLATFORM_BODY_LIMIT_BYTES || '', 10)
const bodyLimit = Math.max(64 * 1024, Math.ceil(modelConfig.maxAudioBytes * 4 / 3) + 16 * 1024, Number.isInteger(configuredLimit) ? Math.min(configuredLimit, 32 * 1024 * 1024) : 0)
const server = createPlatformServer({ api, allowedOrigins: origins, bodyLimit })

// Due-date reminders (8.27.5): text through logmap-channels with the proxy credential from .env.local, email through SMTP when it is set
// up and a local simulated outbox when it is not. Nothing is sent to a student who has not opted in; the ledger holds no number or address.
const reminderSms = createLogmapSmsAdapter()
const reminderEmail = createEmailAdapter({ outbox: createSimulatedOutbox({ storage: storage.records }) })
const reminderOffset = Number.parseInt(process.env[REMINDER_ENV.utcOffset] || '0', 10)
const reminders = createReminderService({
  storage: storage.records,
  offers: () => enrollmentLifecycle.tables().offers || [],
  sms: reminderSms, email: reminderEmail,
  // A student who kept channel choices on their account is reminded only through those channels (8.27.49).
  choicesFor: (studentId) => api?.channelChoicesFor?.(studentId) ?? null,
  emailFor: (studentId) => (api?.imports?.datasetRows?.('students') || []).find((row) => row.student_id === studentId)?.email ?? null,
  utcOffsetMinutes: Number.isInteger(reminderOffset) && Math.abs(reminderOffset) <= 14 * 60 ? reminderOffset : 0,
  log: (type, payload) => { try { api.audit.append({ event: createEvent({ type, actor: { kind: 'system', id: 'reminders' }, at: new Date().toISOString(), payload }) }) } catch { /* a ledger that cannot be written stops nothing from being refused */ } },
})
const reminderMinutes = Number.parseInt(process.env[REMINDER_ENV.interval] || '15', 10)
let reminderTimer = null
server.listen(port, host, () => {
  console.log(`HigherEd platform API on http://${host}:${port}  (${store.kind === 'postgres' ? 'store: Postgres' : `store: files in ${dataDir}`})`)
  const ai = describeModelConfig(modelConfig)
  console.log(`AI models: ${ai.connections.length ? ai.connections.map((item) => `${item.role} (${item.host})`).join(', ') : 'none configured; requests are read by built-in rules'}`)
  console.log(`Scheduling agent: ${!Object.keys(agentRunners).length ? 'none (it needs a live model or demonstration data)' : agentMode}${agentMode === 'replay' && Object.keys(agentRunners).length ? ` (${Object.keys(agentRecordings.entries).length} recordings; no model is called)` : agentMode === 'author' ? ' (writing demo fixtures, not a live model)' : ''}`)
  for (const line of [...ai.issues, ...ai.warnings]) console.log(`  note: ${line}`)
  if (oidc) console.log(`Sign-in: ${process.env.PLATFORM_OIDC_ISSUER} (${oidc.keyCount()} signing keys${signIn ? '; browser sign-in on' : ''})`)
  console.log(describeLmsSettings(lms.state))
  api.policyAssurance.startScheduler()
  if (reminderMinutes > 0) {
    reminderTimer = setInterval(() => reminders.run().catch(() => console.error('A reminder pass failed; the next one will try again.')), reminderMinutes * 60_000)
    reminderTimer.unref()
    console.log(`Reminders: every ${reminderMinutes} minutes; text ${reminderSms.configured ? 'through logmap-channels' : 'off (LOGMAP_CHANNELS_URL and LOGMAP_CHANNELS_PROXY_TOKEN not set)'}; email ${reminderEmail.simulated ? 'simulated (no SMTP provider)' : 'through SMTP'}`)
  }
  reportHost.startScheduler({ dispatch: reportHost.deliveryFor({ send: campusConnections.send, consentFor: reportRecipientConsent }) })
  if (!devTokensOn) return
  console.log('Development tokens (valid 8 hours, shown once):')
  for (const item of issued) console.log(`  ${item.actor.id.padEnd(14)} ${item.actor.roles.join(',').padEnd(24)} ${item.token}`)
})

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { api.policyAssurance.stopScheduler(); reportHost.stopScheduler(); watcher.stop(); server.close(() => { store.close(); process.exit(0) }); setTimeout(() => { store.close(); process.exit(0) }, 5000).unref() })
