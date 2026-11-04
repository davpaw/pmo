import { REPORT_CATALOG } from './catalog.js'
import { fingerprint, validateDefinition } from './definition.js'

/**
 * The report library: saved definitions, their versions and their run history.
 * A definition an agent will run on its own is published, and publishing is a
 * second person's decision: the author drafts, a data steward approves, and
 * the same person cannot do both. Each version keeps its fingerprint, so an
 * edit made outside the library is caught before an agent runs it.
 *
 * The library is held in memory; persistence belongs to the platform and is a
 * named gap on the card.
 */
export const BUNDLE_SCHEMA = 'highered.report-bundle.v1'
export const VERSION_STATES = Object.freeze(['draft', 'pending_approval', 'published', 'rejected', 'superseded', 'retired'])
const MAX_RUNS = 50

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))

export const createReportLibrary = ({ now = () => new Date().toISOString(), catalog = REPORT_CATALOG, snapshot = null } = {}) => {
  const reports = new Map((snapshot?.reports || []).map((report) => [report.id, clone(report)]))
  const deliveries = clone(snapshot?.deliveries || [])
  let counter = snapshot?.counter || 0

  const find = (id) => {
    const report = reports.get(id)
    if (!report) throw new Error(`no report ${id}`)
    return report
  }
  const versionOf = (report, number) => {
    const version = report.versions.find((item) => item.version === number)
    if (!version) throw new Error(`report ${report.id} has no version ${number}`)
    return version
  }
  const view = (report, version) => ({
    id: report.id, owner: report.owner, version: version.version, state: version.state, title: version.definition.title,
    definition: clone(version.definition), fingerprint: version.fingerprint, author: version.author, savedAt: version.savedAt,
    designer: clone(version.designer), approvedBy: version.approvedBy || null, publishedAt: version.publishedAt || null,
    decisionNote: version.decisionNote || '',
  })

  const api = {
    /** Plain data a host can store and hand back to restore the library. */
    snapshot: () => ({ counter, deliveries: clone(deliveries), reports: [...reports.values()].map(clone) }),

    queueDelivery: (intent) => {
      const key = JSON.stringify([intent.reportId, intent.version, intent.queuedAt, intent.to, intent.channel])
      if (!deliveries.some((job) => job.key === key)) deliveries.push({ key, intent: clone(intent), status: 'pending', attempts: 0 })
    },
    pendingDeliveries: () => clone(deliveries.filter((job) => job.status !== 'accepted')),
    deliveryResult: (key, accepted) => {
      const job = deliveries.find((item) => item.key === key)
      if (job) { job.status = accepted ? 'accepted' : 'failed'; job.attempts += 1 }
    },

    /** Save a definition as a draft: a new report, or a new version of one the author owns. */
    saveDraft: ({ definition, author, designer = null, id = null }) => {
      const errors = validateDefinition(definition, { catalog })
      if (errors.length) return { ok: false, errors }
      if (!author) return { ok: false, errors: ['an author is required'] }
      let report = id ? find(id) : null
      if (report && report.owner !== author) return { ok: false, errors: ['only the report owner can save a new version'] }
      if (!report) {
        counter += 1
        report = { id: `RPT-${String(counter).padStart(4, '0')}`, owner: author, versions: [], subscribers: [], runs: [], lastResult: null, lastRanFor: null, lastCheckedAt: null, lastFiredAt: null, lastWatchResult: null }
        reports.set(report.id, report)
      }
      const version = { version: report.versions.length + 1, definition: clone(definition), fingerprint: fingerprint(definition), author, savedAt: now(), designer: clone(designer), state: 'draft' }
      report.versions.push(version)
      return { ok: true, report: view(report, version) }
    },

    /** The author asks for a version to be published; it waits for a steward. */
    requestPublish: ({ id, version, requester }) => {
      const report = find(id)
      const target = versionOf(report, version)
      if (requester !== report.owner) return { ok: false, errors: ['only the owner can ask to publish'] }
      if (target.state !== 'draft') return { ok: false, errors: [`a ${target.state} version cannot be sent for approval`] }
      target.state = 'pending_approval'
      return { ok: true, report: view(report, target) }
    },

    /** A steward publishes it. The author cannot approve their own report. */
    approvePublish: ({ id, version, approver, note = '' }) => {
      const report = find(id)
      const target = versionOf(report, version)
      if (target.state !== 'pending_approval') return { ok: false, errors: ['this version is not waiting for approval'] }
      if (approver === target.author) return { ok: false, errors: ['the author cannot approve their own report'] }
      if (fingerprint(target.definition) !== target.fingerprint) return { ok: false, errors: ['the saved definition no longer matches its fingerprint'] }
      for (const earlier of report.versions) if (earlier.state === 'published') earlier.state = 'superseded'
      Object.assign(target, { state: 'published', approvedBy: approver, publishedAt: now(), decisionNote: String(note).slice(0, 300) })
      return { ok: true, report: view(report, target) }
    },

    rejectPublish: ({ id, version, approver, note = '' }) => {
      const report = find(id)
      const target = versionOf(report, version)
      if (target.state !== 'pending_approval') return { ok: false, errors: ['this version is not waiting for approval'] }
      Object.assign(target, { state: 'rejected', approvedBy: approver, decisionNote: String(note).slice(0, 300) })
      return { ok: true, report: view(report, target) }
    },

    /** Stop agents running a report. Its history stays. */
    retire: ({ id, actor }) => {
      const report = find(id)
      if (actor !== report.owner) return { ok: false, errors: ['only the owner can retire a report'] }
      for (const item of report.versions) if (item.state === 'published') item.state = 'retired'
      return { ok: true }
    },

    get: (id, number = null) => {
      const report = find(id)
      return view(report, number ? versionOf(report, number) : report.versions.at(-1))
    },
    list: ({ owner = null } = {}) => [...reports.values()].filter((report) => !owner || report.owner === owner).map((report) => view(report, report.versions.at(-1))),

    /** What an agent may run: the published version of each report, checked against its fingerprint. */
    published: () => [...reports.values()].flatMap((report) => {
      const live = report.versions.find((item) => item.state === 'published')
      if (!live) return []
      return [{ ...view(report, live), intact: fingerprint(live.definition) === live.fingerprint, subscribers: clone(report.subscribers), state: clone({ lastRanFor: report.lastRanFor, lastCheckedAt: report.lastCheckedAt, lastFiredAt: report.lastFiredAt }) }]
    }),

    /** Subscribing is the person's own act and needs no approver. */
    subscribe: ({ id, subscriber, channel = 'inbox' }) => {
      const report = find(id)
      if (!report.versions.some((item) => item.state === 'published')) return { ok: false, errors: ['only a published report can be subscribed to'] }
      if (!['inbox', 'email'].includes(channel)) return { ok: false, errors: ['channel is inbox or email'] }
      report.subscribers = report.subscribers.filter((item) => item.subscriber !== subscriber).concat({ subscriber, channel, since: now() })
      return { ok: true, subscribers: clone(report.subscribers) }
    },
    unsubscribe: ({ id, subscriber }) => {
      const report = find(id)
      report.subscribers = report.subscribers.filter((item) => item.subscriber !== subscriber)
      return { ok: true, subscribers: clone(report.subscribers) }
    },

    /** The runner reports what it did, so the next run knows what came before. */
    recordRun: ({ id, version, trigger, result, ranFor = null, delivered = [], fired = false, at = null }) => {
      const report = find(id)
      const stamp = at ? new Date(at).toISOString() : now()
      report.runs.unshift({ at: stamp, version, trigger, ok: Boolean(result?.ok), met: Boolean(result?.met), stale: Boolean(result?.stale), fingerprint: result?.fingerprint || null, delivered: clone(delivered), errors: result?.errors ? clone(result.errors) : [] })
      report.runs.length = Math.min(report.runs.length, MAX_RUNS)
      if (result?.ok) report.lastResult = clone(result)
      if (trigger === 'schedule' && ranFor) report.lastRanFor = new Date(ranFor).toISOString()
      if (trigger === 'watch') report.lastCheckedAt = stamp
      if (fired) report.lastFiredAt = stamp
      return { ok: true }
    },
    runs: (id) => clone(find(id).runs),
    lastResult: (id) => clone(find(id).lastResult),

    /** A definition and its fingerprint, to move between environments. It carries no data. */
    exportBundle: (id, number = null) => {
      const report = find(id)
      const version = number ? versionOf(report, number) : report.versions.at(-1)
      return { schema: BUNDLE_SCHEMA, definition: clone(version.definition), fingerprint: version.fingerprint, catalogVersion: version.definition.catalogVersion }
    },
    importBundle: ({ bundle, importer }) => {
      if (bundle?.schema !== BUNDLE_SCHEMA) return { ok: false, errors: ['this is not a report bundle'] }
      if (fingerprint(bundle.definition) !== bundle.fingerprint) return { ok: false, errors: ['the bundle was changed after it was exported'] }
      return api.saveDraft({ definition: bundle.definition, author: importer, designer: { source: 'import' } })
    },
  }
  return Object.freeze(api)
}
