import { approvalState, auditTrail, canonical, reconstructSend, requiredApproverOrgs, sendGate, sha256, verifyPackage } from './campaign-package.js'

/**
 * Campaign governance reporting and send reconstruction (step 8.52.7). Pure functions over the facts the other campaign
 * modules already produce: frozen packages, approval decisions and delivery records. Nothing here changes a fact.
 *
 * A report row is one package version. Its `state` is one of draft, in-review, approved, rejected, expired, invalidated,
 * dispatched or failed: what was done with the package (dispatched, failed) wins over the approval state it reached.
 * `reconstructionOf` replays one send from its own records and says whether they agree with each other.
 */

export const REPORT_STATES = Object.freeze(['draft', 'in-review', 'approved', 'rejected', 'expired', 'invalidated', 'dispatched', 'failed'])
export const EXECUTION = Object.freeze(['not-run', 'dispatched', 'failed'])
const RAN = new Set(['sent', 'simulated', 'dry-run'])

/** What was done with this version: failed if any channel failed or was refused, dispatched if one went through, else not-run. */
export const executionOf = (pkg, deliveries) => {
  const mine = deliveries.filter((item) => item.packageId === pkg.id && item.version === pkg.version)
  if (!mine.length) return 'not-run'
  return mine.some((item) => item.status === 'failed' || item.status === 'refused') ? 'failed' : mine.some((item) => RAN.has(item.status)) ? 'dispatched' : 'failed'
}

const rowOf = (pkg, decisions, deliveries, now) => {
  const approval = approvalState(pkg, decisions, now)
  const execution = executionOf(pkg, deliveries)
  const mine = deliveries.filter((item) => item.packageId === pkg.id && item.version === pkg.version)
  return {
    packageId: pkg.id, version: pkg.version, orgId: pkg.orgId, author: pkg.author,
    channels: [...pkg.channels], peopleTypes: [...pkg.peopleTypes], requiredOrgs: requiredApproverOrgs(pkg),
    cohortSnapshotId: pkg.cohort.snapshotId, cohortCount: pkg.cohort.count, contentHash: pkg.contentHash, frozenAt: pkg.frozenAt,
    approval, execution, state: execution === 'not-run' ? approval : execution,
    approvers: decisions.filter((item) => item.packageId === pkg.id && item.contentHash === pkg.contentHash && item.decision === 'approve').map((item) => item.reviewer).sort(),
    deliveries: mine.map((item) => ({ channel: item.channel, status: item.status, reason: item.reason ?? null, at: item.at })),
    sourceId: pkg.lineage?.sourceId ?? null, intact: verifyPackage(pkg),
  }
}

const matches = (row, filters) => (!filters.channel || row.channels.includes(filters.channel))
  && (!filters.ownerOrg || row.orgId === filters.ownerOrg || row.requiredOrgs.includes(filters.ownerOrg))
  && (!filters.peopleType || row.peopleTypes.includes(filters.peopleType))
  && (!filters.approval || row.approval === filters.approval)
  && (!filters.execution || row.execution === filters.execution)
  && (!filters.state || row.state === filters.state)

const tally = (rows, keys) => {
  const out = {}
  for (const row of rows) for (const key of keys(row)) out[key] = (out[key] ?? 0) + 1
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)))
}

/**
 * The governance report. `filters` (all optional): channel, ownerOrg, peopleType, approval, execution, state. Rows are
 * ordered by package id then version. `totals` counts the filtered rows by state, channel, owning organization and
 * people-type; a package with several channels is counted once under each. Every package appears: none is hidden by a
 * state, so a rejected or expired package is as visible as a sent one.
 */
export const campaignReport = ({ packages = [], decisions = [], deliveries = [], now = Date.now() } = {}, filters = {}) => {
  const rows = packages.map((pkg) => rowOf(pkg, decisions, deliveries, now))
    .filter((row) => matches(row, filters))
    .sort((a, b) => a.packageId.localeCompare(b.packageId) || a.version - b.version)
  return {
    generatedAt: new Date(now).toISOString(), filters: { ...filters }, rows,
    totals: {
      packages: rows.length,
      byState: tally(rows, (row) => [row.state]), byChannel: tally(rows, (row) => row.channels),
      byOrg: tally(rows, (row) => [row.orgId]), byPeopleType: tally(rows, (row) => row.peopleTypes),
      intendedAudience: rows.filter((row) => row.execution === 'dispatched').reduce((sum, row) => sum + row.cohortCount, 0),
    },
  }
}

/**
 * Replay one package version from its own records: the content, each section and media version, the decision chain with
 * what was in force at the time of each delivery, the cohort snapshot and the delivery outcomes. `consistent` is true only
 * when the records agree: the content still matches its fingerprint, every delivery names this content and snapshot, every
 * approver a delivery relied on appears in the decision list, and the send gate would have passed at the moment of the
 * delivery. Each disagreement is a `findings` entry; none is hidden.
 */
export const reconstructionOf = (pkg, decisions, deliveries, now = Date.now()) => {
  const mine = deliveries.filter((item) => item.packageId === pkg.id && item.version === pkg.version)
  const chain = decisions.filter((item) => item.packageId === pkg.id)
  const findings = []
  if (!verifyPackage(pkg)) findings.push({ code: 'PACKAGE_CHANGED' })
  for (const item of mine) {
    if (item.contentHash !== pkg.contentHash) findings.push({ code: 'DELIVERY_CONTENT_MISMATCH', channel: item.channel })
    if (item.cohortSnapshotId !== pkg.cohort.snapshotId) findings.push({ code: 'DELIVERY_SNAPSHOT_MISMATCH', channel: item.channel })
    if (!pkg.channels.includes(item.channel)) findings.push({ code: 'DELIVERY_CHANNEL_NOT_IN_PACKAGE', channel: item.channel })
    for (const used of item.approvals ?? []) {
      if (!chain.some((entry) => entry.orgId === used.orgId && entry.reviewer === used.reviewer && entry.decidedAt === used.decidedAt && entry.contentHash === pkg.contentHash)) findings.push({ code: 'DELIVERY_APPROVAL_NOT_RECORDED', channel: item.channel, orgId: used.orgId })
    }
    if (RAN.has(item.status)) {
      const atTime = sendGate(pkg, chain, Date.parse(item.at))
      for (const problem of atTime.problems) findings.push({ code: 'GATE_FAILED_AT_SEND', channel: item.channel, detail: problem.code, ...(problem.orgId ? { orgId: problem.orgId } : {}) })
    }
  }
  return {
    ...reconstructSend(pkg, chain),
    state: rowOf(pkg, chain, deliveries, now).state,
    decisions: auditTrail(pkg, chain),
    deliveries: mine.map((item) => ({ channel: item.channel, status: item.status, reason: item.reason ?? null, mode: item.mode ?? null, retryable: Boolean(item.retryable), at: item.at, contentHash: item.contentHash, cohortSnapshotId: item.cohortSnapshotId })),
    lineage: pkg.lineage ?? null,
    consistent: findings.length === 0, findings,
    evidenceHash: sha256(canonical({ contentHash: pkg.contentHash, decisions: chain.map((item) => [item.orgId, item.reviewer, item.decision, item.decidedAt, item.contentHash]), deliveries: mine.map((item) => [item.channel, item.status, item.at]) })),
  }
}

export const EXPORT_COLUMNS = Object.freeze(['packageId', 'version', 'state', 'approval', 'execution', 'orgId', 'author', 'channels', 'peopleTypes', 'requiredOrgs', 'approvers', 'cohortSnapshotId', 'cohortCount', 'contentHash', 'frozenAt', 'sourceId', 'intact', 'deliveries'])

// A cell that a spreadsheet would run as a formula is neutralised with a leading apostrophe.
const cell = (value) => {
  const raw = Array.isArray(value) ? value.map((item) => typeof item === 'object' ? `${item.channel}:${item.status}${item.reason ? `(${item.reason})` : ''}@${item.at}` : item).join('; ') : String(value ?? '')
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/**
 * Export a report as `csv` or `json`. Both keep every governance evidence column (version, content fingerprint, approvers,
 * cohort snapshot identity, delivery outcomes) and add the filters and the time the report was made, so a reviewer can tell
 * what was asked for. The JSON also carries the totals.
 */
export const exportReport = (report, format = 'csv') => {
  if (format === 'json') return JSON.stringify({ generatedAt: report.generatedAt, filters: report.filters, totals: report.totals, columns: EXPORT_COLUMNS, rows: report.rows }, null, 2)
  if (format !== 'csv') throw new Error(`Unknown export format: ${format}`)
  const head = `# generatedAt=${report.generatedAt} filters=${JSON.stringify(report.filters)}`
  return [head, EXPORT_COLUMNS.join(','), ...report.rows.map((row) => EXPORT_COLUMNS.map((column) => cell(row[column])).join(','))].join('\n')
}
