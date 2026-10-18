import { ProposalError } from '@highered/proposals'
import { requestCapacityReview, requestProgramChange } from '@highered/agent-runtime'
import { createIntent } from '../../../src/contracts/intent.js'
import { DEFAULT_PROGRAMS, STAFF_ROLES, interpretUtterance } from './interpret.js'
import { ADJUSTABLE_FIELDS, buildInbox, buildProposalCard, controlsFor, refOf } from './inbox.js'
import { STEP_UP_CHANNELS } from './step-up.js'

/**
 * The intent desk: one place that turns what someone says, on any channel,
 * into the same Intent and Proposal objects, and that records what approvers
 * decide. It owns no business rules. Agents prepare, the proposal service and
 * policy decide, and every decision lands in the service's audit trail.
 */
const ROLE_LABEL = Object.freeze({
  advisor: 'your advisor',
  registrar: 'the registrar',
  financial_aid_reviewer: 'financial aid',
  'institution-admin': 'an administrator',
})
const STATUS_LABEL = Object.freeze({
  drafted: 'being prepared', policy_checked: 'being prepared', simulated: 'being prepared',
  awaiting_approval: 'waiting for approval', approved: 'approved', executed: 'done', observed: 'done and checked',
  rejected: 'declined', expired: 'expired', rolled_back: 'undone',
})

const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`)
const fail = (code, message) => ({ ok: false, code, message })

const waitingOn = (proposal) => [...new Set((proposal.approvalTasks || []).filter((task) => task.status === 'open').map((task) => ROLE_LABEL[task.escalatedTo || task.role] || task.role))]

export const actorFromSubject = (subject = {}) => ({
  kind: 'person',
  id: subject.id,
  role: subject.role || (subject.roles || []).find((role) => STAFF_ROLES.includes(role) && role !== 'staff') || (subject.roles || [])[0],
  roles: [...(subject.roles || [])],
})

export const createIntentDesk = ({
  runtime, proposals, simulator = null, simulationContext = {}, metrics = null, stepUp = null, executor = null,
  programs = DEFAULT_PROGRAMS, now = () => new Date().toISOString(), onChange = () => {},
} = {}) => {
  const complete = (task, via, actorId, channel) => metrics?.record({ task, via, actorId, channel })

  const prepared = (proposal, lead) => {
    const waiting = waitingOn(proposal)
    const concern = proposal.simulation?.violations?.[0]?.message
    return [
      lead,
      proposal.status === 'awaiting_approval' && waiting.length ? `It needs approval from ${list(waiting)} before anything changes.` : '',
      concern ? `Heads up: ${concern}` : '',
      `Reference ${refOf(proposal.id)}.`,
    ].filter(Boolean).join(' ')
  }

  const inboxSummary = (actor) => {
    const inbox = buildInbox({ proposals, actor, now: now() })
    if (inbox.empty) return { inbox, message: 'Nothing needs your decision right now.' }
    const top = inbox.items.slice(0, 3).map((card) => `${card.ref} ${card.title}${card.urgency.violations || card.urgency.overdue || card.urgency.escalated ? ' (needs attention)' : ''}`)
    return { inbox, message: `${inbox.counts.needsDecision} need your decision, ${inbox.counts.exceptions} flagged: ${top.join('; ')}.` }
  }

  const desk = {
    interpret: (utterance, subject) => interpretUtterance({ utterance, subject, programs }),

    /**
     * @param {{ utterance: string, subject: { id: string, roles?: string[] }, channel?: string, answer?: (input: object) => string | Promise<string> }} request
     *   `answer` handles anything that is a question rather than a request; the desk does not answer questions itself.
     */
    async submit({ utterance, subject, channel = 'web', answer = null } = {}) {
      const reading = desk.interpret(utterance, subject)
      try {
        if (reading.kind === 'clarify') return { kind: 'clarify', reading, message: reading.question }

        if (reading.kind === 'program-change') {
          const { intent, proposal } = await requestProgramChange({
            runtime, proposals, studentId: subject.id, toProgramId: reading.toProgramId, deadline: reading.deadline,
            utterance, channel, subject: { id: subject.id, roles: subject.roles || ['student'] }, simulator, simulationContext,
          })
          complete('program-change.request', 'intent', subject.id, channel)
          onChange()
          return { kind: 'program-change', reading, intent, proposal, message: prepared(proposal, `I prepared a request to switch to ${reading.programLabel} and graduate by ${reading.deadline}.`) }
        }

        if (reading.kind === 'status') {
          const items = proposals.list().filter((proposal) => proposal.intent.subject.id === subject.id)
            .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
            .map((proposal) => ({ ref: refOf(proposal.id), id: proposal.id, title: buildProposalCard(proposal).title, status: proposal.status, waitingOn: waitingOn(proposal) }))
          complete('status.check', 'intent', subject.id, channel)
          return {
            kind: 'status', reading, items,
            message: items.length
              ? items.slice(0, 3).map((item) => `${item.ref} ${item.title}: ${STATUS_LABEL[item.status]}${item.status === 'awaiting_approval' && item.waitingOn.length ? ` (${list(item.waitingOn)})` : ''}`).join('; ') + '.'
              : 'You have no open requests.',
          }
        }

        if (reading.kind === 'inbox') {
          const { inbox, message } = inboxSummary(actorFromSubject(subject))
          complete('inbox.review', 'intent', subject.id, channel)
          return { kind: 'inbox', reading, inbox, message }
        }

        if (reading.kind === 'capacity-review') {
          const open = proposals.list({ status: 'awaiting_approval' }).find((proposal) => proposal.intent.subject.id === 'capacity-monitor')
          const result = open ? { proposal: open, findings: null } : await requestCapacityReview({ runtime, proposals, simulator, simulationContext, utterance })
          complete('capacity.review', 'intent', subject.id, channel)
          if (!result.proposal) return { kind: 'capacity-review', reading, proposal: null, message: 'Every student in the cohort is on track; there is nothing to propose.' }
          onChange()
          const capacity = result.proposal.simulation?.impacts?.capacity
          const lead = capacity
            ? `${open ? 'A capacity proposal is already waiting' : 'I prepared a capacity proposal'}: opening ${capacity.sectionsOpened} section${capacity.sectionsOpened === 1 ? '' : 's'} takes at-risk students from ${capacity.atRiskBefore} to ${capacity.atRiskAfter}.`
            : 'I prepared a capacity proposal.'
          return { kind: 'capacity-review', reading, proposal: result.proposal, message: prepared(result.proposal, lead) }
        }

        if (answer) {
          const message = await answer({ utterance, subject, channel })
          complete('question.answer', 'intent', subject.id, channel)
          return { kind: 'answer', reading, message }
        }
        return { kind: 'answer', reading, message: 'I can prepare requests, check their status, and list what needs your decision. Try "Switch me to computer science and graduate by May 2029".' }
      } catch (error) {
        if (error instanceof Error) return { kind: 'error', reading, message: error.message }
        throw error
      }
    },

    inbox: (actor) => buildInbox({ proposals, actor, now: now() }),
    inboxSummary,
    card: (proposalId, actor) => buildProposalCard(proposals.get(proposalId), { actor, now: now() }),

    /** Approve, reject, or modify as a person. SMS and voice need a verified step-up token for this proposal and action. */
    async decide({ proposalId, action, actor, rationale = '', channel = 'web', stepUpToken = null, changes = [] } = {}) {
      try {
        if (!['approve', 'reject', 'modify'].includes(action)) return fail('UNKNOWN_ACTION', `Unknown action ${action}.`)
        const proposal = proposals.get(proposalId)
        const control = controlsFor(proposal, actor)[action]
        if (!control.enabled) return fail('NOT_ALLOWED', control.reason)
        if (!String(rationale).trim()) return fail('RATIONALE_REQUIRED', `Record a rationale to ${action}.`)
        if (STEP_UP_CHANNELS.includes(channel) && !stepUp?.consume({ token: stepUpToken, actorId: actor.id, proposalId, action })) {
          return fail('STEP_UP_REQUIRED', 'Confirm with the code we sent you before this takes effect.')
        }
        if (action === 'modify') return await desk.modify({ proposalId, actor, rationale, changes, channel })
        const updated = action === 'approve' ? proposals.approve(proposalId, { actor, rationale }) : proposals.reject(proposalId, { actor, rationale })
        complete(action === 'approve' ? 'proposal.approve' : 'proposal.reject', 'inbox', actor.id, channel)
        onChange()
        return { ok: true, action, proposal: updated, card: buildProposalCard(updated, { actor, now: now() }) }
      } catch (error) {
        if (error instanceof ProposalError) return fail(error.code, error.message)
        throw error
      }
    },

    /**
     * An approver changes an allowed field. The original is declined as
     * "adjusted" and a revised proposal goes back through policy and
     * simulation; approvals on the original never carry over.
     */
    async modify({ proposalId, actor, rationale, changes = [], channel = 'web' }) {
      const original = proposals.get(proposalId)
      if (!changes.length) return fail('NO_CHANGES', 'Choose what to change.')
      const steps = JSON.parse(JSON.stringify(original.steps))
      for (const { stepIndex, field, value } of changes) {
        const step = steps[stepIndex]
        const limits = step && ADJUSTABLE_FIELDS[step.workUnitId]?.[field]
        if (!limits) return fail('NOT_ADJUSTABLE', `${field} cannot be changed on step ${stepIndex + 1}.`)
        const number = Number(value)
        if (!Number.isInteger(number) || number < limits.min || number > limits.max) return fail('INVALID_CHANGE', `${limits.label} must be a whole number from ${limits.min} to ${limits.max}.`)
        step.payload[field] = number
        step.summary = `${step.summary || step.workUnitId} (adjusted by ${actor.id}: ${limits.label.toLowerCase()} ${number})`
      }
      const intent = createIntent({
        subject: original.intent.subject, channel, utterance: rationale, createdAt: now(),
        goal: `Adjust proposal ${refOf(original.id)}: ${changes.map(({ field, value }) => `${field} ${value}`).join(', ')}`,
        constraints: [{ kind: 'requirement', key: 'replaces', value: original.id }],
        targetEntities: original.intent.targetEntities, consentScopes: original.intent.consentScopes,
      })
      const draft = proposals.draft({
        intent, agentId: original.agentId, steps, rationale: `${original.rationale} Adjusted by ${actor.id}: ${rationale}`,
        citations: original.citations, facts: original.facts, handoffs: original.handoffs,
      })
      proposals.checkPolicy(draft.id)
      let revised = proposals.get(draft.id)
      if (simulator && revised.status === 'policy_checked') {
        proposals.simulate(draft.id, simulator.simulate(revised, simulationContext))
        revised = proposals.get(draft.id)
      }
      if (['policy_checked', 'simulated'].includes(revised.status) && revised.decision.outcome === 'require_approval') revised = proposals.submitForApproval(draft.id)
      proposals.reject(original.id, { actor, rationale: `Adjusted: replaced by ${refOf(revised.id)}. ${rationale}` })
      complete('proposal.modify', 'inbox', actor.id, channel)
      onChange()
      return { ok: true, action: 'modify', replaced: original.id, proposal: revised, card: buildProposalCard(revised, { actor, now: now() }) }
    },

    /** Execute an approved proposal through the proposal service's gate. */
    async run({ proposalId, actor, channel = 'web', stepUpToken = null } = {}) {
      try {
        if (!executor) return fail('NO_EXECUTOR', 'Nothing is connected to carry this out.')
        if (STEP_UP_CHANNELS.includes(channel) && !stepUp?.consume({ token: stepUpToken, actorId: actor.id, proposalId, action: 'run' })) {
          return fail('STEP_UP_REQUIRED', 'Confirm with the code we sent you before this takes effect.')
        }
        const updated = await proposals.execute(proposalId, {
          actor,
          // The demo asserts step-up on the web; SMS and voice proved it above.
          session: { authenticated: true, subjectId: actor.id, roles: actor.roles, scopes: ['highered:*'], stepUpVerified: true },
          executor,
        })
        onChange()
        return { ok: true, action: 'run', proposal: updated, card: buildProposalCard(updated, { actor, now: now() }) }
      } catch (error) {
        if (error instanceof ProposalError) return fail(error.code, error.message)
        throw error
      }
    },
  }
  return desk
}
