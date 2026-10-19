import { createPolicy, validatePolicy } from './policy.js'

/**
 * Approval policies for the reports module. They are data, so an institution
 * can change who signs off without a code change. Designing a report and
 * running it on request are the author's own acts. Publishing a report that
 * agents then run unattended, on a schedule or on a condition, and exporting
 * its numbers outside the portal both need a data steward. Subscribing to a
 * published report is the person's own act and needs no approver. The platform
 * names one approver; that the author may not approve their own report is
 * enforced in the report library and recorded on the card as a gap.
 */
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', authority: 'unit', ...overrides })

export const REPORTS_POLICIES = Object.freeze([
  policy({
    id: 'reports.publish-data-steward',
    title: 'A data steward publishes reports that agents run on their own, and approves exports',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'data-steward',
    appliesTo: { workUnitIds: ['highered.reports.report-build', 'highered.reports.report-export'] },
    objective: 'A published report runs without anyone watching and may message people, and an export leaves the portal, so a second person who answers for the data checks it first.',
    explanation: 'Publishing a report for agents to run, or exporting a report, needs a data steward.',
    dependsOn: [{ type: 'module', id: 'reports' }, { type: 'role', id: 'data-steward' }],
  }),
])

export const REPORTS_POLICY_IDS = Object.freeze(REPORTS_POLICIES.map((item) => item.id))

export const validateReportsPolicies = (policies = REPORTS_POLICIES) => {
  const ids = new Set()
  const errors = []
  for (const item of policies) {
    errors.push(...validatePolicy(item))
    if (ids.has(item.id)) errors.push(`duplicate policy id: ${item.id}`)
    ids.add(item.id)
  }
  return errors
}
