export const MARKETCIRCLE_CONTRACT_VERSION = '2026-08-26.marketcircle.v3'

export const MARKETCIRCLE_OPERATIONS = [
  'campaign_plan_parse',
  'campaign_draft_initialize',
  'campaign_dashboard_preview',
]

const cloneValue = (value) => JSON.parse(JSON.stringify(value))

const buildRouteReason = (operation) => {
  switch (operation) {
    case 'campaign_draft_initialize':
      return 'Initialize a recruiting campaign draft from guided HigherEd inputs.'
    case 'campaign_dashboard_preview':
      return 'Project campaign readiness, touch volume, and notification outcomes for the recruiting dashboard.'
    case 'campaign_plan_parse':
    default:
      return 'Interpret a natural-language recruiting command into a governed MarketCircle campaign draft.'
  }
}

const COMMON_REQUEST_SCHEMA = [
  {
    field: 'operation',
    type: 'string',
    required: 'Required',
    description: 'Requested MarketCircle recruiting capability.',
  },
  {
    field: 'reason',
    type: 'string',
    required: 'Recommended',
    description: 'Human-readable explanation for why HigherEd is calling this operation.',
  },
  {
    field: 'requestedArtifacts',
    type: 'array',
    required: 'Optional',
    description: 'Artifacts HigherEd wants back, such as `campaign_draft`, `dashboard_preview`, or `notifications_preview`.',
  },
  {
    field: 'campaignContext',
    type: 'object',
    required: 'Required',
    description: 'HigherEd recruiting context, including period configuration, workbench values, and cohort summary.',
  },
  {
    field: 'route',
    type: 'object',
    required: 'Recommended',
    description: 'Boundary metadata describing source system, domain, operation, interaction mode, and contract version.',
  },
]

const COMMON_RESPONSE_SCHEMA = [
  {
    field: 'status',
    type: 'string',
    required: 'Required',
    description: 'Normalized result such as `ok`, `needs_input`, or `blocked`.',
  },
  {
    field: 'operation',
    type: 'string',
    required: 'Required',
    description: 'Echo of the MarketCircle operation that produced the response.',
  },
  {
    field: 'reason',
    type: 'string',
    required: 'Recommended',
    description: 'Service-friendly explanation of the response intent.',
  },
  {
    field: 'route',
    type: 'object',
    required: 'Recommended',
    description: 'Routing metadata for audits, tracing, and integration handoff.',
  },
  {
    field: 'missingFields',
    type: 'array',
    required: 'Optional',
    description: 'Metadata gaps that should drive guided UI prompts before launch or approval.',
  },
  {
    field: 'artifacts',
    type: 'object',
    required: 'Optional',
    description: 'Operation-specific artifacts grouped into explicit keys for downstream consumers.',
  },
]

export const MARKETCIRCLE_OPERATION_CONTRACTS = {
  campaign_plan_parse: {
    operation: 'campaign_plan_parse',
    label: 'Command parsing',
    requestedArtifacts: ['campaign_draft', 'dashboard_preview', 'notifications_preview'],
    requestSchema: [
      {
        field: 'commandText',
        type: 'string',
        required: 'Required',
        description: 'Plain-English campaign or plan command from a provost, registrar, or recruiting operator.',
      },
      ...COMMON_REQUEST_SCHEMA,
    ],
    responseSchema: [
      {
        field: 'campaignDraft',
        type: 'object',
        required: 'Required',
        description: 'Normalized campaign draft derived from the incoming command.',
      },
      {
        field: 'dashboardPreview',
        type: 'object',
        required: 'Optional',
        description: 'Projected dashboard metrics generated while parsing the plan.',
      },
      {
        field: 'notificationsPreview',
        type: 'array',
        required: 'Optional',
        description: 'Preview notifications that HigherEd can display or route downstream.',
      },
      ...COMMON_RESPONSE_SCHEMA,
    ],
    exampleRequest: {
      operation: 'campaign_plan_parse',
      reason: buildRouteReason('campaign_plan_parse'),
      commandText: 'Create a plan for next semester for all students within the state. Use channels SMS and Instagram. Use message M-060126 for males, and F-061026 for females. Use media from XXXX, reels 1-5 for Instagram. Start and end date TBD.',
      requestedArtifacts: ['campaign_draft', 'dashboard_preview', 'notifications_preview'],
      campaignContext: {
        owner: 'Provost + Registrar',
        campaignPeriod: 'next_semester',
        workbenchState: {
          campaignNotificationMode: 'milestones',
          campaignNotificationChannel: 'SMS',
        },
        periodConfig: {
          next_semester: { label: 'Next semester' },
        },
        cohortSummary: {},
      },
      route: {
        system: 'MarketCircle',
        domain: 'recruiting',
        source: 'HigherEd UI shell',
        surface: 'campaign_command_center',
        interaction: 'command_parse',
        operation: 'campaign_plan_parse',
        contract_version: MARKETCIRCLE_CONTRACT_VERSION,
      },
    },
    exampleResponse: {
      status: 'needs_input',
      operation: 'campaign_plan_parse',
      reason: 'Command parsed but launch dates are still missing.',
      campaignDraft: {
        action: 'Plan',
        period_key: 'next_semester',
        period_label: 'Next semester',
        audience: {
          label: 'all students within the state',
          population: 'Students',
          geography_scope: 'In-state',
        },
        channels: ['SMS', 'Instagram'],
        message_bindings: {
          male: 'M-060126',
          female: 'F-061026',
          counselors: null,
        },
        media_binding: {
          source: 'XXXX',
          reels: '1-5',
          primary_channel: 'Instagram',
        },
        schedule_window: {
          start_date: 'TBD',
          end_date: 'TBD',
          status: 'Needs dates',
        },
      },
      dashboardPreview: {
        readiness: 'Needs dates',
        projected_touches: 1333,
      },
      notificationsPreview: [
        {
          title: 'Action needed',
          delivery: 'SMS',
          detail: 'Campaign is blocked on start and end dates.',
        },
      ],
      missingFields: ['start_date', 'end_date'],
      artifacts: {
        campaign_draft: 'included',
        dashboard_preview: 'included',
        notifications_preview: 'included',
      },
      route: {
        system: 'MarketCircle',
        domain: 'recruiting',
        source: 'HigherEd UI shell',
        surface: 'campaign_command_center',
        interaction: 'service_response',
        operation: 'campaign_plan_parse',
        contract_version: MARKETCIRCLE_CONTRACT_VERSION,
      },
    },
  },
  campaign_draft_initialize: {
    operation: 'campaign_draft_initialize',
    label: 'Draft initialization',
    requestedArtifacts: ['campaign_draft', 'missing_fields'],
    requestSchema: [
      {
        field: 'commandText',
        type: 'string',
        required: 'Optional',
        description: 'Original plain-English prompt, when the draft originated from a command.',
      },
      ...COMMON_REQUEST_SCHEMA,
    ],
    responseSchema: [
      {
        field: 'campaignDraft',
        type: 'object',
        required: 'Required',
        description: 'Draft campaign assembled from guided wizard inputs.',
      },
      ...COMMON_RESPONSE_SCHEMA,
    ],
    exampleRequest: {
      operation: 'campaign_draft_initialize',
      reason: buildRouteReason('campaign_draft_initialize'),
      commandText: '',
      requestedArtifacts: ['campaign_draft', 'missing_fields'],
      campaignContext: {
        owner: 'Provost + Registrar',
        campaignPeriod: 'next_semester',
        workbenchState: {
          campaignName: 'Next semester in-state outreach',
          campaignAudience: 'All students within the state',
          campaignGeography: 'In-state',
          campaignChannels: 'SMS, Instagram',
        },
        periodConfig: {
          next_semester: { label: 'Next semester' },
        },
        cohortSummary: {},
      },
      route: {
        system: 'MarketCircle',
        domain: 'recruiting',
        source: 'HigherEd UI shell',
        surface: 'campaign_wizard',
        interaction: 'guided_draft',
        operation: 'campaign_draft_initialize',
        contract_version: MARKETCIRCLE_CONTRACT_VERSION,
      },
    },
    exampleResponse: {
      status: 'needs_input',
      operation: 'campaign_draft_initialize',
      reason: 'Draft initialized but required launch metadata is incomplete.',
      campaignDraft: {
        campaign_name: 'Next semester in-state outreach',
        audience: 'All students within the state',
        geography: 'In-state',
        channels: ['SMS', 'Instagram'],
      },
      missingFields: ['start_date', 'end_date'],
      artifacts: {
        campaign_draft: 'included',
        missing_fields: 'included',
      },
      route: {
        system: 'MarketCircle',
        domain: 'recruiting',
        source: 'HigherEd UI shell',
        surface: 'campaign_wizard',
        interaction: 'service_response',
        operation: 'campaign_draft_initialize',
        contract_version: MARKETCIRCLE_CONTRACT_VERSION,
      },
    },
  },
  campaign_dashboard_preview: {
    operation: 'campaign_dashboard_preview',
    label: 'Dashboard preview',
    requestedArtifacts: ['dashboard_preview', 'notifications_preview'],
    requestSchema: COMMON_REQUEST_SCHEMA,
    responseSchema: [
      {
        field: 'dashboardPreview',
        type: 'object',
        required: 'Required',
        description: 'Readiness, touch volume, response expectation, and appointment projection for the campaign.',
      },
      {
        field: 'notificationsPreview',
        type: 'array',
        required: 'Recommended',
        description: 'Operator notifications that summarize launch, milestones, and action-needed outcomes.',
      },
      ...COMMON_RESPONSE_SCHEMA,
    ],
    exampleRequest: {
      operation: 'campaign_dashboard_preview',
      reason: buildRouteReason('campaign_dashboard_preview'),
      requestedArtifacts: ['dashboard_preview', 'notifications_preview'],
      campaignContext: {
        owner: 'Provost + Registrar',
        campaignPeriod: 'next_semester',
        workbenchState: {
          campaignDashboardRequested: true,
          campaignNotificationMode: 'milestones',
          campaignNotificationChannel: 'SMS',
        },
        periodConfig: {},
        cohortSummary: {
          target_population: 1333,
          scheduled_touches: 1813,
          expected_replies: 344,
          appointments_booked: 82,
        },
      },
      route: {
        system: 'MarketCircle',
        domain: 'recruiting',
        source: 'HigherEd UI shell',
        surface: 'campaign_dashboard',
        interaction: 'dashboard_preview',
        operation: 'campaign_dashboard_preview',
        contract_version: MARKETCIRCLE_CONTRACT_VERSION,
      },
    },
    exampleResponse: {
      status: 'ok',
      operation: 'campaign_dashboard_preview',
      reason: 'Dashboard preview assembled from the active draft and cohort summary.',
      dashboardPreview: {
        readiness: 'Launch ready',
        projected_touches: 1813,
        expected_replies: 344,
        projected_appointments: 82,
      },
      notificationsPreview: [
        {
          title: 'Campaign launched',
          delivery: 'SMS',
          detail: 'Campaign is ready for delivery.',
        },
      ],
      missingFields: [],
      artifacts: {
        dashboard_preview: 'included',
        notifications_preview: 'included',
      },
      route: {
        system: 'MarketCircle',
        domain: 'recruiting',
        source: 'HigherEd UI shell',
        surface: 'campaign_dashboard',
        interaction: 'service_response',
        operation: 'campaign_dashboard_preview',
        contract_version: MARKETCIRCLE_CONTRACT_VERSION,
      },
    },
  },
}

export const MARKETCIRCLE_REQUEST_SCHEMA = cloneValue(MARKETCIRCLE_OPERATION_CONTRACTS.campaign_plan_parse.requestSchema)

export const MARKETCIRCLE_RESPONSE_SCHEMA = cloneValue(MARKETCIRCLE_OPERATION_CONTRACTS.campaign_plan_parse.responseSchema)

export const MARKETCIRCLE_EXAMPLE_REQUEST_BODY = cloneValue(MARKETCIRCLE_OPERATION_CONTRACTS.campaign_plan_parse.exampleRequest)

export const MARKETCIRCLE_EXAMPLE_RESPONSE_BODY = cloneValue(MARKETCIRCLE_OPERATION_CONTRACTS.campaign_plan_parse.exampleResponse)

export const getMarketCircleOperationContract = (operation = 'campaign_plan_parse') => {
  const contract = MARKETCIRCLE_OPERATION_CONTRACTS[operation] || MARKETCIRCLE_OPERATION_CONTRACTS.campaign_plan_parse
  return cloneValue(contract)
}

export const buildMarketCircleOperationRoute = ({
  operation = 'campaign_plan_parse',
  interaction = 'ui_preview',
  surface,
  reason,
} = {}) => ({
  system: 'MarketCircle',
  domain: 'recruiting',
  source: 'HigherEd UI shell',
  surface: surface || (operation === 'campaign_draft_initialize'
    ? 'campaign_wizard'
    : operation === 'campaign_dashboard_preview'
    ? 'campaign_dashboard'
    : 'campaign_command_center'),
  interaction,
  operation,
  reason: reason || buildRouteReason(operation),
  contract_version: MARKETCIRCLE_CONTRACT_VERSION,
})

export const buildMarketCircleRequestContext = ({
  owner = 'Provost + Registrar',
  campaignPeriod,
  workbenchState = {},
  periodConfig = {},
  cohortSummary = {},
} = {}) => ({
  owner,
  campaignPeriod,
  workbenchState,
  periodConfig,
  cohortSummary,
})

export const buildMarketCircleRequest = ({
  operation = 'campaign_plan_parse',
  commandText = '',
  campaignContext = {},
  requestedArtifacts,
  reason,
  interaction,
} = {}) => {
  const contract = getMarketCircleOperationContract(operation)

  return {
    operation,
    reason: reason || buildRouteReason(operation),
    commandText,
    requestedArtifacts: requestedArtifacts || contract.requestedArtifacts,
    campaignContext,
    route: buildMarketCircleOperationRoute({
      operation,
      interaction: interaction || (operation === 'campaign_draft_initialize'
        ? 'guided_draft'
        : operation === 'campaign_dashboard_preview'
        ? 'dashboard_preview'
        : 'command_parse'),
      reason,
    }),
  }
}

export const buildMarketCircleCurlExample = ({ body, operation = body?.operation || 'campaign_plan_parse' } = {}) => {
  const requestBody = body || getMarketCircleOperationContract(operation).exampleRequest
  const serializedBody = JSON.stringify(requestBody, null, 2).replace(/'/g, "'\\''")

  return [
    'curl -X POST https://marketcircle.example/api/recruiting/campaigns \\',
    "  -H 'Content-Type: application/json' \\",
    `  -d '${serializedBody}'`,
  ].join('\n')
}

export const normalizeMarketCircleResponse = (response = {}) => {
  const contract = getMarketCircleOperationContract(response.operation || 'campaign_plan_parse')
  const operation = response.operation || contract.operation
  const reason = response.reason || buildRouteReason(operation)

  return {
    status: response.status || 'ok',
    operation,
    reason,
    campaignDraft: response.campaignDraft || null,
    dashboardPreview: response.dashboardPreview || null,
    notificationsPreview: Array.isArray(response.notificationsPreview) ? response.notificationsPreview : [],
    missingFields: Array.isArray(response.missingFields) ? response.missingFields : [],
    requestedArtifacts: Array.isArray(response.requestedArtifacts) && response.requestedArtifacts.length
      ? response.requestedArtifacts
      : contract.requestedArtifacts,
    artifacts: response.artifacts || null,
    route: {
      ...buildMarketCircleOperationRoute({
        operation,
        interaction: response.route?.interaction || 'service_response',
        reason,
        surface: response.route?.surface,
      }),
      ...(response.route || {}),
    },
  }
}

export const buildMarketCircleResponse = ({
  operation = 'campaign_plan_parse',
  status = 'ok',
  reason,
  campaignDraft = null,
  dashboardPreview = null,
  notificationsPreview = [],
  missingFields = [],
  requestedArtifacts,
  artifacts,
} = {}) => {
  const contract = getMarketCircleOperationContract(operation)

  return normalizeMarketCircleResponse({
    status,
    operation,
    reason: reason || (missingFields.length
      ? `${contract.label} is incomplete and needs additional metadata.`
      : `${contract.label} completed successfully.`),
    campaignDraft,
    dashboardPreview,
    notificationsPreview,
    missingFields,
    requestedArtifacts: requestedArtifacts || contract.requestedArtifacts,
    artifacts,
    route: buildMarketCircleOperationRoute({
      operation,
      interaction: 'service_response',
      reason,
    }),
  })
}
