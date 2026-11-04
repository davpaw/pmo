import { controlsFor, refOf } from './inbox.js'

/**
 * SMS and voice front door. The same Intent and Proposal objects as the web:
 * free text goes to the desk, and decisions are commands against a proposal
 * reference. A decision never takes effect on the command alone; it starts a
 * step-up challenge, and only the verified code completes it.
 *
 * `directory` maps a sender (phone number or voice identity) to an approver:
 * `{ [from]: { kind: 'person', id, role, roles } }`. Sender identity is a weak
 * factor, which is exactly why the code is required.
 */
const SMS_LIMIT = 320
const clip = (text) => (text.length > SMS_LIMIT ? `${text.slice(0, SMS_LIMIT - 1)}…` : text)

const DECISIONS = Object.freeze({ approve: 'approve', yes: 'approve', reject: 'reject', decline: 'reject', no: 'reject' })
const REASONS = Object.freeze({
  expired: 'That code has expired. Send the command again for a new one.',
  locked: 'Too many wrong codes. Send the command again for a new one.',
  unknown: 'That confirmation is no longer valid. Send the command again.',
  used: 'That code was already used. Send the command again for a new one.',
})

export const createChannelGateway = ({ desk, proposals, stepUp, directory = {}, effectNotice = () => null } = {}) => {
  const resolve = (actor, ref) => {
    const waiting = [...new Set(proposals.approvalQueue({ role: actor.role }).map((task) => task.proposalId))]
    const matches = waiting.filter((id) => refOf(id).startsWith(String(ref).toLowerCase()))
    return matches.length === 1 ? { id: matches[0] } : { error: matches.length ? `More than one request starts with ${ref}; use more characters.` : `No request of yours starts with ${ref}.` }
  }

  const reply = (channel, text, extra = {}) => ({ channel, reply: channel === 'sms' ? clip(text) : text, ...extra })

  return {
    async receive({ channel = 'sms', from, text = '' } = {}) {
      const actor = directory[from]
      if (!actor) return reply(channel, 'This number is not registered for approvals.', { ok: false, code: 'UNKNOWN_SENDER' })
      const message = String(text).trim()

      const code = message.match(/^code\s+(\d{4,10})\b/i)
      if (code) {
        const pending = stepUp.active({ actorId: actor.id })
        if (!pending) return reply(channel, 'No confirmation is waiting. Send APPROVE or REJECT with a reference first.', { ok: false, code: 'NO_CHALLENGE' })
        const check = stepUp.verify({ challengeId: pending.challengeId, code: code[1] })
        if (!check.verified) {
          return reply(channel, check.reason === 'mismatch' ? `That code is not right. ${check.attemptsLeft} tries left.` : REASONS[check.reason], { ok: false, code: 'STEP_UP_FAILED' })
        }
        const result = await desk.decide({ proposalId: pending.proposalId, action: pending.action, actor, rationale: pending.pending?.rationale, channel, stepUpToken: check.token })
        return reply(channel, result.ok ? `Done: ${refOf(pending.proposalId)} ${pending.action === 'approve' ? 'approved' : 'declined'}.` : result.message, result)
      }

      const decision = message.match(/^(approve|yes|reject|decline|no)\s+([a-z0-9]{3,})\s*(.*)$/i)
      if (decision) {
        const action = DECISIONS[decision[1].toLowerCase()]
        const found = resolve(actor, decision[2])
        if (found.error) return reply(channel, found.error, { ok: false, code: 'NOT_FOUND' })
        const control = controlsFor(proposals.get(found.id), actor)[action]
        if (!control.enabled) return reply(channel, control.reason, { ok: false, code: 'NOT_ALLOWED' })
        const rationale = decision[3].trim()
        if (!rationale) return reply(channel, `Add a reason: ${decision[1].toUpperCase()} ${decision[2]} <reason>.`, { ok: false, code: 'RATIONALE_REQUIRED' })
        const challenge = await stepUp.issue({ actorId: actor.id, proposalId: found.id, action, channel, pending: { rationale }, destination: from, language: actor.language || null })
        if (!challenge.ok) return reply(channel, 'We could not send a confirmation code, so nothing was approved. Try again shortly.', { ok: false, code: 'STEP_UP_UNAVAILABLE' })
        const head = `Confirm ${action} for ${refOf(found.id)}:`
        const tail = `reply CODE <digits> using the code sent to your registered device. It expires at ${challenge.expiresAt.slice(11, 16)} UTC.`
        // Only approving does what the notice says. It is shortened, never the instruction after it, to fit a text message.
        const notice = action === 'approve' ? effectNotice(proposals.get(found.id)) : null
        const room = SMS_LIMIT - head.length - tail.length - 2
        const said = !notice ? '' : channel === 'sms' && notice.length > room ? `${notice.slice(0, Math.max(0, room - 1))}…` : notice
        return reply(channel, [head, said, tail].filter(Boolean).join(' '), { ok: true, challenge: { challengeId: challenge.challengeId, expiresAt: challenge.expiresAt } })
      }

      if (/^(inbox|queue|pending)\b/i.test(message)) return reply(channel, desk.inboxSummary(actor).message, { ok: true })

      const result = await desk.submit({ utterance: message, subject: { id: actor.id, role: actor.role, roles: actor.roles }, channel })
      return reply(channel, result.message, { ok: result.kind !== 'error', result })
    },
  }
}
