import {
  buildLogMapCurlExample,
  buildLogMapRequest,
  buildLogMapResponse,
  getLogMapOperationContract,
} from '../contracts/logmap.js'

export const getLogMapRuntimeConfig = () => {
  const enabled = String(import.meta.env.VITE_LOGMAP_ENABLED || 'false').toLowerCase() === 'true'
  const apiBaseUrl = import.meta.env.VITE_LOGMAP_API_BASE_URL || ''
  const endpointPath = import.meta.env.VITE_LOGMAP_ENDPOINT_PATH || '/api/recruiting/maps'
  const authScheme = import.meta.env.VITE_LOGMAP_AUTH_SCHEME || 'Bearer'
  const authToken = import.meta.env.VITE_LOGMAP_API_TOKEN || ''

  return {
    enabled,
    apiBaseUrl,
    endpointPath,
    authScheme,
    authConfigured: Boolean(authToken),
    mode: enabled && apiBaseUrl ? 'live' : 'mock',
  }
}

const buildLogMapArtifactState = (requestedArtifacts = [], availableArtifacts = {}) => {
  return requestedArtifacts.reduce((result, artifactKey) => ({
    ...result,
    [artifactKey]: availableArtifacts[artifactKey] ? 'included' : 'pending',
  }), {})
}

export const buildLogMapCohortViewModel = ({ workbench, workbenchState }) => {
  const operation = 'cohort_map_slice_preview'
  const operationContract = getLogMapOperationContract(operation)
  const clientConfig = getLogMapRuntimeConfig()
  const genderLabels = {
    all: 'All students',
    male: 'Male students',
    female: 'Female students',
    nonbinary: 'Nonbinary students',
  }
  const residencyLabels = {
    all: 'All residency groups',
    local: 'Local students',
    in_state: 'In-state students',
    out_of_state: 'Out-of-state students',
    international: 'International students',
  }
  const sourceLabels = {
    blended: 'Blended sources',
    paid: 'Paid source data',
    inbound: 'Inbound interest',
    interaction: 'Past interactions',
    relationship: 'Relationship intelligence',
  }

  const request = buildLogMapRequest({
    operation,
    cohortContext: {
      period: workbench.period.label,
      population: workbenchState.populationType === 'suspects' ? 'Suspects' : 'Prospects',
      filters: {
        gender: genderLabels[workbenchState.genderFilter] || genderLabels.all,
        minimum_gpa: workbenchState.minGpa,
        residency: residencyLabels[workbenchState.residencyFilter] || residencyLabels.all,
        legacy: workbenchState.legacyFilter === 'only' ? 'Only' : workbenchState.legacyFilter === 'exclude' ? 'Exclude' : 'Include',
        sibling: workbenchState.siblingFilter === 'only' ? 'Only' : workbenchState.siblingFilter === 'exclude' ? 'Exclude' : 'Include',
      },
      source_mix: sourceLabels[workbenchState.sourceMix] || sourceLabels.blended,
      hygiene: {
        duplicate_strategy: 'Person + household',
        address_normalization: 'Required before map display',
      },
    },
    mapRequest: {
      queryText: workbenchState.mapQuery,
      viewMode: 'territory',
      aggregation: workbenchState.mapAggregation,
    },
  })

  const visibleCount = Math.max(18, Math.round(workbench.populationTotal * workbench.filterMultiplier))
  const normalizedRate = Math.max(82, Math.min(99, 90 + Math.round(workbench.channelReadiness / 8)))
  const duplicateClusters = Math.max(2, Math.round(visibleCount * (0.03 + workbench.sourceComplexity / 60)))
  const geoTiles = workbench.mapTiles.map((tile) => ({
    label: tile.label,
    count: tile.count,
    note: tile.note,
  }))
  const response = buildLogMapResponse({
    operation,
    sliceSummary: {
      visible_people: visibleCount,
      mapped_regions: geoTiles.length,
      duplicate_clusters: duplicateClusters,
      normalized_address_rate: `${normalizedRate}%`,
    },
    geoTiles,
    duplicateClusters: [
      { label: 'Household duplicate review', count: Math.max(1, Math.round(duplicateClusters * 0.58)) },
      { label: 'Same-person probable matches', count: Math.max(1, Math.round(duplicateClusters * 0.42)) },
    ],
    normalizedAddresses: {
      normalized: Math.round(visibleCount * normalizedRate / 100),
      pending_review: visibleCount - Math.round(visibleCount * normalizedRate / 100),
    },
    artifacts: buildLogMapArtifactState(operationContract.requestedArtifacts, {
      slice_summary: true,
      geo_tiles: geoTiles.length,
      duplicate_clusters: true,
      normalized_addresses: true,
    }),
  })

  return {
    integrationLabel: 'LogMap cohort map',
    operationLabel: operationContract.label,
    operationContract,
    clientConfig,
    request,
    response,
    curlExample: buildLogMapCurlExample({ body: request }),
    summaryCards: [
      {
        label: 'Visible people',
        value: `${visibleCount}`,
        note: 'Current cohort members matching the active slice and map filters.',
      },
      {
        label: 'Duplicate review',
        value: `${duplicateClusters}`,
        note: 'Potential person or household duplicates to clear before release.',
      },
      {
        label: 'Address quality',
        value: `${normalizedRate}%`,
        note: 'Members with normalized address data ready for geospatial slicing.',
      },
      {
        label: 'Geo regions',
        value: `${geoTiles.length}`,
        note: 'Visible territory buckets returned by LogMap for the current query.',
      },
    ],
  }
}

export const buildLogMapChannelsViewModel = ({ student, phase, intent, question }) => {
  const operation = 'logmap-channels'
  const operationContract = getLogMapOperationContract(operation)
  const clientConfig = getLogMapRuntimeConfig()

  const intentConfig = {
    ride_assist: {
      priority: 'high',
      safetyContext: 'Student ride assist request near campus travel window.',
      events: [
        { channel: 'Safety dispatch', action: 'Ride assist created', status: 'queued' },
        { channel: 'Student messaging', action: 'Pickup instructions sent', status: 'delivered' },
      ],
      summary: {
        intent: 'ride_assist',
        escalated: false,
        eta: '6-10 minutes',
      },
    },
    emergency_report: {
      priority: 'critical',
      safetyContext: 'Student emergency report with immediate escalation path.',
      events: [
        { channel: 'Emergency dispatch', action: 'Incident escalated', status: 'active' },
        { channel: 'Campus safety', action: 'Responder alert sent', status: 'active' },
        { channel: 'Student messaging', action: 'Safety guidance delivered', status: 'delivered' },
      ],
      summary: {
        intent: 'emergency_report',
        escalated: true,
        eta: 'Immediate',
      },
    },
    portal_ai: {
      priority: 'normal',
      safetyContext: 'Portal AI context routing across student modules.',
      events: [
        { channel: 'AI planning', action: 'Question triage complete', status: 'ok' },
        { channel: 'Student-safe orchestration', action: 'Module guidance assembled', status: 'ok' },
      ],
      summary: {
        intent: 'portal_ai',
        escalated: false,
        eta: 'Instant',
      },
    },
    support_ticket_create: {
      priority: 'high',
      safetyContext: 'Student support ticket intake and staffed follow-up routing.',
      events: [
        { channel: 'Support intake', action: 'Ticket intake accepted', status: 'queued' },
        { channel: 'Jira bridge', action: 'Issue payload prepared', status: 'ready' },
        { channel: 'Student messaging', action: 'Confirmation message sent', status: 'delivered' },
      ],
      summary: {
        intent: 'support_ticket_create',
        escalated: false,
        eta: 'Within 1 business day',
      },
    },
  }

  const selectedIntent = intentConfig[intent] || intentConfig.portal_ai

  const request = buildLogMapRequest({
    operation,
    reason: 'Route student portal interactions through approved LogMap channels.',
    requestedArtifacts: operationContract.requestedArtifacts,
    cohortContext: {
      period: 'Current term',
      population: 'Students',
      filters: {
        campus: 'Pittsburgh',
        phase,
      },
      actor: {
        student_id: student?.id || 'unknown',
        student_name: student?.name || 'Unknown student',
      },
    },
    channelRequest: {
      intent,
      priority: selectedIntent.priority,
      origin: 'student_portal',
      safetyContext: selectedIntent.safetyContext,
      question: question || '',
    },
  })

  const response = buildLogMapResponse({
    operation,
    channelEvents: selectedIntent.events,
    routingSummary: selectedIntent.summary,
    artifacts: {
      channel_events: selectedIntent.events.length ? 'included' : 'pending',
      routing_summary: 'included',
    },
  })

  return {
    integrationLabel: 'LogMap channels',
    operationLabel: operationContract.label,
    operationContract,
    clientConfig,
    request,
    response,
    curlExample: buildLogMapCurlExample({ body: request, operation }),
  }
}
