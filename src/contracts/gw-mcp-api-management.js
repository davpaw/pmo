/**
 * What API management GW MCP must provide for HigherEd (step 3.8.1). GW MCP (https://github.com/davpaw/GW-MCP) is a
 * separate repository: a registry-driven gateway with a DMZ proxy and an MCP surface. This file is the only link
 * between the two repositories. It defines the records a registry export must contain, the lifecycle rules, the
 * workflows HigherEd needs registered for LTI 1.3 traffic, and a conformance check that compares an export with all
 * of that. It implements nothing in GW MCP and is not a claim that any of it exists there.
 *
 * Boundary: HigherEd authorizes and GW MCP enforces. GW MCP never holds a tool private key, a consent decision or a
 * request or response body at rest. Credentials appear only as references (vault://...) or hashes, never values.
 *
 * The record shapes extend GW MCP's own registry workflow (id, endpoint { method GET|POST, path, sourceSystem },
 * install-time endpoint bindings) with the management facts below.
 */

const text = (value) => String(value ?? '').trim()
const unique = (items = []) => [...new Set(items)]

export const GW_MCP_API_MANAGEMENT_VERSION = '2026-11-06.api-management.v1'
export const GW_MCP_REPOSITORY = 'https://github.com/davpaw/GW-MCP'

/** Lifecycle of one API version. Only an approved version, or a deprecated one before its sunset date, may be invoked. */
export const API_LIFECYCLE_STATES = Object.freeze(['draft', 'in-review', 'approved', 'deprecated', 'retired'])
export const API_LIFECYCLE_TRANSITIONS = Object.freeze({
  draft: ['in-review'],
  'in-review': ['draft', 'approved'],
  approved: ['deprecated'],
  deprecated: ['approved', 'retired'], // back to approved is the one-step rollback to the previous good version
  retired: [],
})
export const INVOKABLE_STATES = Object.freeze(['approved', 'deprecated'])

export const API_MANAGEMENT_RULES = Object.freeze({
  approvalsRequired: 2, // two different people approve a version; the author is not one of them
  deprecationHeaders: Object.freeze(['Deprecation', 'Sunset']),
  retiredAnswers: 410,
  rateLimitedAnswers: 429,
  semver: /^\d+\.\d+\.\d+$/,
})

export const CREDENTIAL_TYPES = Object.freeze(['oauth2-client-credentials', 'mtls'])
export const CREDENTIAL_STATUSES = Object.freeze(['active', 'rotating', 'revoked'])
/** Credentials are stored by reference or hash. A record with any of these fields holds a value and is refused. */
export const FORBIDDEN_CREDENTIAL_FIELDS = Object.freeze(['secret', 'clientSecret', 'value', 'password', 'privateKey', 'token', 'accessToken', 'key'])
/** A usage record says who called what and how it went. It never carries a body, a header value or a token. */
export const USAGE_RECORD_FIELDS = Object.freeze(['consumerId', 'workflowId', 'version', 'outcome', 'status', 'requestBytes', 'responseBytes', 'at', 'requestId'])
export const FORBIDDEN_USAGE_FIELDS = Object.freeze(['body', 'requestBody', 'responseBody', 'payload', 'headers', 'authorization', 'token', 'parameters', 'query'])
export const USAGE_OUTCOMES = Object.freeze(['ok', 'refused', 'rate-limited', 'upstream-failure', 'error'])

/** What each side is responsible for. Conformance does not test these; reviewers hold GW MCP pull requests to them. */
export const GW_MCP_RESPONSIBILITIES = Object.freeze({
  highered: Object.freeze(['decides who may act and on what (authorization, consent and policy)', 'holds the LTI tool private key and signs client assertions', 'mints the short-lived LMS access token for one call']),
  gwMcp: Object.freeze(['enforces registered workflows, versions, consumer grants, limits and egress', 'records usage without bodies and audits registry changes', 'forwards only the one short-lived token it is handed']),
  gwMcpNeverHolds: Object.freeze(['a tool private key', 'a consent decision', 'a request or response body at rest', 'a credential value (references and hashes only)']),
})

export const LTI_SCOPES = Object.freeze({
  members: 'https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly',
  lineitem: 'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem',
  lineitemReadonly: 'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem.readonly',
  score: 'https://purl.imsglobal.org/spec/lti-ags/scope/score',
})

/** The consumer HigherEd registers as, and the only workflows and scopes it may be granted for LTI. */
export const PLATFORM_CONSUMER_ID = 'highered-platform'

/**
 * The workflows HigherEd needs registered for LTI Advantage service calls. The downstream method is GET or POST (GW MCP
 * registry limit); every one is invoked through POST /v1/registry/workflows/:id/invoke with an install-time endpoint
 * binding per LMS registration. `writes` workflows change the LMS grade book and are reached only after HigherEd
 * approval (G-003); `failureMode` 'send-nothing' means an LMS error is reported and nothing further is sent.
 */
export const LTI_WORKFLOWS = Object.freeze([
  { id: 'lti.nrps.members.list', name: 'List course members', lms: 'Names and Role Provisioning', method: 'GET', scope: LTI_SCOPES.members, writes: false, paging: Object.freeze({ style: 'link-header', maxPages: 20 }), idempotencyKey: false, failureMode: 'send-nothing' },
  { id: 'lti.ags.lineitems.list', name: 'List line items', lms: 'Assignment and Grade Services', method: 'GET', scope: LTI_SCOPES.lineitemReadonly, writes: false, paging: Object.freeze({ style: 'link-header', maxPages: 20 }), idempotencyKey: false, failureMode: 'send-nothing' },
  { id: 'lti.ags.lineitems.read', name: 'Read a line item', lms: 'Assignment and Grade Services', method: 'GET', scope: LTI_SCOPES.lineitemReadonly, writes: false, paging: null, idempotencyKey: false, failureMode: 'send-nothing' },
  { id: 'lti.ags.lineitems.create', name: 'Create a line item', lms: 'Assignment and Grade Services', method: 'POST', scope: LTI_SCOPES.lineitem, writes: true, paging: null, idempotencyKey: true, failureMode: 'send-nothing' },
  { id: 'lti.ags.scores.post', name: 'Post a score', lms: 'Assignment and Grade Services', method: 'POST', scope: LTI_SCOPES.score, writes: true, paging: null, idempotencyKey: true, failureMode: 'send-nothing' },
])
export const LTI_WORKFLOW_IDS = Object.freeze(LTI_WORKFLOWS.map((workflow) => workflow.id))

/** Where the work is tracked and what completes a GW MCP step here. */
export const GW_MCP_TRACKING_RULE = Object.freeze({
  repository: GW_MCP_REPOSITORY,
  rule: 'GW MCP work is built, reviewed and merged in the GW MCP repository. Each is tracked here as an external step (3.8.2 to 3.8.6) and is completed by recording the merged GW MCP pull request in the step notes and a passing conformance check in the evidence. Step 3.8.2 explicitly uses --profile lifecycle with an actual export and records a separate full-profile report; a lifecycle pass does not claim consumer or LTI integration readiness. All other steps retain the default full conformance check (npm run validate:gw-mcp-api-management -- <registry export>). HigherEd does not change the GW MCP repository.',
  completedBy: Object.freeze(['merged-gw-mcp-pull-request', 'conformance-pass']),
  steps: Object.freeze(['3.8.2', '3.8.3', '3.8.4', '3.8.5', '3.8.6']),
})

const isHttpsHost = (host) => /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(text(host)) && !/^\d+\.\d+\.\d+\.\d+$/.test(text(host)) && !text(host).includes('*') && text(host).includes('.')
const isRef = (value) => /^vault:\/\/[A-Za-z0-9._~\/-]+$/.test(text(value))
const isHash = (value) => /^sha256:[0-9a-f]{64}$/.test(text(value))
const isoOrNull = (value) => value == null || !Number.isNaN(Date.parse(value))

/** Problems with one API version record. */
export const validateApiRecord = (api, { now = new Date().toISOString() } = {}) => {
  const errors = []
  const id = text(api?.id) || '(no id)'
  if (!text(api?.id)) errors.push('an API record has no id')
  if (!API_MANAGEMENT_RULES.semver.test(text(api?.version))) errors.push(`${id}: version must be x.y.z`)
  if (!API_LIFECYCLE_STATES.includes(api?.lifecycle)) errors.push(`${id}: lifecycle must be one of ${API_LIFECYCLE_STATES.join(', ')}`)
  if (!text(api?.owner)) errors.push(`${id}: an owner is required`)
  if (!['GET', 'POST'].includes(api?.endpoint?.method) || !text(api?.endpoint?.path).startsWith('/') || !text(api?.endpoint?.sourceSystem)) errors.push(`${id}: endpoint needs method GET or POST, a path and a sourceSystem`)
  if (!Array.isArray(api?.scopes) || !api.scopes.length) errors.push(`${id}: at least one scope is required`)
  if (!Array.isArray(api?.changelog) || !api.changelog.length) errors.push(`${id}: a changelog entry is required`)
  const egress = Array.isArray(api?.egress) ? api.egress : []
  if (!egress.length) errors.push(`${id}: an egress allowlist is required`)
  for (const rule of egress) if (!isHttpsHost(rule?.host) || rule?.scheme !== 'https') errors.push(`${id}: egress ${text(rule?.host) || '(none)'} must be a named https host, not an address or a wildcard`)
  if (['approved', 'deprecated', 'retired'].includes(api?.lifecycle)) {
    const approvers = unique((api.approvals || []).map((approval) => text(approval?.by)).filter(Boolean))
    if (approvers.length < API_MANAGEMENT_RULES.approvalsRequired) errors.push(`${id}: ${api.lifecycle} needs ${API_MANAGEMENT_RULES.approvalsRequired} different approvers`)
    if (approvers.includes(text(api?.author))) errors.push(`${id}: the author cannot be one of the approvers`)
  }
  if (api?.lifecycle === 'deprecated') {
    if (!isoOrNull(api?.deprecation?.sunsetAt) || !api?.deprecation?.sunsetAt) errors.push(`${id}: a deprecated version needs a sunset date`)
    else if (Date.parse(api.deprecation.sunsetAt) <= Date.parse(now)) errors.push(`${id}: the sunset date has passed; the version must be retired`)
    if (!isoOrNull(api?.deprecation?.noticeAt) || !api?.deprecation?.noticeAt) errors.push(`${id}: a deprecated version needs the date notice was sent`)
  }
  return errors
}

/** Problems with one consumer record: credentials by reference or hash only, scoped grants, limits. */
export const validateConsumer = (consumer) => {
  const errors = []
  const id = text(consumer?.id) || '(no id)'
  if (!text(consumer?.id)) errors.push('a consumer has no id')
  if (!text(consumer?.contact)) errors.push(`${id}: a contact for change notices is required`)
  const credentials = Array.isArray(consumer?.credentials) ? consumer.credentials : []
  if (!credentials.length) errors.push(`${id}: at least one credential reference is required`)
  for (const credential of credentials) {
    const label = `${id}: credential ${text(credential?.id) || '(no id)'}`
    if (!CREDENTIAL_TYPES.includes(credential?.type)) errors.push(`${label} has an unknown type`)
    if (!CREDENTIAL_STATUSES.includes(credential?.status)) errors.push(`${label} has an unknown status`)
    const held = FORBIDDEN_CREDENTIAL_FIELDS.filter((field) => Object.hasOwn(credential || {}, field))
    if (held.length) errors.push(`${label} holds a value (${held.join(', ')}); store a reference or a hash`)
    if (!isRef(credential?.ref) && !isHash(credential?.hash)) errors.push(`${label} needs a vault:// reference or a sha256: hash`)
    if (!isoOrNull(credential?.expiresAt)) errors.push(`${label} has an invalid expiry`)
  }
  if (!Number.isInteger(consumer?.quota?.ratePerMinute) || consumer.quota.ratePerMinute < 1 || !Number.isInteger(consumer?.quota?.perDay) || consumer.quota.perDay < 1) errors.push(`${id}: a rate limit per minute and a quota per day are required`)
  for (const grant of Array.isArray(consumer?.grants) ? consumer.grants : []) {
    if (!text(grant?.workflowId) || !Array.isArray(grant?.scopes) || !grant.scopes.length) errors.push(`${id}: every grant needs a workflowId and scopes`)
  }
  return errors
}

/** Problems with one usage record: the listed fields only, and never a body or a token. */
export const validateUsageRecord = (record) => {
  const errors = []
  for (const field of FORBIDDEN_USAGE_FIELDS) if (Object.hasOwn(record || {}, field)) errors.push(`usage record carries ${field}; usage never includes bodies, headers or tokens`)
  for (const field of Object.keys(record || {})) if (!USAGE_RECORD_FIELDS.includes(field) && !FORBIDDEN_USAGE_FIELDS.includes(field)) errors.push(`usage record has an unlisted field ${field}`)
  for (const field of ['consumerId', 'workflowId', 'version', 'outcome', 'at', 'requestId']) if (!text(record?.[field])) errors.push(`usage record needs ${field}`)
  if (record?.outcome && !USAGE_OUTCOMES.includes(record.outcome)) errors.push(`usage record has an unknown outcome ${record.outcome}`)
  return errors
}

/**
 * Compare a registry export with this contract. An export is { version, apis: [...], consumers: [...], usageSample?: [...] }.
 * Returns every missing and extra item so a GW MCP pull request can be held to it:
 *   missing  an LTI workflow that is not registered and approved, or a grant the platform consumer lacks
 *   extra    an lti.* workflow the contract does not list, or a platform grant beyond the contract
 */
export const checkRegistryExport = (registryExport, { now = new Date().toISOString() } = {}) => {
  const errors = []
  const missing = []
  const extra = []
  const apis = Array.isArray(registryExport?.apis) ? registryExport.apis : []
  const consumers = Array.isArray(registryExport?.consumers) ? registryExport.consumers : []
  if (!Array.isArray(registryExport?.apis) || !Array.isArray(registryExport?.consumers)) errors.push('the export needs apis and consumers lists')
  for (const api of apis) errors.push(...validateApiRecord(api, { now }))
  for (const consumer of consumers) errors.push(...validateConsumer(consumer))
  for (const record of registryExport?.usageSample || []) errors.push(...validateUsageRecord(record))
  const seen = new Set()
  for (const api of apis) {
    const key = `${api?.id}@${api?.version}`
    if (seen.has(key)) errors.push(`duplicate API version ${key}`)
    seen.add(key)
  }

  const live = new Map(apis.filter((api) => INVOKABLE_STATES.includes(api?.lifecycle)).map((api) => [api.id, api]))
  for (const workflow of LTI_WORKFLOWS) {
    const api = live.get(workflow.id)
    if (!api) { missing.push(`workflow ${workflow.id} is not registered as an approved version`); continue }
    if (api.endpoint?.method !== workflow.method) errors.push(`${workflow.id}: downstream method must be ${workflow.method}`)
    if (!(api.scopes || []).includes(workflow.scope)) missing.push(`workflow ${workflow.id} does not require scope ${workflow.scope}`)
    for (const scope of api.scopes || []) if (scope !== workflow.scope) extra.push(`workflow ${workflow.id} requires scope ${scope}, which the contract does not list`)
    if (workflow.idempotencyKey && !text(api.idempotency?.header)) missing.push(`workflow ${workflow.id} needs an idempotency key rule`)
    if (workflow.paging && !(api.paging?.maxPages >= 1 && api.paging.maxPages <= workflow.paging.maxPages)) missing.push(`workflow ${workflow.id} needs bounded paging (at most ${workflow.paging.maxPages} pages)`)
    if (api.failureMode !== workflow.failureMode) missing.push(`workflow ${workflow.id} needs failure mode ${workflow.failureMode}`)
    if (workflow.writes && api.acceptedMeans !== 'accepted-by-gateway-not-by-lms') missing.push(`workflow ${workflow.id} must report acceptance by GW MCP separately from acceptance by the LMS (acceptedMeans)`)
  }
  for (const api of apis) if (/^lti\./.test(text(api?.id)) && !LTI_WORKFLOW_IDS.includes(api.id)) extra.push(`workflow ${api.id} is an LTI workflow the contract does not list`)

  const platform = consumers.find((consumer) => consumer?.id === PLATFORM_CONSUMER_ID)
  if (!platform) missing.push(`consumer ${PLATFORM_CONSUMER_ID} is not registered`)
  else {
    const granted = new Map((platform.grants || []).map((grant) => [grant.workflowId, grant.scopes || []]))
    for (const workflow of LTI_WORKFLOWS) if (!(granted.get(workflow.id) || []).includes(workflow.scope)) missing.push(`consumer ${PLATFORM_CONSUMER_ID} is not granted ${workflow.id} with scope ${workflow.scope}`)
    for (const [workflowId, scopes] of granted) {
      const workflow = LTI_WORKFLOWS.find((item) => item.id === workflowId)
      if (!workflow) extra.push(`consumer ${PLATFORM_CONSUMER_ID} is granted ${workflowId}, which is not an LTI workflow in the contract`)
      else for (const scope of scopes) if (scope !== workflow.scope) extra.push(`consumer ${PLATFORM_CONSUMER_ID} is granted scope ${scope} on ${workflowId}, beyond the contract`)
      const api = apis.find((item) => item.id === workflowId)
      if (api?.lifecycle === 'retired' || api?.lifecycle === 'draft' || api?.lifecycle === 'in-review') errors.push(`consumer ${PLATFORM_CONSUMER_ID} is granted ${workflowId}, which is ${api.lifecycle} and cannot be invoked`)
    }
    if (!(platform.credentials || []).some((credential) => credential.status === 'active')) missing.push(`consumer ${PLATFORM_CONSUMER_ID} has no active credential`)
  }
  const problems = [...errors, ...missing, ...extra]
  return { ok: problems.length === 0, errors, missing, extra }
}

/** Explicit staged validation. A lifecycle pass is metadata conformance, not full integration readiness. */
export const checkRegistryConformance = (registryExport, { profile = 'full', now = new Date().toISOString() } = {}) => {
  if (profile === 'full') return { profile, ...checkRegistryExport(registryExport, { now }) }
  const errors = []
  if (profile !== 'lifecycle') return { profile, ok: false, errors: ['unknown conformance profile'], missing: [], extra: [] }
  if (!Number.isFinite(Date.parse(now))) errors.push('a valid validation time is required')
  const apis = Array.isArray(registryExport?.apis) ? registryExport.apis : []
  if (!apis.length) errors.push('lifecycle conformance requires a nonempty apis list')
  const seen = new Set()
  const nonempty = (value) => typeof value === 'string' && value.trim().length > 0
  const timestamp = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) && Number.isFinite(Date.parse(value))
  for (const api of apis) {
    if (!api || typeof api !== 'object' || Array.isArray(api)) { errors.push('an API record must be an object'); continue }
    const id = nonempty(api.id) ? api.id : '(no id)'
    for (const field of ['id', 'owner', 'author', 'version']) if (!nonempty(api[field])) errors.push(`${id}: ${field} must be nonempty text`)
    if (!Array.isArray(api.approvals)) errors.push(`${id}: approvals must be a list`)
    const approvals = Array.isArray(api.approvals) ? api.approvals : []
    const reviewers = new Set()
    for (const approval of approvals) {
      if (!nonempty(approval?.by) || !timestamp(approval?.at)) errors.push(`${id}: each approval needs a reviewer and timestamp`)
      if (reviewers.has(approval?.by)) errors.push(`${id}: duplicate approval reviewer`)
      if (approval?.by === api.author) errors.push(`${id}: the author cannot approve`)
      reviewers.add(approval?.by)
    }
    for (const entry of Array.isArray(api.changelog) ? api.changelog : []) {
      if (!API_MANAGEMENT_RULES.semver.test(text(entry?.version)) || !timestamp(entry?.at) || !nonempty(entry?.summary)) errors.push(`${id}: each changelog entry needs version, timestamp and summary`)
    }
    if (api.lifecycle === 'deprecated' && (!timestamp(api.deprecation?.noticeAt) || !timestamp(api.deprecation?.sunsetAt) || Date.parse(api.deprecation.noticeAt) >= Date.parse(api.deprecation.sunsetAt))) errors.push(`${id}: deprecation needs valid notice and later sunset timestamps`)
    // Normalize only the approval container to make malformed input reportable, never acceptable.
    errors.push(...validateApiRecord({ ...api, approvals }, { now }))
    const key = `${api.id}@${api.version}`
    if (seen.has(key)) errors.push(`duplicate API version ${key}`)
    seen.add(key)
  }
  return { profile, ok: errors.length === 0, errors, missing: [], extra: [] }
}

/** A conforming export, used by the validator's default run and by tests, which change one thing at a time. */
const approval = (by) => ({ by, at: '2026-10-30T12:00:00Z' })
const fixtureApi = (workflow, host) => ({
  id: workflow.id, version: '1.0.0', lifecycle: 'approved', owner: 'highered-platform-team', author: 'dev-a',
  approvals: [approval('reviewer-b'), approval('reviewer-c')],
  endpoint: { method: workflow.method, path: `/lms/${workflow.id.replace(/\./g, '/')}`, sourceSystem: 'lms-lti-advantage' },
  scopes: [workflow.scope],
  egress: [{ scheme: 'https', host }],
  changelog: [{ version: '1.0.0', at: '2026-10-30T12:00:00Z', summary: 'First registered version.' }],
  deprecation: null,
  failureMode: workflow.failureMode,
  ...(workflow.idempotencyKey ? { idempotency: { header: 'Idempotency-Key' } } : {}),
  ...(workflow.paging ? { paging: { style: workflow.paging.style, maxPages: workflow.paging.maxPages } } : {}),
  ...(workflow.writes ? { acceptedMeans: 'accepted-by-gateway-not-by-lms' } : {}),
})
export const GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT = Object.freeze({
  version: '2026-11-06',
  apis: LTI_WORKFLOWS.map((workflow) => fixtureApi(workflow, 'lms.example.edu')),
  consumers: [{
    id: PLATFORM_CONSUMER_ID, name: 'HigherEd platform', contact: 'platform-ops@northstar.example.edu',
    credentials: [{ id: 'cred-1', type: 'oauth2-client-credentials', status: 'active', ref: 'vault://gw-mcp/consumers/highered-platform/client', expiresAt: '2027-05-01T00:00:00Z' }],
    grants: LTI_WORKFLOWS.map((workflow) => ({ workflowId: workflow.id, scopes: [workflow.scope] })),
    quota: { ratePerMinute: 120, perDay: 50000 },
  }],
  usageSample: [{ consumerId: PLATFORM_CONSUMER_ID, workflowId: 'lti.nrps.members.list', version: '1.0.0', outcome: 'ok', status: 200, requestBytes: 0, responseBytes: 2048, at: '2026-11-06T12:00:00Z', requestId: 'req-1' }],
})
