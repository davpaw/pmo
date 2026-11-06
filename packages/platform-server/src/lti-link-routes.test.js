import test from 'node:test'
import assert from 'node:assert/strict'
import { createSignIn } from './sign-in.js'
import { createPlatformStorage } from './file-storage.js'
import { createHarness, START } from './test-harness.js'
import { createLtiLinks, LTI_LINKS_KEY, LTI_PENDING_KEY, LtiLinkError } from './lti-links.js'
import { createLtiRegistrationStore } from './lti-registrations.js'
import { createPersonMatcher } from './person-match.js'
import { subjectOf } from './lti-launch.js'
import { LTI_SIM_PEOPLE, LTI_SIM_STUDENT_DOMAIN, createSimulatedLtiPlatform } from './simulated-lti-platform.js'

// Linking an LMS person to their record (step 3.7.13), through the real routes against the simulated LMS (3.7.3): each path and each
// refusal. The college's own sign-in is stood in for by a session minted for the college person (the real stand-in sign-in is used in
// lti-launch.test.js). No network.
const TOOL = 'https://tool.northstar.example.edu'
const NS = 'https://purl.imsglobal.org/spec/lti/claim/'
const WORKSPACE = `${TOOL}/workspace`
const SECRET = 'a-session-secret-that-is-long-enough-for-use'
const pairs = (setCookie = []) => [].concat(setCookie).map((line) => line.split(';')[0]).filter((pair) => !pair.endsWith('=')).join('; ')
const records = LTI_SIM_PEOPLE.filter((item) => item.login !== 'nobody').map((item) => ({ kind: item.sourcedid.startsWith('S') ? 'student' : 'staff', id: item.sourcedid, email: item.email }))
const EMAILS = LTI_SIM_PEOPLE.map((item) => item.email)
/** The LMS left the address unverified (as most do): the claim is absent, not false. */
const unverified = { email_verified: undefined }
const maya = LTI_SIM_PEOPLE[0]
const lee = LTI_SIM_PEOPLE[1]

const world = ({ people = records, registrationExtra = { emailDomains: [LTI_SIM_STUDENT_DOMAIN] } } = {}) => {
  const clock = { time: Date.parse(START) }
  const now = () => new Date(clock.time).toISOString()
  const lms = createSimulatedLtiPlatform({ env: {}, now })
  const signIn = createSignIn({
    issuer: 'https://unused.example.edu', clientId: 'unused', redirectUri: `${TOOL}/v1/platform/auth/callback`,
    authorizationEndpoint: 'https://unused.example.edu/authorize', tokenEndpoint: 'https://unused.example.edu/token',
    authenticator: { inspect: () => ({ ok: false, reason: 'unused' }) }, sessionSecret: SECRET, now,
  })
  const h = createHarness({ apiOptions: { now, authenticator: signIn, signIn, ltiRegistrationSeed: [{ ...lms.registration(), ...registrationExtra }], ltiFetch: lms.fetch, demonstrationPeople: people, rateLimit: { failedAuthLimit: 1000 } } })
  const call = (method, path, { query, body, headers = {} } = {}) => h.api.handle({ method, path, query, headers, body: body ?? null, ip: 'browser' })
  /** A whole launch through the real routes: login, the LMS's answer, the form post back. */
  const launch = async (who = {}, { claims = {} } = {}) => {
    const init = lms.loginInitiation({ login: 'learner-1', ...who })
    const started = await call('POST', '/v1/platform/lti/login', { body: { ...init.params, target_link_uri: WORKSPACE } })
    const query = Object.fromEntries(new URL(started.headers.location).searchParams)
    const token = lms.launchToken({ ...who, login: who.login || 'learner-1', nonce: query.nonce, overrides: { [`${NS}target_link_uri`]: WORKSPACE, ...claims } })
    const response = await call('POST', '/v1/platform/lti/launch', { body: { id_token: token, state: query.state }, headers: { cookie: pairs(started.headers['set-cookie']) } })
    return { response, session: pairs(response.headers?.['set-cookie']) }
  }
  /** What the college's own sign-in leaves: a session for a college person, matched to their record by the college's verified address. */
  let colleges = 0
  const college = (email) => { const subject = `college:${++colleges}`; return pairs(signIn.issueSession({ actor: { id: subject, kind: 'person', roles: ['student'], provider: { subject, email } } }).cookies) }
  const sessionOf = (id, role) => ({ headers: { cookie: pairs(signIn.issueSession({ actor: { id, kind: 'person', roles: [role] } }).cookies) } })
  const admin = () => sessionOf('admin-1', 'institution-admin')
  const me = (cookie) => call('GET', '/v1/platform/auth/session', { headers: { cookie } })
  return { clock, lms, signIn, h, call, launch, college, admin, sessionOf, me }
}
const offerOf = (response) => ({ ticket: /ticket=([A-Za-z0-9_-]{43})/.exec(response.body)?.[1], code: /<strong>([A-HJ-NP-Z2-9]{8})<\/strong>/.exec(response.body)?.[1] })
const ledger = (w) => JSON.stringify(w.h.api.audit.query({}))
const reasons = (w) => w.h.api.audit.query({ type: 'platform.lti_launch_refused' }).map((item) => item.event.payload.reason)
const confirmPage = async (w, ticket, cookie) => {
  const page = await w.call('GET', '/v1/platform/lti/link/confirm', { query: { ticket }, headers: { cookie } })
  return { page, csrf: /name="csrf" value="([^"]+)"/.exec(page.body)?.[1] }
}
const post = (w, body, cookie) => w.call('POST', '/v1/platform/lti/link/confirm', { body, headers: { cookie } })

test('a launch whose address the LMS did not verify gets no session and a one-time link, with a code and the way to the college sign-in', async () => {
  const w = world()
  const { response, session } = await w.launch({ login: 'learner-1' }, { claims: unverified })
  assert.equal(response.status, 403)
  assert.equal(session, '', 'no session cookie')
  assert.match(response.body, /Link your college account/)
  const { ticket, code } = offerOf(response)
  assert.ok(ticket && code)
  assert.match(response.body, new RegExp(`href="/v1/platform/lti/link\\?ticket=${ticket}" target="_blank" rel="noopener noreferrer"`))
  assert.equal(response.headers['referrer-policy'], 'no-referrer')
  assert.match(response.headers['content-security-policy'], /form-action 'none'/)
  assert.equal(reasons(w).at(-1), 'person:no_verified_email')
  const start = await w.call('GET', '/v1/platform/lti/link', { query: { ticket } })
  assert.equal(start.status, 302)
  assert.equal(start.headers.location, `/v1/platform/auth/login?returnTo=${encodeURIComponent(`/v1/platform/lti/link/confirm?ticket=${ticket}`)}`, 'to the college sign-in, returning to the confirming page, never to an address the request chose')
  for (const bad of ['x'.repeat(43), '../../evil', undefined]) assert.equal((await w.call('GET', '/v1/platform/lti/link', { query: bad === undefined ? undefined : { ticket: bad } })).status, 410)
})

test('the confirming page shows whose LMS account and which record, issues a form token, and links only with the right code; a wrong code leaves the form open and five spend the offer', async () => {
  const w = world()
  const first = await w.launch({ login: 'learner-1' }, { claims: unverified })
  const { ticket, code } = offerOf(first.response)
  const cookie = w.college(maya.email)
  const { page, csrf } = await confirmPage(w, ticket, cookie)
  assert.equal(page.status, 200)
  assert.match(page.headers['content-security-policy'], /form-action 'self'/)
  assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/)
  assert.match(page.body, /S1000001/)
  const wrong = await post(w, { ticket, csrf, code: 'AAAAAAAA' }, cookie)
  assert.equal(wrong.status, 403)
  assert.match(wrong.body, /That code is not right/)
  assert.match(wrong.body, /<form method="post"/, 'another try')
  for (let i = 0; i < 4; i += 1) await post(w, { ticket, csrf, code: 'AAAAAAAA' }, cookie)
  assert.equal((await post(w, { ticket, csrf, code }, cookie)).status, 410, 'five wrong codes spend the offer, even then the right one')
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_link_created' }).length, 0)
  assert.equal((await w.launch({ login: 'learner-1' }, { claims: unverified })).response.status, 403)
})

test('the confirming form works only for the person and college session it was shown to, with its own form token, and an offer cannot be replayed', async () => {
  const w = world()
  const first = await w.launch({ login: 'learner-1' }, { claims: unverified })
  const { ticket, code } = offerOf(first.response)
  const mayaCookie = w.college(maya.email)
  const { csrf } = await confirmPage(w, ticket, mayaCookie)
  assert.equal((await post(w, { ticket, csrf, code }, w.college(lee.email))).status, 400, 'someone else’s session with the form token and code')
  assert.equal((await post(w, { ticket, csrf, code }, w.college(maya.email))).status, 400, 'the same person in another session')
  assert.equal((await post(w, { ticket, csrf: 'forged', code }, mayaCookie)).status, 400)
  assert.equal((await post(w, { ticket, code }, mayaCookie)).status, 400)
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_link_created' }).length, 0)
  assert.equal((await post(w, { ticket, csrf, code }, mayaCookie)).status, 200)
  assert.equal((await post(w, { ticket, csrf, code }, mayaCookie)).status, 410, 'replay')
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_link_created' }).length, 1)
  assert.deepEqual(w.h.api.audit.query({ type: 'platform.lti_link_created' })[0].event.payload, { via: 'first-launch', kind: 'student' })
  const again = await w.launch({ login: 'learner-1' }, { claims: unverified })
  assert.equal(again.response.status, 200)
  assert.equal((await w.me(again.session)).body.actor.id, 'S1000001')
  assert.equal((await w.launch({ login: 'learner-2' }, { claims: unverified })).response.status, 403, 'a different LMS person is still unmatched')
})

test('confirming needs a college sign-in matched to a record; an LMS session, or none, cannot confirm; an offer expires; a linked record cannot be taken by a second LMS person', async () => {
  const w = world()
  const first = await w.launch({ login: 'learner-1' }, { claims: unverified })
  const { ticket, code } = offerOf(first.response)
  assert.equal((await w.call('GET', '/v1/platform/lti/link/confirm', { query: { ticket } })).status, 401, 'no session at all')
  assert.equal((await w.call('POST', '/v1/platform/lti/link/confirm', { body: { ticket, code, csrf: 'x' } })).status, 401)
  const stranger = w.college('stranger@northstar.example.edu')
  const shown = await w.call('GET', '/v1/platform/lti/link/confirm', { query: { ticket }, headers: { cookie: stranger } })
  assert.equal(shown.status, 403)
  assert.equal((await post(w, { ticket, code, csrf: 'x' }, stranger)).status, 403)
  const viaLms = await w.launch({ login: 'learner-2' })
  assert.equal(viaLms.response.status, 200)
  assert.equal((await w.call('GET', '/v1/platform/lti/link/confirm', { query: { ticket }, headers: { cookie: viaLms.session } })).status, 403)
  assert.equal((await post(w, { ticket, code, csrf: 'x' }, viaLms.session)).status, 403)
  w.clock.time += 11 * 60_000
  assert.equal((await w.call('GET', '/v1/platform/lti/link', { query: { ticket } })).status, 410)
  assert.equal((await w.call('GET', '/v1/platform/lti/link/confirm', { query: { ticket }, headers: { cookie: w.college(maya.email) } })).status, 410)

  const w2 = world()
  const link = async (login, email) => {
    const launched = await w2.launch({ login }, { claims: unverified })
    const offer = offerOf(launched.response)
    const cookie = w2.college(email)
    const { csrf } = await confirmPage(w2, offer.ticket, cookie)
    return post(w2, { ticket: offer.ticket, csrf, code: offer.code }, cookie)
  }
  assert.equal((await link('learner-1', maya.email)).status, 200)
  const second = await link('learner-2', maya.email)
  assert.equal(second.status, 409)
  assert.match(second.body, /already linked/)
  assert.equal(w2.h.api.audit.query({ type: 'platform.lti_link_created' }).length, 1)
  assert.equal(w2.h.api.audit.query({ type: 'platform.lti_link_refused' }).at(-1).event.payload.reason, 'LTI_LINK_RECORD_TAKEN')
})

test('an ambiguous address gets no offer and waits for an administrator; a verified address with no record is offered a link', async () => {
  const w = world({ people: [...records, { kind: 'staff', id: 'E77', email: maya.email }] })
  const ambiguous = await w.launch({ login: 'learner-1' })
  assert.equal(ambiguous.response.status, 403)
  assert.doesNotMatch(ambiguous.response.body, /Link your college account/)
  assert.equal(reasons(w).at(-1), 'person:ambiguous')
  assert.deepEqual((await w.call('GET', '/v1/platform/lti/links', w.admin())).body.waiting.map((item) => item.reason), ['ambiguous'], 'left for an administrator to settle')
  const w2 = world({ people: records.filter((item) => item.id !== 'S1000001') })
  const none = await w2.launch({ login: 'learner-1' })
  assert.equal(none.response.status, 403)
  assert.match(none.response.body, /Link your college account/)
})

test('an administrator approves a waiting person and revokes them; a blocked person is waiting again and can be linked anew', async () => {
  const w = world()
  const admin = w.admin()
  assert.equal((await w.launch({ login: 'learner-2' }, { claims: unverified })).response.status, 403)
  const list = await w.call('GET', '/v1/platform/lti/links', admin)
  assert.equal(list.status, 200)
  const subject = list.body.waiting[0].subject
  assert.equal(subject, subjectOf(w.lms.registration().issuer, lee.sub))
  assert.deepEqual(Object.keys(list.body.waiting[0]).sort(), ['clientId', 'firstAt', 'issuer', 'lastAt', 'launches', 'reason', 'subject'], 'no name, address or token in the waiting list')
  const approve = (over = {}) => w.call('POST', '/v1/platform/lti/links', { ...admin, body: { subject, kind: 'student', id: 'S1000002', reason: 'registrar-confirmed', ...over } })
  assert.equal((await approve({ reason: 'trust me' })).status, 400)
  assert.equal((await approve({ id: 'S0000000' })).status, 404)
  const made = await approve()
  assert.equal(made.status, 201)
  assert.deepEqual({ via: made.body.link.via, by: made.body.link.by, id: made.body.link.id }, { via: 'admin', by: 'admin-1', id: 'S1000002' })
  const created = w.h.api.audit.query({ type: 'platform.lti_link_created' }).at(-1)
  assert.deepEqual(created.event.payload, { via: 'admin', kind: 'student', reason: 'registrar-confirmed' })
  assert.equal(created.event.actor.id, 'admin-1')
  const open = await w.launch({ login: 'learner-2' }, { claims: unverified })
  assert.equal(open.response.status, 200)
  assert.equal((await w.me(open.session)).body.actor.id, 'S1000002')

  const revoked = await w.call('POST', '/v1/platform/lti/links/revoke', { ...admin, body: { subject, reason: 'wrong-person' } })
  assert.equal(revoked.status, 200)
  assert.equal(revoked.body.link.status, 'revoked')
  assert.equal((await w.me(open.session)).status, 401, 'the open session ends at once')
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_link_revoked' }).at(-1).event.payload.reason, 'wrong-person')
  const blocked = await w.launch({ login: 'learner-2' })
  assert.equal(blocked.response.status, 403, 'even a verified address cannot bypass a revocation')
  assert.doesNotMatch(blocked.response.body, /Link your college account/, 'no offer to link themselves back in')
  assert.equal(reasons(w).at(-1), 'person:link_revoked')
  assert.equal((await w.call('POST', '/v1/platform/lti/links/revoke', { ...admin, body: { subject, reason: 'wrong-person' } })).status, 404)
  assert.deepEqual((await w.call('GET', '/v1/platform/lti/links', admin)).body.waiting.map((item) => [item.subject, item.reason]), [[subject, 'link_revoked']])
  w.clock.time += 1000
  assert.equal((await approve()).status, 201)
  const back = await w.launch({ login: 'learner-2' })
  assert.equal(back.response.status, 200)
  assert.equal((await w.me(back.session)).body.actor.id, 'S1000002')
})

test('only an institution administrator can see, make or end links or change trust; an LMS session, a student and a registrar cannot', async () => {
  const w = world()
  const instructor = await w.launch({ login: 'instructor' })
  assert.equal(instructor.response.status, 200)
  const reg = w.lms.registration()
  const calls = [
    ['GET', '/v1/platform/lti/links', undefined],
    ['POST', '/v1/platform/lti/links', { subject: subjectOf(reg.issuer, 'x'), kind: 'student', id: 'S1000001', reason: 'registrar-confirmed' }],
    ['POST', '/v1/platform/lti/links/revoke', { subject: subjectOf(reg.issuer, 'x'), reason: 'wrong-person' }],
    ['PUT', '/v1/platform/lti/registrations/email-trust', { issuer: reg.issuer, clientId: reg.clientId, enabled: true, domains: [LTI_SIM_STUDENT_DOMAIN], emailOwnershipConfirmed: true }],
  ]
  for (const [method, path, body] of calls) {
    for (const [who, headers] of [['lms instructor', { cookie: instructor.session }], ['student', w.sessionOf('S1000001', 'student').headers], ['registrar', w.sessionOf('R1', 'registrar').headers]]) {
      assert.equal((await w.call(method, path, { body, headers })).status, 403, `${who} ${method} ${path}`)
    }
    assert.equal((await w.call(method, path, { body })).status, 401, `no session ${method} ${path}`)
  }
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_email_trust_changed' }).length, 0)
})

test('trusting an LMS’s address: off until an administrator turns it on, naming a domain the registration holds and confirming the LMS controls addresses; recorded; the first match is pinned', async () => {
  const w = world()
  const admin = w.admin()
  const reg = w.lms.registration()
  assert.equal((await w.launch({ login: 'learner-1' }, { claims: unverified })).response.status, 403, 'off by default')
  const trust = (body) => w.call('PUT', '/v1/platform/lti/registrations/email-trust', { ...admin, body: { issuer: reg.issuer, clientId: reg.clientId, ...body } })
  const good = { enabled: true, domains: [LTI_SIM_STUDENT_DOMAIN], emailOwnershipConfirmed: true }
  for (const [label, change] of [['no domain', { domains: undefined }], ['empty', { domains: [] }], ['public mail', { domains: ['gmail.com'] }], ['not on the registration', { domains: ['other.example.edu'] }], ['ownership unconfirmed', { emailOwnershipConfirmed: undefined }], ['not a boolean', { enabled: 'yes' }]]) {
    assert.equal((await trust({ ...good, ...change })).status, 400, label)
  }
  assert.equal((await w.call('PUT', '/v1/platform/lti/registrations/email-trust', { ...admin, body: { ...good, issuer: 'https://unknown.example.edu', clientId: 'x' } })).status, 404)
  assert.equal((await w.launch({ login: 'learner-1' }, { claims: unverified })).response.status, 403, 'refused changes changed nothing')
  const on = await trust(good)
  assert.equal(on.status, 200)
  assert.deepEqual({ enabled: on.body.trust.enabled, by: on.body.trust.by, at: on.body.trust.at }, { enabled: true, by: 'admin-1', at: START })
  const changed = w.h.api.audit.query({ type: 'platform.lti_email_trust_changed' }).at(-1).event
  assert.deepEqual(changed.payload, { enabled: true, domains: 1 })
  assert.equal(changed.actor.id, 'admin-1')

  const trusted = await w.launch({ login: 'learner-1' }, { claims: unverified })
  assert.equal(trusted.response.status, 200)
  assert.equal((await w.me(trusted.session)).body.actor.id, 'S1000001')
  assert.deepEqual(w.h.api.audit.query({ type: 'platform.lti_link_created' }).map((item) => item.event.payload), [{ via: 'trusted-email', kind: 'student' }], 'the pin is recorded once, as a link')
  const edited = await w.launch({ login: 'learner-1' }, { claims: { ...unverified, email: lee.email } })
  assert.equal(edited.response.status, 200)
  assert.equal((await w.me(edited.session)).body.actor.id, 'S1000001', 'pinned: editing the address in the LMS changes nothing')
  assert.equal((await w.launch({ login: 'learner-2' }, { claims: { email_verified: false } })).response.status, 403, 'the LMS said the address is not verified')
  assert.equal((await w.launch({ login: 'learner-2' }, { claims: { ...unverified, email: 'lee@elsewhere.example.com' } })).response.status, 403, 'outside the named domain')
  const imposter = await w.launch({ login: 'learner-2' }, { claims: { ...unverified, email: maya.email } })
  assert.equal(imposter.response.status, 403, 'a second LMS person claiming a linked record’s address')
  assert.equal(reasons(w).at(-1), 'person:record_already_linked')
  assert.equal((await trust({ enabled: false })).status, 200)
  assert.equal((await w.launch({ login: 'learner-2' }, { claims: unverified })).response.status, 403, 'off again: no new people')
  assert.equal((await w.launch({ login: 'learner-1' }, { claims: unverified })).response.status, 200, 'a pinned link keeps working until revoked')
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_email_trust_changed' }).at(-1).event.payload.enabled, false)
})

test('a registration that names no college email domain cannot be trusted at all', async () => {
  const w = world({ registrationExtra: {} })
  const reg = w.lms.registration()
  const answer = await w.call('PUT', '/v1/platform/lti/registrations/email-trust', { ...w.admin(), body: { issuer: reg.issuer, clientId: reg.clientId, enabled: true, domains: [LTI_SIM_STUDENT_DOMAIN], emailOwnershipConfirmed: true } })
  assert.equal(answer.status, 400)
  assert.equal(answer.body.error.code, 'LTI_TRUST_DOMAIN_REQUIRED')
  assert.equal((await w.launch({ login: 'learner-1' }, { claims: unverified })).response.status, 403)
  assert.equal(w.h.api.audit.query({ type: 'platform.lti_email_trust_changed' }).length, 0)
})

test('what the LMS calls a person is shown escaped and never stored; nothing personal reaches the ledger or the stores', async () => {
  const w = world()
  const evil = '<script>alert(1)</script>"><img src=x onerror=alert(2)>'
  const first = await w.launch({ login: 'learner-1' }, { claims: { ...unverified, name: evil } })
  assert.equal(first.response.status, 403)
  assert.doesNotMatch(first.response.body, /<script>|<img/)
  const { ticket, code } = offerOf(first.response)
  const cookie = w.college(maya.email)
  const { page, csrf } = await confirmPage(w, ticket, cookie)
  assert.match(page.body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;&quot;&gt;&lt;img/)
  assert.doesNotMatch(page.body, /<script>|<img/)
  assert.equal((await post(w, { ticket, csrf, code }, cookie)).status, 200)
  const text = ledger(w)
  for (const secret of [ticket, code, csrf, evil, 'alert(1)', ...EMAILS, 'Maya Student', maya.sub, lee.sub]) assert.equal(text.includes(secret), false, `ledger holds ${secret.slice(0, 12)}`)
  const stored = ['lti-links-v1', 'lti-link-pending-v1', 'lti-email-trust-v1'].map((key) => createPlatformStorage({ root: w.h.dir }).records.getItem(key)).join('')
  for (const secret of ['alert', ...EMAILS, 'Maya', maya.sub, ticket, code]) assert.equal(stored.includes(secret), false, `store holds ${secret.slice(0, 12)}`)
  assert.equal(w.h.api.audit.verify().valid, true)
})

test('links and the trust setting survive a restart; an unreadable link store stops startup', async () => {
  const w = world()
  const reg = w.lms.registration()
  const first = await w.launch({ login: 'learner-1' }, { claims: unverified })
  const { ticket, code } = offerOf(first.response)
  const cookie = w.college(maya.email)
  const { csrf } = await confirmPage(w, ticket, cookie)
  assert.equal((await post(w, { ticket, csrf, code }, cookie)).status, 200)
  await w.call('PUT', '/v1/platform/lti/registrations/email-trust', { ...w.admin(), body: { issuer: reg.issuer, clientId: reg.clientId, enabled: true, domains: [LTI_SIM_STUDENT_DOMAIN], emailOwnershipConfirmed: true } })
  const saved = JSON.parse(createPlatformStorage({ root: w.h.dir }).records.getItem(LTI_LINKS_KEY))
  assert.deepEqual(saved.map((item) => [item.subject, item.id, item.via, item.status]), [[subjectOf(reg.issuer, maya.sub), 'S1000001', 'first-launch', 'active']])
  w.h.restart()
  const again = await w.launch({ login: 'learner-1' }, { claims: unverified })
  assert.equal(again.response.status, 200, 'still linked after the restart')
  assert.equal((await w.me(again.session)).body.actor.id, 'S1000001')
  assert.deepEqual((await w.call('GET', '/v1/platform/lti/links', w.admin())).body.trust.map((item) => [item.enabled, item.by]), [[true, 'admin-1']])
  for (const key of [LTI_LINKS_KEY, LTI_PENDING_KEY]) {
    const items = new Map([[key, '{not json']])
    const storage = { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v) }
    const people = createPersonMatcher({ getImports: () => null, extraRecords: () => records })
    assert.throws(() => createLtiLinks({ storage, people, registrations: { list: () => [] } }), (e) => e.code === 'LTI_LINK_STORE_CORRUPT', key)
  }
})

test('a registration may name the college email domains; they are cleaned, kept, and a public mail service or a malformed domain is refused at load', () => {
  const lms = createSimulatedLtiPlatform({ env: {} })
  const items = new Map()
  const storage = { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v) }
  const store = createLtiRegistrationStore({ storage })
  assert.equal(store.sync([{ ...lms.registration(), emailDomains: [' College.EDU ', 'college.edu', 'students.college.edu'] }]), 1)
  assert.deepEqual(store.list()[0].emailDomains, ['college.edu', 'students.college.edu'])
  const copy = store.list()
  copy[0].emailDomains.push('evil.example.com')
  assert.deepEqual(store.list()[0].emailDomains, ['college.edu', 'students.college.edu'], 'a copy, not the store')
  assert.equal(createLtiRegistrationStore({ storage }).list()[0].emailDomains.length, 2, 'kept across a restart')
  for (const bad of [['gmail.com'], ['*.college.edu'], ['college'], ['x@college.edu'], Array.from({ length: 11 }, (_, n) => `d${n}.college.edu`)]) {
    assert.throws(() => createLtiRegistrationStore({ storage: { getItem: () => null, setItem() {} } }).sync([{ ...lms.registration(), emailDomains: bad }]), LtiLinkError, JSON.stringify(bad))
  }
  assert.equal('emailDomains' in createLtiRegistrationStore({ storage: { getItem: () => null, setItem() {} } }).add(lms.registration()), false, 'none named is none kept')
})
