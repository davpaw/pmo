import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { comparableEmail } from './person-match.js'

/**
 * Linking a person from a learning management system to their HigherEd record (step 3.7.13).
 *
 * A launch (lti-launch.js) proves who the LMS says someone is: an issuer and a subject. It matches them to a record only when
 * the LMS vouched for an email address, and most real LMSs do not. This module adds the ways a college can safely connect an
 * LMS user to a record when it did not, each of them explicit and recorded:
 *
 *   first-launch link   an unmatched person is offered a link and signs in with the college's own identity provider; the record
 *                       that sign-in resolves to is the one linked. The link is made only when the person types the code the
 *                       launch showed them in their course, from a form the confirming page issued to that session.
 *   admin link          an institution administrator links a person who has launched but could not link themselves.
 *   trusted email       a college may choose, per LMS, to accept that LMS's own email address as if verified. Off unless an
 *                       institution administrator turns it on with the college's email domains, and never for an address the
 *                       LMS said was not verified. The first trusted match is pinned as a link, so a later edit of the address
 *                       in the LMS changes nothing.
 *
 * A link is keyed by the person's issuer and subject (the hashed name lti-launch.js gives them), never by email, and carries the
 * record it points at. Rules that keep it from linking the wrong person:
 *
 *   - one active link per subject, and one active link per record at one LMS registration: a second person claiming a record
 *     that is already linked there is refused and left for an administrator to settle;
 *   - a revoked link blocks its subject outright (it does not fall back to a verified email) until an administrator links them again;
 *   - an address that matches no record, or more than one, is never linked automatically;
 *   - a link to a record that no longer exists stops matching.
 *
 * Revocation is checked on every request of a launched session (api.js resolvePerson), so it ends the person's record access at once.
 * Everything here is ids, kinds and names of checks: never an email address, a name, a code or a token in a stored or logged value.
 */
export const LTI_LINKS_KEY = 'lti-links-v1'
export const LTI_PENDING_KEY = 'lti-link-pending-v1'
export const LTI_TRUST_KEY = 'lti-email-trust-v1'

const MAX_LINKS = 50_000
const MAX_PENDING = 500
const MAX_TICKETS = 2_000
const PENDING_DAYS = 30
const TICKET_MINUTES = 10
const CODE_ATTEMPTS = 5
const MAX_DOMAINS = 10
const MAX_LINKS_PER_RECORD = 5
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const TICKET = /^[A-Za-z0-9_-]{43}$/
const SUBJECT = /^lti:[0-9a-f]{12}:[0-9a-f]{32}$/
const RECORD_ID = /^[A-Za-z0-9_.:-]{1,100}$/
const DOMAIN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/
/** Addresses anyone can have: not a college's own. Trusting an LMS's email for one of these would trust the whole internet. */
export const PUBLIC_EMAIL_DOMAINS = Object.freeze([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'icloud.com', 'me.com', 'aol.com',
  'proton.me', 'protonmail.com', 'gmx.com', 'mail.com', 'zoho.com', 'yandex.com',
])
export const LINK_VIAS = Object.freeze(['first-launch', 'admin', 'trusted-email'])

const sha256 = (value) => createHash('sha256').update(String(value)).digest()
const sameText = (a, b) => timingSafeEqual(sha256(a), sha256(b))
/** Reasons are a short fixed list, as for revoking a session, so no free text reaches the ledger or the store. */
export const LINK_APPROVAL_REASONS = Object.freeze(['verified-in-person', 'registrar-confirmed', 'identity-office-confirmed', 'verified-by-college-sign-in'])
export const LINK_REVOCATION_REASONS = Object.freeze(['wrong-person', 'offboarding', 'lost-device', 'compromised-account', 'lms-change', 'duplicate-account'])

export class LtiLinkError extends Error {
  constructor(message, code = 'LTI_LINK_INVALID', status = 400) {
    super(message)
    this.name = 'LtiLinkError'
    this.code = code
    this.status = status
  }
}

/** Domains a college may name: lowercase host names with at least two labels, none of them a public mail service. Returns the cleaned list, or throws. */
export const checkTrustDomains = (value) => {
  const list = Array.isArray(value) ? value : []
  if (!list.length) throw new LtiLinkError('Name the college email domain or domains this LMS may be trusted for.', 'LTI_TRUST_DOMAIN_REQUIRED')
  if (list.length > MAX_DOMAINS) throw new LtiLinkError(`Name at most ${MAX_DOMAINS} domains.`, 'LTI_TRUST_DOMAIN_INVALID')
  const cleaned = []
  for (const item of list) {
    const domain = typeof item === 'string' ? item.trim().toLowerCase() : ''
    if (!DOMAIN.test(domain) || domain.length > 253) throw new LtiLinkError('Each domain must be a plain host name such as college.edu.', 'LTI_TRUST_DOMAIN_INVALID')
    if (PUBLIC_EMAIL_DOMAINS.includes(domain)) throw new LtiLinkError('A public mail service is not a college email domain.', 'LTI_TRUST_DOMAIN_PUBLIC')
    if (!cleaned.includes(domain)) cleaned.push(domain)
  }
  return cleaned
}

const loadList = (storage, key, label) => {
  const raw = storage.getItem(key)
  if (raw === null || raw === undefined) return []
  let parsed
  try { parsed = JSON.parse(raw) } catch { throw new LtiLinkError(`The ${label} store is unreadable. Restore it from backup before starting.`, 'LTI_LINK_STORE_CORRUPT', 500) }
  if (!Array.isArray(parsed)) throw new LtiLinkError(`The ${label} store is not in the expected shape.`, 'LTI_LINK_STORE_CORRUPT', 500)
  return parsed
}

const registrationKey = (registration) => `${registration.issuer}\n${registration.clientId}`
const emailDomain = (email) => String(email).split('@')[1]?.toLowerCase() ?? ''

/**
 * @param {object} deps
 * @param {{ getItem: Function, setItem: Function }} deps.storage the durable records store
 * @param {{ match: (email: string) => object, has: (kind: string, id: string) => boolean }} deps.people the person matcher
 * @param {{ list: () => object[] }} deps.registrations the LMS registrations in force
 * @param {() => string} deps.now
 */
export const createLtiLinks = ({ storage, people, registrations, now = () => new Date().toISOString() } = {}) => {
  if (!storage || typeof people?.match !== 'function' || typeof people?.has !== 'function' || typeof registrations?.list !== 'function') {
    throw new TypeError('createLtiLinks needs storage, the person matcher and the registration store.')
  }
  let links = loadList(storage, LTI_LINKS_KEY, 'LTI link')
  let pending = loadList(storage, LTI_PENDING_KEY, 'LTI pending link')
  let trust = loadList(storage, LTI_TRUST_KEY, 'LTI email trust')
  const tickets = new Map()
  const clock = () => Date.parse(now())

  const save = (key, value) => storage.setItem(key, JSON.stringify(value))
  const copyLink = (link) => ({ ...link })
  const registrationNamed = (issuer, clientId) => registrations.list().find((item) => item.issuer === issuer && item.clientId === clientId) || null

  const linkOf = (subject) => links.find((item) => item.subject === subject) || null
  const activeFor = (subject) => { const found = linkOf(subject); return found && found.status === 'active' ? found : null }
  const activeOnRecord = (registration, kind, id) => links.filter((item) => item.status === 'active' && item.issuer === registration.issuer && item.clientId === registration.clientId && item.kind === kind && item.id === id)

  const prune = () => {
    const cutoff = clock() - PENDING_DAYS * 86_400_000
    const kept = pending.filter((item) => Date.parse(item.lastAt) >= cutoff)
    if (kept.length !== pending.length) { pending = kept; save(LTI_PENDING_KEY, pending) }
    for (const [key, ticket] of tickets) if (ticket.expiresAt <= clock()) tickets.delete(key)
    while (tickets.size >= MAX_TICKETS) tickets.delete(tickets.keys().next().value)
  }

  const putLink = (link) => {
    const rest = links.filter((item) => item.subject !== link.subject)
    if (rest.length >= MAX_LINKS) throw new LtiLinkError('The link store is full; no existing link was removed.', 'LTI_LINK_LIMIT', 409)
    const next = [...rest, link]
    save(LTI_LINKS_KEY, next)
    links = next
    // A person who now has a link is no longer waiting for one.
    if (pending.some((item) => item.subject === link.subject)) { pending = pending.filter((item) => item.subject !== link.subject); save(LTI_PENDING_KEY, pending) }
    return link
  }

  /** The record a link points at, when it still exists. */
  const matchedVerdict = (link, via) => (people.has(link.kind, link.id)
    ? { status: 'matched', kind: link.kind, id: link.id, via }
    : { status: 'none', reason: 'link_record_gone' })

  const notePending = ({ subject, registration, reason }) => {
    const at = now()
    const found = pending.find((item) => item.subject === subject)
    const entry = found
      ? { ...found, lastAt: at, launches: Math.min(found.launches + 1, 1_000_000), reason }
      : { subject, issuer: registration.issuer, clientId: registration.clientId, firstAt: at, lastAt: at, launches: 1, reason }
    const rest = pending.filter((item) => item.subject !== subject)
    while (rest.length >= MAX_PENDING) rest.shift()
    pending = [...rest, entry]
    save(LTI_PENDING_KEY, pending)
  }

  const trustFor = (registration) => trust.find((item) => item.issuer === registration.issuer && item.clientId === registration.clientId) || null

  /**
   * What a session that began at an LMS launch is, from its link alone: a record, a block, or nothing to say.
   * Asked on every request, so revoking a link takes effect on the next one.
   * @returns {{ status: 'matched', kind: string, id: string, via: string } | { status: 'none', reason: string } | null}
   */
  const sessionVerdict = (subject) => {
    const link = linkOf(subject)
    if (!link) return null
    if (link.status === 'active') return matchedVerdict(link, 'link')
    return { status: 'none', reason: 'link_revoked' }
  }

  return Object.freeze({
    sessionVerdict,

    /**
     * Who a verified launch is, in order: their link (a revoked one blocks), then the address the LMS verified, then, only where the
     * college chose it for this LMS, the address the LMS did not verify but did not deny either. The last is pinned as a link.
     * @returns {{ status: 'matched', kind: string, id: string, via: string } | { status: 'ambiguous', count: number } | { status: 'none', reason: string, offer: boolean }}
     */
    resolveLaunch({ subject, registration, email = null, claimedEmail = null, emailDeniedByLms = false } = {}) {
      const linked = sessionVerdict(subject)
      if (linked) return linked.status === 'matched' ? linked : { ...linked, offer: false }

      if (email) {
        const verdict = people.match(email)
        if (verdict.status === 'matched') return { ...verdict, via: 'verified-email' }
        if (verdict.status === 'ambiguous') return { status: 'ambiguous', count: verdict.count }
        return { status: 'none', reason: verdict.reason, offer: true }
      }

      const setting = registration ? trustFor(registration) : null
      if (setting?.enabled && setting.emailOwnershipConfirmed && claimedEmail && !emailDeniedByLms) {
        const comparable = comparableEmail(claimedEmail)
        if (comparable && setting.domains.includes(emailDomain(comparable)) && registration.emailDomains?.includes(emailDomain(comparable))) {
          const verdict = people.match(comparable)
          if (verdict.status === 'matched') {
            if (activeOnRecord(registration, verdict.kind, verdict.id).length) return { status: 'none', reason: 'record_already_linked', offer: false }
            putLink({ subject, issuer: registration.issuer, clientId: registration.clientId, kind: verdict.kind, id: verdict.id, via: 'trusted-email', status: 'active', at: now(), by: 'launch' })
            return { ...verdict, via: 'trusted-email', created: true }
          }
          if (verdict.status === 'ambiguous') return { status: 'ambiguous', count: verdict.count }
          return { status: 'none', reason: 'no_record', offer: true }
        }
        return { status: 'none', reason: 'email_not_trusted', offer: true }
      }
      return { status: 'none', reason: 'no_verified_email', offer: true }
    },

    /**
     * Make a one-time offer to link, for a launch that could not be matched. The person is told a code; the link they follow carries only
     * the ticket. Any earlier offer to the same person is withdrawn. Also notes the person for an administrator.
     * @returns {{ ticket: string, code: string, minutes: number }}
     */
    offer({ subject, registration, displayName = '', reason = 'no_record' } = {}) {
      if (!SUBJECT.test(subject) || !registration) throw new LtiLinkError('No one to offer a link to.')
      prune()
      for (const [key, ticket] of tickets) if (ticket.subject === subject) tickets.delete(key)
      const ticket = randomBytes(32).toString('base64url')
      const code = Array.from(randomBytes(8), (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('')
      tickets.set(sha256(ticket).toString('hex'), {
        subject, registration: registrationKey(registration), lms: registration.lmsProduct || 'LMS', displayName: String(displayName || '').slice(0, 120),
        code, attempts: 0, expiresAt: clock() + TICKET_MINUTES * 60_000, csrf: null, forPerson: null,
      })
      notePending({ subject, registration, reason })
      return { ticket, code, minutes: TICKET_MINUTES }
    },

    /** Note a person who could not be signed in and is not offered a link (blocked, an ambiguous address, a record already linked), so an administrator can settle it. */
    wait({ subject, registration, reason } = {}) {
      if (!SUBJECT.test(subject ?? '') || !registration) return
      prune()
      notePending({ subject, registration, reason: typeof reason === 'string' ? reason.slice(0, 60) : 'unmatched' })
    },

    /** Whether this ticket is a live offer; what it may show the person confirming it. Does not spend it. */
    ticketInfo(ticket) {
      const held = typeof ticket === 'string' && TICKET.test(ticket) ? tickets.get(sha256(ticket).toString('hex')) : undefined
      if (!held || held.expiresAt <= clock() || held.attempts >= CODE_ATTEMPTS) return null
      return { lms: held.lms, displayName: held.displayName }
    },

    /**
     * The person has signed in with the college's identity provider and is looking at the confirming page: bind the offer to that session's
     * person and give back the form token only they hold. Asking again replaces the token.
     * @returns {{ csrf: string } | null}
     */
    beginConfirm({ ticket, personId, sessionKey }) {
      const held = typeof ticket === 'string' && TICKET.test(ticket) ? tickets.get(sha256(ticket).toString('hex')) : undefined
      if (!held || held.expiresAt <= clock() || held.attempts >= CODE_ATTEMPTS || typeof personId !== 'string' || !personId || !sessionKey) return null
      held.csrf = randomBytes(24).toString('base64url')
      held.forPerson = personId
      held.sessionKey = sessionKey
      return { csrf: held.csrf }
    },

    /**
     * Make the link. Every condition is checked here, at the moment of linking, whatever an earlier page showed: the offer is live and was
     * confirmed from this person's session, the form token and the code match, the person is a matched student or staff record, and neither
     * the LMS person nor the record is already spoken for. A wrong code counts; five spend the offer.
     * @param {{ ticket: string, code: string, csrf: string, person: { kind: string, id: string } }} input
     * @returns {object} the link made (without a name or address)
     */
    complete({ ticket, code, csrf, person, sessionKey } = {}) {
      const id = typeof ticket === 'string' && TICKET.test(ticket) ? sha256(ticket).toString('hex') : null
      const held = id ? tickets.get(id) : undefined
      if (!held || held.expiresAt <= clock() || held.attempts >= CODE_ATTEMPTS) throw new LtiLinkError('This link has expired. Open the tool again from your course.', 'LTI_LINK_TICKET_INVALID', 410)
      if (!held.csrf || typeof csrf !== 'string' || !sameText(csrf, held.csrf) || !person || held.forPerson !== person.id || !sessionKey || held.sessionKey !== sessionKey) {
        throw new LtiLinkError('This page is out of date. Start again from your course.', 'LTI_LINK_FORM_INVALID', 400)
      }
      held.attempts += 1
      const typed = typeof code === 'string' ? code.replace(/[\s-]/g, '').toUpperCase() : ''
      if (!sameText(typed, held.code)) {
        if (held.attempts >= CODE_ATTEMPTS) tickets.delete(id)
        throw new LtiLinkError('That code is not right.', 'LTI_LINK_CODE_WRONG', 403)
      }
      if (!['student', 'staff'].includes(person.kind) || !RECORD_ID.test(person.id) || !people.has(person.kind, person.id)) {
        throw new LtiLinkError('Your college sign-in is not matched to a student or staff record, so nothing was linked.', 'LTI_LINK_NO_RECORD', 403)
      }
      const registration = registrations.list().find((item) => registrationKey(item) === held.registration)
      if (!registration) { tickets.delete(id); throw new LtiLinkError('This LMS is no longer connected.', 'LTI_LINK_REGISTRATION_GONE', 409) }
      const existing = linkOf(held.subject)
      if (existing) {
        tickets.delete(id)
        throw new LtiLinkError(existing.status === 'active' ? 'This LMS account is already linked.' : 'This LMS account was unlinked by an administrator; ask them to link it again.', existing.status === 'active' ? 'LTI_LINK_ALREADY' : 'LTI_LINK_BLOCKED', 409)
      }
      if (activeOnRecord(registration, person.kind, person.id).length) {
        tickets.delete(id)
        throw new LtiLinkError('Another LMS account is already linked to this record. Ask an administrator.', 'LTI_LINK_RECORD_TAKEN', 409)
      }
      tickets.delete(id)
      return copyLink(putLink({ subject: held.subject, issuer: registration.issuer, clientId: registration.clientId, kind: person.kind, id: person.id, via: 'first-launch', status: 'active', at: now(), by: person.id }))
    },

    /** An administrator links a person who has launched (and so is waiting) to a record. Replaces a revoked link; never replaces an active one. */
    approve({ subject, kind, id, reason, actorId } = {}) {
      if (!SUBJECT.test(subject ?? '')) throw new LtiLinkError('Name the LMS person by the subject shown in the waiting list.')
      if (!['student', 'staff'].includes(kind) || !RECORD_ID.test(id ?? '')) throw new LtiLinkError('Name the record by kind (student or staff) and id.')
      if (!LINK_APPROVAL_REASONS.includes(reason)) throw new LtiLinkError(`Give one of these reasons: ${LINK_APPROVAL_REASONS.join(', ')}.`)
      const waiting = pending.find((item) => item.subject === subject) || linkOf(subject)
      if (!waiting) throw new LtiLinkError('That person has not launched and is not waiting. They must open the tool from their course first.', 'LTI_LINK_NOT_WAITING', 404)
      const registration = registrationNamed(waiting.issuer, waiting.clientId)
      if (!registration) throw new LtiLinkError('That LMS is no longer connected.', 'LTI_LINK_REGISTRATION_GONE', 409)
      if (activeFor(subject)) throw new LtiLinkError('That LMS account is already linked.', 'LTI_LINK_ALREADY', 409)
      if (!people.has(kind, id)) throw new LtiLinkError('There is no such record.', 'LTI_LINK_NO_RECORD', 404)
      if (activeOnRecord(registration, kind, id).length >= 1) throw new LtiLinkError('Another LMS account is already linked to that record at this LMS; unlink it first.', 'LTI_LINK_RECORD_TAKEN', 409)
      if (links.filter((item) => item.status === 'active' && item.kind === kind && item.id === id).length >= MAX_LINKS_PER_RECORD) throw new LtiLinkError('That record has the most links allowed.', 'LTI_LINK_RECORD_TAKEN', 409)
      return copyLink(putLink({ subject, issuer: registration.issuer, clientId: registration.clientId, kind, id, via: 'admin', status: 'active', at: now(), by: actorId, reason }))
    },

    /** An administrator ends a link. The person is blocked until an administrator links them again. */
    revoke({ subject, reason, actorId } = {}) {
      if (!SUBJECT.test(subject ?? '')) throw new LtiLinkError('Name the LMS person by their subject.')
      if (!LINK_REVOCATION_REASONS.includes(reason)) throw new LtiLinkError(`Give one of these reasons: ${LINK_REVOCATION_REASONS.join(', ')}.`)
      const link = activeFor(subject)
      if (!link) throw new LtiLinkError('There is no active link for that person.', 'LTI_LINK_NOT_FOUND', 404)
      return copyLink(putLink({ ...link, status: 'revoked', revokedAt: now(), revokedBy: actorId, revokedReason: reason }))
    },

    /** Turn trust in an LMS's own email addresses on or off. On needs the college's email domains. */
    setTrust({ issuer, clientId, enabled, domains, actorId, emailOwnershipConfirmed } = {}) {
      const registration = registrationNamed(issuer, clientId)
      if (!registration) throw new LtiLinkError('That LMS is not connected.', 'LTI_TRUST_REGISTRATION_UNKNOWN', 404)
      if (typeof enabled !== 'boolean') throw new LtiLinkError('Say whether trust is on or off.')
      const allowed = enabled ? checkTrustDomains(registration.emailDomains) : []
      const requested = enabled ? checkTrustDomains(domains) : (trustFor(registration)?.domains ?? [])
      if (enabled && requested.some((domain) => !allowed.includes(domain))) throw new LtiLinkError('Trust domains must be named on the LMS registration.', 'LTI_TRUST_DOMAIN_INVALID')
      if (enabled && emailOwnershipConfirmed !== true) throw new LtiLinkError('Confirm that the LMS prevents users from claiming an email they do not own.', 'LTI_TRUST_OWNERSHIP_REQUIRED')
      const entry = { issuer, clientId, enabled, domains: requested, emailOwnershipConfirmed: enabled, by: actorId, at: now() }
      const next = [...trust.filter((item) => !(item.issuer === issuer && item.clientId === clientId)), entry]
      save(LTI_TRUST_KEY, next)
      trust = next
      return { ...entry, domains: [...entry.domains] }
    },
    trustSetting: (registration) => { const found = registration ? trustFor(registration) : null; return found ? { ...found, domains: [...found.domains] } : { enabled: false, domains: [] } },

    /** For an administrator: the links (ids and kinds only), who is waiting, and the trust settings. */
    list() {
      prune()
      return {
        links: links.map(copyLink),
        waiting: pending.map((item) => ({ ...item })),
        trust: trust.map((item) => ({ ...item, domains: [...item.domains] })),
      }
    },
  })
}
