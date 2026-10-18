/**
 * Screens avoided.
 *
 * Each completed task is recorded with how it was completed: through the
 * intent bar, through the inbox, or by walking module screens. A task done
 * through the intent bar or inbox uses one surface; the baseline says how many
 * module screens the same task takes today.
 *
 * The baselines are working assumptions taken from the current module
 * workspaces, not measurements. Replace them with telemetry before quoting the
 * number outside the team.
 */
export const SCREEN_BASELINES = Object.freeze({
  'program-change.request': 4,
  'status.check': 2,
  'question.answer': 2,
  'inbox.review': 3,
  'proposal.approve': 3,
  'proposal.reject': 2,
  'proposal.modify': 4,
  'capacity.review': 5,
  'metrics.review': 3,
})
const DEFAULT_BASELINE = 3

export const COMPLETION_ROUTES = Object.freeze(['intent', 'inbox', 'module'])

export const createScreensMetric = ({ storage = null, key = 'highered-screens-avoided-v1', now = () => new Date().toISOString() } = {}) => {
  let entries = []
  try { entries = JSON.parse(storage?.getItem(key) || '[]') } catch { entries = [] }
  const save = () => { try { storage?.setItem(key, JSON.stringify(entries.slice(-500))) } catch { /* presentational */ } }

  return {
    /**
     * @param {{ task: string, via: 'intent' | 'inbox' | 'module', actorId?: string, channel?: string, screensUsed?: number }} completion
     */
    record({ task, via, actorId = null, channel = 'web', screensUsed = 1 } = {}) {
      if (!task || !COMPLETION_ROUTES.includes(via)) throw new Error('A completion needs a task and a route of intent, inbox, or module.')
      const baseline = SCREEN_BASELINES[task] ?? DEFAULT_BASELINE
      const used = via === 'module' ? Math.max(baseline, screensUsed) : Math.max(1, screensUsed)
      entries.push({ task, via, actorId, channel, baseline, used, at: now() })
      save()
    },
    entries: () => entries.map((entry) => ({ ...entry })),
    summary() {
      const byRoute = Object.fromEntries(COMPLETION_ROUTES.map((route) => [route, entries.filter((entry) => entry.via === route).length]))
      const baselineScreens = entries.reduce((total, entry) => total + entry.baseline, 0)
      const screensUsed = entries.reduce((total, entry) => total + entry.used, 0)
      const screensAvoided = baselineScreens - screensUsed
      return {
        tasks: entries.length,
        byRoute,
        intentShare: entries.length ? (byRoute.intent + byRoute.inbox) / entries.length : 0,
        baselineScreens,
        screensUsed,
        screensAvoided,
        avoidedShare: baselineScreens ? screensAvoided / baselineScreens : 0,
      }
    },
    reset() { entries = []; save() },
  }
}
