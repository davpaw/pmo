/**
 * LTI 1.3 and LTI Advantage contract (step 3.7.1). HigherEd is the TOOL; the learning management system (Canvas,
 * Moodle, Brightspace, Blackboard and others) is the PLATFORM that launches it. This file is the single agreed shape
 * for every later LTI step (registrations, launch, roles, roster, grades, deep linking): shapes, data classification
 * and the rules about writes and keys. It holds no behaviour beyond pure validation (G-001).
 *
 * Rules the contract fixes:
 *  - Authority is never taken from a launch as written. LTI roles map to platform roles only through LTI_ROLE_TABLE,
 *    and a role is a ceiling, not a grant: course scope and policy (step 3.7.5) decide what it can read.
 *  - Grade and roster writes are proposals (G-003). Score return is prepared, approved by a role a policy names, and
 *    only then posted once through a registered GW MCP workflow. Roster reads create no accounts and write nothing back.
 *  - Student data is minimised and consented (G-006): identity and restricted fields never reach AIRouter or a model.
 *  - The tool private key stays in the platform vault (G-023). GW MCP, the browser, logs and models never hold it.
 */

export const LTI_CONTRACT_VERSION = '2026-11-06.lti.v1'
export const LTI_VERSION = '1.3.0'

/** identity: identifies a person. restricted: an education record or sensitive value. none: structural, no person data. */
export const LTI_CLASSIFICATIONS = Object.freeze(['identity', 'restricted', 'none'])
export const MODEL_ELIGIBLE_CLASSIFICATIONS = Object.freeze(['none'])

export const LTI_LMS_PRODUCTS = Object.freeze(['canvas', 'moodle', 'brightspace', 'blackboard', 'other'])
/** The LMSs named for launch, by default (assumption recorded in step 3.7.1; others register as 'other'). */
export const LTI_LAUNCH_LMS_PRODUCTS = Object.freeze(['canvas', 'moodle', 'brightspace', 'blackboard'])

/** Message types. `supported: false` is recognised and refused, so a launch of it fails with a plain reason. */
export const LTI_MESSAGE_TYPES = Object.freeze({
  LtiResourceLinkRequest: { direction: 'platform-to-tool', supported: true },
  LtiDeepLinkingRequest: { direction: 'platform-to-tool', supported: true },
  LtiDeepLinkingResponse: { direction: 'tool-to-platform', supported: true },
  LtiSubmissionReviewRequest: { direction: 'platform-to-tool', supported: false },
})

const NS = 'https://purl.imsglobal.org/spec/lti/claim/'
const RESOURCE = ['LtiResourceLinkRequest']
const LAUNCHES = ['LtiResourceLinkRequest', 'LtiDeepLinkingRequest']

/**
 * Every claim of a launch id token. `required` lists the message types that must carry it. `use` says what the tool
 * does with it: validate (checked, then dropped), store (kept under policy), or discard (read at most once, not kept).
 */
export const LTI_LAUNCH_CLAIMS = Object.freeze([
  { claim: 'iss', required: LAUNCHES, classification: 'none', use: 'validate' },
  { claim: 'aud', required: LAUNCHES, classification: 'none', use: 'validate' },
  { claim: 'azp', required: [], classification: 'none', use: 'validate' },
  { claim: 'exp', required: LAUNCHES, classification: 'none', use: 'validate' },
  { claim: 'iat', required: LAUNCHES, classification: 'none', use: 'validate' },
  { claim: 'nonce', required: LAUNCHES, classification: 'none', use: 'validate' },
  { claim: 'sub', required: LAUNCHES, classification: 'identity', use: 'store' },
  { claim: 'name', required: [], classification: 'identity', use: 'discard' },
  { claim: 'given_name', required: [], classification: 'identity', use: 'discard' },
  { claim: 'family_name', required: [], classification: 'identity', use: 'discard' },
  { claim: 'email', required: [], classification: 'identity', use: 'store' },
  { claim: 'email_verified', required: [], classification: 'none', use: 'validate' },
  { claim: 'picture', required: [], classification: 'identity', use: 'discard' },
  { claim: 'locale', required: [], classification: 'none', use: 'discard' },
  { claim: `${NS}message_type`, required: LAUNCHES, classification: 'none', use: 'validate' },
  { claim: `${NS}version`, required: LAUNCHES, classification: 'none', use: 'validate' },
  { claim: `${NS}deployment_id`, required: LAUNCHES, classification: 'none', use: 'validate' },
  { claim: `${NS}target_link_uri`, required: RESOURCE, classification: 'none', use: 'validate' },
  { claim: `${NS}resource_link`, required: RESOURCE, classification: 'none', use: 'store' },
  { claim: `${NS}roles`, required: LAUNCHES, classification: 'none', use: 'store' },
  { claim: `${NS}context`, required: [], classification: 'none', use: 'store' },
  { claim: `${NS}tool_platform`, required: [], classification: 'none', use: 'discard' },
  { claim: `${NS}launch_presentation`, required: [], classification: 'none', use: 'discard' },
  { claim: `${NS}custom`, required: [], classification: 'none', use: 'discard' },
  { claim: `${NS}role_scope_mentor`, required: [], classification: 'identity', use: 'discard' },
  { claim: `${NS}lis`, required: [], classification: 'identity', use: 'discard' },
  { claim: 'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint', required: [], classification: 'none', use: 'store' },
  { claim: 'https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice', required: [], classification: 'none', use: 'store' },
  { claim: 'https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings', required: ['LtiDeepLinkingRequest'], classification: 'none', use: 'store' },
])

/** Checks a launch token must pass before any claim is used; the launch step (3.7.4) implements each. */
export const LTI_LAUNCH_CHECKS = Object.freeze([
  'signature-rs256-from-registered-key-set', 'algorithm-not-none-or-symmetric', 'issuer-matches-registration', 'audience-contains-client-id',
  'azp-matches-client-id-when-several-audiences', 'deployment-id-registered', 'nonce-bound-to-login-and-single-use', 'expiry-and-issued-at-with-small-skew',
  'message-type-supported', 'version-is-1.3.0', 'required-claims-present', 'target-link-uri-same-origin-as-tool', 'token-not-replayed',
])

const LIS = 'http://purl.imsglobal.org/vocab/lis/v2/membership'
/**
 * LTI context role -> platform roles, as data. The key is the LTI role name (sub-roles as Principal#Sub). `ceiling`
 * means the roles are an upper bound: nothing is granted outside the launching course and policy decides the rest.
 * Institution and system role URIs (such as an LMS administrator) never grant a platform role; an institution
 * grants one only by a mapping its admin writes and policy approves. Every role named here must exist in the
 * platform (checked by the validator and a platform-server test).
 */
export const LTI_ROLE_TABLE = Object.freeze({
  Learner: Object.freeze({ platformRoles: Object.freeze(['student']), courseScoped: true, note: 'Own records only; the person is matched to a record by verified identity.' }),
  Instructor: Object.freeze({ platformRoles: Object.freeze(['staff']), courseScoped: true, note: 'Baseline staff access narrowed to the launching course by step 3.7.5.' }),
  'Instructor#TeachingAssistant': Object.freeze({ platformRoles: Object.freeze(['staff']), courseScoped: true, note: 'As Instructor, never more.' }),
  ContentDeveloper: Object.freeze({ platformRoles: Object.freeze([]), courseScoped: true, note: 'Deep linking only; no platform role.' }),
  Administrator: Object.freeze({ platformRoles: Object.freeze([]), courseScoped: false, note: 'A course or LMS administrator is not a HigherEd administrator.' }),
  Mentor: Object.freeze({ platformRoles: Object.freeze([]), courseScoped: true, note: 'A proxy acts only under a student authorization, never from a launch.' }),
  Member: Object.freeze({ platformRoles: Object.freeze([]), courseScoped: true, note: 'No platform role.' }),
  Officer: Object.freeze({ platformRoles: Object.freeze([]), courseScoped: true, note: 'No platform role.' }),
})
export const LTI_ROLE_TABLE_AUTHORITY = Object.freeze({ authorityFromTokenAlone: false, institutionRolesGrant: false, systemRolesGrant: false, unknownRoleGrants: Object.freeze([]) })

/** The LTI role names found in a roles claim; short names (Instructor) and full context URIs are accepted, institution and system URIs are ignored. */
export const ltiContextRoles = (roles) => {
  const found = []
  for (const value of Array.isArray(roles) ? roles : []) {
    if (typeof value !== 'string') continue
    let name = null
    if (!value.includes(':') && !value.includes('/')) name = value
    else if (value.startsWith(`${LIS}#`)) name = value.slice(LIS.length + 1)
    else if (value.startsWith(`${LIS}/`)) {
      const [principal, sub] = value.slice(LIS.length + 1).split('#')
      name = sub ? `${principal}#${sub}` : principal
    }
    if (name && Object.hasOwn(LTI_ROLE_TABLE, name)) found.push(name)
  }
  return [...new Set(found)]
}
/** The platform roles a roles claim can reach, before course scope and policy. An unknown role contributes nothing. */
export const mapLtiRoles = (roles) => [...new Set(ltiContextRoles(roles).flatMap((name) => LTI_ROLE_TABLE[name].platformRoles))]

/**
 * The services in scope. effect: read (returns data), propose (prepares a change a person approves), write (changes
 * the LMS; allowed only as the last step of an approved proposal). A write names the workflow GW MCP registers for it
 * and must state idempotency and a failure mode that sends nothing further.
 */
export const LTI_SERVICES = Object.freeze({
  core: Object.freeze({
    title: 'LTI Core launch', required: true,
    operations: Object.freeze([{ id: 'launch', effect: 'read', note: 'Validated launch; creates a session through the existing access sessions.' }]),
  }),
  nrps: Object.freeze({
    title: 'Names and Role Provisioning Services', required: false,
    scopes: Object.freeze(['https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly']),
    operations: Object.freeze([{ id: 'members.list', effect: 'read', workflow: 'lti.nrps.members.get', paged: true, note: 'Roster of the launching course only. Creates no account and writes nothing to the LMS.' }]),
    fields: Object.freeze([
      { field: 'user_id', classification: 'identity' }, { field: 'status', classification: 'none' }, { field: 'roles', classification: 'none' },
      { field: 'name', classification: 'identity' }, { field: 'given_name', classification: 'identity' }, { field: 'family_name', classification: 'identity' },
      { field: 'email', classification: 'identity' }, { field: 'picture', classification: 'identity' }, { field: 'lis_person_sourcedid', classification: 'identity' },
      { field: 'message', classification: 'none' },
    ]),
  }),
  ags: Object.freeze({
    title: 'Assignment and Grade Services', required: false,
    scopes: Object.freeze([
      'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem', 'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem.readonly',
      'https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly', 'https://purl.imsglobal.org/spec/lti-ags/scope/score',
    ]),
    operations: Object.freeze([
      { id: 'lineitems.list', effect: 'read', workflow: 'lti.ags.lineitems.get', scope: 'lineitem.readonly' },
      { id: 'lineitem.create', effect: 'propose', workflow: 'lti.ags.lineitems.create', scope: 'lineitem', proposal: true },
      { id: 'score.post', effect: 'write', workflow: 'lti.ags.score.post', scope: 'score', proposal: true, idempotencyKey: true, onFailure: 'send-nothing-further' },
    ]),
    fields: Object.freeze([
      { field: 'userId', classification: 'identity' }, { field: 'scoreGiven', classification: 'restricted' }, { field: 'scoreMaximum', classification: 'none' },
      { field: 'comment', classification: 'restricted' }, { field: 'activityProgress', classification: 'restricted' }, { field: 'gradingProgress', classification: 'restricted' },
      { field: 'timestamp', classification: 'none' }, { field: 'lineItemLabel', classification: 'none' }, { field: 'lineItemResourceId', classification: 'none' },
    ]),
  }),
  deepLinking: Object.freeze({
    title: 'Deep Linking 2.0', required: false,
    operations: Object.freeze([{ id: 'content-items.return', effect: 'read', signedWithToolKey: true, note: 'A link only: no personal data in a content item; following it uses the ordinary launch.' }]),
    fields: Object.freeze([
      { field: 'type', classification: 'none' }, { field: 'url', classification: 'none' }, { field: 'title', classification: 'none' }, { field: 'text', classification: 'none' },
    ]),
  }),
})

/** What the platform does and may not do, stated once. Later steps are tested against these. */
export const LTI_WRITE_RULES = Object.freeze({
  gradeAndRosterWritesAreProposals: true,
  rosterReadCreatesAccounts: false,
  rosterReadWritesToLms: false,
  scorePostRequires: Object.freeze(['proposal', 'approval-by-a-role-a-policy-names', 'idempotency-key', 'audit-record', 'registered-gw-mcp-workflow']),
  retryAfterLmsFailure: false,
  reportAcceptedByGatewayAndByLmsSeparately: true,
})

export const LTI_KEY_CUSTODY = Object.freeze({
  toolPrivateKey: Object.freeze({ holder: 'platform-server', storedAs: 'vault-reference', neverIn: Object.freeze(['repository', 'browser', 'gw-mcp', 'logs', 'model-context']) }),
  toolPublicKeys: Object.freeze({ published: 'jwks', rotation: 'add-new-key-before-retiring-old' }),
  lmsAccessToken: Object.freeze({ mintedBy: 'platform-server', passedToGwMcp: 'short-lived-token-for-one-call' }),
  gwMcpHolds: Object.freeze([]),
})

export const LTI_DATA_POLICY = Object.freeze({
  restrictedAndIdentityFieldsReachModel: false,
  storeOnlyWhatPolicyAllows: true,
  rosterExpires: true,
  noClaimOrTokenInLogs: true,
})

/** Every classified field of the contract: launch claims, plus each service field as service.field. */
export const classifiedFields = () => [
  ...LTI_LAUNCH_CLAIMS.map((item) => ({ name: item.claim, classification: item.classification })),
  ...Object.entries(LTI_SERVICES).flatMap(([id, service]) => (service.fields || []).map((item) => ({ name: `${id}.${item.field}`, classification: item.classification }))),
]
/** The fields that may enter a model context. Identity and restricted fields never do (G-006). */
export const modelEligibleFields = () => classifiedFields().filter((item) => MODEL_ELIGIBLE_CLASSIFICATIONS.includes(item.classification)).map((item) => item.name)

const https = (value, { query = true } = {}) => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash && (query || !url.search)
  } catch { return false }
}
const text = (value, max = 200) => typeof value === 'string' && value.length > 0 && value.length <= max && /^[\x21-\x7e]+$/.test(value)

/** Problems with one LMS registration (a deployment of the tool in one LMS). Empty means valid. */
export const validateLtiRegistration = (registration) => {
  const problems = []
  const r = registration && typeof registration === 'object' ? registration : {}
  if (!https(r.issuer, { query: false })) problems.push('issuer must be an https address with no credentials, query or fragment')
  if (!text(r.clientId)) problems.push('clientId is required and cannot contain spaces')
  if (!Array.isArray(r.deploymentIds) || !r.deploymentIds.length || !r.deploymentIds.every((item) => text(item))) problems.push('deploymentIds needs at least one deployment id')
  for (const key of ['authorizationEndpoint', 'tokenEndpoint', 'jwksUri']) if (!https(r[key])) problems.push(`${key} must be an https address`)
  if (!LTI_LMS_PRODUCTS.includes(r.lmsProduct)) problems.push(`lmsProduct must be one of ${LTI_LMS_PRODUCTS.join(', ')}`)
  if (r.privateKey !== undefined || r.clientSecret !== undefined) problems.push('a registration holds no key or secret value; use a vault reference')
  if (r.keyReference !== undefined && !/^vault:\/\//.test(r.keyReference)) problems.push('keyReference must be a vault reference')
  return problems
}

/** Problems with the contract itself and, when given, the platform's roles. Empty means valid. */
export const validateLtiContract = ({ knownPlatformRoles } = {}) => {
  const problems = []
  const types = Object.keys(LTI_MESSAGE_TYPES)
  for (const item of LTI_LAUNCH_CLAIMS) {
    if (!LTI_CLASSIFICATIONS.includes(item.classification)) problems.push(`claim ${item.claim} has an invalid classification`)
    if (!['validate', 'store', 'discard'].includes(item.use)) problems.push(`claim ${item.claim} has an invalid use`)
    for (const type of item.required) if (!types.includes(type)) problems.push(`claim ${item.claim} requires an unknown message type ${type}`)
    if (item.classification !== 'none' && item.use === 'validate') problems.push(`claim ${item.claim} carries person data and cannot be validate-only`)
  }
  const claimNames = LTI_LAUNCH_CLAIMS.map((item) => item.claim)
  if (new Set(claimNames).size !== claimNames.length) problems.push('a launch claim is listed twice')
  for (const [id, service] of Object.entries(LTI_SERVICES)) {
    for (const item of service.fields || []) if (!LTI_CLASSIFICATIONS.includes(item.classification)) problems.push(`${id}.${item.field} has an invalid classification`)
    for (const op of service.operations) {
      if (!['read', 'propose', 'write'].includes(op.effect)) problems.push(`${id}.${op.id} has an invalid effect`)
      if (op.effect === 'write' && !(op.proposal === true && op.idempotencyKey === true && op.onFailure === 'send-nothing-further' && op.workflow)) problems.push(`${id}.${op.id} writes without a proposal, an idempotency key, a failure rule and a registered workflow`)
      if (op.effect === 'propose' && op.proposal !== true) problems.push(`${id}.${op.id} proposes without marking it a proposal`)
      if (op.workflow && !/^lti\.[a-z.]+$/.test(op.workflow)) problems.push(`${id}.${op.id} has an invalid workflow id`)
    }
    for (const scope of service.scopes || []) if (!/^https:\/\/purl\.imsglobal\.org\/spec\/lti-/.test(scope)) problems.push(`${id} has an invalid scope ${scope}`)
  }
  for (const [name, entry] of Object.entries(LTI_ROLE_TABLE)) {
    if (!Array.isArray(entry.platformRoles)) problems.push(`role ${name} has no platformRoles list`)
    if (knownPlatformRoles) for (const role of entry.platformRoles) if (!knownPlatformRoles.includes(role)) problems.push(`role ${name} maps to ${role}, which is not a platform role`)
  }
  if (LTI_ROLE_TABLE_AUTHORITY.authorityFromTokenAlone || LTI_ROLE_TABLE_AUTHORITY.institutionRolesGrant || LTI_ROLE_TABLE_AUTHORITY.systemRolesGrant) problems.push('launch roles must not grant authority by themselves')
  if (!LTI_WRITE_RULES.gradeAndRosterWritesAreProposals) problems.push('grade and roster writes must be proposals')
  if (LTI_KEY_CUSTODY.gwMcpHolds.length) problems.push('GW MCP must not hold tool keys')
  if (!LTI_KEY_CUSTODY.toolPrivateKey.neverIn.includes('gw-mcp') || !LTI_KEY_CUSTODY.toolPrivateKey.neverIn.includes('browser')) problems.push('the tool private key must never be in GW MCP or the browser')
  if (LTI_DATA_POLICY.restrictedAndIdentityFieldsReachModel) problems.push('identity and restricted fields must not reach a model')
  return problems
}
