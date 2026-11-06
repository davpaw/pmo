import { formatCell, runReport } from './engine.js'
import { REPORT_CATALOG } from './catalog.js'
import { dueOccurrence } from './schedule.js'

/**
 * The runner is what an agent calls. On each tick it looks at every published
 * report and runs the ones that are due, either because a schedule has come
 * round or because a watch is due for its next check, then decides whether a
 * result should be delivered. It does not send anything: a delivery is an
 * intent, a plain record handed to a host that queues it through the GW MCP
 * interface. It has no model, so re-executing a saved report costs no AI call
 * and gives the same answer every time.
 */
const MINUTE = 60000
const ROWS_IN_SUMMARY = 10

export const summarizeResult = (result) => {
  const metricColumns = result.columns.filter((item) => item.kind === 'metric')
  const lines = result.rows.slice(0, ROWS_IN_SUMMARY).map((row) => {
    const label = Object.values(row.dims).join(' / ')
    const figures = metricColumns.map((column) => `${column.label}: ${formatCell(row.values[column.id], column.unit)}`).join(', ')
    return label ? `${label}: ${figures}` : figures
  })
  if (result.rows.length > ROWS_IN_SUMMARY) lines.push(`${result.rows.length - ROWS_IN_SUMMARY} more rows in the report`)
  const alerts = result.conditions.filter((item) => item.met).map((item) => `${item.metric}: ${item.matching.slice(0, 5).map((match) => `${match.key || 'overall'} (${match.value})`).join(', ')}`)
  return { title: result.title, asOf: result.asOf, lines, alerts, suppressedCells: result.suppressedCells }
}

/** At most this many people hold one role audience; a longer list is cut, never sent in full. */
export const MAX_ROLE_AUDIENCE = 200

/**
 * Who a run is for. A role audience is expanded to the people who hold the role now, through `resolveRole` (the host
 * reads published role assignments); without one it stays a role, which delivery holds back. A person who is also the
 * owner or a subscriber is told once.
 */
const recipients = (report, resolveRole) => {
  const audience = report.definition.delivery.audience
  const channel = report.definition.delivery.channel
  const extra = report.subscribers.map((item) => ({ kind: 'person', id: item.subscriber, channel: item.channel }))
  if (audience === 'owner') return [{ kind: 'person', id: report.owner, channel }, ...extra]
  if (typeof resolveRole !== 'function') return [{ kind: 'role', id: audience, channel }, ...extra]
  const holders = [...new Set((resolveRole(audience) || []).map(String).filter(Boolean))].slice(0, MAX_ROLE_AUDIENCE)
  const seen = new Set()
  return [...holders.map((id) => ({ kind: 'person', id, channel, audienceRole: audience })), ...extra].filter((item) => {
    const key = `${item.id}:${item.channel}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const intentFor = (report, result, to, reason) => ({
  kind: 'report-delivery',
  via: 'gw-mcp',
  reportId: report.id,
  version: report.version,
  fingerprint: report.fingerprint,
  reason,
  channel: to.channel,
  to: { kind: to.kind, id: to.id },
  ...(to.audienceRole ? { audienceRole: to.audienceRole } : {}),
  summary: summarizeResult(result),
  queuedAt: result.ranAt,
})

export const createReportRunner = ({ library, dataset, deliver = null, persist = null, catalog: catalogSource = REPORT_CATALOG, resolveRole = null }) => {
  // A host that approves metrics passes a function, so a run always sees the catalog as it is now.
  const catalog = () => (typeof catalogSource === 'function' ? catalogSource() : catalogSource)
  const run = ({ report, now, trigger, ranFor = null }) => {
    const previous = library.lastResult(report.id)
    const result = runReport(report.definition, { dataset, now, previous, baselines: library.baselines(report.id), catalog: catalog() })
    const intents = []
    let fired = false
    if (result.ok && !result.stale) {
      const cooledDown = !report.state.lastFiredAt || new Date(now).getTime() - new Date(report.state.lastFiredAt).getTime() >= (report.definition.watch?.cooldownMinutes ?? 0) * MINUTE
      const wantsAlways = trigger === 'schedule' && report.definition.delivery.when === 'always'
      const conditionMet = result.met && cooledDown
      if (wantsAlways || conditionMet) {
        fired = conditionMet
        const reason = conditionMet ? 'condition-met' : 'scheduled'
        for (const to of recipients(report, resolveRole)) intents.push(intentFor(report, result, to, reason))
      }
    }
    const status = !result.ok ? 'invalid' : result.stale ? 'withheld_stale' : intents.length ? 'queued' : 'no_delivery'
    library.recordRun({ id: report.id, version: report.version, trigger, result, ranFor, at: now, delivered: intents.map((item) => ({ to: item.to, channel: item.channel, reason: item.reason, status: 'queued' })), fired })
    for (const intent of intents) {
      library.queueDelivery(intent)
      // Compatibility hook queues intents only. Real network delivery uses tickAndDeliver below.
      deliver?.(intent)
    }
    return { reportId: report.id, trigger, status, met: Boolean(result.met), stale: Boolean(result.stale), intents, result }
  }

  const runner = {
    /** Run due reports, then retry pending delivery using stable provider idempotency keys. */
    tickAndDeliver: async (now, dispatch) => {
      const outcomes = runner.tick(now)
      const deliveries = []
      // A real host saves the queue before network I/O; the default prototype cannot claim durable delivery.
      if (typeof persist !== 'function') return { outcomes, deliveries, code: 'persistence_required' }
      try { await persist(library.snapshot()) } catch { return { outcomes, deliveries, code: 'storage_unavailable' } }
      for (const job of library.pendingDeliveries()) {
        let result
        try { result = await dispatch(job.intent) } catch { result = { ok: false, code: 'connection_failed' } }
        library.deliveryResult(job.key, result?.ok === true, result?.ok !== true && result?.skipped ? { skipped: result.code } : {})
        try { await persist(library.snapshot()) }
        catch { deliveries.push({ reportId: job.intent.reportId, status: 'receipt_not_saved' }); break }
        deliveries.push({ reportId: job.intent.reportId, ...(result?.ok ? { status: 'accepted' } : result?.skipped ? { status: 'skipped', code: result.code } : { status: 'failed' }) })
      }
      return { outcomes, deliveries }
    },
    /** One pass for an agent: run whatever is due as of `now`. */
    tick: (now) => {
      const outcomes = []
      for (const report of library.published()) {
        if (!report.intact) {
          library.recordRun({ id: report.id, version: report.version, trigger: 'integrity', at: now, result: { ok: false, errors: ['the saved definition no longer matches its fingerprint'] } })
          outcomes.push({ reportId: report.id, trigger: 'integrity', status: 'tampered', met: false, stale: false, intents: [] })
          continue
        }
        const occurrence = report.definition.schedule ? dueOccurrence(report.definition.schedule, { lastRanFor: report.state.lastRanFor, publishedAt: report.publishedAt, now }) : null
        if (occurrence) outcomes.push(run({ report, now, trigger: 'schedule', ranFor: occurrence }))
        const watch = report.definition.watch
        const checkedAt = report.state.lastCheckedAt
        if (watch && (!checkedAt || new Date(now).getTime() - new Date(checkedAt).getTime() >= watch.everyMinutes * MINUTE)) {
          const latest = library.published().find((item) => item.id === report.id)
          outcomes.push(run({ report: latest, now, trigger: 'watch' }))
        }
      }
      return outcomes
    },
    /** Run one published report on request; it is shown, never delivered. */
    runNow: ({ id, now }) => {
      const report = library.published().find((item) => item.id === id)
      if (!report) return { ok: false, errors: ['that report is not published'] }
      if (!report.intact) return { ok: false, errors: ['the saved definition no longer matches its fingerprint'] }
      const result = runReport(report.definition, { dataset, now, previous: library.lastResult(id), baselines: library.baselines(id), catalog: catalog() })
      library.recordRun({ id, version: report.version, trigger: 'manual', result, at: now })
      return result
    },
  }
  return Object.freeze(runner)
}
