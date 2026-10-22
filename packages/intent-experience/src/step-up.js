import { sha256Hex } from '@highered/demo-state'
import { createEvent } from '../../../src/contracts/event.js'

/**
 * Step-up for approvals that arrive over SMS or voice.
 *
 * A challenge is bound to one actor, one proposal, and one action, so a code
 * issued for approving A cannot approve B or reject A. The code is delivered
 * out of band through `deliver` (the seam a real SMSAuth service plugs into);
 * it is never returned to the caller that asked for it. Codes expire, lock
 * after `maxAttempts` wrong guesses, and verification yields a one-use token.
 *
 * `deliver` may be asynchronous and may answer `{ ok: false, reason }` or
 * throw. Either way the challenge is withdrawn and `issue` answers
 * `{ ok: false }`, so a provider outage denies the decision instead of letting
 * it through. With no `deliver` the code goes nowhere, which suits the local
 * demo only.
 *
 * Every issue, delivery failure, verification and rejected code is appended to
 * `audit` when one is given. Entries name the challenge, actor, proposal,
 * action and channel; never the code, and never the destination.
 */
const defaultCode = (length) => {
  const values = globalThis.crypto.getRandomValues(new Uint32Array(length))
  return Array.from(values, (value) => value % 10).join('')
}

const sameText = (left, right) => {
  if (left.length !== right.length) return false
  let diff = 0
  for (let index = 0; index < left.length; index += 1) diff |= left.charCodeAt(index) ^ right.charCodeAt(index)
  return diff === 0
}

export const createStepUp = ({
  now = () => new Date().toISOString(),
  ttlMs = 5 * 60 * 1000,
  maxAttempts = 3,
  codeLength = 6,
  randomCode = defaultCode,
  deliver = () => {},
  audit = null,
} = {}) => {
  const challenges = new Map()
  const tokens = new Map()
  const expired = (item) => Date.parse(now()) >= Date.parse(item.expiresAt)
  const digest = (challengeId, code) => sha256Hex(`${challengeId}:${code}`)
  const record = (type, item, extra = {}) => audit?.append({
    event: createEvent({
      type,
      entityRefs: item.proposalId ? [{ type: 'proposal', id: item.proposalId }] : [],
      actor: item.actorId ? { kind: 'person', id: item.actorId } : { kind: 'system', id: 'step-up' },
      at: now(),
      causedBy: item.proposalId ? { proposalId: item.proposalId } : null,
      payload: { challengeId: String(item.challengeId ?? '').slice(0, 80), action: item.action ?? null, channel: item.channel ?? null, ...extra },
    }),
  })

  return {
    /**
     * Start a challenge and send its code. `pending` is whatever the caller wants back once it is
     * verified; `destination` and `language` go to `deliver` only and are never kept.
     * Answers `{ ok: false, reason }` when the code could not be sent.
     */
    async issue({ actorId, proposalId, action, channel, pending = null, destination = null, language = null } = {}) {
      if (!actorId || !proposalId || !action) throw new Error('A step-up challenge needs an actor, a proposal, and an action.')
      const challengeId = `stepup-${globalThis.crypto.randomUUID()}`
      const code = randomCode(codeLength)
      const issuedAt = now()
      const expiresAt = new Date(Date.parse(issuedAt) + ttlMs).toISOString()
      const challenge = { challengeId, actorId, proposalId, action, channel, pending, issuedAt, expiresAt, attempts: 0, hash: digest(challengeId, code), state: 'open' }
      challenges.set(challengeId, challenge)
      let sent
      try {
        sent = await deliver({ actorId, channel, code, challengeId, expiresAt, destination, language })
      } catch {
        sent = { ok: false, reason: 'provider_error' }
      }
      if (sent && sent.ok === false) {
        challenges.delete(challengeId)
        record('step_up.delivery_failed', challenge, { reason: String(sent.reason || 'delivery_failed').slice(0, 60) })
        return { ok: false, reason: 'delivery_failed' }
      }
      record('step_up.issued', challenge)
      return { ok: true, challengeId, expiresAt, channel }
    },

    /** The newest open challenge for an actor, for "reply CODE 123456" flows. */
    active({ actorId } = {}) {
      const open = [...challenges.values()].filter((item) => item.actorId === actorId && item.state === 'open' && !expired(item))
      const latest = open.sort((left, right) => right.issuedAt.localeCompare(left.issuedAt))[0]
      return latest ? { challengeId: latest.challengeId, proposalId: latest.proposalId, action: latest.action, pending: latest.pending, expiresAt: latest.expiresAt } : null
    },

    verify({ challengeId, code } = {}) {
      const challenge = challenges.get(challengeId)
      if (!challenge) {
        record('step_up.code_rejected', { challengeId }, { reason: 'unknown' })
        return { verified: false, reason: 'unknown' }
      }
      if (challenge.state !== 'open') {
        const reason = challenge.state === 'verified' ? 'used' : challenge.state
        record('step_up.code_rejected', challenge, { reason })
        return { verified: false, reason }
      }
      if (expired(challenge)) {
        challenge.state = 'expired'
        record('step_up.code_rejected', challenge, { reason: 'expired' })
        return { verified: false, reason: 'expired' }
      }
      challenge.attempts += 1
      if (!sameText(challenge.hash, digest(challengeId, String(code ?? '').trim()))) {
        if (challenge.attempts >= maxAttempts) challenge.state = 'locked'
        const reason = challenge.state === 'locked' ? 'locked' : 'mismatch'
        record('step_up.code_rejected', challenge, { reason, attempts: challenge.attempts })
        return { verified: false, reason, attemptsLeft: Math.max(0, maxAttempts - challenge.attempts) }
      }
      record('step_up.verified', challenge)
      challenge.state = 'verified'
      const token = `token-${globalThis.crypto.randomUUID()}`
      tokens.set(token, { actorId: challenge.actorId, proposalId: challenge.proposalId, action: challenge.action, channel: challenge.channel, challengeId, expiresAt: challenge.expiresAt })
      return { verified: true, token, pending: challenge.pending }
    },

    /** Spend a token. True once, and only for the actor, proposal, and action it was issued for. */
    consume({ token, actorId, proposalId, action } = {}) {
      const grant = tokens.get(token)
      if (!grant) {
        record('step_up.token_rejected', { actorId, proposalId, action }, { reason: 'unknown' })
        return false
      }
      tokens.delete(token)
      if (grant.actorId !== actorId || grant.proposalId !== proposalId || grant.action !== action) {
        record('step_up.token_rejected', grant, { reason: 'mismatch' })
        return false
      }
      if (expired(grant)) {
        record('step_up.token_rejected', grant, { reason: 'expired' })
        return false
      }
      return true
    },
  }
}

export const STEP_UP_CHANNELS = Object.freeze(['sms', 'voice'])
