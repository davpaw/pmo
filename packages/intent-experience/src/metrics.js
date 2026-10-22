/**
 * Screens avoided.
 *
 * Each completed task is recorded with how it was completed: through the
 * intent bar, through the inbox, or by walking module screens. A task done
 * through the intent bar or inbox uses one surface; the baseline says how many
 * module screens the same task takes today.
 *
 * The baselines are working assumptions taken from the current module
 * workspaces, not measurements. When module workspaces record
 * `experience.module_workspace_opened` events, the baseline for a task is the
 * mean number of screens people actually used for it, and the summary says how
 * much of the number is recorded and how much is still an estimate.
 */
import { MODULE_WORKSPACE_OPENED } from '@highered/demo-state'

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

const round1 = (value) => Math.round(value * 10) / 10

/**
 * @param {{ storage?: object | null, key?: string, now?: () => string, events?: (() => object[]) | null }} [options]
 * `events` returns the event envelopes to read; only module-workspace events are used.
 */
export const createScreensMetric = ({ storage = null, key = 'highered-screens-avoided-v1', now = () => new Date().toISOString(), events = null } = {}) => {
  let entries = []
  try { entries = JSON.parse(storage?.getItem(key) || '[]') } catch { entries = [] }
  const save = () => { try { storage?.setItem(key, JSON.stringify(entries.slice(-500))) } catch { /* presentational */ } }

  /** Recorded module visits, oldest first, as completions through the module route. */
  const recordedVisits = () => {
    let list = []
    try { list = events ? events() : [] } catch { list = [] }
    return list
      .filter((event) => event?.type === MODULE_WORKSPACE_OPENED && event.payload?.task)
      .map((event) => ({ task: event.payload.task, via: 'module', actorId: event.actor?.id || null, channel: 'web', used: Math.max(1, Number(event.payload.screensUsed) || 1), at: event.at }))
  }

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
      const visits = recordedVisits()
      const observed = new Map()
      for (const visit of visits) {
        const seen = observed.get(visit.task) || { total: 0, count: 0 }
        observed.set(visit.task, { total: seen.total + visit.used, count: seen.count + 1 })
      }
      const recordedBaseline = (task) => (observed.has(task) ? round1(observed.get(task).total / observed.get(task).count) : null)
      // a task's baseline is what people were seen using when that is known, else the estimate
      const counted = [
        ...entries.map((entry) => {
          // walking module screens is the baseline itself: it avoids nothing and is measured
          if (entry.via === 'module') return { ...entry, baseline: entry.used, recorded: true }
          const recorded = recordedBaseline(entry.task)
          return { ...entry, baseline: recorded ?? entry.baseline, recorded: recorded !== null }
        }),
        ...visits.map((visit) => ({ ...visit, baseline: visit.used, recorded: true })),
      ]
      const byRoute = Object.fromEntries(COMPLETION_ROUTES.map((route) => [route, counted.filter((entry) => entry.via === route).length]))
      const baselineScreens = round1(counted.reduce((total, entry) => total + entry.baseline, 0))
      const screensUsed = counted.reduce((total, entry) => total + entry.used, 0)
      const screensAvoided = round1(baselineScreens - screensUsed)
      const recordedTasks = counted.filter((entry) => entry.recorded).length
      return {
        tasks: counted.length,
        byRoute,
        intentShare: counted.length ? (byRoute.intent + byRoute.inbox) / counted.length : 0,
        baselineScreens,
        screensUsed,
        screensAvoided,
        avoidedShare: baselineScreens ? screensAvoided / baselineScreens : 0,
        recordedTasks,
        estimatedTasks: counted.length - recordedTasks,
        // recorded: every baseline comes from events; mixed: some do; estimated: none do
        basis: counted.length && recordedTasks === counted.length ? 'recorded' : recordedTasks ? 'mixed' : 'estimated',
      }
    },
    reset() { entries = []; save() },
  }
}
