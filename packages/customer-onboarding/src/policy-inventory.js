import { POLICY_TAXONOMY } from '../../../src/contracts/policy.js'

/** Synthetic draft configuration only. Institutions must replace ids, scopes and source mappings. */
export const policyInventoryExample = () => ({
  synthetic: true,
  configuration: {
    ownerId: 'example-policy-owner', requirementsOwnerId: 'example-requirements-owner', taxonomy: POLICY_TAXONOMY,
    organizations: [{ id: 'example-institution', institutionId: 'example-institution', parentId: null }, { id: 'example-campus', institutionId: 'example-institution', parentId: 'example-institution' }],
    assignments: [], requirements: [],
  },
  assuranceExample:{enabled:false,timezone:'UTC',hour:9,leadDays:30,repeatDays:7,reminderRetentionDays:90,evidenceRetention:'retain-audit-history',destination:'policy-workspace-inbox',routes:[{organizationId:'example-campus',recipientIds:['example-policy-owner']}]},
  proposedRequirement: {
    id: 'example-record-release', institutionId: 'example-institution', organizationIds: ['example-campus'],
    workspaceIds: ['records'], moduleIds: ['records'], ownerId: 'example-requirements-owner',
    obligation: 'A records release requires the applicable consent and independent review.', sourceReference: 'example://institution-approved-source/section',
    expectedOutcome: 'require_consent', policyIds: [], testIds: [], approvedBy: null, approvedAt: null,
  },
  coverage: 'unknown',
  instructions: 'Replace example ids and source references; administrator-approved requirement mappings need approvedBy and approvedAt. An empty matrix is unknown coverage. Configure explicit read/write/review assignments through the authenticated policy catalog API. Existing sign-in, storage and signing setup covers credentials and rotation.',
})
