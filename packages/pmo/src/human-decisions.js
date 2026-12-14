import { isOpen } from './schema.js'
import { prResolved, prStateFresh } from './pull-requests.js'

/** One current approved index drives both summaries; proposals never become approved steps. */
export const humanDecisions = index => ({
  steps: [...index.steps.values()].filter(({ step }) => isOpen(step) && (step.kind === 'decision' || step.questions?.some(q => q.blocking))).map(({ id, step }) => ({ id, title: step.title, questions: (step.questions || []).filter(q => q.blocking) })),
  pullRequests: (index.pullRequests?.pullRequests || []).filter(pr => pr.kind === 'plan' && !prResolved(pr, index.pullRequests, index.prNow)).sort((a, b) => b.number - a.number),
  trackingFresh: prStateFresh(index.pullRequests, index.prNow),
  checkedAt: index.pullRequests?.checkedAt,
})
