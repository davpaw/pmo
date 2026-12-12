/**
 * Batching hint for plan branches. Many small plan PRs cost a full CI run each, so a plan branch that adds a single step
 * to an epic another open plan PR already adds steps to is told to batch them. A hint only: it never fails a check.
 * Pure and browser-safe.
 */

const stepIds = (plan) => new Set((plan?.workstreams ?? []).flatMap((w) => w.epics ?? []).flatMap((e) => e.steps ?? []).map((s) => s.id))
const epicOf = (id) => id.split('.').slice(0, 2).join('.')

export const BATCHING_TIP = 'tip: batch related steps into one plan PR (add them all on this branch) instead of one small plan PR per step.'

/**
 * @param {{ basePlan: object, plan: object, pullRequests: object|null }} input pullRequests is the normalized PR state
 * @returns {string[]} notes, empty when nothing needs saying
 */
export const batchingNotes = ({ basePlan, plan, pullRequests }) => {
  const before = stepIds(basePlan)
  const added = [...stepIds(plan)].filter((id) => !before.has(id))
  if (added.length !== 1) return []
  const epic = epicOf(added[0])
  const others = (pullRequests?.pullRequests ?? []).filter((pr) =>
    pr.kind === 'plan' && pr.state === 'OPEN' && !pr.draft
    && pr.blocks.some((b) => b.proposed && epicOf(b.id) === epic)
    && !pr.blocks.some((b) => added.includes(b.id)))
  if (others.length === 0) return []
  return [`warning: this plan branch adds one step (${added[0]}) to epic ${epic}, and open plan PR ${others.map((pr) => `#${pr.number}`).join(', ')} already add${others.length === 1 ? 's' : ''} steps to it. Consider batching them into one plan PR.`]
}
