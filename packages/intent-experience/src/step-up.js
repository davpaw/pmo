import { sha256Hex } from '@highered/demo-state'

/**
 * Step-up for approvals that arrive over SMS or voice.
 *
 * A challenge is bound to one actor, one proposal, and one action, so a code
 * issued for approving A cannot approve B or reject A. The code is delivered
 * out of band through `deliver` (the seam a real SMSAuth service plugs into);
 * it is never returned to the caller that asked for it. Codes expire, lock
 * after `maxAttempts` wrong guesses, and verification yields a one-use token.
 *
 * This is a stand-in: nothing here talks to a carrier, and a token proves only
 * that the holder of the delivery channel answered.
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
} = {}) => {
  const challenges = new Map()
  const tokens = new Map()
  const expired = (item) => Date.parse(now()) >= Date.parse(item.expiresAt)
  const digest = (challengeId, code) => sha256Hex(`${challengeId}:${code}`)

  return {
    /** Start a challenge. `pending` is whatever the caller wants back once it is verified. */
    issue({ actorId, proposalId, action, channel, pending = null } = {}) {
      if (!actorId || !proposalId || !action) throw new Error('A step-up challenge needs an actor, a proposal, and an action.')
      const challengeId = `stepup-${globalThis.crypto.randomUUID()}`
      const code = randomCode(codeLength)
      const issuedAt = now()
      const expiresAt = new Date(Date.parse(issuedAt) + ttlMs).toISOString()
      challenges.set(challengeId, { challengeId, actorId, proposalId, action, channel, pending, issuedAt, expiresAt, attempts: 0, hash: digest(challengeId, code), state: 'open' })
      deliver({ actorId, channel, code, challengeId, expiresAt })
      return { challengeId, expiresAt, channel }
    },

    /** The newest open challenge for an actor, for "reply CODE 123456" flows. */
    active({ actorId } = {}) {
      const open = [...challenges.values()].filter((item) => item.actorId === actorId && item.state === 'open' && !expired(item))
      const latest = open.sort((left, right) => right.issuedAt.localeCompare(left.issuedAt))[0]
      return latest ? { challengeId: latest.challengeId, proposalId: latest.proposalId, action: latest.action, pending: latest.pending, expiresAt: latest.expiresAt } : null
    },

    verify({ challengeId, code } = {}) {
      const challenge = challenges.get(challengeId)
      if (!challenge || challenge.state !== 'open') return { verified: false, reason: 'unknown' }
      if (expired(challenge)) { challenge.state = 'expired'; return { verified: false, reason: 'expired' } }
      challenge.attempts += 1
      if (!sameText(challenge.hash, digest(challengeId, String(code ?? '').trim()))) {
        if (challenge.attempts >= maxAttempts) challenge.state = 'locked'
        return { verified: false, reason: challenge.state === 'locked' ? 'locked' : 'mismatch', attemptsLeft: Math.max(0, maxAttempts - challenge.attempts) }
      }
      challenge.state = 'verified'
      const token = `token-${globalThis.crypto.randomUUID()}`
      tokens.set(token, { actorId: challenge.actorId, proposalId: challenge.proposalId, action: challenge.action, expiresAt: challenge.expiresAt })
      return { verified: true, token, pending: challenge.pending }
    },

    /** Spend a token. True once, and only for the actor, proposal, and action it was issued for. */
    consume({ token, actorId, proposalId, action } = {}) {
      const grant = tokens.get(token)
      if (!grant) return false
      tokens.delete(token)
      return grant.actorId === actorId && grant.proposalId === proposalId && grant.action === action && !expired(grant)
    },
  }
}

export const STEP_UP_CHANNELS = Object.freeze(['sms', 'voice'])
