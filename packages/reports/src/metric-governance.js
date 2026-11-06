import { DIMENSIONS, EXCLUDED_TOPICS, REPORT_CATALOG } from './catalog.js'

/**
 * A governed way to add a metric. The catalog is code, so a new metric used to
 * need a code change. Now an analyst proposes one as plain data, and a data
 * steward who is not the proposer approves or rejects it. An approved proposal
 * is compiled into a catalog metric by this module, never by the proposer, and
 * it can read only what the allowlist below names: aggregate-safe fields of
 * aggregate-safe tables, with no name, id or contact field. The small-group
 * rules of the engine apply to it like any other metric.
 *
 * The proposal holds no code. It names a table, filters, a way to total, and
 * the existing splits it may use. A host keeps the registry's snapshot.
 */
export const METRIC_PROPOSAL_SCHEMA = 'highered.report-metric-proposal.v1'
export const METRIC_STEWARD_ROLE = 'data-steward'
export const PROPOSAL_STATES = Object.freeze(['pending', 'approved', 'rejected', 'withdrawn'])

/**
 * Tables a proposed metric may read. `fields` may be filtered on, `numeric`
 * may also be summed, and `dimensions` maps a catalog split to the field that
 * carries it. Every other column, such as a student id or a name, is not
 * listed and so cannot be reached. `always` is a filter applied before the
 * proposer's own, for a table that holds a kind of row no metric may count (an
 * immunization hold is health data, which the catalog excludes).
 */
export const METRIC_SOURCES = Object.freeze({
  incidents: { fields: ['category', 'severity', 'status', 'building'], numeric: [], dimensions: { category: 'category', severity: 'severity', status: 'status', building: 'building' } },
  supportCases: { fields: ['category', 'status'], numeric: [], dimensions: { category: 'category', status: 'status' } },
  holds: { fields: ['type', 'owner', 'blocksRegistration'], numeric: [], dimensions: { hold_type: 'type', hold_owner: 'owner' }, always: [{ field: 'type', op: 'ne', values: ['immunization'] }] },
  events: { fields: ['status'], numeric: ['capacity'], dimensions: { status: 'status' } },
  operationalExceptions: { fields: ['type', 'status'], numeric: [], dimensions: { exception_type: 'type', status: 'status' } },
  aidVerifications: { fields: ['aidYear', 'status'], numeric: [], dimensions: { aid_year: 'aidYear', status: 'status' } },
  sapReviews: { fields: ['status'], numeric: [], dimensions: { status: 'status' } },
  applications: { fields: ['term', 'stage'], numeric: [], dimensions: { term: 'term' } },
  enrollments: { fields: ['term', 'status'], numeric: [], dimensions: { term: 'term' } },
  sections: { fields: ['term', 'modality', 'status'], numeric: ['capacity', 'enrolled', 'waitlisted'], dimensions: { term: 'term' } },
  housingRooms: { fields: ['type', 'accessible'], numeric: ['beds', 'occupied'], dimensions: { room_type: 'type' } },
  parkingLots: { fields: ['permitType'], numeric: ['capacity', 'occupancyPct'], dimensions: { lot: 'name', permit_type: 'permitType' } },
})

export const METRIC_WHERE_OPS = Object.freeze(['eq', 'ne', 'in', 'not_in', 'gt', 'gte', 'lt', 'lte'])
export const METRIC_MEASURES = Object.freeze(['count', 'sum', 'ratio'])
const NUMERIC_OPS = Object.freeze(['gt', 'gte', 'lt', 'lte'])
const ID = /^[a-z][a-z_]*\.[a-z][a-z0-9_]*$/
const MAX_PROPOSALS = 200
const MAX_CLAUSES = 5

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))
const text = (value, max) => String(value ?? '').trim().slice(0, max)
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const normalizeClauses = (list) => (Array.isArray(list) ? list : []).slice(0, MAX_CLAUSES + 1).map((item) => ({
  field: text(item?.field, 40),
  op: text(item?.op, 10) || 'eq',
  values: (Array.isArray(item?.values) ? item.values : [item?.value]).filter((value) => ['string', 'number', 'boolean'].includes(typeof value)).slice(0, 20),
}))

/** Keep only the fields the schema names, in a fixed shape. */
export const normalizeMetricProposal = (input = {}) => {
  const source = isObject(input.source) ? input.source : {}
  const measure = text(input.measure, 10) || 'count'
  return {
    schema: METRIC_PROPOSAL_SCHEMA,
    id: text(input.id, 80),
    label: text(input.label, 80),
    measure,
    unit: measure === 'ratio' ? 'percent' : 'count',
    source: {
      table: text(source.table, 40),
      where: normalizeClauses(source.where),
      ...(measure === 'sum' ? { valueField: text(source.valueField, 40) } : {}),
      ...(measure === 'ratio' ? { numeratorWhere: normalizeClauses(source.numeratorWhere) } : {}),
    },
    dimensions: (Array.isArray(input.dimensions) ? input.dimensions : []).slice(0, 3).map((item) => text(item, 40)),
    synonyms: (Array.isArray(input.synonyms) ? input.synonyms : []).slice(0, 8).map((item) => text(item, 40).toLowerCase()).filter(Boolean),
    rationale: text(input.rationale, 500),
  }
}

const clauseErrors = (clauses, source, where) => {
  const errors = []
  if (clauses.length > MAX_CLAUSES) errors.push(`${where} has more than ${MAX_CLAUSES} conditions`)
  for (const clause of clauses.slice(0, MAX_CLAUSES)) {
    const numeric = source.numeric.includes(clause.field)
    if (!source.fields.includes(clause.field) && !numeric) errors.push(`${where} reads ${clause.field || '(blank)'}, which this source does not offer`)
    if (!METRIC_WHERE_OPS.includes(clause.op)) errors.push(`${where} operator ${clause.op} is not allowed`)
    else if (NUMERIC_OPS.includes(clause.op) && !numeric) errors.push(`${where} compares ${clause.field} with ${clause.op}, which needs a number field`)
    if (!clause.values.length) errors.push(`${where} on ${clause.field} needs a value`)
    else if (!['in', 'not_in'].includes(clause.op) && clause.values.length !== 1) errors.push(`${where} on ${clause.field} takes one value`)
    if (NUMERIC_OPS.includes(clause.op) && clause.values.some((value) => typeof value !== 'number')) errors.push(`${where} on ${clause.field} compares with a number`)
  }
  return errors
}

/** Every problem with a proposed metric; an empty list means a steward may consider it. */
export const validateMetricProposal = (proposal, { catalog = REPORT_CATALOG } = {}) => {
  if (!isObject(proposal) || proposal.schema !== METRIC_PROPOSAL_SCHEMA) return ['this is not a metric proposal']
  const errors = []
  const domains = new Set(catalog.metrics.map((item) => item.id.split('.')[0]))
  if (!ID.test(proposal.id)) errors.push('the metric id is domain.name in lower_snake')
  else if (!domains.has(proposal.id.split('.')[0])) errors.push(`the metric id must start with a known domain: ${[...domains].join(', ')}`)
  if (catalog.metrics.some((item) => item.id === proposal.id)) errors.push(`${proposal.id} is already in the catalog`)
  if (!proposal.label) errors.push('give the metric a label')
  if (!METRIC_MEASURES.includes(proposal.measure)) errors.push(`measure is one of ${METRIC_MEASURES.join(', ')}`)
  const source = METRIC_SOURCES[proposal.source?.table]
  if (!source) {
    errors.push(`source table ${proposal.source?.table || '(blank)'} is not one a metric may read`)
  } else {
    errors.push(...clauseErrors(proposal.source.where, source, 'the filter'))
    if (proposal.measure === 'sum' && !source.numeric.includes(proposal.source.valueField)) errors.push(`a sum needs a number field of ${proposal.source.table}: ${source.numeric.join(', ') || 'none offered'}`)
    if (proposal.measure === 'ratio') {
      if (!proposal.source.numeratorWhere?.length) errors.push('a rate needs a numerator condition')
      else errors.push(...clauseErrors(proposal.source.numeratorWhere, source, 'the numerator'))
    }
    if (proposal.dimensions.length > 2) errors.push('a metric may be split by at most two dimensions')
    if (new Set(proposal.dimensions).size !== proposal.dimensions.length) errors.push('a dimension is listed twice')
    for (const dimension of proposal.dimensions) {
      if (!DIMENSIONS[dimension]) errors.push(`unknown dimension ${dimension}`)
      else if (!(dimension in source.dimensions)) errors.push(`${proposal.source.table} cannot be split by ${dimension}`)
    }
  }
  if (!proposal.rationale) errors.push('say why the metric is needed')
  const words = [proposal.label, proposal.rationale, ...proposal.synonyms].join(' ').toLowerCase()
  for (const topic of catalog.excluded || EXCLUDED_TOPICS) if (topic.pattern?.test(words)) errors.push(`a metric cannot cover this: ${topic.reason}`)
  return errors
}

const matches = (row, clause) => {
  const value = Object.hasOwn(row, clause.field) ? row[clause.field] : undefined
  if (clause.op === 'in') return clause.values.some((item) => String(item) === String(value))
  if (clause.op === 'not_in') return !clause.values.some((item) => String(item) === String(value))
  if (clause.op === 'eq') return String(clause.values[0]) === String(value)
  if (clause.op === 'ne') return String(clause.values[0]) !== String(value)
  const number = Number(value)
  if (!Number.isFinite(number)) return false
  return clause.op === 'gt' ? number > clause.values[0] : clause.op === 'gte' ? number >= clause.values[0] : clause.op === 'lt' ? number < clause.values[0] : number <= clause.values[0]
}

/** Turn an approved proposal into a catalog metric. Only this module does it, and it is the only place a proposal's data becomes behavior. */
export const compileMetric = (proposal, governed = {}, domain = proposal.id.split('.')[0]) => {
  const source = METRIC_SOURCES[proposal.source.table]
  const always = source.always || []
  const fieldOf = Object.fromEntries(proposal.dimensions.map((dimension) => [dimension, source.dimensions[dimension]]))
  const asRow = (row, extra) => ({ ...Object.fromEntries(Object.entries(fieldOf).map(([dimension, field]) => [dimension, row[field]])), ...extra })
  return Object.freeze({
    id: proposal.id,
    label: proposal.label,
    unit: proposal.unit,
    basis: 'observed',
    measure: Object.freeze({ agg: proposal.measure }),
    synonyms: Object.freeze([...proposal.synonyms]),
    dimensions: Object.freeze([...proposal.dimensions]),
    domain,
    governed: Object.freeze({ ...governed }),
    from: (tables) => (tables[proposal.source.table] || []).filter((row) => always.every((clause) => matches(row, clause)) && proposal.source.where.every((clause) => matches(row, clause))).map((row) => {
      if (proposal.measure === 'sum') return asRow(row, { value: Number(row[proposal.source.valueField]) || 0 })
      if (proposal.measure === 'ratio') return asRow(row, { num: proposal.source.numeratorWhere.every((clause) => matches(row, clause)) ? 1 : 0, den: 1 })
      return asRow(row, {})
    }),
  })
}

const view = (record) => ({
  id: record.id, state: record.state, proposer: record.proposer, proposedAt: record.proposedAt,
  decidedBy: record.decidedBy || null, decidedAt: record.decidedAt || null, decisionNote: record.decisionNote || '',
  proposal: clone(record.proposal), problems: clone(record.problems || []),
})

/**
 * The registry of metric proposals. A steward's decision needs the steward
 * role and cannot be the proposer's own, so one person cannot add a number to
 * the catalog alone. Nothing here reads a row.
 */
export const createMetricRegistry = ({ now = () => new Date().toISOString(), catalog = REPORT_CATALOG, snapshot = null } = {}) => {
  const records = new Map((snapshot?.proposals || []).map((record) => [record.id, clone(record)]))
  let counter = snapshot?.counter || 0
  const find = (id) => {
    const record = records.get(id)
    if (!record) throw new Error(`no metric proposal ${id}`)
    return record
  }
  const approved = () => [...records.values()].filter((record) => record.state === 'approved')

  const decide = ({ id, approver, approverRoles = [], note = '', state }) => {
    const record = find(id)
    if (record.state !== 'pending') return { ok: false, errors: ['this proposal is not waiting for a decision'] }
    if (!approver) return { ok: false, errors: ['an approver is required'] }
    if (!approverRoles.includes(METRIC_STEWARD_ROLE)) return { ok: false, errors: [`only a ${METRIC_STEWARD_ROLE} decides a metric`] }
    if (approver === record.proposer) return { ok: false, errors: ['the proposer cannot decide their own metric'] }
    if (state === 'approved') {
      // The catalog may have gained this id since the proposal was made.
      const problems = validateMetricProposal(record.proposal, { catalog: api.catalog() })
      if (problems.length) return { ok: false, errors: problems }
    }
    Object.assign(record, { state, decidedBy: approver, decidedAt: now(), decisionNote: text(note, 300) })
    return { ok: true, proposal: view(record) }
  }

  const api = {
    snapshot: () => ({ counter, proposals: [...records.values()].map(clone) }),

    /** An analyst proposes a metric. A proposal with problems is refused with the reasons and is not stored. */
    propose: ({ proposer, proposal }) => {
      if (!proposer) return { ok: false, errors: ['a proposer is required'] }
      if (records.size >= MAX_PROPOSALS) return { ok: false, errors: ['too many metric proposals are held; ask a steward to decide the pending ones'] }
      const normalized = normalizeMetricProposal(proposal)
      const errors = validateMetricProposal(normalized, { catalog: api.catalog() })
      if (errors.length) return { ok: false, errors }
      if ([...records.values()].some((record) => record.state === 'pending' && record.proposal.id === normalized.id)) return { ok: false, errors: [`${normalized.id} already has a pending proposal`] }
      counter += 1
      const record = { id: `MP-${String(counter).padStart(4, '0')}`, state: 'pending', proposer, proposedAt: now(), proposal: normalized }
      records.set(record.id, record)
      return { ok: true, proposal: view(record) }
    },
    withdraw: ({ id, proposer }) => {
      const record = find(id)
      if (record.proposer !== proposer) return { ok: false, errors: ['only the proposer can withdraw a proposal'] }
      if (record.state !== 'pending') return { ok: false, errors: ['this proposal is not waiting for a decision'] }
      record.state = 'withdrawn'
      return { ok: true, proposal: view(record) }
    },
    approve: (input) => decide({ ...input, state: 'approved' }),
    reject: (input) => decide({ ...input, state: 'rejected' }),

    get: (id) => view(find(id)),
    list: ({ state = null, proposer = null } = {}) => [...records.values()].filter((record) => (!state || record.state === state) && (!proposer || record.proposer === proposer)).map(view),

    /** The catalog with every approved metric added, under a version that says how many were. */
    catalog: () => {
      // A stored record that no longer passes the checks (an edited snapshot) is left out rather than compiled.
      const extra = approved().filter((record) => validateMetricProposal(record.proposal, { catalog }).length === 0)
        .map((record) => compileMetric(record.proposal, { proposalId: record.id, approvedBy: record.decidedBy, approvedAt: record.decidedAt }, catalog.metrics.find((item) => item.id.startsWith(`${record.proposal.id.split('.')[0]}.`))?.domain))
      return extra.length ? Object.freeze({ ...catalog, version: `${catalog.version}+m${extra.length}`, metrics: Object.freeze([...catalog.metrics, ...extra]) }) : catalog
    },
  }
  return Object.freeze(api)
}
