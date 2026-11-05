import test from 'node:test'
import assert from 'node:assert/strict'
import { PROXY_IDENTITY } from './proxy-identity.js'
import { comparableEmail } from './person-match.js'

const everyText = (value) => (typeof value === 'string' ? [value] : Object.values(value).flatMap(everyText))

test('the decision is that the student invites by email, and says what is stored and who can see it', () => {
  assert.equal(PROXY_IDENTITY.method, 'student-invites-by-email')
  assert.equal(PROXY_IDENTITY.buildStep, '3.4.8')
  assert.ok(PROXY_IDENTITY.stored.invitation.some((item) => /invited address/.test(item)))
  assert.ok(PROXY_IDENTITY.stored.afterLink.some((item) => /signed-in id/.test(item)))
  assert.deepEqual(Object.keys(PROXY_IDENTITY.visibility).sort(), ['auditor', 'dataSteward', 'proxy', 'staff', 'student'])
  for (const [who, text] of Object.entries(PROXY_IDENTITY.visibility)) assert.ok(text.length > 20, who)
  assert.ok(Object.isFrozen(PROXY_IDENTITY) && Object.isFrozen(PROXY_IDENTITY.stored) && Object.isFrozen(PROXY_IDENTITY.visibility))
})

test('the invited address never reaches the ledger or the access log, and the college publishes nothing', () => {
  for (const place of ['ledger', 'accessLog']) assert.ok(PROXY_IDENTITY.neverIn[place].some((item) => /invited email/.test(item)), place)
  assert.match(PROXY_IDENTITY.neverIn.college, /Nothing about a proxy is imported/)
  assert.match(PROXY_IDENTITY.visibility.proxy, /Never the address/)
  assert.match(PROXY_IDENTITY.visibility.staff, /No invited email/)
})

test('an invitation links only on the person-match comparison, and only for a verified, exact address', () => {
  assert.match(PROXY_IDENTITY.link.needs, /case-folded, nothing trimmed/)
  assert.ok(PROXY_IDENTITY.link.neverWhen.some((item) => /unverified/.test(item)))
  assert.ok(PROXY_IDENTITY.link.neverWhen.some((item) => /student who invited/.test(item)))
  assert.match(PROXY_IDENTITY.link.failure, /Closed/)
  // The comparison the decision names is the one that exists, so the two cannot drift apart unnoticed.
  assert.equal(comparableEmail('Parent@Example.org'), comparableEmail('parent@example.org'))
  assert.notEqual(comparableEmail('parent+tag@example.org'), comparableEmail('parent@example.org'))
  assert.equal(comparableEmail(' parent@example.org'), null)
  assert.equal(comparableEmail('parent@exаmple.org'), null)
})

test('an unclaimed invitation expires and counts toward the student\'s limit', () => {
  assert.equal(PROXY_IDENTITY.stored.expiresAfterDays, 30)
  assert.match(PROXY_IDENTITY.stored.pendingCountsTowardLimit, /20 active authorizations/)
})

test('the decision names no key, token or address as a stored example', () => {
  for (const text of everyText(PROXY_IDENTITY)) assert.doesNotMatch(text, /[\w.+-]+@[\w-]+\.[\w.]+/, text)
})
