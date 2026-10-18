import { AgentRuntimeError } from './errors.js'
import { mergeFragment } from './runtime.js'

/**
 * Turn a fragment tree into a draft proposal.
 *
 * The proposal is filed under the agent at the root; steps that other agents
 * prepared travel with the hand-offs that produced them, and the proposal
 * service re-checks every one against the registry. A proposal with no steps
 * or no evidence is refused here, before it reaches an approver.
 *
 * @param {{ draft: Function }} options.proposals a proposal service
 */
export const proposeFromFragment = ({ proposals, intent, fragment, facts = {} } = {}) => {
  const merged = mergeFragment(fragment)
  if (!merged.steps.length) throw new AgentRuntimeError('NO_STEPS', `${fragment.agentId} prepared nothing to propose.`)
  if (!merged.citations.length) throw new AgentRuntimeError('CITATIONS_REQUIRED', 'A proposal must cite the evidence it rests on.')
  return {
    proposal: proposals.draft({
      intent,
      agentId: merged.agentId,
      steps: merged.steps,
      rationale: merged.rationale,
      citations: merged.citations,
      facts,
      handoffs: merged.handoffs,
    }),
    merged,
  }
}
