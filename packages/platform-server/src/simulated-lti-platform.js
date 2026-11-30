/**
 * A simulated LTI 1.3 PLATFORM (a learning management system) for tests and local runs (step 3.7.3). HigherEd is the
 * tool; this stands in for Canvas, Moodle, Brightspace or Blackboard so the launch, roster, grade and deep-linking
 * steps can be built and proven before any real LMS sandbox exists. Like the simulated Google sign-in it is not a
 * product: it keeps everything in memory, signs in whoever the test names, and refuses to run anywhere but a
 * developer's machine.
 *
 * What it does, as a real LMS does it:
 *   - third-party login initiation (the parameters an LMS sends to the tool's login address) and the authorization
 *     request the tool sends back (strict: state, nonce, prompt=none, form_post, a registered redirect, the hints it issued)
 *   - signed RS256 launch id tokens for learner, instructor, teaching assistant, content developer and administrator,
 *     with the claims src/contracts/lti.js lists, for the resource-link, deep-linking and submission-review messages
 *   - a key set, and a token endpoint for client credentials with a signed JWT assertion that it verifies
 *   - Names and Role Provisioning (a roster with Link-header paging) and Assignment and Grade Services (line items,
 *     scores, results) over synthetic people and courses on reserved example domains
 *   - the return of a Deep Linking response, verified against the tool's key set
 *
 * Its grade book does NOT deduplicate: posting the same score twice is accepted twice and both are kept, the way a
 * platform with no idempotency behaves. A tool that must post once has to supply that itself, and a test can see it.
 *
 * Vendor variation is switchable through `options` so one suite can exercise the differences between LMSs:
 *   omitOptionalClaims  drop name, email, picture, locale, context label and title, lis, custom, tool_platform and presentation
 *   roleStyle           'uri' (default), 'short' (names only), 'with-institution' (adds institution and system roles)
 *   pageSize            the most members or line items a page holds (default 50)
 *   scoreMaximum        the maximum a seeded line item is out of (default 100)
 *   allowOverMaximum    accept a score above its maximum (some LMSs allow extra credit); default false
 *   omitNrpsClaim       leave the roster service out of the launch
 *   omitAgsClaim        leave the grade service out of the launch
 *   extraLearners       add this many synthetic learners to the first course, for paging
 *
 * Nothing here is a real address or person: hosts are reserved for examples, subjects are opaque numbers that are no
 * one's record id, and the seed people have invented names.
 */
import { createHash, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto'
import { LTI_VERSION, LTI_SERVICES } from '../../../src/contracts/lti.js'
import { generatePersonProfileFixtures } from '@highered/synthetic-data'

export const LTI_SIM_ISSUER = 'https://lms.northstar.example.edu'
export const LTI_SIM_BASE = 'https://lms.northstar.example.edu/sim'
export const LTI_SIM_CLIENT_ID = 'lti-tool-sim'
export const LTI_SIM_DEPLOYMENT_ID = 'deployment-1'
export const LTI_SIM_TOOL_LOGIN_URL = 'https://tool.northstar.example.edu/v1/platform/lti/login'
export const LTI_SIM_TOOL_LAUNCH_URL = 'https://tool.northstar.example.edu/v1/platform/lti/launch'
export const LTI_SIM_STUDENT_DOMAIN = 'students.northstar.example.edu'
export const LTI_SIM_STAFF_DOMAIN = 'northstar.example.edu'

const NS = 'https://purl.imsglobal.org/spec/lti/claim/'
const AGS_CLAIM = 'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint'
const NRPS_CLAIM = 'https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice'
const DL_CLAIM = 'https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings'
const DL_ITEMS = 'https://purl.imsglobal.org/spec/lti-dl/claim/content_items'
const DL_DATA = 'https://purl.imsglobal.org/spec/lti-dl/claim/data'
const FOR_USER = 'https://purl.imsglobal.org/spec/lti/claim/for_user'
const MEMBERSHIP = 'http://purl.imsglobal.org/vocab/lis/v2/membership'
const ASSERTION_TYPE = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer'
const ALLOWED_SCOPES = Object.freeze([...LTI_SERVICES.nrps.scopes, ...LTI_SERVICES.ags.scopes])
const MESSAGE_TYPES = Object.freeze(['LtiResourceLinkRequest', 'LtiDeepLinkingRequest', 'LtiSubmissionReviewRequest'])

const LOOPBACK_HOSTS = Object.freeze(['127.0.0.1', 'localhost', '::1', '[::1]'])
const RESERVED_SUFFIXES = Object.freeze(['.example.edu', '.example.com', '.example.org', '.example.net', '.example', '.test', '.invalid', '.localhost'])
/** Settings that mean a real LMS registration is configured; the simulator will not sit beside them. */
export const REAL_LTI_SETTINGS = Object.freeze(['PLATFORM_LTI_REGISTRATIONS_FILE', 'PLATFORM_LTI_TOOL_PRIVATE_KEY', 'PLATFORM_LTI_TOOL_KEY_ID'])

export class SimulatedLtiError extends Error {}

/** Refuses production, any address but this machine's, and a real registration beside it. */
export const assertSimulatedLtiAllowed = ({ env = process.env, host = '127.0.0.1' } = {}) => {
  if (env.NODE_ENV === 'production') throw new SimulatedLtiError('The simulated LTI platform is for local runs and tests and cannot be started in production.')
  if (!LOOPBACK_HOSTS.includes(host)) throw new SimulatedLtiError('The simulated LTI platform launches whoever the test names, so it can only run on this machine (the host must be a loopback address).')
  if (REAL_LTI_SETTINGS.some((name) => env[name])) throw new SimulatedLtiError('The simulated LTI platform cannot sit beside a real LTI registration. Unset the simulator, or the PLATFORM_LTI settings.')
}

const reservedHost = (address) => {
  try {
    const { hostname } = new URL(address)
    return RESERVED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  } catch { return false }
}

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const opaque = (name) => `${BigInt(`0x${createHash('sha256').update(`simulated-lti:${name}`).digest('hex').slice(0, 14)}`).toString().padStart(18, '0')}`
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const json = (status, body, headers = {}) => ({ status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }, body })
const oauthError = (status, error, description) => json(status, { error, error_description: description })

/** The people of the simulation. Staff and learners use different reserved domains. */
const human = (login, name, email, sourcedid) => Object.freeze({ login, sub: opaque(login), name, givenName: name.split(' ')[0], familyName: name.split(' ').slice(1).join(' '), email, sourcedid, picture: `https://avatars.example.invalid/${login}` })
// The simulated LMS carries the deterministic synthetic people from step 7.9.9 rather than hand-invented names, so the
// name a roster or launch presents is the same seeded person the rest of the suite uses. The logins, reserved-domain
// emails and source ids stay fixed, because the launch, linking and roster tests address people by those.
const SIM_FIXTURES = generatePersonProfileFixtures({ seed: 'lti-sim' })
const simName = (profile) => { const { given, family } = profile.names.legal; return [given, family].filter(Boolean).join(' ') }
const simNames = (kind) => SIM_FIXTURES.filter((fixture) => fixture.kind === kind).map((fixture) => simName(fixture.profile))
const SIM_STUDENT_NAMES = simNames('student')
const SIM_STAFF_NAMES = simNames('staff')
export const LTI_SIM_PEOPLE = Object.freeze([
  human('learner-1', SIM_STUDENT_NAMES[0], `maya.student@${LTI_SIM_STUDENT_DOMAIN}`, 'S1000001'),
  human('learner-2', SIM_STUDENT_NAMES[1], `lee.student@${LTI_SIM_STUDENT_DOMAIN}`, 'S1000002'),
  human('learner-3', SIM_STUDENT_NAMES[2], `noor.newstudent@${LTI_SIM_STUDENT_DOMAIN}`, 'S1000003'),
  human('instructor', SIM_STAFF_NAMES[0], `ines.instructor@${LTI_SIM_STAFF_DOMAIN}`, 'E90101'),
  human('assistant', SIM_STAFF_NAMES[1], `tobi.assistant@${LTI_SIM_STAFF_DOMAIN}`, 'E90102'),
  human('developer', SIM_STAFF_NAMES[2], `dev.content@${LTI_SIM_STAFF_DOMAIN}`, 'E90103'),
  human('lms-admin', SIM_STAFF_NAMES[3], `ada.lmsadmin@${LTI_SIM_STAFF_DOMAIN}`, 'E90104'),
  human('nobody', SIM_STUDENT_NAMES[3], `nia.notenrolled@${LTI_SIM_STUDENT_DOMAIN}`, 'S1000099'),
])
const person = (login) => LTI_SIM_PEOPLE.find((item) => item.login === login)

/** Context roles by short name, and what each person holds in each course. `Inactive` members still appear in a roster. */
const ENROLLMENTS = Object.freeze({
  'course-101': Object.freeze([
    { login: 'learner-1', role: 'Learner' }, { login: 'learner-2', role: 'Learner' }, { login: 'learner-3', role: 'Learner', status: 'Inactive' },
    { login: 'instructor', role: 'Instructor' }, { login: 'assistant', role: 'Instructor#TeachingAssistant' },
    { login: 'developer', role: 'ContentDeveloper' }, { login: 'lms-admin', role: 'Administrator' },
  ]),
  'course-201': Object.freeze([{ login: 'learner-2', role: 'Learner' }, { login: 'instructor', role: 'Instructor' }]),
})
export const LTI_SIM_COURSES = Object.freeze([
  Object.freeze({ id: 'course-101', label: 'SYN-101', title: 'Introduction to Synthetic Studies', resourceLinks: Object.freeze([{ id: 'link-101-advising', title: 'Advising and support' }, { id: 'link-101-schedule', title: 'Plan my schedule' }]) }),
  Object.freeze({ id: 'course-201', label: 'SYN-201', title: 'Advanced Synthetic Studies', resourceLinks: Object.freeze([{ id: 'link-201-advising', title: 'Advising and support' }]) }),
])

const roleUri = (name) => {
  const [principal, sub] = name.split('#')
  return sub ? `${MEMBERSHIP}/${principal}#${sub}` : `${MEMBERSHIP}#${principal}`
}

export const createSimulatedLtiPlatform = ({
  env = process.env,
  host = '127.0.0.1',
  issuer = LTI_SIM_ISSUER,
  baseUrl = LTI_SIM_BASE,
  clientId = LTI_SIM_CLIENT_ID,
  deploymentId = LTI_SIM_DEPLOYMENT_ID,
  toolLoginUrl = LTI_SIM_TOOL_LOGIN_URL,
  redirectUris = [LTI_SIM_TOOL_LAUNCH_URL],
  /** The tool's public key set (an object with keys, or a function returning one): how the platform verifies the tool's signatures. */
  toolJwks = null,
  product = 'canvas',
  options = {},
  keyPair = null,
  tokenLifetimeSeconds = 300,
  accessTokenSeconds = 3600,
  now = () => new Date().toISOString(),
} = {}) => {
  assertSimulatedLtiAllowed({ env, host })
  for (const address of [issuer, baseUrl, toolLoginUrl, ...redirectUris]) if (!reservedHost(address)) throw new SimulatedLtiError('The simulated LTI platform uses only reserved example addresses; no real host is allowed.')
  if (!/^https:\/\//.test(issuer) || !/^https:\/\//.test(baseUrl)) throw new SimulatedLtiError('LTI addresses are https.')
  if (!redirectUris.length) throw new SimulatedLtiError('The tool needs at least one registered launch address.')
  const settings = {
    omitOptionalClaims: false, roleStyle: 'uri', pageSize: 50, scoreMaximum: 100, allowOverMaximum: false, omitNrpsClaim: false, omitAgsClaim: false, extraLearners: 0, ...options,
  }
  if (!['uri', 'short', 'with-institution'].includes(settings.roleStyle)) throw new SimulatedLtiError('roleStyle is uri, short or with-institution.')

  const base = baseUrl.replace(/\/+$/, '')
  const { privateKey, publicKey } = keyPair || generateKeyPairSync('rsa', { modulusLength: 2048 })
  const kid = `sim-lti-${randomBytes(6).toString('hex')}`
  const nowSeconds = () => Math.floor(Date.parse(now()) / 1000)

  // Seeded state. Extra learners are synthetic, for paging.
  const enrollments = Object.fromEntries(Object.entries(ENROLLMENTS).map(([id, list]) => [id, list.map((item) => ({ ...item }))]))
  const extra = []
  for (let n = 1; n <= Number(settings.extraLearners || 0); n += 1) {
    const extraPerson = human(`extra-${n}`, `Synthetic Learner${n}`, `synthetic.learner${n}@${LTI_SIM_STUDENT_DOMAIN}`, `S2${String(n).padStart(6, '0')}`)
    extra.push(extraPerson)
    enrollments['course-101'].push({ login: extraPerson.login, role: 'Learner' })
  }
  const everyone = [...LTI_SIM_PEOPLE, ...extra]
  const find = (login) => everyone.find((item) => item.login === login)
  const courseOf = (id) => LTI_SIM_COURSES.find((item) => item.id === id)
  const lineItems = new Map()
  const results = new Map() // lineItemId -> latest result per user
  const posted = [] // every score post, in order, duplicates included
  let lineItemCounter = 0
  const addLineItem = (courseId, { label, scoreMaximum, resourceLinkId = null, tag = null }) => {
    lineItemCounter += 1
    const id = `${base}/courses/${courseId}/lineitems/item-${lineItemCounter}`
    lineItems.set(id, { id, courseId, label, scoreMaximum, resourceLinkId, tag })
    return lineItems.get(id)
  }
  addLineItem('course-101', { label: 'Quiz 1', scoreMaximum: settings.scoreMaximum, resourceLinkId: 'link-101-advising', tag: 'quiz' })
  addLineItem('course-101', { label: 'Reflection', scoreMaximum: 10, tag: 'reflection' })
  addLineItem('course-201', { label: 'Project', scoreMaximum: settings.scoreMaximum })

  const pending = new Map() // lti_message_hint -> a launch waiting for the tool's authorization request
  const accessTokens = new Map()
  const seenAssertions = new Map()
  const openContent = []

  const sourcedLine = (item) => (settings.omitOptionalClaims ? {} : { lis_person_sourcedid: item.sourcedid })
  const rolesFor = (courseId, login) => {
    const names = enrollments[courseId].filter((entry) => entry.login === login).map((entry) => entry.role)
    if (settings.roleStyle === 'short') return names
    const uris = names.map(roleUri)
    if (settings.roleStyle === 'with-institution') {
      const lms = names.includes('Learner') ? 'Student' : names.includes('Administrator') ? 'Administrator' : 'Faculty'
      uris.push(`http://purl.imsglobal.org/vocab/lis/v2/institution/person#${lms}`)
      if (names.includes('Administrator')) uris.push('http://purl.imsglobal.org/vocab/lis/v2/system/person#Administrator')
    }
    return uris
  }
  const memberOf = (courseId, login) => enrollments[courseId]?.some((entry) => entry.login === login)

  /** Signs a JWT with the platform key. Exposed so tests can build tokens, including deliberately broken ones. */
  const signToken = (claims, header = {}) => {
    const head = b64({ alg: 'RS256', kid, typ: 'JWT', ...header })
    const body = b64(claims)
    return `${head}.${body}.${sign('sha256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`
  }

  const nrpsUrl = (courseId) => `${base}/courses/${courseId}/memberships`
  const lineItemsUrl = (courseId) => `${base}/courses/${courseId}/lineitems`

  /** The launch id token for one person in one course. `overrides` replace claims, to build a wrong token on purpose. */
  const launchToken = ({ login, course = 'course-101', messageType = 'LtiResourceLinkRequest', resourceLinkId, nonce, forUser, data, acceptMultiple = true, overrides = {} } = {}) => {
    const who = find(login)
    const where = courseOf(course)
    if (!who || !where) throw new SimulatedLtiError('Unknown person or course.')
    if (!MESSAGE_TYPES.includes(messageType)) throw new SimulatedLtiError(`Unknown message type ${messageType}.`)
    if (!nonce) throw new SimulatedLtiError('A launch needs the nonce the tool asked for.')
    const iat = nowSeconds()
    const link = where.resourceLinks.find((item) => item.id === resourceLinkId) || where.resourceLinks[0]
    const claims = {
      iss: issuer, aud: clientId, sub: who.sub, iat, exp: iat + tokenLifetimeSeconds, nonce,
      ...(settings.omitOptionalClaims ? {} : { name: who.name, given_name: who.givenName, family_name: who.familyName, email: who.email, email_verified: true, picture: who.picture, locale: 'en-US' }),
      [`${NS}message_type`]: messageType, [`${NS}version`]: LTI_VERSION, [`${NS}deployment_id`]: deploymentId,
      [`${NS}roles`]: rolesFor(course, login),
      [`${NS}context`]: settings.omitOptionalClaims ? { id: where.id } : { id: where.id, label: where.label, title: where.title, type: ['http://purl.imsglobal.org/vocab/lis/v2/course#CourseOffering'] },
    }
    if (!settings.omitOptionalClaims) {
      claims[`${NS}tool_platform`] = { guid: 'sim-lms-guid', name: 'Simulated LMS', version: '0.1', product_family_code: product }
      claims[`${NS}launch_presentation`] = { document_target: 'iframe', return_url: `${base}/return`, locale: 'en-US' }
      claims[`${NS}custom`] = { course_label: where.label }
      claims[`${NS}lis`] = { person_sourcedid: who.sourcedid, course_offering_sourcedid: `${where.label}-offering` }
    }
    if (messageType === 'LtiDeepLinkingRequest') {
      claims[DL_CLAIM] = {
        deep_link_return_url: `${base}/courses/${course}/deep-link-return`, accept_types: ['ltiResourceLink', 'link'], accept_presentation_document_targets: ['iframe', 'window'],
        accept_multiple: acceptMultiple, auto_create: false, ...(data ? { data } : {}),
      }
    } else {
      claims[`${NS}target_link_uri`] = redirectUris[0]
      claims[`${NS}resource_link`] = { id: link.id, ...(settings.omitOptionalClaims ? {} : { title: link.title, description: '' }) }
    }
    if (messageType === 'LtiSubmissionReviewRequest') {
      const target = find(forUser || login)
      claims[FOR_USER] = { user_id: target.sub, roles: ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner'] }
    }
    if (!settings.omitNrpsClaim && memberOf(course, login)) claims[NRPS_CLAIM] = { context_memberships_url: nrpsUrl(course), service_versions: ['2.0'] }
    if (!settings.omitAgsClaim) {
      const own = [...lineItems.values()].find((item) => item.courseId === course && item.resourceLinkId === link.id)
      claims[AGS_CLAIM] = {
        scope: [...LTI_SERVICES.ags.scopes], lineitems: lineItemsUrl(course), ...(own && messageType !== 'LtiDeepLinkingRequest' ? { lineitem: own.id } : {}),
      }
    }
    return signToken({ ...claims, ...overrides })
  }

  /** What an LMS sends to the tool's login address to start a launch (third-party initiated login). */
  const loginInitiation = ({ login, course = 'course-101', messageType = 'LtiResourceLinkRequest', resourceLinkId, forUser, data } = {}) => {
    if (!find(login) || !courseOf(course)) throw new SimulatedLtiError('Unknown person or course.')
    if (!memberOf(course, login) && login !== 'nobody') throw new SimulatedLtiError('That person is not in that course.')
    const hint = randomBytes(16).toString('hex')
    pending.set(hint, { login, course, messageType, resourceLinkId, forUser, data, expiresAt: Date.parse(now()) + 5 * 60 * 1000 })
    return {
      url: toolLoginUrl,
      params: { iss: issuer, login_hint: login, target_link_uri: redirectUris[0], lti_message_hint: hint, client_id: clientId, lti_deployment_id: deploymentId },
    }
  }

  /**
   * The authorization request the tool sends back. Strict where a real LMS is permissive, so a tool that skips
   * state, the nonce or a hint fails against it. A good request answers with the form that posts the token to the tool.
   */
  const authorize = (query = {}) => {
    const fail = (description) => oauthError(400, 'invalid_request', description)
    if (query.client_id !== clientId) return oauthError(400, 'unauthorized_client', 'Unknown client.')
    if (!redirectUris.includes(query.redirect_uri)) return fail('The redirect address is not registered for this tool.')
    if (query.response_type !== 'id_token') return fail('response_type must be id_token.')
    if (query.response_mode !== 'form_post') return fail('response_mode must be form_post.')
    if (query.scope !== 'openid') return fail('scope must be openid.')
    if (query.prompt !== 'none') return fail('prompt must be none.')
    if (!query.state || String(query.state).length > 512) return fail('A state is required.')
    if (!query.nonce || String(query.nonce).length > 512) return fail('A nonce is required.')
    const launch = pending.get(query.lti_message_hint)
    if (!launch || launch.expiresAt <= Date.parse(now())) return fail('The lti_message_hint is unknown or has expired.')
    pending.delete(query.lti_message_hint)
    if (query.login_hint !== launch.login) return fail('The login_hint does not match the launch that was started.')
    const idToken = launchToken({ ...launch, nonce: query.nonce })
    const fields = { id_token: idToken, state: query.state }
    const inputs = Object.entries(fields).map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`).join('')
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Launching</title></head><body><form method="post" action="${escapeHtml(query.redirect_uri)}">${inputs}<noscript><button>Continue</button></noscript></form></body></html>`
    return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; form-action *; frame-ancestors 'none'" }, body: html, form: { action: query.redirect_uri, fields } }
  }

  // ---- the token endpoint -------------------------------------------------------------------------------------

  const toolKeys = () => {
    const set = typeof toolJwks === 'function' ? toolJwks() : toolJwks
    return Array.isArray(set?.keys) ? set.keys : []
  }
  const verifyAssertion = (assertion) => {
    const parts = String(assertion).split('.')
    if (parts.length !== 3) return 'The client assertion is not a signed token.'
    let header; let claims
    try { header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) } catch { return 'The client assertion could not be read.' }
    if (header.alg !== 'RS256') return 'The client assertion must be signed with RS256.'
    const candidates = toolKeys().filter((jwk) => jwk.kty === 'RSA' && jwk.use !== 'enc' && (!header.kid || jwk.kid === header.kid))
    let signed = false
    for (const jwk of candidates) {
      try { if (verify('sha256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e }, format: 'jwk' }), Buffer.from(parts[2], 'base64url'))) { signed = true; break } } catch { /* try the next key */ }
    }
    if (!signed) return 'The client assertion signature does not match a key the tool published.'
    if (claims.iss !== clientId || claims.sub !== clientId) return 'The assertion issuer and subject must both be the client id.'
    const audiences = [].concat(claims.aud)
    if (!audiences.includes(`${base}/token`) && !audiences.includes(issuer)) return 'The assertion audience must be this platform.'
    const at = nowSeconds()
    if (!Number.isFinite(claims.exp) || claims.exp <= at) return 'The client assertion has expired.'
    if (!Number.isFinite(claims.iat) || claims.iat > at + 60) return 'The client assertion was issued in the future.'
    if (claims.exp - claims.iat > 300) return 'The client assertion lives longer than five minutes.'
    if (typeof claims.jti !== 'string' || !claims.jti) return 'The client assertion needs a jti.'
    if (seenAssertions.has(claims.jti)) return 'The client assertion was already used.'
    seenAssertions.set(claims.jti, claims.exp)
    for (const [id, exp] of seenAssertions) if (exp <= at) seenAssertions.delete(id)
    return null
  }

  const token = (form = {}) => {
    if (form.grant_type !== 'client_credentials') return oauthError(400, 'unsupported_grant_type', 'Only client_credentials is supported.')
    if (form.client_assertion_type !== ASSERTION_TYPE || !form.client_assertion) return oauthError(401, 'invalid_client', 'A signed client assertion is required.')
    const problem = verifyAssertion(form.client_assertion)
    if (problem) return oauthError(401, 'invalid_client', problem)
    const scopes = String(form.scope || '').split(/\s+/).filter(Boolean)
    if (!scopes.length) return oauthError(400, 'invalid_scope', 'At least one scope is required.')
    const refused = scopes.filter((scope) => !ALLOWED_SCOPES.includes(scope))
    if (refused.length) return oauthError(400, 'invalid_scope', 'A requested scope is not one this platform grants.')
    const value = randomBytes(24).toString('base64url')
    accessTokens.set(value, { scopes, expiresAt: Date.parse(now()) + accessTokenSeconds * 1000 })
    return json(200, { access_token: value, token_type: 'Bearer', expires_in: accessTokenSeconds, scope: scopes.join(' ') })
  }

  // ---- services ---------------------------------------------------------------------------------------------

  const bearerOf = (headers = {}) => {
    const entry = Object.entries(headers).find(([name]) => name.toLowerCase() === 'authorization')
    const match = /^Bearer (\S+)$/.exec(entry?.[1] || '')
    const granted = match && accessTokens.get(match[1])
    return granted && granted.expiresAt > Date.parse(now()) ? granted : null
  }
  const need = (headers, scope) => {
    const granted = bearerOf(headers)
    if (!granted) return oauthError(401, 'invalid_token', 'A valid access token is required.')
    if (!granted.scopes.some((item) => item === scope || item.endsWith(`/${scope}`))) return oauthError(403, 'insufficient_scope', 'The access token does not carry the scope this needs.')
    return null
  }
  const pageOf = (items, query, path) => {
    const size = Math.max(1, Math.min(Number(query.limit) || settings.pageSize, settings.pageSize))
    const offset = Math.max(0, Number(query.page) || 0)
    const slice = items.slice(offset, offset + size)
    const next = offset + size < items.length
    const link = next ? `<${base}${path}?${new URLSearchParams({ ...Object.fromEntries(Object.entries(query).filter(([key]) => key !== 'page')), limit: String(size), page: String(offset + size) })}>; rel="next"` : null
    return { slice, headers: link ? { link } : {} }
  }

  const memberships = (courseId, query, headers) => {
    const denied = need(headers, 'contextmembership.readonly')
    if (denied) return denied
    const course = courseOf(courseId)
    if (!course) return oauthError(404, 'not_found', 'No such course.')
    const wanted = query.role ? String(query.role) : null
    let members = enrollments[courseId].filter((entry) => !wanted || entry.role === wanted || roleUri(entry.role) === wanted)
    members = [...members].sort((a, b) => a.login.localeCompare(b.login))
    const { slice, headers: link } = pageOf(members, query, `/courses/${courseId}/memberships`)
    const container = {
      id: nrpsUrl(courseId),
      context: settings.omitOptionalClaims ? { id: course.id } : { id: course.id, label: course.label, title: course.title },
      members: slice.map((entry) => {
        const who = find(entry.login)
        return {
          status: entry.status || 'Active', user_id: who.sub, roles: [settings.roleStyle === 'short' ? entry.role : roleUri(entry.role)],
          ...(settings.omitOptionalClaims ? {} : { name: who.name, given_name: who.givenName, family_name: who.familyName, email: who.email, picture: who.picture, ...sourcedLine(who) }),
        }
      }),
    }
    return json(200, container, { 'content-type': 'application/vnd.ims.lti-nrps.v2.membershipcontainer+json', ...link })
  }

  const lineItemJson = (item) => ({
    id: item.id, scoreMaximum: item.scoreMaximum, label: item.label,
    ...(item.resourceLinkId ? { resourceLinkId: item.resourceLinkId } : {}), ...(item.tag ? { tag: item.tag } : {}),
  })
  const userOf = (sub) => everyone.find((item) => item.sub === sub)

  const listLineItems = (courseId, query, headers) => {
    const denied = need(headers, 'lineitem.readonly') && need(headers, 'lineitem')
    if (denied) return denied
    if (!courseOf(courseId)) return oauthError(404, 'not_found', 'No such course.')
    const items = [...lineItems.values()].filter((item) => item.courseId === courseId
      && (!query.tag || item.tag === query.tag) && (!query.resource_link_id || item.resourceLinkId === query.resource_link_id))
    const { slice, headers: link } = pageOf(items, query, `/courses/${courseId}/lineitems`)
    return json(200, slice.map(lineItemJson), { 'content-type': 'application/vnd.ims.lis.v2.lineitemcontainer+json', ...link })
  }
  const createLineItem = (courseId, body, headers) => {
    const denied = need(headers, 'lineitem')
    if (denied) return denied
    if (!courseOf(courseId)) return oauthError(404, 'not_found', 'No such course.')
    if (!body || typeof body.label !== 'string' || !body.label.trim() || body.label.length > 200) return oauthError(400, 'invalid_request', 'A line item needs a label.')
    if (!Number.isFinite(body.scoreMaximum) || body.scoreMaximum <= 0) return oauthError(400, 'invalid_request', 'scoreMaximum must be a number above zero.')
    const item = addLineItem(courseId, { label: body.label.trim(), scoreMaximum: body.scoreMaximum, resourceLinkId: body.resourceLinkId || null, tag: body.tag || null })
    return json(201, lineItemJson(item), { 'content-type': 'application/vnd.ims.lis.v2.lineitem+json' })
  }
  const postScore = (item, body, headers) => {
    const denied = need(headers, 'score')
    if (denied) return denied
    if (!body || typeof body !== 'object') return oauthError(400, 'invalid_request', 'A score is required.')
    const who = userOf(body.userId)
    if (!who || !memberOf(item.courseId, who.login)) return oauthError(422, 'invalid_request', 'The user is not a member of the course.')
    if (!enrollments[item.courseId].some((entry) => entry.login === who.login && entry.role === 'Learner')) return oauthError(422, 'invalid_request', 'Only a learner receives a score.')
    if (typeof body.timestamp !== 'string' || Number.isNaN(Date.parse(body.timestamp))) return oauthError(400, 'invalid_request', 'A timestamp in ISO 8601 form is required.')
    if (!['Initialized', 'Started', 'InProgress', 'Submitted', 'Completed'].includes(body.activityProgress)) return oauthError(400, 'invalid_request', 'activityProgress is not a recognised value.')
    if (!['NotReady', 'Failed', 'Pending', 'PendingManual', 'FullyGraded'].includes(body.gradingProgress)) return oauthError(400, 'invalid_request', 'gradingProgress is not a recognised value.')
    if (body.scoreGiven !== undefined) {
      if (!Number.isFinite(body.scoreGiven) || body.scoreGiven < 0) return oauthError(400, 'invalid_request', 'scoreGiven must be a number of zero or more.')
      if (!Number.isFinite(body.scoreMaximum) || body.scoreMaximum <= 0) return oauthError(400, 'invalid_request', 'scoreMaximum is required with scoreGiven.')
      if (body.scoreMaximum !== item.scoreMaximum) return oauthError(422, 'invalid_request', `scoreMaximum must match the line item (${item.scoreMaximum}).`)
      if (!settings.allowOverMaximum && body.scoreGiven > item.scoreMaximum) return oauthError(422, 'invalid_request', 'scoreGiven is above the line item maximum.')
    }
    const table = results.get(item.id) || new Map()
    const last = table.get(who.login)
    if (last && Date.parse(body.timestamp) < Date.parse(last.timestamp)) return oauthError(409, 'conflict', 'A newer score already exists for this user.')
    const record = { lineItemId: item.id, userId: who.sub, login: who.login, scoreGiven: body.scoreGiven ?? null, scoreMaximum: item.scoreMaximum, comment: body.comment ?? null, activityProgress: body.activityProgress, gradingProgress: body.gradingProgress, timestamp: body.timestamp, receivedAt: now() }
    table.set(who.login, record)
    results.set(item.id, table)
    posted.push(record)
    return { status: 204, headers: { 'cache-control': 'no-store' } }
  }
  const listResults = (item, query, headers) => {
    const denied = need(headers, 'result.readonly')
    if (denied) return denied
    const rows = [...(results.get(item.id) || new Map()).values()].filter((row) => !query.user_id || row.userId === query.user_id)
    const { slice, headers: link } = pageOf(rows, query, new URL(item.id).pathname.slice(new URL(base).pathname.length) + '/results')
    return json(200, slice.map((row) => ({ id: `${item.id}/results/${row.userId}`, userId: row.userId, resultScore: row.scoreGiven, resultMaximum: row.scoreMaximum, comment: row.comment, scoreOf: item.id })), { 'content-type': 'application/vnd.ims.lis.v2.resultcontainer+json', ...link })
  }

  // ---- deep linking return ------------------------------------------------------------------------------------

  /** Verifies the signed Deep Linking response the tool returns and, if it is good, keeps its content items. */
  const receiveDeepLinkingResponse = (courseId, assertion) => {
    const parts = String(assertion).split('.')
    if (parts.length !== 3) return { ok: false, reason: 'not_a_token' }
    let header; let claims
    try { header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) } catch { return { ok: false, reason: 'unreadable' } }
    if (header.alg !== 'RS256') return { ok: false, reason: 'algorithm' }
    const signedByTool = toolKeys().some((jwk) => {
      if (jwk.kty !== 'RSA' || (header.kid && jwk.kid !== header.kid)) return false
      try { return verify('sha256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e }, format: 'jwk' }), Buffer.from(parts[2], 'base64url')) } catch { return false }
    })
    if (!signedByTool) return { ok: false, reason: 'signature' }
    if (claims.iss !== clientId) return { ok: false, reason: 'issuer' }
    if (!([].concat(claims.aud)).includes(issuer)) return { ok: false, reason: 'audience' }
    if (!Number.isFinite(claims.exp) || claims.exp <= nowSeconds()) return { ok: false, reason: 'expired' }
    if (claims[`${NS}message_type`] !== 'LtiDeepLinkingResponse') return { ok: false, reason: 'message_type' }
    if (claims[`${NS}version`] !== LTI_VERSION) return { ok: false, reason: 'version' }
    if (claims[`${NS}deployment_id`] !== deploymentId) return { ok: false, reason: 'deployment' }
    if (typeof claims.nonce !== 'string' || !claims.nonce) return { ok: false, reason: 'nonce' }
    const items = claims[DL_ITEMS]
    if (!Array.isArray(items) || !items.every((item) => item && ['ltiResourceLink', 'link'].includes(item.type) && typeof item.url === 'string' && /^https:\/\//.test(item.url))) return { ok: false, reason: 'content_items' }
    openContent.push({ courseId, items, data: claims[DL_DATA] ?? null })
    return { ok: true, items, data: claims[DL_DATA] ?? null }
  }

  // ---- routing ---------------------------------------------------------------------------------------------

  const platform = {
    issuer, clientId, deploymentId, product,
    settings: Object.freeze({ ...settings }),
    jwks: () => ({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' }] }),
    /** The registration a tool records for this LMS (the shape validateLtiRegistration accepts). */
    registration: () => ({
      issuer, clientId, deploymentIds: [deploymentId], authorizationEndpoint: `${base}/authorize`, tokenEndpoint: `${base}/token`, jwksUri: `${base}/jwks`, lmsProduct: product,
    }),
    people: () => everyone.map((item) => ({ ...item })),
    courses: () => LTI_SIM_COURSES,
    lineItems: () => [...lineItems.values()].map(lineItemJson),
    signToken, launchToken, loginInitiation, authorize, token, receiveDeepLinkingResponse,
    /** Every score post accepted, in order, duplicates included (the grade book has no idempotency of its own). */
    postedScores: () => posted.map((item) => ({ ...item })),
    resultsFor: (lineItemId) => [...(results.get(lineItemId) || new Map()).values()].map((item) => ({ ...item })),
    contentReturned: () => openContent.map((item) => ({ ...item })),

    handle({ method = 'GET', path = '/', query = {}, headers = {}, body = null } = {}) {
      const verb = String(method).toUpperCase()
      if (verb === 'GET' && path === '/jwks') return json(200, platform.jwks())
      if (verb === 'GET' && path === '/authorize') return authorize(query)
      if (verb === 'POST' && path === '/token') return token(body && typeof body === 'object' ? body : {})
      let match = /^\/courses\/([\w-]+)\/memberships$/.exec(path)
      if (match && verb === 'GET') return memberships(match[1], query, headers)
      match = /^\/courses\/([\w-]+)\/lineitems$/.exec(path)
      if (match && verb === 'GET') return listLineItems(match[1], query, headers)
      if (match && verb === 'POST') return createLineItem(match[1], body, headers)
      match = /^\/courses\/([\w-]+)\/lineitems\/(item-\d+)(\/scores|\/results)?$/.exec(path)
      if (match) {
        const item = lineItems.get(`${base}/courses/${match[1]}/lineitems/${match[2]}`)
        if (!item) return oauthError(404, 'not_found', 'No such line item.')
        if (!match[3] && verb === 'GET') return need(headers, 'lineitem.readonly') && need(headers, 'lineitem') ? oauthError(403, 'insufficient_scope', 'The access token does not carry the scope this needs.') : json(200, lineItemJson(item), { 'content-type': 'application/vnd.ims.lis.v2.lineitem+json' })
        if (match[3] === '/scores' && verb === 'POST') return postScore(item, body, headers)
        if (match[3] === '/results' && verb === 'GET') return listResults(item, query, headers)
      }
      match = /^\/courses\/([\w-]+)\/deep-link-return$/.exec(path)
      if (match && verb === 'POST') {
        const outcome = receiveDeepLinkingResponse(match[1], body?.JWT)
        return outcome.ok ? json(200, { accepted: outcome.items.length }) : oauthError(400, 'invalid_request', `The deep linking response was refused (${outcome.reason}).`)
      }
      return oauthError(404, 'invalid_request', 'No such endpoint.')
    },

    /** A fetch that reaches this platform in memory, for the tool's own requests to it, so a test needs no network. */
    fetch: async (url, init = {}) => {
      const address = String(url)
      if (address !== base && !address.startsWith(`${base}/`) && !address.startsWith(`${base}?`)) throw new TypeError('The simulated LTI platform answers only its own address.')
      const target = new URL(address)
      const path = target.pathname.slice(new URL(base).pathname.replace(/\/+$/, '').length) || '/'
      const raw = init.body instanceof URLSearchParams ? init.body.toString() : typeof init.body === 'string' ? init.body : ''
      const headers = Object.fromEntries(init.headers instanceof Headers ? init.headers.entries() : Object.entries(init.headers || {}))
      const type = Object.entries(headers).find(([name]) => name.toLowerCase() === 'content-type')?.[1] || ''
      let body = null
      if (raw) body = /json/.test(type) ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw))
      const result = platform.handle({ method: init.method || 'GET', path, query: Object.fromEntries(target.searchParams), headers, body })
      const payload = result.body === undefined ? null : typeof result.body === 'string' ? result.body : JSON.stringify(result.body)
      return new Response(result.status === 204 ? null : payload, { status: result.status, headers: result.headers })
    },
  }
  return Object.freeze(platform)
}
