export const LOGMAP_CONTRACT_VERSION = '2026-08-26.logmap.v1'

export const LOGMAP_OPERATIONS = ['cohort_map_slice_preview']

const cloneValue = (value) => JSON.parse(JSON.stringify(value))

const buildRouteReason = () => {
  return 'Render an interactive recruiting cohort map from HigherEd-owned cohort filters, hygiene status, and geospatial slicing rules.'
}

const COMMON_REQUEST_SCHEMA = [
  {
    field: 'operation',
    type: 'string',
    required: 'Required',
    description: 'Requested LogMap mapping capability.',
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
    description: 'Artifacts HigherEd wants back, such as `slice_summary`, `geo_tiles`, or `duplicate_clusters`.',
  },
  {
    field: 'cohortContext',
    type: 'object',
    required: 'Required',
    description: 'HigherEd recruiting cohort context, including filters, sources, hygiene signals, and slice metrics.',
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
    description: 'Echo of the LogMap operation that produced the response.',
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
    field: 'artifacts',
    type: 'object',
    required: 'Optional',
    description: 'Operation-specific artifacts grouped into explicit keys for downstream consumers.',
  },
]

export const LOGMAP_OPERATION_CONTRACTS = {
  cohort_map_slice_preview: {
    operation: 'cohort_map_slice_preview',
    label: 'Cohort map preview',
    requestedArtifacts: ['slice_summary', 'geo_tiles', 'duplicate_clusters', 'normalized_addresses'],
    requestSchema: [
      {
        field: 'mapRequest',
        type: 'object',
        required: 'Required',
        description: 'Requested query text, map view, and aggregation settings for the cohort map.',
      },
      ...COMMON_REQUEST_SCHEMA,
    ],
    responseSchema: [
      {
        field: 'sliceSummary',
        type: 'object',
        required: 'Required',
        description: 'Top-level counts for the requested cohort map slice.',
      },
      {
        field: 'geoTiles',
        type: 'array',
        required: 'Required',
        description: 'Aggregated map tiles or regions with counts and notes for the visible slice.',
      },
      {
        field: 'duplicateClusters',
        type: 'array',
        required: 'Optional',
        description: 'Potential person or household duplicates affecting the slice.',
      },
      {
        field: 'normalizedAddresses',
        type: 'object',
        required: 'Optional',
        description: 'Address-quality and normalization status for mapped cohort members.',
      },
      ...COMMON_RESPONSE_SCHEMA,
    ],
    exampleRequest: {
      operation: 'cohort_map_slice_preview',
      reason: buildRouteReason(),
      requestedArtifacts: ['slice_summary', 'geo_tiles', 'duplicate_clusters', 'normalized_addresses'],
      cohortContext: {
        period: 'Next semester',
        population: 'Prospects',
        filters: {
          gender: 'Male',
          minimum_gpa: 3.5,
          residency: 'All',
          legacy: 'Include',
          sibling: 'Include',
        },
        source_mix: 'Blended',
        hygiene: {
          duplicate_strategy: 'Person + household',
          address_normalization: 'Required before map display',
        },
      },
      mapRequest: {
        queryText: 'Show me on the map where all my male prospects are who have greater than a 3.5 GPA.',
        viewMode: 'territory',
        aggregation: 'metro_area',
      },
      route: {
        system: 'LogMap',
        domain: 'recruiting',
        source: 'HigherEd UI shell',
        surface: 'cohort_builder',
        interaction: 'map_preview',
        operation: 'cohort_map_slice_preview',
        contract_version: LOGMAP_CONTRACT_VERSION,
      },
    },
    exampleResponse: {
      status: 'ok',
      operation: 'cohort_map_slice_preview',
      reason: buildRouteReason(),
      route: {
        system: 'LogMap',
        domain: 'recruiting',
        source: 'HigherEd UI shell',
        surface: 'cohort_builder',
        interaction: 'map_preview',
        operation: 'cohort_map_slice_preview',
        contract_version: LOGMAP_CONTRACT_VERSION,
      },
      sliceSummary: {
        visible_people: 218,
        mapped_regions: 6,
        duplicate_clusters: 12,
        normalized_address_rate: '94%',
      },
      geoTiles: [
        { label: 'New York City', count: 74, note: 'High-density urban prospects with strong visit overlap.' },
        { label: 'Long Island', count: 39, note: 'In-state commuting segment with alumni depth.' },
        { label: 'Hudson Valley', count: 28, note: 'Field-travel cluster for counselor and alumni visits.' },
      ],
      duplicateClusters: [
        { label: 'Household duplicate review', count: 7 },
        { label: 'Same-person probable matches', count: 5 },
      ],
      normalizedAddresses: {
        normalized: 205,
        pending_review: 13,
      },
      artifacts: {
        slice_summary: 'included',
        geo_tiles: 'included',
        duplicate_clusters: 'included',
        normalized_addresses: 'included',
      },
    },
  },
}

export const getLogMapOperationContract = (operation = 'cohort_map_slice_preview') => {
  return cloneValue(LOGMAP_OPERATION_CONTRACTS[operation] || LOGMAP_OPERATION_CONTRACTS.cohort_map_slice_preview)
}

export const buildLogMapOperationRoute = ({
  operation = 'cohort_map_slice_preview',
  surface = 'cohort_builder',
  interaction = 'map_preview',
} = {}) => ({
  system: 'LogMap',
  domain: 'recruiting',
  source: 'HigherEd UI shell',
  surface,
  interaction,
  operation,
  contract_version: LOGMAP_CONTRACT_VERSION,
})

export const buildLogMapRequest = ({
  operation = 'cohort_map_slice_preview',
  reason,
  requestedArtifacts,
  cohortContext = {},
  mapRequest = {},
  route = {},
} = {}) => {
  const contract = getLogMapOperationContract(operation)

  return {
    operation,
    reason: reason || buildRouteReason(operation),
    requestedArtifacts: requestedArtifacts || contract.requestedArtifacts,
    cohortContext,
    mapRequest,
    route: {
      ...buildLogMapOperationRoute({ operation }),
      ...route,
    },
  }
}

export const buildLogMapResponse = ({
  operation = 'cohort_map_slice_preview',
  status = 'ok',
  reason,
  route = {},
  sliceSummary = {},
  geoTiles = [],
  duplicateClusters = [],
  normalizedAddresses = {},
  artifacts = {},
} = {}) => ({
  status,
  operation,
  reason: reason || buildRouteReason(operation),
  route: {
    ...buildLogMapOperationRoute({ operation }),
    ...route,
  },
  sliceSummary,
  geoTiles,
  duplicateClusters,
  normalizedAddresses,
  artifacts,
})

export const buildLogMapCurlExample = ({ body, operation = body?.operation || 'cohort_map_slice_preview' } = {}) => {
  const requestBody = body || getLogMapOperationContract(operation).exampleRequest

  return [
    'curl -X POST "$VITE_LOGMAP_API_BASE_URL$VITE_LOGMAP_ENDPOINT_PATH"',
    '  -H "Content-Type: application/json"',
    '  -H "$VITE_LOGMAP_AUTH_SCHEME $VITE_LOGMAP_API_TOKEN"',
    `  -d '${JSON.stringify(requestBody, null, 2)}'`,
  ].join(' \\\n')
}
