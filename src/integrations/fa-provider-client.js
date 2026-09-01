export const DEFAULT_FA_PROVIDER_BASE_URL = 'https://api.example-fa-provider.com'

export const getFAProviderRuntimeConfig = () => {
  const apiBaseUrl = import.meta.env?.VITE_FA_PROVIDER_API_BASE_URL || ''
  const enabled = String(import.meta.env?.VITE_FA_PROVIDER_ENABLED || 'false').toLowerCase() === 'true'
  const endpointPath = import.meta.env?.VITE_FA_PROVIDER_ENDPOINT_PATH || '/api/v1/aid-applications'
  const authScheme = import.meta.env?.VITE_FA_PROVIDER_AUTH_SCHEME || 'Bearer'
  const authToken = import.meta.env?.VITE_FA_PROVIDER_API_TOKEN || ''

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

export const buildFAProviderApplicationRequest = ({
  studentId = 'student-unknown',
  aidYear = '2026-27',
  profile = {},
  term = 'fall',
  requestedFields = ['needs_analysis', 'dependency_status', 'household_income'],
} = {}) => ({
  studentId,
  aidYear,
  term,
  requestedFields,
  profile: {
    dependencyStatus: profile.dependencyStatus || 'unknown',
    citizenshipStatus: profile.citizenshipStatus || 'unknown',
    householdSize: profile.householdSize || null,
    incomeBand: profile.incomeBand || null,
    residency: profile.residency || 'unknown',
    term: profile.term || term,
  },
  source: 'HigherEd student aid workflow',
  dataUse: 'external_federal_aid_information',
})

export const buildFAProviderApplicationResponse = ({
  studentId = 'student-unknown',
  status = 'in_review',
  trackingId = 'FA-UNKNOWN',
  applicationId = 'fa-app-unknown',
  estimatedNeed = null,
  awardSummary = 'Aid application received and awaiting provider review.',
  requiredDocuments = [],
  providerMetadata = {},
} = {}) => ({
  studentId,
  status,
  trackingId,
  applicationId,
  estimatedNeed,
  awardSummary,
  requiredDocuments,
  providerMetadata: {
    providerName: 'Federal aid provider',
    requestedAidYear: providerMetadata.requestedAidYear || '2026-27',
    statusCode: providerMetadata.statusCode || status,
    lastUpdatedAt: providerMetadata.lastUpdatedAt || new Date().toISOString(),
    ...providerMetadata,
  },
})

export const syncFAProviderApplication = ({
  studentId = 'student-unknown',
  aidYear = '2026-27',
  profile = {},
  term = 'fall',
} = {}) => {
  const config = getFAProviderRuntimeConfig()
  const request = buildFAProviderApplicationRequest({
    studentId,
    aidYear,
    profile,
    term,
  })

  const response = buildFAProviderApplicationResponse({
    studentId,
    status: 'in_review',
    trackingId: `FA-${aidYear.replace(/[^a-zA-Z0-9]/g, '-')}-${studentId}`,
    providerMetadata: {
      requestedAidYear: aidYear,
      statusCode: 'in_review',
      lastUpdatedAt: new Date().toISOString(),
    },
  })

  return {
    config,
    request,
    response,
    integrationLabel: 'Federal aid provider',
    mode: config.mode,
    endpoint: config.endpoint,
    message: 'FA provider request assembled with mock-safe payload and response contract.',
  }
}
