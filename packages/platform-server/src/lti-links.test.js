import test from 'node:test'
import assert from 'node:assert/strict'
import { createLtiLinks, LTI_LINKS_KEY, checkTrustDomains } from './lti-links.js'
import { subjectOf } from './lti-launch.js'

const registration = { issuer: 'https://lms.college.edu', clientId: 'tool', emailDomains: ['college.edu'] }
const subject = subjectOf(registration.issuer, 'person-1')
const person = { kind: 'student', id: 'S1' }
const world = () => {
  const data = new Map()
  let at = Date.parse('2026-11-06T12:00:00Z')
  let found = true
  const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }
  const people = { has: (kind, id) => found && kind === 'student' && ['S1', 'S2'].includes(id), match: (email) => email === 'one@college.edu' ? { status: 'matched', ...person } : email === 'duplicate@college.edu' ? { status: 'ambiguous', count: 2 } : { status: 'none', reason: 'no_record' } }
  const links = createLtiLinks({ storage, people, registrations: { list: () => [registration] }, now: () => new Date(at).toISOString() })
  const offer = () => links.offer({ subject, registration })
  const form = (o) => ({ ...o, ...links.beginConfirm({ ticket: o.ticket, personId: person.id, sessionKey: 'session-1' }), person, sessionKey: 'session-1' })
  return { links, data, storage, people, offer, form, advance: () => { at += 600001 }, removeRecord: () => { found = false } }
}

test('first-launch linking requires the code, form token, matched record and exact college session; replay fails', () => {
  const w = world(); const f = w.form(w.offer())
  for (const changes of [{ csrf: 'forged' }, { sessionKey: 'another-session' }, { person: { ...person, id: 'S2' } }]) assert.throws(() => w.links.complete({ ...f, ...changes }), { code: 'LTI_LINK_FORM_INVALID' })
  assert.throws(() => w.links.complete({ ...f, code: 'incorrect' }), { code: 'LTI_LINK_CODE_WRONG' })
  assert.equal(w.links.complete(f).id, 'S1')
  assert.throws(() => w.links.complete(f), { code: 'LTI_LINK_TICKET_INVALID' })
  assert.equal(w.links.resolveLaunch({ subject, registration }).id, 'S1')
  assert.equal(w.links.resolveLaunch({ subject: subjectOf('https://other.college.edu', 'person-1'), registration }).status, 'none')
  w.removeRecord()
  assert.equal(w.links.sessionVerdict(subject).reason, 'link_record_gone')
})

test('offers expire, supersede earlier offers and close after five wrong codes', () => {
  const w = world(); const old = w.form(w.offer()); const f = w.form(w.offer())
  assert.throws(() => w.links.complete(old), { code: 'LTI_LINK_TICKET_INVALID' })
  for (let i = 0; i < 5; i++) assert.throws(() => w.links.complete({ ...f, code: 'wrong' }), { code: 'LTI_LINK_CODE_WRONG' })
  assert.throws(() => w.links.complete(f), { code: 'LTI_LINK_TICKET_INVALID' })
  const expired = w.form(w.offer()); w.advance()
  assert.throws(() => w.links.complete(expired), { code: 'LTI_LINK_TICKET_INVALID' })
})

test('admin links require a real launch and record; revocation blocks verified email and permits explicit admin recovery', () => {
  const w = world(); const approval = { subject, ...person, actorId: 'admin', reason: 'registrar-confirmed' }
  assert.throws(() => w.links.approve(approval), { code: 'LTI_LINK_NOT_WAITING' })
  w.offer()
  assert.throws(() => w.links.approve({ ...approval, id: 'missing' }), { code: 'LTI_LINK_NO_RECORD' })
  w.links.approve(approval)
  assert.throws(() => w.links.approve(approval), { code: 'LTI_LINK_ALREADY' })
  w.links.revoke({ subject, reason: 'wrong-person', actorId: 'admin' })
  assert.equal(w.links.resolveLaunch({ subject, registration, email: 'one@college.edu' }).reason, 'link_revoked')
  assert.equal(w.links.approve(approval).status, 'active')
  const other = subjectOf(registration.issuer, 'person-2')
  w.links.offer({ subject: other, registration })
  assert.throws(() => w.links.approve({ ...approval, subject: other }), { code: 'LTI_LINK_RECORD_TAKEN' })
})

test('trust is off by default, requires registered domains and ownership controls, refuses denied/outside/ambiguous addresses, and pins identity', () => {
  const w = world(); const launch = { subject, registration, claimedEmail: 'one@college.edu' }
  const setting = { ...registration, enabled: true, domains: ['college.edu'], actorId: 'admin' }
  assert.equal(w.links.resolveLaunch(launch).status, 'none')
  assert.throws(() => w.links.setTrust(setting), { code: 'LTI_TRUST_OWNERSHIP_REQUIRED' })
  assert.throws(() => w.links.setTrust({ ...setting, domains: ['other.edu'], emailOwnershipConfirmed: true }), { code: 'LTI_TRUST_DOMAIN_INVALID' })
  w.links.setTrust({ ...setting, emailOwnershipConfirmed: true })
  for (const changes of [{ emailDeniedByLms: true }, { claimedEmail: 'one@outside.edu' }, { claimedEmail: 'nobody@college.edu' }]) assert.equal(w.links.resolveLaunch({ ...launch, ...changes }).status, 'none')
  assert.equal(w.links.resolveLaunch({ ...launch, claimedEmail: 'duplicate@college.edu' }).status, 'ambiguous')
  assert.equal(w.links.resolveLaunch(launch).created, true)
  assert.equal(w.links.resolveLaunch({ ...launch, claimedEmail: 'changed@college.edu' }).id, 'S1')
  assert.equal(w.links.resolveLaunch({ ...launch, subject: subjectOf(registration.issuer, 'second') }).reason, 'record_already_linked')
  for (const domains of [[], ['gmail.com'], ['*.college.edu'], ['college.edu/path']]) assert.throws(() => checkTrustDomains(domains))
  const stored = [...w.data.values()].join('')
  assert.ok(!stored.includes('one@college.edu'))
})

test('a full link store preserves revocation tombstones and refuses new links', () => {
  const w = world()
  const rows = Array.from({ length: 50000 }, (_, n) => ({ subject: subjectOf(registration.issuer, String(n)), issuer: registration.issuer, clientId: registration.clientId, kind: 'student', id: 'S2', status: 'revoked' }))
  w.storage.setItem(LTI_LINKS_KEY, JSON.stringify(rows))
  const links = createLtiLinks({ storage: w.storage, people: w.people, registrations: { list: () => [registration] } })
  links.offer({ subject, registration })
  assert.throws(() => links.approve({ subject, ...person, reason: 'registrar-confirmed', actorId: 'admin' }), { code: 'LTI_LINK_LIMIT' })
  assert.equal(links.sessionVerdict(rows[0].subject).reason, 'link_revoked')
})
