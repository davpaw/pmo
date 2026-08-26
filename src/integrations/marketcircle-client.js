import {
  buildMarketCircleCurlExample,
  buildMarketCircleRequest,
  buildMarketCircleRequestContext,
  buildMarketCircleResponse,
  getMarketCircleOperationContract,
} from '../contracts/marketcircle.js'

export const MARKETCIRCLE_CAMPAIGN_DEFAULTS = {
  campaignCommand: 'Create a plan for next semester for all students within the state. Use channels SMS and Instagram. Use message M-060126 for males, and F-061026 for females. Use media from XXXX, reels 1-5 for Instagram. Start and end date TBD.',
  campaignWizardActive: false,
  campaignWizardStep: 0,
  campaignName: 'Next semester in-state outreach',
  campaignAudience: 'All students within the state',
  campaignGeography: 'In-state',
  campaignChannels: 'SMS, Instagram',
  campaignMaleMessage: 'M-060126',
  campaignFemaleMessage: 'F-061026',
  campaignMediaSource: 'XXXX',
  campaignMediaReels: '1-5',
  campaignStartDate: 'TBD',
  campaignEndDate: 'TBD',
  campaignNotificationMode: 'milestones',
  campaignNotificationChannel: 'SMS',
  campaignDashboardRequested: false,
}

export const MARKETCIRCLE_WORKFLOW_TEMPLATES = {
  suspect_nurture: 'For next academic year, normalize counselor and event suspect lists, filter for business and education interest, promote qualified students into prospect review, and send SMS nudges to book virtual intro meetings before assigning recruiter follow-up.',
  prospect_yield: 'For the current class, score direct-admit and early-decision prospects against the active rubric, split them by yield likelihood and aid sensitivity, route legacies to alumni interviewers, and escalate unresponsive high-fit students to recruiter call campaigns.',
  regional_travel: 'For next semester, find health sciences prospects in the Midwest, subdivide them by travel radius, assign local alumni for in-person interviews, generate a recruiter travel plan with school visits, and backfill missed meetings with virtual appointments and reminders.',
}

export const MARKETCIRCLE_COMMAND_TEMPLATES = {
  statewide_yield: 'Create a plan for next semester for all students within the state. Use channels SMS and Instagram. Use message M-060126 for males, and F-061026 for females. Use media from XXXX, reels 1-5 for Instagram. Start and end date TBD.',
  inquiry_nurture: 'Create a campaign for the next academic year for inbound inquiry students interested in nursing within 150 miles of campus. Use channels SMS, email, and Instagram. Use message N-070126 for students and C-070126 for counselors. Use media from HealthLaunch, reels 2-4 for Instagram. Start date August 15 and end date November 30.',
  legacy_push: 'Create a plan for the current class for legacy prospects in-state and neighboring counties. Use channels phone, SMS, and alumni interview. Use message L-052026 for females and L-052126 for males. Use media from LegacyYield, reels 1-3 for Instagram. Start date May 20 and end date July 15.',
}

export const MARKETCIRCLE_CAMPAIGN_WIZARD_STEPS = [
  {
    id: 'foundation',
    label: 'Foundation',
    prompt: 'Name the campaign and define the period, audience, and geography.',
  },
  {
    id: 'channels',
    label: 'Channels',
    prompt: 'Choose channels and bind the right message and media assets.',
  },
  {
    id: 'schedule',
    label: 'Schedule',
    prompt: 'Set timing, notifications, and dashboard delivery expectations.',
  },
  {
    id: 'review',
    label: 'Review',
    prompt: 'Review the campaign draft and request the live dashboard.',
  },
]

const titleCaseWords = (value = '') => value.replace(/\b\w/g, (match) => match.toUpperCase())

export const parseMarketCircleDelimitedList = (value = '') => {
  return value
    .split(/,| and /i)
    .map((item) => item.trim())
    .filter(Boolean)
}

export const getMarketCircleRuntimeConfig = () => {
  const apiBaseUrl = import.meta.env.VITE_MARKETCIRCLE_API_BASE_URL || ''
  const enabled = import.meta.env.VITE_MARKETCIRCLE_ENABLED === 'true'
  const endpointPath = import.meta.env.VITE_MARKETCIRCLE_ENDPOINT_PATH || '/api/recruiting/campaigns'
  const authScheme = import.meta.env.VITE_MARKETCIRCLE_AUTH_SCHEME || 'Bearer'
  const authToken = import.meta.env.VITE_MARKETCIRCLE_API_TOKEN || ''

  return {
    enabled,
    apiBaseUrl,
    endpointPath,
    authScheme,
    authToken,
    endpoint: apiBaseUrl ? `${apiBaseUrl.replace(/\/$/, '')}${endpointPath}` : endpointPath,
    mode: enabled && apiBaseUrl ? 'live' : 'mock',
    authConfigured: Boolean(authToken),
  }
}

const extractDateValue = (command, label) => {
  const match = command.match(new RegExp(`${label}\\s+([^.;]+)`, 'i'))

  if (!match) {
    return { value: 'TBD', status: 'TBD' }
  }

  const value = match[1].trim()
  return {
    value,
    status: /tbd|to be determined/i.test(value) ? 'TBD' : 'Defined',
  }
}



export const buildMarketCircleCampaignRequest = ({
  operation = 'campaign_plan_parse',
  workbenchState = {},
  periodConfig = {},
  cohortSummary = {},
  requestedArtifacts = ['campaign_draft'],
} = {}) => {
  const campaignContext = buildMarketCircleRequestContext({
    campaignPeriod: workbenchState.campaignPeriod,
    workbenchState,
    periodConfig,
    cohortSummary,
  })

  return buildMarketCircleRequest({
    operation,
    commandText: workbenchState.campaignCommand || MARKETCIRCLE_CAMPAIGN_DEFAULTS.campaignCommand,
    campaignContext,
    requestedArtifacts,
  })
}

export const buildMarketCircleCampaignResponse = ({
  operation = 'campaign_plan_parse',
  campaignDraft,
  dashboardPreview = null,
  notificationsPreview = [],
  missingFields = [],
  requestedArtifacts,
  artifacts,
  reason,
} = {}) => {
  return buildMarketCircleResponse({
    operation,
    status: missingFields.length ? 'needs_input' : 'ok',
    reason,
    campaignDraft,
    dashboardPreview,
    notificationsPreview,
    missingFields,
    requestedArtifacts,
    artifacts,
  })
}

const buildMarketCircleArtifactState = (requestedArtifacts = [], availableArtifacts = {}) => {
  return requestedArtifacts.reduce((result, artifactKey) => ({
    ...result,
    [artifactKey]: availableArtifacts[artifactKey] ? 'included' : 'pending',
  }), {})
}

export const buildMarketCircleCampaignPlanModel = ({ workbenchState, periodConfig }) => {
  const operation = 'campaign_plan_parse'
  const operationContract = getMarketCircleOperationContract(operation)
  const clientConfig = getMarketCircleRuntimeConfig()
  const command = (workbenchState.campaignCommand || '').trim() || MARKETCIRCLE_CAMPAIGN_DEFAULTS.campaignCommand
  const normalizedCommand = command.toLowerCase()
  const action = normalizedCommand.includes('plan') ? 'Plan' : normalizedCommand.includes('campaign') ? 'Campaign' : 'Campaign plan'

  const periodKey = normalizedCommand.includes('next academic year')
    ? 'next_year'
    : normalizedCommand.includes('current class')
    ? 'current_class'
    : normalizedCommand.includes('custom period') || normalizedCommand.includes('academic-calendar')
    ? 'custom_period'
    : 'next_semester'
  const period = periodConfig[periodKey]
  const populationLabel = normalizedCommand.includes('prospect')
    ? 'Prospects'
    : normalizedCommand.includes('suspect')
    ? 'Suspects'
    : normalizedCommand.includes('student')
    ? 'Students'
    : 'Target population'

  const geographyMatch = command.match(/for\s+(.+?)\.\s*use channels/i)
  const audienceClause = geographyMatch?.[1]?.trim() || 'Audience not fully specified'
  const inState = /within the state|in-state|within state/i.test(command)
  const channelsMatch = command.match(/use channels\s+([^.;]+)/i)
  const channels = parseMarketCircleDelimitedList(channelsMatch?.[1] || '').map((item) => item.toUpperCase() === 'SMS' ? 'SMS' : titleCaseWords(item.toLowerCase()))
  const maleMessageMatch = command.match(/use message\s+([A-Za-z0-9-]+)\s+for males/i)
  const femaleMessageMatch = command.match(/(?:and|,)\s*([A-Za-z0-9-]+)\s+for females/i)
  const genericMessageMatch = command.match(/use message\s+([A-Za-z0-9-]+)\s+for students/i)
  const counselorMessageMatch = command.match(/(?:and|,)\s*([A-Za-z0-9-]+)\s+for counselors/i)
  const mediaMatch = command.match(/use media from\s+([^,.;]+)(?:,\s*reels?\s*([^.;]+))?/i)
  const startDate = extractDateValue(command, 'start date')
  const endDate = extractDateValue(command, 'end date')
  const channelBindings = channels.map((channel) => ({
    channel,
    asset: channel === 'Instagram'
      ? (mediaMatch?.[1]?.trim() || 'Unassigned media source')
      : channel === 'SMS'
      ? (maleMessageMatch?.[1] || genericMessageMatch?.[1] || 'Unassigned SMS message')
      : 'Template to assign',
  }))
  const scheduleStatus = startDate.status === 'Defined' && endDate.status === 'Defined' ? 'Ready to schedule' : 'Needs dates'
  const audienceRules = [
    inState ? 'Filter to in-state people only.' : 'No geography lock inferred yet.',
    `Population type resolves to ${populationLabel.toLowerCase()}.`,
    channels.length ? `Activate channels ${channels.join(', ')}.` : 'No channels inferred yet.',
  ]
  const draftPayload = {
    action,
    period_key: periodKey,
    period_label: period.label,
    audience: {
      label: audienceClause,
      population: populationLabel,
      geography_scope: inState ? 'In-state' : 'Unspecified',
    },
    channels,
    message_bindings: {
      male: maleMessageMatch?.[1] || genericMessageMatch?.[1] || null,
      female: femaleMessageMatch?.[1] || genericMessageMatch?.[1] || null,
      counselors: counselorMessageMatch?.[1] || null,
    },
    media_binding: {
      source: mediaMatch?.[1]?.trim() || null,
      reels: mediaMatch?.[2]?.trim() || null,
      primary_channel: channels.includes('Instagram') ? 'Instagram' : null,
    },
    schedule_window: {
      start_date: startDate.value,
      end_date: endDate.value,
      status: scheduleStatus,
    },
    governance: {
      owner: 'Provost + Registrar',
      approval_state: scheduleStatus === 'Ready to schedule' ? 'Draft ready for review' : 'Blocked on dates',
    },
  }

  const missingFields = [
    draftPayload.schedule_window.start_date === 'TBD' ? 'start_date' : null,
    draftPayload.schedule_window.end_date === 'TBD' ? 'end_date' : null,
  ].filter(Boolean)
  const request = buildMarketCircleCampaignRequest({
    operation: 'campaign_plan_parse',
    workbenchState: {
      ...workbenchState,
      campaignPeriod: periodKey,
      campaignCommand: command,
    },
    periodConfig,
    requestedArtifacts: ['campaign_draft', 'dashboard_preview', 'notifications_preview'],
  })
  const response = buildMarketCircleCampaignResponse({
    operation,
    campaignDraft: draftPayload,
    requestedArtifacts: request.requestedArtifacts,
    artifacts: buildMarketCircleArtifactState(request.requestedArtifacts, {
      campaign_draft: draftPayload,
    }),
    missingFields,
  })

  return {
    command,
    operation,
    operationContract,
    clientConfig,
    request,
    response,
    curlExample: buildMarketCircleCurlExample({ body: request }),
    draftPayload,
    summaryCards: [
      {
        label: 'Command type',
        value: action,
        note: 'Natural-language recruiting instructions become a structured campaign draft.',
      },
      {
        label: 'Target period',
        value: period.label,
        note: `${populationLabel} are routed into a period-bound plan with preserved source intent.`,
      },
      {
        label: 'Active channels',
        value: channels.length ? channels.join(' + ') : 'Unassigned',
        note: 'Channel mix drives message, media, and downstream workflow requirements.',
      },
      {
        label: 'Schedule status',
        value: scheduleStatus,
        note: `Start ${startDate.value} · End ${endDate.value}`,
      },
    ],
    audienceRules,
    channelBindings,
    preview: JSON.stringify(draftPayload, null, 2),
  }
}

export const buildMarketCircleCampaignDraftModel = ({ workbenchState, campaignPlan }) => {
  const operation = 'campaign_draft_initialize'
  const operationContract = getMarketCircleOperationContract(operation)
  const clientConfig = getMarketCircleRuntimeConfig()
  const channels = parseMarketCircleDelimitedList(workbenchState.campaignChannels)
  const draftPayload = {
    campaign_name: workbenchState.campaignName || 'Draft campaign',
    audience: workbenchState.campaignAudience || campaignPlan.draftPayload.audience.label,
    geography: workbenchState.campaignGeography || campaignPlan.draftPayload.audience.geography_scope,
    channels,
    message_bindings: {
      male: workbenchState.campaignMaleMessage || null,
      female: workbenchState.campaignFemaleMessage || null,
    },
    media_binding: {
      source: workbenchState.campaignMediaSource || null,
      reels: workbenchState.campaignMediaReels || null,
    },
    schedule_window: {
      start_date: workbenchState.campaignStartDate || 'TBD',
      end_date: workbenchState.campaignEndDate || 'TBD',
    },
    source_command: campaignPlan.command,
  }
  const missingFields = [
    !draftPayload.campaign_name ? 'campaign_name' : null,
    !draftPayload.audience ? 'audience' : null,
    !channels.length ? 'channels' : null,
    !draftPayload.schedule_window.start_date || /tbd/i.test(draftPayload.schedule_window.start_date) ? 'start_date' : null,
    !draftPayload.schedule_window.end_date || /tbd/i.test(draftPayload.schedule_window.end_date) ? 'end_date' : null,
  ].filter(Boolean)
  const request = buildMarketCircleCampaignRequest({
    operation,
    workbenchState,
    periodConfig: {},
    requestedArtifacts: operationContract.requestedArtifacts,
  })
  const response = buildMarketCircleCampaignResponse({
    operation,
    campaignDraft: draftPayload,
    requestedArtifacts: request.requestedArtifacts,
    artifacts: buildMarketCircleArtifactState(request.requestedArtifacts, {
      campaign_draft: draftPayload,
      missing_fields: missingFields,
    }),
    missingFields,
  })

  return {
    operation,
    operationContract,
    clientConfig,
    request,
    response,
    curlExample: buildMarketCircleCurlExample({ body: request }),
    draftPayload,
  }
}

export const buildMarketCircleCampaignWizardDefaults = (campaignPlan) => ({
  campaignWizardActive: true,
  campaignWizardStep: 0,
  campaignName: `${campaignPlan.draftPayload.period_label} ${campaignPlan.draftPayload.audience.geography_scope.toLowerCase()} outreach`,
  campaignAudience: campaignPlan.draftPayload.audience.label,
  campaignGeography: campaignPlan.draftPayload.audience.geography_scope,
  campaignChannels: campaignPlan.draftPayload.channels.join(', '),
  campaignMaleMessage: campaignPlan.draftPayload.message_bindings.male || '',
  campaignFemaleMessage: campaignPlan.draftPayload.message_bindings.female || '',
  campaignMediaSource: campaignPlan.draftPayload.media_binding.source || '',
  campaignMediaReels: campaignPlan.draftPayload.media_binding.reels || '',
  campaignStartDate: campaignPlan.draftPayload.schedule_window.start_date,
  campaignEndDate: campaignPlan.draftPayload.schedule_window.end_date,
  campaignNotificationMode: 'milestones',
  campaignNotificationChannel: 'SMS',
  campaignDashboardRequested: false,
})

export const buildMarketCircleCampaignDashboardModel = ({
  workbenchState,
  campaignPlan,
  workbenchSummaryCards,
  numberFormatter,
}) => {
  const operation = 'campaign_dashboard_preview'
  const operationContract = getMarketCircleOperationContract(operation)
  const clientConfig = getMarketCircleRuntimeConfig()
  const channels = parseMarketCircleDelimitedList(workbenchState.campaignChannels)
  const hasDates = !/tbd/i.test(workbenchState.campaignStartDate) && !/tbd/i.test(workbenchState.campaignEndDate)
  const assetsReady = [workbenchState.campaignMaleMessage, workbenchState.campaignFemaleMessage, workbenchState.campaignMediaSource]
    .filter(Boolean)
    .length
  const targetPopulation = workbenchSummaryCards[0].value
  const populationCount = Number.parseInt(String(targetPopulation).replace(/,/g, ''), 10)
  const scheduledTouches = Math.round(populationCount * Math.max(channels.length, 1) * 0.68)
  const expectedReplies = Math.round(scheduledTouches * 0.19)
  const appointmentsBooked = Math.round(expectedReplies * 0.24)
  const formatNumber = (value) => numberFormatter.format(value)
  const notifications = [
    {
      title: 'Campaign launched',
      delivery: workbenchState.campaignNotificationChannel,
      detail: `${workbenchState.campaignName} is ready for ${channels.join(' + ') || 'configured'} delivery once dates are confirmed.`,
    },
    {
      title: 'Milestone reached',
      delivery: workbenchState.campaignNotificationChannel,
      detail: `${appointmentsBooked} projected meetings booked from ${expectedReplies} responses in the active cohort.`,
    },
    {
      title: 'Action needed',
      delivery: workbenchState.campaignNotificationChannel,
      detail: hasDates ? 'Schedule window is set and ready for approval routing.' : 'Campaign is blocked on start and end dates.',
    },
  ]

  const missingFields = [
    !hasDates ? 'schedule_window' : null,
    !workbenchState.campaignMaleMessage ? 'male_message' : null,
    !workbenchState.campaignFemaleMessage ? 'female_message' : null,
    !workbenchState.campaignMediaSource ? 'media_source' : null,
  ].filter(Boolean)
  const request = buildMarketCircleCampaignRequest({
    operation,
    workbenchState,
    periodConfig: {},
    cohortSummary: {
      target_population: populationCount,
      scheduled_touches: scheduledTouches,
      expected_replies: expectedReplies,
      appointments_booked: appointmentsBooked,
    },
    requestedArtifacts: operationContract.requestedArtifacts,
  })
  const response = buildMarketCircleCampaignResponse({
    operation,
    campaignDraft: campaignPlan.draftPayload,
    dashboardPreview: {
      readiness: hasDates ? 'Launch ready' : 'Needs dates',
      projected_touches: scheduledTouches,
      expected_replies: expectedReplies,
      projected_appointments: appointmentsBooked,
    },
    notificationsPreview: notifications,
    requestedArtifacts: request.requestedArtifacts,
    artifacts: buildMarketCircleArtifactState(request.requestedArtifacts, {
      dashboard_preview: true,
      notifications_preview: notifications,
    }),
    missingFields,
  })

  return {
    campaignPlan,
    operation,
    operationContract,
    clientConfig,
    request,
    response,
    curlExample: buildMarketCircleCurlExample({ body: request }),
    summaryCards: [
      {
        label: 'Campaign name',
        value: workbenchState.campaignName || 'Draft campaign',
        note: `${workbenchState.campaignAudience} · ${workbenchState.campaignGeography}`,
      },
      {
        label: 'Projected touches',
        value: formatNumber(scheduledTouches),
        note: `${channels.length || 1} active channels across the targeted campaign population.`,
      },
      {
        label: 'Expected responses',
        value: formatNumber(expectedReplies),
        note: `${formatNumber(appointmentsBooked)} likely meetings or interviews from the current plan.`,
      },
      {
        label: 'Readiness',
        value: hasDates ? 'Launch ready' : 'Needs dates',
        note: `Assets ready: ${assetsReady}/3 · Notification mode ${titleCaseWords(workbenchState.campaignNotificationMode)}.`,
      },
    ],
    channelPills: channels,
    notifications,
    dashboardRequested: workbenchState.campaignDashboardRequested,
    metadataPreview: JSON.stringify({
      campaign_name: workbenchState.campaignName,
      audience: workbenchState.campaignAudience,
      geography: workbenchState.campaignGeography,
      channels,
      male_message: workbenchState.campaignMaleMessage,
      female_message: workbenchState.campaignFemaleMessage,
      media_source: workbenchState.campaignMediaSource,
      media_reels: workbenchState.campaignMediaReels,
      start_date: workbenchState.campaignStartDate,
      end_date: workbenchState.campaignEndDate,
      notification_mode: workbenchState.campaignNotificationMode,
      notification_channel: workbenchState.campaignNotificationChannel,
    }, null, 2),
  }
}

export const invokeMarketCircleOperation = async ({
  requestBody,
  buildFallbackResponse,
  signal,
  fetchImpl = globalThis.fetch,
  fallbackToMock = true,
} = {}) => {
  const clientConfig = getMarketCircleRuntimeConfig()
  const fallbackResponse = typeof buildFallbackResponse === 'function' ? buildFallbackResponse() : null

  if (!clientConfig.enabled || !clientConfig.apiBaseUrl || typeof fetchImpl !== 'function') {
    return {
      mode: 'mock',
      endpoint: clientConfig.endpoint,
      requestBody,
      responseBody: fallbackResponse,
    }
  }

  const headers = {
    'Content-Type': 'application/json',
  }

  if (clientConfig.authConfigured) {
    headers.Authorization = `${clientConfig.authScheme} ${clientConfig.authToken}`
  }

  try {
    const transportResponse = await fetchImpl(clientConfig.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody),
      signal,
    })
    const responseBody = await transportResponse.json()

    return {
      mode: 'live',
      endpoint: clientConfig.endpoint,
      requestBody,
      responseBody,
    }
  } catch (error) {
    if (!fallbackToMock) {
      throw error
    }

    return {
      mode: 'mock-fallback',
      endpoint: clientConfig.endpoint,
      error: error instanceof Error ? error.message : String(error),
      requestBody,
      responseBody: fallbackResponse,
    }
  }
}
