import { lifecycleDataPlan } from './lifecycle-data.js'
import { SETUP_COVERAGE } from './setup-coverage.js'
import { betaEntityPlan } from './beta-entities.js'
import { IDENTITY_PROVIDERS, identityProvider } from './identity-providers.js'
import { API_FEEDS, ENTITIES, entityNames } from './templates.js'

/**
 * The new-customer setup as a plan: phases, steps, who does each (a machine, the AI,
 * a person at the college, or the customer's own people), how long it is expected to
 * take, and what tool does it.
 *
 * Times are PLANNING ESTIMATES in working minutes (a working day is 480), not measurements;
 * each has a best, typical and worst case. Conversion and staging scale with row counts
 * at an assumed rate, shown in THROUGHPUT, so a customer with ten times the students gets
 * a longer plan rather than the same one.
 *
 * `support` says how real a step is today:
 *   ready  a tool exists and does it
 *   manual a tool exists and a person operates it
 *   gap    nothing does this yet; `gap` says what is missing
 */
export const WORKING_DAY_MINUTES = 480
/** Assumed rows per minute (worst, typical, best). Used only to scale; replace with measured numbers. */
export const THROUGHPUT = Object.freeze({ convert: [8000, 20000, 40000], stage: [4000, 10000, 20000] })

export const ONBOARDING_DEFAULTS = Object.freeze({ institutionName: '', students: 8000, entities: entityNames(), feeds: ['dining_locations', 'dining_menus'], documents: 200, apiSystems: 2, useAIRouter: false, scheduler: true, identityProvider: '', rows: {} })

const count = (value, fallback, max) => (Number.isFinite(Number(value)) && Number(value) >= 0 ? Math.min(Math.round(Number(value)), max) : fallback)

/** A profile with every value bounded, unknown entities and feeds dropped (and reported), and row counts filled in. */
export const normalizeProfile = (input = {}) => {
  const issues = []
  const students = count(input.students, ONBOARDING_DEFAULTS.students, 500000) || ONBOARDING_DEFAULTS.students
  const pick = (value, known, label) => {
    if (!Array.isArray(value)) return null
    const kept = [...new Set(value.map(String))].filter((item) => known.includes(item))
    for (const item of value.map(String)) if (!known.includes(item)) issues.push(`${label} "${String(item).slice(0, 40)}" is not one this platform loads`)
    return kept
  }
  const entities = pick(input.entities, entityNames(), 'entity') ?? [...ONBOARDING_DEFAULTS.entities]
  const feeds = pick(input.feeds, Object.keys(API_FEEDS), 'feed') ?? [...ONBOARDING_DEFAULTS.feeds]
  const idp = String(input.identityProvider ?? '')
  if (idp && !identityProvider(idp)) issues.push(`identity provider "${idp.slice(0, 40)}" is not one this platform signs in with`)
  const courses = Math.max(50, Math.min(30000, Math.round(students * 0.2)))
  const derived = { terms: 12, programs: 100, courses, sections: courses * 3, staff: Math.round(students * 0.1), students, enrollments: students * 8, aid_awards: Math.round(students * 0.6), grades: students * 24, charges: students * 6,
    // Planning estimates for the LMS import (8.81.10): about six graded assignments in each of a student's eight classes, and a section's assignments.
    class_assignments: courses * 3 * 6, class_grades: students * 8 * 6,
    // Planning estimates for the entities the beta adds: most students have one advisor and one card, a tenth have a hold, a
    // plan or a request, and each staff member has a role and a few training obligations.
    role_assignments: Math.round(students * 0.1), compliance_obligations: 12, holds: Math.round(students * 0.1), advising_relationships: students,
    transcript_requests: Math.round(students * 0.1), release_consents: Math.round(students * 0.1), transfer_credits: Math.round(students * 0.05), program_requirements: 400, id_credentials: students,
    payment_plans: Math.round(students * 0.1), refunds: Math.round(students * 0.05), aid_verifications: Math.round(students * 0.2),
    sap_reviews: Math.round(students * 0.3), compliance_attestations: Math.round(students * 0.1) * 8 }
  const rows = Object.fromEntries(entities.map((name) => [name, count(input.rows?.[name], derived[name], 5_000_000) || derived[name]]))
  return {
    institutionName: String(input.institutionName ?? '').replace(/[<>\u0000-\u001f]/g, ' ').trim().slice(0, 120),
    students, entities, feeds, rows,
    documents: count(input.documents, ONBOARDING_DEFAULTS.documents, 100000),
    apiSystems: count(input.apiSystems, ONBOARDING_DEFAULTS.apiSystems, 50),
    useAIRouter: input.useAIRouter === true,
    scheduler: input.scheduler !== false,
    identityProvider: identityProvider(idp) ? idp : '',
    issues,
  }
}

const range = (min, typical, max) => ({ min, typical, max })
const scaled = (base, per, units) => range(...base.map((value, index) => Math.max(1, Math.round(value + per[index] * units))))

const step = (id, phase, title, owner, minutes, options = {}) => ({
  id, phase, title, owner, minutes: Array.isArray(minutes) ? range(...minutes) : minutes,
  attention: options.attention ?? 0,
  dependsOn: options.dependsOn ?? [],
  tool: options.tool ?? null, how: options.how ?? null,
  gate: Boolean(options.gate), support: options.support ?? 'ready', gap: options.gap ?? null,
  ai: options.ai ?? null, produces: options.produces ?? null,
})

const PHASES = Object.freeze([
  { id: 'deploy', title: 'Deploy from Git' },
  { id: 'identity', title: 'Identity, roles and policy' },
  { id: 'discover', title: 'AI discovery' },
  { id: 'configure', title: 'Configuration' },
  { id: 'schema', title: 'Schemas, mapping and templates' },
  { id: 'ingest', title: 'Data conversion and ingestion' },
  { id: 'integrate', title: 'Integration and automation' },
  { id: 'verify', title: 'Verification' },
  { id: 'golive', title: 'Go live' },
])

const perEntity = (entity, rows, previousWave) => {
  const e = ENTITIES[entity]
  const k = rows / 10000
  const slow = (key) => THROUGHPUT[key].map((rate) => 10000 / rate)
  const base = `ingest.${entity}`
  const after = previousWave.length ? previousWave : ['ingest.collect']
  return [
    step(`${base}.convert`, 'ingest', `Convert ${e.title.toLowerCase()} (${rows.toLocaleString('en-US')} rows)`, 'automated', scaled([1, 1, 2], slow('convert').reverse(), k), {
      dependsOn: after, tool: 'file-ingestion-manager', how: 'resolveHeaders, then convertRows(entity, rows): required columns, types, duplicate keys; rejects carry the column and kind of problem, never the value', produces: `${entity} records and a reject report`,
    }),
    step(`${base}.stage`, 'ingest', `Stage ${e.title.toLowerCase()} for review`, 'automated', scaled([1, 2, 4], slow('stage').reverse(), k), {
      dependsOn: [`${base}.convert`], tool: 'platform imports API', how: 'POST /v1/platform/imports { entity, rows, headers, approvedMappings } in batches of up to 5,000 rows; the server converts again itself and keeps the accepted rows unpublished. Raise PLATFORM_BODY_LIMIT_BYTES for large batches.', support: 'ready',
    }),
    step(`${base}.review`, 'ingest', `Review ${e.title.toLowerCase()} rejects and mapping`, 'human', [10, 20, 60], {
      attention: 15, dependsOn: [`${base}.stage`], tool: 'file-ingestion-manager', how: 'accept or fix rejected rows; accept or refuse proposed header mappings', support: 'manual',
    }),
    step(`${base}.publish`, 'ingest', `Publish ${e.title.toLowerCase()}`, 'human', [2, 5, 10], {
      attention: 3, gate: true, dependsOn: [`${base}.review`], tool: 'platform imports API', how: 'POST /v1/platform/imports/{id}/publish by a different person than the one who staged it, with a reason; refused until what it refers to is published, and rejected rows must be acknowledged; audited as counts',
      support: 'ready',
    }),
  ]
}

/** Build the plan for a profile. Pure: the same profile always gives the same plan. */
/** Which providers are supported, and for the one chosen in setup, what to do in its console. */
const identityHow = (chosen) => {
  const provider = identityProvider(chosen)
  const list = `Supported identity providers: ${IDENTITY_PROVIDERS.map((item) => item.title).join('; ')}.`
  if (!provider) return `${list} Choose one in setup (PLATFORM_OIDC_PROVIDER_PROFILE); with no choice, or one that is not listed, sign-in does not start.`
  return `${list} Chosen: ${provider.title} (PLATFORM_OIDC_PROVIDER_PROFILE=${provider.id}; roles ${provider.roleClaim ? `from the "${provider.roleClaim}" claim, set with PLATFORM_OIDC_ROLE_CLAIM` : 'from a verified email or domain'}, role map keyed by ${provider.roleMapStyle}). Provider side: ${provider.consoleSteps.map((item, index) => `${index + 1}. ${item}`).join('; ')}.`
}

export const buildOnboardingPlan = (input = {}) => {
  const profile = normalizeProfile(input)
  const steps = []
  const add = (...items) => steps.push(...items)

  // ---- deploy ----
  add(
    step('deploy.institution', 'deploy', 'Record and verify the institution identity', 'human', [2, 5, 10], { attention: 5, gate: true, tool: 'setup-orchestrator', how: 'Record HIGHERED_INSTITUTION_ID and HIGHERED_INSTITUTION_NAME first. Verify this college owns its separate data directory or database, including unbound legacy records. The first configured start binds both settings; every later start checks the binding before touching personal records. For a mismatch restore the original settings or use the correct college store/verified backup; never edit or delete the binding. A container uses environment configuration, with the reviewed provider role map in PLATFORM_OIDC_ROLE_MAP_JSON instead of a role-map file; this public mapping contains no credential. Existing identity, database, encryption and audit setup owns credential references and rotation.' }),
    step('deploy.clone', 'deploy', 'Clone the repository and check out the release', 'automated', [1, 3, 5], { tool: 'git', how: 'git clone <repo> && git checkout <release-tag>' }),
    step('deploy.install', 'deploy', 'Install dependencies', 'automated', [2, 4, 8], { dependsOn: ['deploy.clone'], tool: 'npm', how: 'npm install (workspaces)' }),
    step('deploy.env', 'deploy', 'Write server settings and model keys', 'human', [5, 10, 20], {
      attention: 10, dependsOn: ['deploy.clone', 'deploy.institution'], tool: 'model-gateway',
      how: '.env.local: HIGHERED_AI_PRIMARY_* and HIGHERED_AI_BACKUP_* (keyed, direct), optional HIGHERED_AI_AIROUTER_*; optional HIGHERED_AI_<PRIMARY|BACKUP>_MODEL_FAST, _BALANCED and _CAREFUL name the model for fast, balanced and careful report-designer requests (names, not secrets; an empty tier uses the main model); PLATFORM_DATA_DIR, PLATFORM_ORIGINS. Keys stay on the server and out of git.',
    }),
    step('deploy.verify', 'deploy', 'Run the validators', 'automated', [1, 2, 4], { dependsOn: ['deploy.install'], tool: 'npm', how: 'npm run validate:module-designs, validate:agent-registry, validate:gw-mcp-work-units, validate:workspace-studios' }),
    step('deploy.tests', 'deploy', 'Run package tests', 'automated', [2, 4, 8], { dependsOn: ['deploy.install'], tool: 'npm', how: 'npm run test:packages' }),
    step('deploy.build', 'deploy', 'Build all packages', 'automated', [2, 4, 10], { dependsOn: ['deploy.verify'], tool: 'npm', how: 'npm run build:all' }),
    step('deploy.database', 'deploy', 'Connect the platform database and apply its migrations', 'human', [15, 30, 90], {
      attention: 20, dependsOn: ['deploy.env'], tool: 'platform-server', support: 'ready',
      how: 'create an empty Postgres database and a user for the platform; setup records a vault reference for HIGHERED_DATABASE_URL (the connection string), never the value; run npm run platform:migrate once and after each upgrade; the server refuses to start on a database that has not been migrated. Without HIGHERED_DATABASE_URL the platform keeps its data in files under PLATFORM_DATA_DIR, which is for a demo only. Rotation: create a new database user, record the new reference, redeploy, then drop the old user. People\'s records are encrypted at rest in either store: setup records a vault reference for HIGHERED_RECORD_KEY (<key id>:<32 random bytes, base64>), never the key, and outside local mode the server refuses to start without it. Rotation: make a new key active, add the old one to HIGHERED_RECORD_KEYS_RETIRED (also a vault reference), restart; the server re-seals every record at start, and setup asks for that to be confirmed. Keep a retired key until no kept backup was sealed with it; a record under a key that is not configured stops the start and is never overwritten. Inside the records, the columns the data dictionary declares encrypted or hashed use their own keys: setup records vault references for HIGHERED_COLUMN_KEYS and HIGHERED_HASH_PEPPERS (JSON objects keyed by the dictionary\'s key references), never the keys; outside local mode the server refuses to start while a reference has no key. Rotation: list the new key first and keep the old one after it, restart, confirm the re-seal; a pepper is never removed while a hash made with it is stored.',
    }),
    step('deploy.certificates', 'deploy', 'Set the certificate issuer and signing key', 'human', [10, 20, 40], {
      attention: 15, dependsOn: ['deploy.env'], tool: 'setup-orchestrator', support: 'ready',
      how: 'Setup records HIGHERED_CERTIFICATE_ISSUER and a vault reference for HIGHERED_CERTIFICATE_SIGNING_KEY (32 bytes or more, apart from the audit key); never the key itself. Rotation: record the new reference, redeploy, then revoke the old key; documents signed with it stop verifying until Records re-signs them. A document is issued only for a conferred record, and revoking one is a Records event.',
    }),
    step('deploy.reports', 'deploy', 'Set the key that seals saved reports', 'human', [10, 15, 30], {
      attention: 10, dependsOn: ['deploy.env'], tool: 'setup-orchestrator', support: 'ready',
      how: 'Setup records a vault reference for HIGHERED_REPORTS_SEAL_KEY (32 bytes or more, apart from the audit and certificate keys); never the key itself. The platform server keeps saved reports in its own store (a store it cannot read stops the server) and wakes the report runner every minute; the runner needs published data, or demonstration data, to run on. Rotation: record the new reference, redeploy at a quiet time, then revoke the old key; saved reports sealed with it stop running until their owners save them again and a data steward publishes them.',
    }),
    step('deploy.audit', 'deploy', 'Set the audit signing key and the session limits', 'human', [10, 15, 30], {
      attention: 10, dependsOn: ['deploy.env'], tool: 'setup-orchestrator', support: 'ready',
      how: 'Setup records a vault reference for PLATFORM_AUDIT_HMAC_KEY (32 bytes or more, apart from the certificate key and outside the data directory); never the key itself. Outside local mode (NODE_ENV production, or a PLATFORM_HOST that is not loopback) the server refuses to start without it; in local mode a missing key only warns. Rotation: record the new reference, redeploy, then revoke the old key; entries already written stop verifying under the new key, so keep the old key to verify earlier history. The idle and absolute session limits (PLATFORM_SESSION_IDLE_SECONDS, default 1800; PLATFORM_SESSION_MAX_SECONDS, default 28800) are recorded in the sign-in setup and enforced for browser sessions and bearer tokens. Development tokens are never printed or accepted outside local mode. Setup also records the audit checkpoint location (PLATFORM_AUDIT_CHECKPOINT_FILE, an absolute path outside the data directory that the server account can append to but not rewrite), who may rewrite it, and the recovery step. Outside local mode the server refuses to start without it; a ledger shorter than its checkpoint is refused at start, and recovery is to restore a backup that still contains the checkpointed entry, or, for a deliberate older copy, for that named person to record the decision and move the checkpoint file aside.',
    }),
    step('deploy.platform', 'deploy', 'Start the platform API and the portal', 'automated', [1, 2, 5], {
      dependsOn: ['deploy.build', 'deploy.env', 'deploy.database', 'deploy.audit'], tool: 'platform-server', how: 'npm run platform:serve (8787), ./scripts/start.sh (4170); GET /v1/platform/health',
    }),
    step('deploy.gwmcp', 'deploy', 'Deploy the GW MCP gateway', 'automated', [8, 15, 30], {
      dependsOn: ['deploy.clone'], tool: 'GW MCP', how: 'pnpm install && pnpm build && pnpm db:init && pnpm start:gateway (3000); AI_CLIENT_AUTH_REQUIRED=true with AI_CLIENT_BEARER_TOKENS; GET /health',
    }),
  )
  if (profile.scheduler) add(step('deploy.scheduler', 'deploy', 'Deploy Scheduler', 'automated', [8, 15, 30], {
    dependsOn: ['deploy.clone'], tool: 'scheduler', how: 'FastAPI backend from projects/scheduler (pip install -r backend/requirements.txt, then the dev.sh or uvicorn start); GET /api/health',
  }))
  if (profile.useAIRouter || profile.documents > 0) add(step('deploy.airouter', 'deploy', 'Deploy AIRouter', 'automated', [10, 15, 30], {
    dependsOn: ['deploy.clone'], tool: 'AIRouter',
    how: `projects/AIRouter: start.sh. It hosts document ingestion and retrieval${profile.useAIRouter ? '; set HIGHERED_AI_AIROUTER_ENABLED=true so it also joins the model order as one option' : '; it is not a model option unless HIGHERED_AI_AIROUTER_ENABLED=true'}`,
  }))
  add(step('deploy.ai', 'deploy', 'Prove the models answer, and that the backup takes over', 'ai', [3, 5, 10], {
    attention: 3, dependsOn: ['deploy.platform'], tool: 'model-gateway', ai: 'speech and text gateway', how: 'GET /v1/platform/ai (administrator) shows connections and coverage; POST /v1/platform/ai/route with a sample sentence; take the primary down once and confirm the backup answers',
  }))

  // ---- identity ----
  add(
    step('identity.idp', 'identity', "Connect the college's sign-in", 'customer', [60, 120, 480], {
      attention: 60, dependsOn: ['deploy.clone'], tool: 'platform-server', support: 'ready',
      how: `${identityHow(profile.identityProvider)} the college registers the platform as an OpenID Connect application (authorization code with PKCE; the return address is <platform address>/v1/platform/auth/callback) and lists which of its groups map to which roles; set PLATFORM_OIDC_ISSUER, _AUDIENCE, _JWKS_URI and either _ROLE_MAP_FILE or _ROLE_MAP_JSON (the reviewed map as JSON, never both), then PLATFORM_OIDC_CLIENT_ID, PLATFORM_OIDC_REDIRECT_URI and PLATFORM_SESSION_SECRET (and PLATFORM_OIDC_CLIENT_SECRET if the college issued one) from vault references recorded in setup; rotation: a new client secret is created at the provider and the old one revoked there, a new session secret signs everyone out once. Until the college\u2019s provider is known, PLATFORM_OIDC_STUB=true simulates Google sign-in with seed people for each role, for demos and acceptance tests (developer machine only, refused in production); at delivery unset it and set the PLATFORM_OIDC settings for the college\u2019s provider and its role map. Development tokens then stop working. Set VITE_PLATFORM_API_URL to the configured HTTPS platform address for connected experiences; leave it unset for offline demos. Use the college browser session and server role mapping, with the same origin or an approved credentialed CORS origin. VITE_PLATFORM_DEV_TOKEN is only for loopback development and is excluded from production builds; never store its value in setup. Rotate local tokens by restarting the local platform server and replacing the local reference.`,
    }),
    step('identity.roles', 'identity', 'Assign staff to roles', 'human', [30, 60, 120], { attention: 40, dependsOn: ['identity.idp', 'deploy.platform'], tool: 'platform-server', support: 'manual', how: 'PLATFORM_ROLES and the role-to-workspace access table (auth.js)' }),
    step('identity.policy', 'identity', 'Review and publish the starting policies', 'human', [60, 120, 240], {
      attention: 90, gate: true, dependsOn: ['deploy.platform'], tool: 'platform-server',
      how: 'POST /v1/platform/policies/drafts, then simulate, submit, two reviewers, publish; the seeded policies are the starting point. The satisfactory-progress extras (maximum timeframe in credits attempted, counter or tier requirements, renewal terms by award) are recorded with the Institution policy rules setup module as non-secret policy data within fixed limits; the timeframe stays off until the college sets it. The access review cadence (days between reviews and grace days before one is overdue) is recorded with the same setup module, inside fixed limits, and is read by the access administrator in the pilot. The campus rules (the roommate matching weights and minimum score, the parking late-fee period and percentage, how long a safety disclosure lasts, and how many reports send a post to review) are recorded the same way, inside fixed limits, and are read by housing, parking, safety and student affairs in the campus pilot',
    }),
  )

  // ---- discover ----
  add(
    step('discover.intake', 'discover', 'Describe the college; the AI proposes a setup profile', 'ai', [10, 20, 40], {
      attention: 15, dependsOn: ['deploy.ai'], tool: 'customer-onboarding', ai: 'proposeProfile turns a description into entities, feeds, volumes and systems, checked against what this platform loads',
      how: 'proposeProfile({ description, propose }); a person confirms or edits; without a model it falls back to defaults and asks the standard questions', produces: 'a confirmed profile',
    }),
    step('discover.detect', 'discover', 'Detect what is already available', 'automated', [1, 2, 5], { dependsOn: ['deploy.platform'], tool: 'setup-orchestrator', how: 'beginDetection: scheduler and catalog source availability', produces: 'detections and suggestions' }),
    step('discover.answers', 'discover', 'Confirm the setup answers', 'human', [15, 30, 60], {
      attention: 25, gate: true, dependsOn: ['discover.intake', 'discover.detect'], tool: 'setup-orchestrator', support: 'manual',
      how: 'getNextSetupPrompt / answerSetupPrompt: institution name, catalog start, import format, first term, program model, scheduler handoff. Inferred values are labeled and need approval.',
    }),
  )

  // ---- configure ----
  add(
    step('configure.run', 'configure', 'Create the setup run and module configuration', 'automated', [2, 5, 10], { dependsOn: ['discover.answers'], tool: 'setup-orchestrator', how: 'createSetupRun, setModuleConfiguration (state: collecting_config)' }),
    step('configure.validate', 'configure', 'Validate and clear findings', 'human', [5, 15, 45], { attention: 10, dependsOn: ['configure.run'], tool: 'setup-orchestrator', how: 'adapter.validate: states validating, needs_attention, ready_to_install' }),
    step('configure.secrets', 'configure', 'Store credential references', 'human', [10, 15, 30], { attention: 10, dependsOn: ['configure.run'], tool: 'setup-orchestrator', how: 'vault:// references only, for example vault://institution/scheduler/token; values never enter the setup run' }),
    step('configure.edfi', 'configure', 'Configure the optional Ed-Fi SIS connection', 'human', [5, 15, 30], { dependsOn: ['deploy.platform'], tool: 'setup-orchestrator', support: 'manual', how: 'For an Ed-Fi ODS/API SIS, select Ed-Fi setup. Record EDFI_BASE_URL (HTTPS or loopback HTTP), EDFI_CLIENT_ID and EDFI_CLIENT_SECRET as vault:// references only. The server resolves them into connector environment values. Confirm read-only access to students, student associations, sessions, sections and section associations in the Admin App. Run checkEdFiConnection on the server to verify OAuth and GET access before activation; offline tests do not verify a live SIS. Rotation: create a new key and secret in the Ed-Fi Admin App, record replacement vault references, invalidate the client or restart, run one sync to confirm, then delete the old key and confirm revocation in setup. Skip when no Ed-Fi connection is used.' }),
    step('configure.retention', 'configure', 'Approve retention and rehearse reviewed disposal', 'human', [30, 60, 120], { dependsOn: ['deploy.platform'], tool: 'setup-orchestrator', support: 'manual', how: 'Select records retention setup. Record PLATFORM_RETENTION_SCHEDULE_FILE as the location of the versioned institutional schedule; no credentials are needed. The registrar or records officer approves every class, period, keep rule and self-service deletion permission against applicable state/institutional rules. Proposed defaults remain unapproved. A new revision requires fresh registrar approval and invalidates pending disposal lists. Verify GET /v1/platform/retention reports approved; rehearse a list prepared by an administrator, digest approval by a different registrar, and legal-hold suspension before loading real data. Keep the audit/event ledgers append-only; archive rules are reporting only until a verified segment archive procedure exists. Live file and institutional approval verification must be recorded separately from offline tests.' }),
    step('configure.pmo-upstream', 'configure', 'Verify PMO source and contribution setup', 'human', [5, 10, 20], { dependsOn: ['deploy.clone'], tool: 'setup-orchestrator', support: 'manual', how: 'Developer setup: select the PMO upstream adapter; verify packages/pmo/data/upstream.json pins davpaw/pmo main and record its full commit. Use existing gh authentication, the short-lived Actions token or a vault:// token reference only. Run npm run pmo -- upstream check --verify-remote. Generic PMO changes must merge upstream and carry current-content receipts; HigherEd plans, business data, credentials and recovery artifacts stay here. Before reporting completion run worktrees and finish: commit, push and open the matching PR; awaiting merge is distinct from main delivery. Rotation: renew gh authentication or replace the vault reference, verify access, revoke the old GitHub token and confirm revocation. Never generate recovery bundles as normal completion.' }),
    step('configure.solver', 'configure', 'Configure the optional schedule solver service', 'human', [5, 10, 20], { dependsOn: ['deploy.platform'], tool: 'setup-orchestrator', support: 'manual', how: 'For an external solver, select the solver setup adapter and record SCHEDULE_SOLVER_URL and SCHEDULE_SOLVER_TOKEN_REFERENCE (vault:// reference only, never the token). The server resolves the reference. Run checkSolverConnection against GET /health: reachable, unauthorised or unreachable. Rotation: issue a replacement token, store a new vault reference, update setup and redeploy, check connectivity, then revoke the old token and confirm revocation. Skip when using the in-process engine.' }),
    step('configure.install', 'configure', 'Install the modules', 'automated', [2, 5, 10], { dependsOn: ['configure.validate', 'configure.secrets'], tool: 'setup-orchestrator', how: 'state installing, then ready_to_activate; catalog begins as a draft release' }),
  )

  // ---- schema ----
  add(
    step('schema.define', 'schema', 'Extend the entity schemas with the college\u2019s own fields', 'human', [20, 45, 120], {
      attention: 40, dependsOn: ['discover.intake'], tool: 'schema mapper (LaborOS)', support: 'manual',
      how: 'LaborOS apps/web /schema-mapper: proposeOntology and createOntology for metric and observation data. Student records start from the templates in customer-onboarding.',
    }),
    step('schema.templates', 'schema', 'Generate and send the file templates', 'automated', [1, 2, 5], {
      dependsOn: ['deploy.clone', 'discover.intake'], tool: 'customer-onboarding', how: 'templateCsv(entity) for each entity; LaborOS GET /templates/:connector for .xlsx metric loads',
    }),
  )
  const total = profile.entities.reduce((sum, name) => sum + profile.rows[name], 0)
  add(
    step('ingest.collect', 'ingest', 'The college exports its files', 'customer', [240, 960, 2880], {
      attention: 120, dependsOn: ['schema.templates'], tool: 'templates / API', support: 'manual',
      how: 'fill the CSV templates, or export from the student system in its own layout (headers are resolved), or supply the API credentials in the GW MCP registry',
      produces: `${profile.entities.length} files, about ${total.toLocaleString('en-US')} rows`,
    }),
    step('ingest.map', 'ingest', 'Map each file\u2019s columns; the AI proposes the unmatched ones', 'ai', [3, 4, 8].map((value) => value * Math.max(1, profile.entities.length)), {
      attention: 2 * profile.entities.length, dependsOn: ['ingest.collect', 'schema.define'], tool: 'customer-onboarding', ai: 'suggestHeaderMappings proposes a column for each unmatched header from header names only (no row values); a person accepts or refuses each',
      how: 'resolveHeaders first (case, separators, known aliases); then suggestHeaderMappings for the rest',
    }),
  )
  const waves = [...new Set(profile.entities.map((name) => ENTITIES[name].wave))].sort()
  let previous = ['ingest.map']
  for (const wave of waves) {
    const here = profile.entities.filter((name) => ENTITIES[name].wave === wave)
    const made = here.flatMap((name) => perEntity(name, profile.rows[name], previous))
    add(...made)
    previous = here.map((name) => `ingest.${name}.publish`)
  }
  for (const feed of profile.feeds) {
    const f = API_FEEDS[feed]
    add(
      step(`ingest.${feed}.import`, 'ingest', `Import ${f.title.toLowerCase()} by API`, 'automated', [3, 6, 12], {
        dependsOn: ['ingest.collect', 'deploy.platform'], tool: 'platform API', how: `${f.stage}. ${f.note}`, support: 'ready',
      }),
      step(`ingest.${feed}.publish`, 'ingest', `Publish ${f.title.toLowerCase()}`, 'human', [2, 5, 10], {
        attention: 3, gate: true, dependsOn: [`ingest.${feed}.import`], tool: 'platform API', how: f.publish, support: 'ready',
      }),
    )
  }
  if (profile.documents > 0) add(step('ingest.documents', 'ingest', `Ingest ${profile.documents.toLocaleString('en-US')} catalog and policy documents`, 'automated', scaled([5, 10, 20], [2, 5, 12], profile.documents / 100), {
    dependsOn: ['deploy.airouter', 'ingest.collect'], tool: 'AIRouter', support: 'ready',
    how: 'POST /ingestion/auto-import { source_dir, extensions }, then POST /ai/rag-search with domain_id "catalog" to spot-check retrieval. Needs AIRouter running, whether or not it is a model option.',
  }))

  // ---- integrate ----
  add(
    step('integrate.campus-connections', 'integrate', 'Configure campus feeds and approved GW MCP delivery', 'human', [20, 45, 120], {
      attention: 30, dependsOn: ['deploy.platform', 'deploy.gwmcp'], tool: 'setup-orchestrator', support: 'ready',
      how: 'Select campus-connections in setup. For dining card/POS balances, parking counts, calendar, organizations, messages, reports, recruiting audience/consent snapshots and MarketCircle, choose an HTTPS endpoint and a vault token reference, then confirm college authorization and recipient consent checks. Set HIGHERED_<DINING|PARKING|CALENDAR|ORGANIZATIONS|MESSAGES|REPORTS|AUDIENCES|MARKETCIRCLE>_<URL|TOKEN|CONSENT> on the server only. Read snapshots must match src/contracts/campus-connections.js and be no older than 15 minutes. GW MCP writes use /v1/registry/workflows/<id>/invoke with a registered POST workflow, installed DMZ binding and ROLE_SERVICE access. The gateway wraps the approved payload as input for the provider; the provider deduplicates input.idempotencyKey and acknowledges its exact value in the returned data. MarketCircle prepares a campaign draft using the current consented audience. Approve a campus message, then POST /v1/platform/proposals/{id}/deliver as an approving role; inspect the acceptance result, retry a refused attempt with the same key, and verify an unapproved attempt sends nothing. Reports use runner.tickAndDeliver with createReportDelivery, the host consent resolver and a persist(snapshot) callback that durably saves the queue before sending; no automatic scheduler is installed. Rotation: create a new token, update the vault reference, restart, verify a test, then revoke the old token. Disconnect to stop all network calls; failures never fall back to demonstration data.',
    }),
    step('integrate.action-outbox', 'integrate', 'Connect the approved action outbox', 'human', [20, 40, 90], {
      attention: 25, dependsOn: ['deploy.platform', 'deploy.gwmcp'], tool: 'setup-orchestrator', support: 'ready',
      how: 'Select action-outbox in setup. Register one GW MCP POST workflow that receives approved action packages for the registrar, student accounts, financial aid, the ID office and the other owning offices, with an installed DMZ binding and ROLE_SERVICE access. Enter its HTTPS /v1/registry/workflows/<id>/invoke endpoint and a vault reference for its token, and have the receiving offices confirm they accept the packages. Set HIGHERED_OUTBOX_URL, HIGHERED_OUTBOX_TOKEN and HIGHERED_OUTBOX_CONSENT on the platform server only. The workflow must deduplicate input.idempotencyKey (the package id) and answer { accepted: true, idempotencyKey } with that exact value; a package carries ids, approvers, policy versions and identifier-only fields, never rationale or free text. Approve a test proposal, then GET /v1/platform/outbox as the administrator or auditor and confirm its package is acknowledged. Until configured, packages wait and appear as not_configured alerts; a failed package raises an alert and the administrator can POST /v1/platform/outbox/{id}/retry or run POST /v1/platform/outbox/run. To rotate, create a new token, record its vault reference, restart, verify a test package is acknowledged, then revoke the old token.',
    }),
    step('integrate.notifications', 'integrate', 'Connect approval notifications', 'human', [20, 40, 90], {
      attention: 25, dependsOn: ['deploy.platform', 'deploy.gwmcp'], tool: 'setup-orchestrator', support: 'ready',
      how: 'Select notifications in setup. Register one GW MCP POST workflow that sends email and SMS for the college, with an installed DMZ binding and ROLE_SERVICE access. Enter its HTTPS /v1/registry/workflows/<id>/invoke endpoint and a vault reference for its token, and confirm the college authorizes it to message staff and students. Set HIGHERED_NOTIFY_URL, HIGHERED_NOTIFY_TOKEN and HIGHERED_NOTIFY_CONSENT on the platform server only. The workflow must deduplicate input.idempotencyKey (the message id) and answer { accepted: true, idempotencyKey } with that exact value; a message carries a request reference and fixed wording, never rationale or free text. Each person chooses a channel (email or SMS), an address and quiet hours with PUT /v1/platform/notifications/preferences and gives consent for notifications:email or notifications:sms; nothing is sent without that consent or during quiet hours. Approve a test proposal and GET /v1/platform/notifications as the administrator or auditor to confirm the message is sent. Until configured, messages wait and appear as not_configured alerts; the administrator can POST /v1/platform/notifications/run to retry. The owner of a failed outbox package is told by the same route. To rotate, create a new token, record its vault reference, restart, verify a test message arrives, then revoke the old token.',
    }),
    step('integrate.lms-grades', 'integrate', 'Supply grades from the learning management system (optional)', 'human', [20, 40, 90], {
      attention: 25, dependsOn: ['deploy.platform'], tool: 'setup-orchestrator', support: 'ready',
      how: 'Select lms-grades in setup. A college that grades in its learning management system (Blackboard first) can supply grades and assignments by a file, by the REST API, or both. File: instructors upload a CSV export in the class_assignments and class_grades templates; the college confirms it authorizes this. API: enter the HTTPS address of the learning management system and vault references for its application key and secret (setup stores references, never the values), set HIGHERED_LMS_URL, HIGHERED_LMS_APP_KEY and HIGHERED_LMS_APP_SECRET on the platform server only (the launcher reads them when it starts, so restart it after any change; its log then says either that the import is connected at the LMS host or which of the three names is not set, and never shows a value; the Educator is told when no learning management system is connected), and confirm the college authorizes reading grades and assignments for its own classes. Either way each row is matched to the class roster; unmatched students and changed grades are flagged, and a row becomes a record with the source LMS only after the instructor confirms it. An import never overwrites a class that is waiting for the registrar or final. With neither path configured nothing is read, and a failed or stale read stages no rows. To replace the credential, create a new application key and secret at the learning management system, record the new references, restart the platform, run one reviewed import, then revoke the old key and secret and confirm it in setup.',
    }),
    step('integrate.units', 'integrate', 'Confirm the work units are mounted', 'automated', [5, 10, 20], {
      dependsOn: ['deploy.platform', 'configure.install'], tool: 'GW MCP', how: 'GET /v1/platform/work-units: every unit is mounted; `implemented` shows which have a data handler',
    }),
    step('integrate.registry', 'integrate', `Register ${profile.apiSystems} college API system${profile.apiSystems === 1 ? '' : 's'} in the GW MCP registry`, 'human', scaled([15, 45, 120], [15, 15, 30], Math.max(0, profile.apiSystems - 1)), {
      attention: 40 * Math.max(1, profile.apiSystems), dependsOn: ['deploy.gwmcp', 'ingest.collect'], tool: 'GW MCP', support: 'manual',
      how: 'approve each API as a registry workflow with an install-time endpoint binding; verify with GET /v1/registry/workflows and POST /mcp tools/list; invoke once with POST /v1/registry/workflows/:id/invoke',
    }),
  )
  if (profile.scheduler) add(
    step('integrate.flow', 'integrate', 'Design the recurring import flow', 'human', [20, 40, 90], {
      attention: 30, dependsOn: ['ingest.map', 'deploy.scheduler'], tool: 'flow-designer', support: 'manual',
      how: 'createFlowDesignerWorkspace: fetch, convert, stage, approve, publish, notify; simulate locally, then hand off to Scheduler',
    }),
    step('integrate.jobs', 'integrate', 'Schedule the recurring jobs', 'human', [15, 30, 60], {
      attention: 20, dependsOn: ['integrate.flow'], tool: 'scheduler', support: 'manual',
      how: 'POST /api/tasks (execution type api), PUT /api/tasks/{id}/flow, POST /api/tasks/{id}/execute for a smoke run, GET /api/tasks/{id}/history. The setup orchestrator keeps only the base URL and a vault reference.',
    }),
  )

  // ---- verify ----
  const published = steps.filter((item) => item.id.endsWith('.publish')).map((item) => item.id)
  add(
    step('verify.reconcile', 'verify', 'Reconcile counts: file, staged, published', 'automated', [10, 20, 60], { dependsOn: published, tool: 'platform imports API', how: 'GET /v1/platform/imports/reconciliation: per entity the rows received, staged, rejected by cause and published, when it was first and last published and how old it is, and the orphaned references and repeated keys by id; an entity marked needs-attention or not-loaded is resolved before continuing', support: 'ready' }),
    step('verify.uat', 'verify', 'Walk through each role\u2019s screens with real data', 'customer', [120, 240, 480], { attention: 180, gate: true, dependsOn: ['verify.reconcile', 'identity.roles', 'integrate.units'], tool: 'pilots', how: 'student, advisor, registrar, finance and the other pilot surfaces, using the college\u2019s own records', support: 'manual' }),
    step('verify.privacy', 'verify', 'Privacy and records review', 'human', [60, 120, 240], { attention: 90, gate: true, dependsOn: ['verify.reconcile'], tool: 'platform-server', how: 'consent defaults, health-record separation, cross-subject access reasons, the access log a student can read', support: 'manual' }),
    step('verify.ledger', 'verify', 'Verify the audit ledger and retention', 'automated', [3, 5, 10], { dependsOn: ['verify.uat'], tool: 'platform-server', how: 'GET /v1/platform/audit/verify, GET /v1/platform/retention' }),
  )

  // ---- go live ----
  add(
    step('golive.host', 'golive', 'Production hosting: TLS, backups, process supervision', 'customer', [60, 120, 360], { attention: 90, dependsOn: ['deploy.platform'], tool: 'platform-server', support: 'manual', how: 'put TLS in front (the API binds to loopback by default); back up PLATFORM_DATA_DIR; keep secrets in the college\u2019s store' }),
    step('golive.activate', 'golive', 'Approve activation', 'human', [5, 10, 20], { attention: 10, gate: true, dependsOn: ['verify.ledger', 'verify.privacy', 'golive.host'], tool: 'setup-orchestrator', how: 'ready_to_activate to active; createInstallationRecord; explicit and audited' }),
    step('golive.cutover', 'golive', 'Final delta import and turn schedules on', 'human', [30, 60, 120], { attention: 40, dependsOn: ['golive.activate'], tool: 'scheduler', support: 'manual', how: 'run the import flow once, then enable the schedules' }),
  )

  // Optional setup detail leaves existing profiles and their estimates unchanged.
  for (const module of input.setupModules || []) {
    const coverage = SETUP_COVERAGE[module]
    const item = steps.find(item => item.id === coverage?.step)
    if (!item) throw new Error(`No onboarding plan item for selected setup module ${module}`)
    item.settings = [...(item.settings || []), ...coverage.prompts, ...coverage.environment]
    if (module === 'atlas-access') item.how += ' Atlas separately requires the atlas-access setup checklist: a person-bound admin credential vault reference, current institution-admin role, session signing, healthy policy, approved transport and rotation verification. Its secret-key dialog exchanges the key at /v1/platform/atlas/session; an ordinary demo cookie is insufficient. Missing authority blocks activation. Rotate the credential at its authority, revoke the person through /v1/platform/auth/revoke, update the reference and verify both old key and old Atlas cookie fail.'
    if (module === 'access-policy') item.how += '. Map Operations to operations-manager and access administration to access-admin separately from institution-admin. Review and revoke/reissue ambiguous legacy operator credentials using existing identity-provider/session controls. Record an explicit access-policy proposal with role/actor, workspace/work-unit, operation, subject/context and effective dates. A different authenticated reviewer approves the exact draft before administrator publication; setup does not activate access. Missing or revoked grants fail closed and domain consent/subject/approval floors remain mandatory. Existing identity, policy storage and audit-signing setup owns credential references and rotation.'
    if (module === 'passkeys') item.how += '. Face unlock (passkeys) is optional and follows the sign-in above: a person turns it on only straight after the college login, and the device keeps the face, so the platform keeps only a public key. Record the relying-party id (the college sign-in domain; every passkey is tied to it, so changing it makes every enrolled passkey unusable until people enroll again and setup asks for a confirmation), the https origins that serve the sign-in page, the minutes allowed after the college login to turn it on, and the days before the college login is needed again. Nothing here is a secret and there is nothing to rotate: a passkey ends when its owner removes it or an administrator revokes the person.'
    if (module === 'policy-catalog') item.how += '. Record policy catalog and requirements owners, organizational mappings and taxonomy stewardship. An authenticated institution administrator approves scope assignments and real obligation/source mappings with POST /v1/platform/policy-catalog/configuration. Synthetic examples have no approval; an empty matrix means unknown coverage. Record assurance reminder mode, IANA timezone/local hour, lead/repeat days, explicit organization/recipient routes and inbox retention. Only policy-workspace-inbox is supported; finding/review audit history is retained. An administrator separately approves POST /v1/platform/policy-assurance/configuration; disabled mode must not activate a previous schedule implicitly. Failures remain visible and no reminder renews or publishes policy. Existing sign-in, durable storage and audit-signing setup owns credentials and rotation.'
  }
  const plan = { profile, steps: steps.map((item) => ({ ...item, minutes: item.minutes })), phases: PHASES.map((phase) => ({ ...phase })), data: { entities: betaEntityPlan(), lifecycle: lifecycleDataPlan() } }
  return { ...plan, ...schedulePlan(plan) }
}

export const validatePlan = (plan) => {
  const ids = new Set()
  const errors = []
  for (const item of plan.steps) {
    if (ids.has(item.id)) errors.push(`duplicate step ${item.id}`)
    ids.add(item.id)
  }
  for (const item of plan.steps) for (const dep of item.dependsOn) if (!ids.has(dep)) errors.push(`${item.id} depends on unknown step ${dep}`)
  return errors
}

/** Earliest-start schedule for the best, typical and worst case, the critical path, and totals. */
export const schedulePlan = (plan) => {
  const errors = validatePlan(plan)
  if (errors.length) throw new Error(errors.join('; '))
  const byId = new Map(plan.steps.map((item) => [item.id, item]))
  const run = (pick) => {
    const times = new Map()
    const visit = (id, trail = []) => {
      if (times.has(id)) return times.get(id)
      if (trail.includes(id)) throw new Error(`cycle through ${id}`)
      const item = byId.get(id)
      const start = Math.max(0, ...item.dependsOn.map((dep) => visit(dep, [...trail, id]).end))
      const slot = { start, end: start + item.minutes[pick] }
      times.set(id, slot)
      return slot
    }
    for (const item of plan.steps) visit(item.id)
    return times
  }
  const best = run('min')
  const typical = run('typical')
  const worst = run('max')
  const end = (times) => Math.max(...[...times.values()].map((slot) => slot.end))
  // The critical path: walk back from the last step to finish, always through the dependency that finished last.
  const finish = plan.steps.reduce((a, b) => (typical.get(b.id).end > typical.get(a.id).end ? b : a))
  const path = []
  for (let item = finish; item;) {
    path.unshift(item.id)
    const next = item.dependsOn.map((dep) => byId.get(dep)).sort((a, b) => typical.get(b.id).end - typical.get(a.id).end)[0]
    item = next
  }
  const sum = (filter, field = 'typical') => plan.steps.filter(filter).reduce((total, item) => total + item.minutes[field], 0)
  return {
    schedule: Object.fromEntries(plan.steps.map((item) => [item.id, { start: typical.get(item.id).start, end: typical.get(item.id).end, best: best.get(item.id).end, worst: worst.get(item.id).end }])),
    criticalPath: path,
    totals: {
      elapsed: range(end(best), end(typical), end(worst)),
      workingDays: range(...[end(best), end(typical), end(worst)].map((minutes) => Math.ceil(minutes / WORKING_DAY_MINUTES))),
      attention: plan.steps.reduce((total, item) => total + item.attention, 0),
      machine: sum((item) => item.owner === 'automated'),
      ai: sum((item) => item.owner === 'ai'),
      steps: plan.steps.length,
      gates: plan.steps.filter((item) => item.gate).length,
      support: Object.fromEntries(['ready', 'manual', 'gap'].map((kind) => [kind, plan.steps.filter((item) => item.support === kind).length])),
    },
    gaps: plan.steps.filter((item) => item.support === 'gap').map((item) => ({ step: item.id, gap: item.gap })),
  }
}

export const formatMinutes = (minutes) => {
  if (minutes < 60) return `${minutes} min`
  if (minutes < WORKING_DAY_MINUTES) return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`
  const days = minutes / WORKING_DAY_MINUTES
  return `${days.toFixed(days < 10 ? 1 : 0)} working days`
}

const OWNER_LABEL = Object.freeze({ automated: 'auto', ai: 'AI', human: 'staff', customer: 'college' })

/** The plan as text: phases, steps, owner, expected time, and what runs it. */
export const renderPlanText = (plan, { detail = true } = {}) => {
  const lines = []
  const t = plan.totals
  lines.push(`New customer setup${plan.profile.institutionName ? `: ${plan.profile.institutionName}` : ''}`)
  lines.push(`Expected: ${formatMinutes(t.elapsed.typical)} elapsed (best ${formatMinutes(t.elapsed.min)}, worst ${formatMinutes(t.elapsed.max)}), ${t.workingDays.typical} working days`)
  lines.push(`Effort: ${formatMinutes(t.attention)} of people's attention, ${formatMinutes(t.machine)} machine time, ${formatMinutes(t.ai)} AI time; ${t.gates} approvals`)
  lines.push(`Estimates are planning figures in working minutes (a day is ${WORKING_DAY_MINUTES}); conversion assumes ${THROUGHPUT.convert[1].toLocaleString('en-US')} rows a minute.`)
  lines.push('')
  const critical = new Set(plan.criticalPath)
  plan.phases.forEach((phase, index) => {
    const inPhase = plan.steps.filter((item) => item.phase === phase.id)
    if (!inPhase.length) return
    const start = Math.min(...inPhase.map((item) => plan.schedule[item.id].start))
    const end = Math.max(...inPhase.map((item) => plan.schedule[item.id].end))
    lines.push(`${index + 1}. ${phase.title}  [${formatMinutes(start)} to ${formatMinutes(end)}]`)
    if (!detail) return
    for (const item of inPhase) {
      const mark = item.support === 'gap' ? ' !' : critical.has(item.id) ? ' *' : '  '
      lines.push(`  ${mark} ${item.title}`)
      lines.push(`       ${OWNER_LABEL[item.owner]}${item.gate ? ', approval' : ''} | ${formatMinutes(item.minutes.typical)} (${formatMinutes(item.minutes.min)} to ${formatMinutes(item.minutes.max)}) | ${item.tool || ''}`)
      if (item.settings?.length) lines.push(`       Setup settings: ${item.settings.join(', ')}`)
      if (item.how) lines.push(`       ${item.how}`)
      if (item.gap) lines.push(`       GAP: ${item.gap}`)
    }
  })
  if (detail && plan.data?.entities?.length) {
    lines.push('')
    lines.push('Data the beta needs, by how it is supplied (the system it comes from; who corrects it):')
    for (const kind of ['import', 'derived', 'authored', 'later']) {
      const group = plan.data.entities.filter((item) => item.kind === kind)
      if (group.length) lines.push(`  ${kind}: ${group.map((item) => `${item.id} (${item.source}; ${item.owner})`).join(', ')}`)
    }
  }
  lines.push('')
  if (detail && plan.data?.lifecycle?.length) {
    lines.push('Private lifecycle records (existing platform storage):')
    for (const item of plan.data.lifecycle) lines.push(`  ${item.id}: ${item.source}; owner: ${item.owner}. ${item.note}`)
  }
  lines.push('* on the critical path   ! a step with no working tool yet')
  return lines.join('\n')
}
