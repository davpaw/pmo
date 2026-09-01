import {
  buildAIRouterContext,
  buildAIRouterRequest,
} from '../contracts/ai-router.js'
import {
  buildFederalAidProviderRequest,
  buildFederalAidProviderResponse,
} from '../contracts/federal-aid-provider.js'

export const DEFAULT_FA_PROVIDER_BASE_URL = 'https://api.example-fa-provider.com'

export const FEDERAL_AID_SCHEDULER_PROFILES = {
  hourly: {
    cadence: 'hourly',
    cron: '0 * * * *',
    nextRunInMinutes: 60,
    owner: 'Financial aid operations',
  },
  nightly: {
    cadence: 'nightly',
    cron: '0 2 * * *',
    nextRunInMinutes: 60 * 24,
    owner: 'Financial aid operations',
  },
  closeout: {
    cadence: 'closeout',
    cron: '30 23 * * 1-5',
    nextRunInMinutes: 60 * 24,
    owner: 'Financial aid operations',
  },
}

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
} = {}) => {
  const request = buildFederalAidProviderRequest({
    studentId,
    aidYear,
    term,
    profile,
    requestedFields,
  })

  return {
    ...request,
    source: 'HigherEd student aid workflow',
    dataUse: 'external_federal_aid_information',
  }
}

export const buildFAProviderApplicationResponse = ({
  studentId = 'student-unknown',
  status = 'in_review',
  trackingId = 'FA-UNKNOWN',
  applicationId = 'fa-app-unknown',
  estimatedNeed = null,
  awardSummary = 'Aid application received and awaiting provider review.',
  requiredDocuments = [],
  providerMetadata = {},
  needAnalysis = {},
} = {}) => {
  const response = buildFederalAidProviderResponse({
    studentId,
    applicationId,
    providerTrackingId: trackingId,
    applicationStatus: status,
    needAnalysis: {
      ...needAnalysis,
      estimatedNeed: needAnalysis.estimatedNeed ?? estimatedNeed,
    },
    requiredDocuments,
    awardSummary,
    providerMetadata: {
      ...providerMetadata,
      requestedAidYear: providerMetadata.requestedAidYear || '2026-27',
      statusCode: providerMetadata.statusCode || status,
    },
  })

  return {
    ...response,
    trackingId: response.providerTrackingId,
    status: response.applicationStatus,
    estimatedNeed: response.needAnalysis.estimatedNeed,
  }
}

export const buildInstitutionalAidSchedulerPlan = ({
  studentId = 'student-unknown',
  aidYear = '2026-27',
  cadence = 'hourly',
  nextRunAt = new Date(Date.now() + 60 * 60 * 1000).toISOString(),
} = {}) => {
  const profile = FEDERAL_AID_SCHEDULER_PROFILES[cadence] || FEDERAL_AID_SCHEDULER_PROFILES.hourly

  return {
    studentId,
    aidYear,
    workflow: 'institutional_aid_review',
    cadence: profile.cadence,
    cron: profile.cron,
    nextRunAt,
    owner: profile.owner,
    triggerSource: 'federal_aid_provider',
  }
}

export const syncFAProviderApplication = ({
  studentId = 'student-unknown',
  aidYear = '2026-27',
  profile = {},
  term = 'fall',
  providerPayload = {},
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
    status: providerPayload.applicationStatus || 'in_review',
    trackingId: providerPayload.providerTrackingId || `FA-${aidYear.replace(/[^a-zA-Z0-9]/g, '-')}-${studentId}`,
    applicationId: providerPayload.applicationId || `fa-app-${studentId}`,
    estimatedNeed: providerPayload.needAnalysis?.estimatedNeed ?? providerPayload.estimatedNeed ?? null,
    awardSummary: providerPayload.awardSummary || 'Aid application received and awaiting provider review.',
    requiredDocuments: providerPayload.requiredDocuments || [],
    needAnalysis: providerPayload.needAnalysis || {},
    providerMetadata: {
      requestedAidYear: aidYear,
      statusCode: providerPayload.applicationStatus || 'in_review',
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

export const ingestFederalAidApplication = ({
  studentId = 'student-unknown',
  aidYear = '2026-27',
  providerPayload = {},
  cadence = 'hourly',
} = {}) => {
  const providerResponse = buildFAProviderApplicationResponse({
    studentId,
    status: providerPayload.applicationStatus || 'in_review',
    trackingId: providerPayload.providerTrackingId || `FA-${aidYear.replace(/[^a-zA-Z0-9]/g, '-')}-${studentId}`,
    applicationId: providerPayload.applicationId || `fa-app-${studentId}`,
    estimatedNeed: providerPayload.needAnalysis?.estimatedNeed ?? providerPayload.estimatedNeed ?? null,
    awardSummary: providerPayload.awardSummary || 'Aid application received and awaiting provider review.',
    requiredDocuments: providerPayload.requiredDocuments || [],
    needAnalysis: providerPayload.needAnalysis || {},
    providerMetadata: {
      requestedAidYear: aidYear,
      statusCode: providerPayload.applicationStatus || 'in_review',
      lastUpdatedAt: new Date().toISOString(),
    },
  })

  const schedulerPlan = buildInstitutionalAidSchedulerPlan({
    studentId,
    aidYear,
    cadence,
  })

  const aiRouterRequest = buildAIRouterRequest({
    operation: 'student_case_triage',
    task: 'billing_help',
    reason: 'Federal aid provider data arrived. Route it through the institutional aid review workflow and determine the student-safe next step.',
    systemPrompt: 'You are the HigherEd aid orchestration assistant. Use the federal aid feed as a trusted input, but keep all final institutional aid decisions inside the campus aid workflow. If the student is blocked by missing documents, verification, or holds, explain the next action and the owner clearly.',
    history: [{ role: 'system', content: 'Institutional aid feed received from the federal provider. Normalize it and determine the required student and staff next steps.' }],
    clientProfile: { id: studentId, persona: 'student-full', roles: ['student-full'] },
    context: buildAIRouterContext({
      persona: 'Student aid case',
      roles: ['student-full'],
      visibleModules: ['Finances', 'Support'],
      liveStatus: {
        financialAid: providerResponse.status,
        activeHolds: 0,
      },
      schedulePreferences: {},
      draftScheduleEdits: {},
      allowedActions: ['aid_checklist_review', 'support_handoff', 'document_followup'],
      workflowHints: [
        'Review federal aid data against the institutional IM model',
        'Handle required documents and hold routing explicitly',
        'Use the scheduled review cadence to prevent stale aid actions',
      ],
    }),
    requestedArtifacts: ['student_answer', 'intent', 'handoff_recommendation'],
  })

  return {
    studentId,
    aidYear,
    source: 'federal_aid_provider',
    workflowStage: 'institutional_aid_review',
    providerSnapshot: {
      ...providerResponse,
      applicationStatus: providerResponse.status,
      providerTrackingId: providerResponse.trackingId,
    },
    requiredDocuments: providerPayload.requiredDocuments || providerResponse.requiredDocuments || [],
    needAnalysis: {
      efc: providerPayload.needAnalysis?.efc ?? providerResponse.needAnalysis?.efc ?? null,
      estimatedNeed: providerPayload.needAnalysis?.estimatedNeed ?? providerResponse.needAnalysis?.estimatedNeed ?? null,
      annualCostOfAttendance: providerPayload.needAnalysis?.annualCostOfAttendance ?? null,
      familyContribution: providerPayload.needAnalysis?.familyContribution ?? null,
    },
    awardSummary: providerPayload.awardSummary || providerResponse.awardSummary,
    scheduler: schedulerPlan,
    aiRouterRequest,
    status: providerResponse.status,
  }
}
