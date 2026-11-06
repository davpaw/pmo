/**
 * The platform's host for saved reports. The reports package owns what a report is and when one is due; this keeps the
 * library and the metric registry across a restart, hands operations to them, and wakes the runner on a timer.
 *
 * The reports module is passed in, not imported, so this package depends on no domain package. Nothing here decides
 * who may do what: the API checks roles and consent before it calls, and the library keeps its own rules (an author
 * cannot approve their own report, a steward decides a metric, a version is checked against its fingerprint and seal).
 *
 * The stored snapshot is read at startup and an unreadable one stops the server: a library that silently started empty
 * would forget every published report and its recipients.
 */
export const REPORTS_STATE_KEY = 'reports-library-v1'
export const REPORTS_STATE_SCHEMA = 'highered.reports-state.v1'
export const DEFAULT_SCHEDULER_INTERVAL_MS = 60 * 1000

export const REPORT_ACTION_WORK_UNITS = Object.freeze(['highered.reports.report-build', 'highered.reports.report-subscription'])

const refused = (result) => Object.assign(new Error(result.errors?.[0] || 'The report action was refused.'), { code: result.code === 'storage_unavailable' ? 'REPORT_STORE_UNAVAILABLE' : 'REPORT_REFUSED' })

/**
 * What runs after the proposal gate has approved a report step. Publishing needs the approval of a data steward recorded
 * on the proposal, and the library still refuses the author's own approval. Subscribing is the person's own act.
 */
export const createReportActionHandlers = ({ host } = {}) => Object.freeze({
  'highered.reports.report-build': ({ proposal, step }) => {
    if (proposal?.status !== 'approved') throw Object.assign(new Error('Only an approved proposal may publish a report.'), { code: 'NOT_APPROVED' })
    const approval = (proposal.approvals || []).find((item) => item.role === 'data-steward' || item.roles?.includes('data-steward'))
    if (!approval) throw Object.assign(new Error('Publishing a report needs a data steward\'s approval.'), { code: 'NOT_APPROVED' })
    const { reportId, version } = step.payload || {}
    const done = host.publish({ id: reportId, version: Number(version), approver: approval.actorId, note: approval.rationale || '' })
    if (!done.ok) throw refused(done)
    return { recordId: `${done.report.id}@v${done.report.version}`, status: 'published', workUnitId: step.workUnitId }
  },
  'highered.reports.report-subscription': ({ proposal, step, actor }) => {
    if (proposal?.status !== 'approved') throw Object.assign(new Error('Only an approved proposal may change a subscription.'), { code: 'NOT_APPROVED' })
    const { reportId, action = 'subscribe', channel = 'inbox' } = step.payload || {}
    const subscriber = proposal.intent?.subject?.id || actor.id
    const done = action === 'unsubscribe' ? host.unsubscribe({ id: reportId, subscriber }) : host.subscribe({ id: reportId, subscriber, channel })
    if (!done.ok) throw refused(done)
    return { recordId: `${reportId}:${subscriber}`, status: action === 'unsubscribe' ? 'unsubscribed' : 'subscribed', workUnitId: step.workUnitId }
  },
})

export class ReportHostError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ReportHostError'
  }
}

const STORAGE_UNAVAILABLE = Object.freeze({ ok: false, code: 'storage_unavailable', errors: ['The report library could not be saved, so the change was not kept. Try again in a moment.'] })

const load = (storage, key) => {
  const raw = storage.getItem(key)
  if (raw === null || raw === undefined) return { library: null, metrics: null }
  let parsed
  try { parsed = JSON.parse(raw) } catch { throw new ReportHostError(`The saved report library (${key}) cannot be read, so the server will not start. Restore it from a backup or remove the entry on purpose.`) }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.schema !== REPORTS_STATE_SCHEMA || !parsed.library || !Array.isArray(parsed.library.reports) || !parsed.metrics || !Array.isArray(parsed.metrics.proposals)) {
    throw new ReportHostError(`The saved report library (${key}) is not in the expected form, so the server will not start. Restore it from a backup or remove the entry on purpose.`)
  }
  return { library: parsed.library, metrics: parsed.metrics }
}

export const createReportHost = ({
  reports, storage, key = REPORTS_STATE_KEY, dataset = () => null, sealKey = null, now = () => new Date().toISOString(), log = () => {}, roleHolders = null,
} = {}) => {
  if (!reports || typeof reports.createReportLibrary !== 'function') throw new ReportHostError('The report host needs the reports module.')
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') throw new ReportHostError('The report host needs storage.')
  const saved = load(storage, key)
  const metrics = reports.createMetricRegistry({ now, snapshot: saved.metrics })
  // Metrics approved by a steward join the catalog; the library validates definitions against the catalog as it is now.
  const catalogNow = () => metrics.catalog()
  const library = reports.createReportLibrary({ now, catalog: catalogNow, snapshot: saved.library, sealKey })

  const save = () => storage.setItem(key, JSON.stringify({ schema: REPORTS_STATE_SCHEMA, library: library.snapshot(), metrics: metrics.snapshot() }))
  /** Run a change, and keep it only if the result is ok and it was saved. */
  const change = (operation) => {
    const result = operation()
    if (!result?.ok) return result
    try { save() } catch { log('Could not save the report library.'); return STORAGE_UNAVAILABLE }
    return result
  }
  const run = (operation) => { try { return operation() } catch (error) { return { ok: false, errors: [String(error?.message || 'unknown report')] } } }

  let scheduler = null

  const host = {
    catalog: () => catalogNow(),
    /** A draft from a sentence. `propose` is the model call when the person's consent allows one; without it the rules reader drafts. */
    design: ({ question, propose = null, timezone }) => reports.designReport({ question, propose, catalog: catalogNow(), ...(timezone ? { timezone } : {}) }),

    saveDraft: (input) => change(() => run(() => library.saveDraft(input))),
    requestPublish: (input) => change(() => run(() => library.requestPublish(input))),
    approvePublish: (input) => change(() => run(() => library.approvePublish(input))),
    /** The steward's approval of a proposal publishes the version: sent for approval if it was still a draft, then approved, in one saved change. */
    publish: ({ id, version, approver, note = '' }) => change(() => run(() => {
      const target = library.get(id, version)
      if (target.state === 'draft') {
        const asked = library.requestPublish({ id, version, requester: target.owner })
        if (!asked.ok) return asked
      }
      return library.approvePublish({ id, version, approver, note })
    })),
    rejectPublish: (input) => change(() => run(() => library.rejectPublish(input))),
    retire: (input) => change(() => run(() => library.retire(input))),
    subscribe: (input) => change(() => run(() => library.subscribe(input))),
    unsubscribe: (input) => change(() => run(() => library.unsubscribe(input))),
    pinBaseline: (input) => change(() => run(() => library.pinBaseline(input))),
    unpinBaseline: (input) => change(() => run(() => library.unpinBaseline(input))),

    get: (id, version = null) => run(() => ({ ok: true, report: library.get(id, version) })),
    list: (filter = {}) => library.list(filter),
    runs: (id) => run(() => ({ ok: true, runs: library.runs(id) })),
    /** How many sends to a report's role audience were skipped, by reason. */
    skippedDeliveries: (id) => library.skippedDeliveries(id),

    /** One published report run on request: shown to the person, never delivered, and recorded as a manual run. */
    runNow: ({ id }) => {
      const data = dataset()
      if (!data) return { ok: false, code: 'dataset_unavailable', errors: ['No data has been published for reports to run on yet.'] }
      const result = run(() => reports.createReportRunner({ library, dataset: data, catalog: catalogNow }).runNow({ id, now: now() }))
      if (result?.ok !== undefined) { try { save() } catch { log('Could not save the report library.') } }
      return result
    },

    proposeMetric: (input) => change(() => run(() => metrics.propose(input))),
    withdrawMetric: (input) => change(() => run(() => metrics.withdraw(input))),
    approveMetric: (input) => change(() => run(() => metrics.approve(input))),
    rejectMetric: (input) => change(() => run(() => metrics.reject(input))),
    listMetrics: (filter = {}) => metrics.list(filter),

    /** The delivery function for the runner: it re-checks that the report is still published and the recipient still consents before sending. */
    deliveryFor: ({ send, consentFor = () => false, now: clock } = {}) => reports.createReportDelivery({ library, send, consentFor, ...(roleHolders ? { holdsRole: (role, person) => roleHolders(role, now()).includes(person) } : {}), ...(clock ? { now: clock } : {}) }),

    /**
     * One pass: run what is due, save the queue, then deliver with stable idempotency keys. A pass with no data to run on
     * does nothing, and says so, rather than running reports on filler.
     */
    tick: async ({ dispatch, at = now() } = {}) => {
      const data = dataset()
      if (!data) return { skipped: 'dataset_unavailable', outcomes: [], deliveries: [] }
      return reports.createReportRunner({ library, dataset: data, catalog: catalogNow, ...(roleHolders ? { resolveRole: (role) => roleHolders(role, at) } : {}), persist: async () => { save() } }).tickAndDeliver(at, dispatch)
    },

    /** Start waking the runner. One pass at a time: a slow delivery is not overlapped by the next timer. Errors are logged, never thrown. */
    startScheduler: ({ dispatch, intervalMs = DEFAULT_SCHEDULER_INTERVAL_MS, setTimer = setInterval, clearTimer = clearInterval } = {}) => {
      if (scheduler) return scheduler
      if (typeof dispatch !== 'function') throw new ReportHostError('The scheduler needs a way to deliver.')
      let busy = false
      const pass = async () => {
        if (busy) return { skipped: 'busy' }
        busy = true
        try {
          const result = await host.tick({ dispatch })
          const failed = (result.deliveries || []).filter((item) => item.status !== 'accepted').length
          if (result.code || failed) log(`Report pass: ${result.code || 'some deliveries were not accepted'}${failed ? ` (${failed} pending retry)` : ''}.`)
          return result
        } catch (error) {
          log(`Report pass failed: ${error?.name || 'Error'}.`)
          return { skipped: 'error' }
        } finally { busy = false }
      }
      const timer = setTimer(pass, intervalMs)
      timer?.unref?.()
      scheduler = Object.freeze({ pass, stop: () => { clearTimer(timer); scheduler = null } })
      return scheduler
    },
    stopScheduler: () => scheduler?.stop(),
  }
  return Object.freeze(host)
}
