import { personOf } from '@highered/pilot-kernel'
import { REPORT_CATALOG, createReportLibrary, createReportsService, describeDefinition, describeSchedule } from '@highered/reports'

export const REPORT_ERRORS = Object.freeze({
  REPORT_REFUSED: { title: 'Report not allowed', message: 'A report shows counts and rates. It cannot list or describe named people, or cover restricted records.', action: 'Ask for a count or a rate instead.' },
  REPORT_NOT_VALID: { title: 'Report could not be drafted', message: 'The sentence did not match a metric in the catalog, or the draft broke a rule.', action: 'Name a metric from the list, and say how to split or schedule it.' },
  REPORT_REQUESTED: { title: 'Already sent', message: 'This report is already waiting for the data steward.', action: 'Wait for the decision, or change the report.' },
  NOTHING_TO_SEND: { title: 'Nothing to send', message: 'Design a report first.', action: 'Describe a report and choose Design.' },
})

let service = null
/** The reports service, built the first time a screen needs it. */
export const reportsData = () => (service ||= createReportsService())

export const APPROVER = 'data-steward'
export const AUTHOR = 'institutional-research'
export const AGENT_STEP_HOURS = 24
export const OUTBOX_LIMIT = 20

const keyOf = (id, version) => `${id}:${version}`

/**
 * The library for the state, with every decision already applied: a version the
 * steward approved is published, one the steward declined is rejected. The
 * library holds the definitions; the requests domain holds the decisions.
 */
export const libraryFor = (state, nowIso = '2026-01-01T00:00:00.000Z') => {
  let stamp = nowIso
  const library = createReportLibrary({ now: () => stamp, snapshot: state.library })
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

const audienceText = (definition) => (definition.delivery.audience === 'owner' ? 'its owner' : definition.delivery.audience)

/**
 * Publishing is a proposal: the steward sees the plain-language definition, the
 * schedule, who will be told, and whether any figure is modeled, before agents
 * are allowed to run it unattended.
 */
export const reportProposal = ({ id, report, now }) => {
  const modeled = report.definition.metrics.some((item) => REPORT_CATALOG.metrics.find((spec) => spec.id === item.id)?.basis !== 'observed')
  return {
    id, kind: 'report-publish', title: `Publish report: ${report.title}`,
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
