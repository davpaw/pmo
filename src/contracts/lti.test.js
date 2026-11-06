import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LTI_CLASSIFICATIONS, LTI_KEY_CUSTODY, LTI_LAUNCH_CLAIMS, LTI_MESSAGE_TYPES, LTI_ROLE_TABLE, LTI_SERVICES, LTI_VERSION, LTI_WRITE_RULES,
  classifiedFields, ltiContextRoles, mapLtiRoles, modelEligibleFields, validateLtiContract, validateLtiRegistration,
} from './lti.js'

const good = {
  issuer: 'https://lms.college.edu', clientId: 'tool-123', deploymentIds: ['d1'], lmsProduct: 'canvas',
  authorizationEndpoint: 'https://lms.college.edu/auth', tokenEndpoint: 'https://lms.college.edu/token', jwksUri: 'https://lms.college.edu/keys',
}

test('the contract is internally consistent', () => assert.deepEqual(validateLtiContract(), []))

test('every launch claim and service field is classified, and only structural fields may enter a model', () => {
  for (const item of classifiedFields()) assert.ok(LTI_CLASSIFICATIONS.includes(item.classification), item.name)
  const eligible = modelEligibleFields()
  assert.ok(eligible.length > 0)
  for (const name of ['sub', 'email', 'name', 'nrps.user_id', 'nrps.email', 'ags.scoreGiven', 'ags.comment', 'ags.userId']) assert.equal(eligible.includes(name), false, name)
  for (const item of classifiedFields().filter((field) => field.classification !== 'none')) assert.equal(eligible.includes(item.name), false)
})

test('scores and comments are restricted; person identifiers are identity', () => {
  const byName = Object.fromEntries(classifiedFields().map((item) => [item.name, item.classification]))
  assert.equal(byName['ags.scoreGiven'], 'restricted')
  assert.equal(byName['ags.comment'], 'restricted')
  assert.equal(byName.sub, 'identity')
  assert.equal(byName['nrps.lis_person_sourcedid'], 'identity')
})

test('a launch must carry the claims that name its message type, version, deployment, roles and nonce', () => {
  const required = (type) => LTI_LAUNCH_CLAIMS.filter((item) => item.required.includes(type)).map((item) => item.claim)
  for (const claim of ['nonce', 'sub', 'https://purl.imsglobal.org/spec/lti/claim/message_type', 'https://purl.imsglobal.org/spec/lti/claim/version', 'https://purl.imsglobal.org/spec/lti/claim/deployment_id', 'https://purl.imsglobal.org/spec/lti/claim/roles']) {
    assert.ok(required('LtiResourceLinkRequest').includes(claim), claim)
    assert.ok(required('LtiDeepLinkingRequest').includes(claim), claim)
  }
  assert.ok(required('LtiResourceLinkRequest').includes('https://purl.imsglobal.org/spec/lti/claim/resource_link'))
  assert.ok(required('LtiDeepLinkingRequest').includes('https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings'))
  assert.equal(LTI_VERSION, '1.3.0')
  assert.equal(LTI_MESSAGE_TYPES.LtiSubmissionReviewRequest.supported, false)
})

test('roles map through the table; unknown, institution and system roles grant nothing', () => {
  const ctx = 'http://purl.imsglobal.org/vocab/lis/v2/membership'
  assert.deepEqual(mapLtiRoles([`${ctx}#Learner`]), ['student'])
  assert.deepEqual(mapLtiRoles(['Learner']), ['student'])
  assert.deepEqual(mapLtiRoles([`${ctx}#Instructor`]), ['staff'])
  assert.deepEqual(mapLtiRoles([`${ctx}/Instructor#TeachingAssistant`]), ['staff'])
  assert.deepEqual(mapLtiRoles([`${ctx}#Administrator`]), [])
  assert.deepEqual(mapLtiRoles([`${ctx}#Mentor`]), [])
  assert.deepEqual(mapLtiRoles(['http://purl.imsglobal.org/vocab/lis/v2/institution/person#Administrator', 'http://purl.imsglobal.org/vocab/lis/v2/system/person#Administrator']), [])
  assert.deepEqual(mapLtiRoles([`${ctx}#Dean`, 'institution-admin', 'x:y', 42, null]), [])
  assert.deepEqual(mapLtiRoles(undefined), [])
  assert.deepEqual(mapLtiRoles([`${ctx}#Learner`, `${ctx}#Instructor`]).sort(), ['staff', 'student'])
  assert.deepEqual(ltiContextRoles([`${ctx}#Learner`, 'Learner']), ['Learner'])
  for (const name of ['Administrator', 'Mentor', 'ContentDeveloper']) assert.deepEqual(LTI_ROLE_TABLE[name].platformRoles, [])
})

test('no LTI role grants an administrator or a sensitive staff role', () => {
  const granted = new Set(Object.values(LTI_ROLE_TABLE).flatMap((entry) => entry.platformRoles))
  for (const role of ['institution-admin', 'auditor', 'data-steward', 'policy-author', 'policy-reviewer', 'service', 'executive']) assert.equal(granted.has(role), false, role)
})

test('every write is a proposal with an idempotency key, a registered workflow and a failure rule that sends nothing', () => {
  const ops = Object.values(LTI_SERVICES).flatMap((service) => service.operations)
  const writes = ops.filter((op) => op.effect === 'write')
  assert.deepEqual(writes.map((op) => op.id), ['score.post'])
  for (const op of writes) assert.deepEqual([op.proposal, op.idempotencyKey, op.onFailure, op.workflow], [true, true, 'send-nothing-further', 'lti.ags.score.post'])
  assert.deepEqual(LTI_SERVICES.nrps.operations.map((op) => op.effect), ['read'])
  assert.equal(LTI_WRITE_RULES.gradeAndRosterWritesAreProposals, true)
  assert.equal(LTI_WRITE_RULES.rosterReadCreatesAccounts, false)
  assert.equal(LTI_WRITE_RULES.retryAfterLmsFailure, false)
  assert.ok(LTI_WRITE_RULES.scorePostRequires.includes('approval-by-a-role-a-policy-names'))
})

test('the tool private key stays in the platform: never in GW MCP, the browser, logs or a model', () => {
  assert.equal(LTI_KEY_CUSTODY.toolPrivateKey.holder, 'platform-server')
  for (const place of ['repository', 'browser', 'gw-mcp', 'logs', 'model-context']) assert.ok(LTI_KEY_CUSTODY.toolPrivateKey.neverIn.includes(place), place)
  assert.deepEqual(LTI_KEY_CUSTODY.gwMcpHolds, [])
})

test('a registration needs https addresses, a client id, a deployment and a known product, and holds no secret value', () => {
  assert.deepEqual(validateLtiRegistration(good), [])
  assert.match(validateLtiRegistration({ ...good, issuer: 'http://lms.college.edu' })[0], /issuer/)
  assert.match(validateLtiRegistration({ ...good, issuer: 'https://u:p@lms.college.edu' })[0], /issuer/)
  assert.match(validateLtiRegistration({ ...good, issuer: 'https://lms.college.edu#x' })[0], /issuer/)
  assert.ok(validateLtiRegistration({ ...good, jwksUri: 'http://x.example/keys' }).some((item) => /jwksUri/.test(item)))
  assert.ok(validateLtiRegistration({ ...good, deploymentIds: [] }).some((item) => /deploymentIds/.test(item)))
  assert.ok(validateLtiRegistration({ ...good, clientId: 'has space' }).some((item) => /clientId/.test(item)))
  assert.ok(validateLtiRegistration({ ...good, lmsProduct: 'blackboard-ultra' }).some((item) => /lmsProduct/.test(item)))
  assert.ok(validateLtiRegistration({ ...good, privateKey: '-----BEGIN' }).some((item) => /vault/.test(item)))
  assert.ok(validateLtiRegistration({ ...good, keyReference: 'plain-text' }).some((item) => /vault/.test(item)))
  assert.deepEqual(validateLtiRegistration({ ...good, keyReference: 'vault://institution/lti/tool-key' }), [])
  assert.ok(validateLtiRegistration(null).length > 0)
})

test('the validator catches a role that is not a platform role and a claim classified wrongly', () => {
  assert.ok(validateLtiContract({ knownPlatformRoles: ['student'] }).some((item) => /staff, which is not a platform role/.test(item)))
  assert.deepEqual(validateLtiContract({ knownPlatformRoles: ['student', 'staff'] }), [])
})
