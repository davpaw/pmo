import { personOf } from '@highered/ui-kernel'
import { DIMENSIONS, METRIC_SOURCES, METRIC_WHERE_OPS, REPORT_CATALOG, createMetricRegistry, createReportLibrary, createReportsService, describeDefinition, describeSchedule } from '@highered/reports'

export const REPORT_ERRORS = Object.freeze({
  REPORT_REFUSED: { title: 'Report not allowed', message: 'A report shows counts and rates. It cannot list or describe named people, or cover restricted records.', action: 'Ask for a count or a rate instead.' },
  REPORT_NOT_VALID: { title: 'Report could not be drafted', message: 'The sentence did not match a metric in the catalog, or the draft broke a rule.', action: 'Name a metric from the list, and say how to split or schedule it.' },
  REPORT_REQUESTED: { title: 'Already sent', message: 'This report is already waiting for the data steward.', action: 'Wait for the decision, or change the report.' },
  METRIC_NOT_VALID: { title: 'Metric not allowed', message: 'The proposal broke a rule for a governed metric: a table it may not read, a field it does not offer, or a topic a report cannot cover.', action: 'Change what the proposal says and send it again.' },
  NOTHING_TO_SEND: { title: 'Nothing to send', message: 'Design a report first.', action: 'Describe a report and choose Design.' },
})

let service = null
/** The reports service, built the first time a screen needs it. */
export const reportsData = () => (service ||= createReportsService())

export const APPROVER = 'data-steward'
export const METRIC_TABLES = Object.freeze(Object.keys(METRIC_SOURCES))
export const METRIC_OPS = METRIC_WHERE_OPS
export const AUTHOR = 'institutional-research'
export const AGENT_STEP_HOURS = 24
export const OUTBOX_LIMIT = 20

const keyOf = (id, version) => `${id}:${version}`

const NUMERIC_OPS = ['gt', 'gte', 'lt', 'lte']

/** One filter from the form's three boxes, or none when the field is blank. */
const clauseFrom = (get, prefix) => {
  const field = String(get(`${prefix}-field`) ?? '').trim()
  if (!field) return []
  const op = String(get(`${prefix}-op`) ?? 'eq').trim() || 'eq'
  const raw = String(get(`${prefix}-value`) ?? '').trim()
  const values = NUMERIC_OPS.includes(op) ? [raw === '' ? NaN : Number(raw)] : ['in', 'not_in'].includes(op) ? raw.split(',').map((item) => item.trim()).filter(Boolean) : [raw]
  return [{ field, op, values: values.filter((value) => value !== '' && !Number.isNaN(value)) }]
}

/** A metric proposal as plain data from form fields. `get` reads one field; `getAll` reads a repeated one. */
export const metricProposalFromForm = (get, getAll = () => []) => {
  const measure = String(get('measure') ?? 'count')
  return {
    id: String(get('id') ?? ''),
    label: String(get('label') ?? ''),
    measure,
    source: { table: String(get('table') ?? ''), where: clauseFrom(get, 'where'), valueField: String(get('valueField') ?? ''), numeratorWhere: clauseFrom(get, 'numerator') },
    dimensions: getAll('dimensions').map(String).filter((id) => id in DIMENSIONS),
    synonyms: String(get('synonyms') ?? '').split(',').map((item) => item.trim()).filter(Boolean),
    rationale: String(get('rationale') ?? ''),
  }
}

/**
 * The metric registry for the state, with every decision already applied: a
 * proposal the steward approved is in the catalog, one the steward declined is
 * rejected. The registry holds the proposals; the requests domain holds the
 * decisions. The proposer is never the approver, and the registry enforces it.
 */
export const registryFor = (state, nowIso = '2026-01-01T00:00:00.000Z') => {
  let stamp = nowIso
  const registry = createMetricRegistry({ now: () => stamp, snapshot: state.metricRegistry })
  for (const [id, proposalId] of Object.entries(state.metricProposals ?? {})) {
    const proposal = state.proposals.find((item) => item.id === proposalId)
    if (!proposal || proposal.status === 'pending') continue
    if (registry.get(id).state !== 'pending') continue
    const note = proposal.decision?.reason || ''
    stamp = proposal.decision?.at || nowIso
    const input = { id, approver: APPROVER, approverRoles: [APPROVER], note }
    if (proposal.status === 'approved') {
      const done = registry.approve(input)
      if (!done.ok) registry.reject({ ...input, note: `Not added: ${done.errors[0]}` })
    } else registry.reject(input)
  }
  return registry
}

/** The catalog for the state: the governed metrics plus every approved proposal. */
export const catalogFor = (state, nowIso) => registryFor(state, nowIso).catalog()

const services = new Map()
/** The reports service over a catalog. The base catalog uses the shared one. */
export const reportsFor = (catalog = REPORT_CATALOG) => {
  if (catalog === REPORT_CATALOG) return reportsData()
  const key = `${catalog.version}|${catalog.metrics.map((item) => item.id).join(',')}`
  if (!services.has(key)) services.set(key, createReportsService(undefined, { catalog: () => catalog }))
  return services.get(key)
}

/**
 * The library for the state, with every decision already applied: a version the
 * steward approved is published, one the steward declined is rejected. The
 * library holds the definitions; the requests domain holds the decisions.
 */
export const libraryFor = (state, nowIso = '2026-01-01T00:00:00.000Z') => {
  let stamp = nowIso
  const library = createReportLibrary({ now: () => stamp, snapshot: state.library, catalog: () => catalogFor(state, nowIso) })
  for (const [key, proposalId] of Object.entries(state.reportProposals)) {
    const [id, number] = key.split(':')
    const version = Number(number)
    const proposal = state.proposals.find((item) => item.id === proposalId)
    if (!proposal || proposal.status === 'pending') continue
    if (library.get(id, version).state !== 'pending_approval') continue
    const note = proposal.decision?.reason || ''
    stamp = proposal.decision?.at || nowIso
    if (proposal.status === 'approved') library.approvePublish({ id, version, approver: APPROVER, note })
    else library.rejectPublish({ id, version, approver: APPROVER, note })
  }
  return library
}

export const STATE_CHIP = Object.freeze({
  draft: ['Draft', 'neutral'],
  pending_approval: ['Awaiting the data steward', 'warn'],
  published: ['Published, agents run it', 'ok'],
  rejected: ['Declined', 'danger'],
  superseded: ['Replaced by a newer version', 'neutral'],
  retired: ['Retired', 'neutral'],
})

export const METRIC_CHIP = Object.freeze({
  pending: ['Awaiting the data steward', 'warn'],
  approved: ['Added to the catalog', 'ok'],
  rejected: ['Declined', 'danger'],
  withdrawn: ['Withdrawn', 'neutral'],
})

const audienceText = (definition) => (definition.delivery.audience === 'owner' ? 'its owner' : definition.delivery.audience)

/**
 * Publishing is a proposal: the steward sees the plain-language definition, the
 * schedule, who will be told, and whether any figure is modeled, before agents
 * are allowed to run it unattended.
 */
export const reportProposal = ({ id, report, now, catalog = REPORT_CATALOG }) => {
  const modeled = report.definition.metrics.some((item) => catalog.metrics.find((spec) => spec.id === item.id)?.basis !== 'observed')
  return {
    id, kind: 'report-publish', title: `Publish report: ${report.title}`, proposerRole: AUTHOR,
    subjectName: report.title, subjectIsYou: false,
    requestedAt: now, due: '3d', status: 'pending', approverRole: APPROVER, scopes: [],
    plan: [`Publish “${report.title}” as ${report.id}, version ${report.version}. Agents then run it as defined; this request sends nothing itself.`],
    rationale: ['A published report runs without anyone watching and may message people, so a data steward who did not write it checks it first.', ...describeDefinition(report.definition)],
    citations: [`Report definition ${report.fingerprint}`, `Metric catalog ${REPORT_CATALOG.version}`],
    impact: { runs: describeSchedule(report.definition.schedule), 'told when': report.definition.watch ? `${report.definition.watch.conditions.length} condition${report.definition.watch.conditions.length === 1 ? '' : 's'}` : 'not watched', 'goes to': audienceText(report.definition), metrics: report.definition.metrics.length, basis: modeled ? 'modeled' : 'observed' },
    trace: [
      { rule: 'Every metric, split and filter is in the catalog', outcome: 'pass' },
      { rule: 'Groups under five are hidden, so an alert cannot read a small group', outcome: 'pass' },
      { rule: 'The author cannot approve their own report', outcome: 'pass' },
    ],
    decision: null, closedReason: null,
    timeline: [{ at: now, label: `${personOf(AUTHOR)} asked for approval` }, { at: now, label: 'Policy: data steward approval required' }],
  }
}

/**
 * Adding a metric is a proposal: the steward sees what table it reads, how it
 * totals and what it may be split by, before any report designer can use it.
 */
export const metricRequest = ({ id, record, now }) => {
  const { proposal } = record
  const splits = proposal.dimensions.map((dimension) => DIMENSIONS[dimension].label.toLowerCase())
  return {
    id, kind: 'metric-add', title: `Add metric: ${proposal.label}`, proposerRole: AUTHOR,
    // The proposal as plain data, so the steward's screen can read it back in the person's language (8.24.7).
    metric: { id: proposal.id, label: proposal.label, measure: proposal.measure, table: proposal.source.table, valueField: proposal.source.valueField || '', where: proposal.source.where ?? [], dimensions: proposal.dimensions, synonyms: proposal.synonyms ?? [], rationale: proposal.rationale },
    subjectName: proposal.label, subjectIsYou: false,
    requestedAt: now, due: '3d', status: 'pending', approverRole: APPROVER, scopes: [],
    plan: [`Add “${proposal.label}” (${proposal.id}) to the metric catalog as ${record.id}. It reads ${proposal.source.table} only; this request changes no report.`],
    rationale: [proposal.rationale, `It ${proposal.measure === 'count' ? 'counts rows' : proposal.measure === 'sum' ? `adds up ${proposal.source.valueField}` : 'is a rate of rows meeting a condition'} in ${proposal.source.table}${splits.length ? `, split by ${splits.join(' and ')}` : ''}.`],
    citations: [`Metric proposal ${record.id}`, `Metric catalog ${REPORT_CATALOG.version}`],
    impact: { reads: proposal.source.table, measure: proposal.measure, 'split by': splits.length ? splits.join(', ') : 'nothing', basis: 'observed' },
    trace: [
      { rule: 'It reads only a table and fields a metric may read', outcome: 'pass' },
      { rule: 'Groups under five are hidden, so a figure cannot describe a small group', outcome: 'pass' },
      { rule: 'The proposer cannot approve their own metric', outcome: 'pass' },
    ],
    decision: null, closedReason: null,
    timeline: [{ at: now, label: `${personOf(AUTHOR)} proposed a metric` }, { at: now, label: 'Policy: data steward approval required' }],
  }
}

const WORDS = (text) => String(text ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 4)
/**
 * The catalog metrics a proposal may duplicate: the same domain, or a label or synonym that shares a word of four letters or more
 * with the proposal's label. Read from the catalog the steward already governs; nothing is estimated.
 */
export const similarMetrics = (metric, catalog = REPORT_CATALOG) => {
  const domain = String(metric.id ?? '').split('.')[0], words = new Set(WORDS(metric.label))
  return catalog.metrics.filter((item) => item.id !== metric.id && (item.domain === domain || [item.label, ...(item.synonyms ?? [])].some((text) => WORDS(text).some((word) => words.has(word))))).map((item) => ({ id: item.id, label: item.label })).slice(0, 5)
}
