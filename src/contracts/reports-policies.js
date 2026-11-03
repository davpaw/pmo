import { createPolicy, validatePolicy } from './policy.js'

/**
 * Versioned institutional policy data. Numeric gates and read-side exception
 * flags are evaluated by the shared decision point against trusted server facts.
 * A flag never authorizes a write; proposal approval remains a human decision.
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
  policy({
  "id": "reports.author-cannot-approve",
  "title": "A report version’s author cannot approve its publication or export",
  "kind": "separation_of_duties",
  "effect": "deny",
  "appliesTo": {
    "workUnitIds": [
      "highered.reports.report-build",
      "highered.reports.report-export"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "actor.id"
      },
      "operator": "equals",
      "valueFrom": {
        "path": "server.report.authorId"
      }
    }
  ],
  "explanation": "A report version’s author cannot approve its publication or export.",
  "objective": "A report version’s author cannot approve its publication or export."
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
