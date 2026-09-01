export const FEDERAL_AID_PROVIDER_CONTRACT_VERSION = '2026-09-01.fafsa-provider.v1'

export const FEDERAL_AID_PROVIDER_CONTRACT = Object.freeze({
  version: FEDERAL_AID_PROVIDER_CONTRACT_VERSION,
  providerName: 'Federal Aid Provider',
  source: 'FAFSA',
  request: {
    studentId: 'string',
    aidYear: 'string',
    term: 'string',
    profile: {
      dependencyStatus: 'dependent|independent|unknown',
      citizenshipStatus: 'string',
      householdSize: 'number|null',
      incomeBand: 'string|null',
      residency: 'string',
      term: 'string',
    },
    requestedFields: ['string'],
  },
  response: {
    studentId: 'string',
    applicationId: 'string',
    providerTrackingId: 'string',
    applicationStatus: 'not_started|in_review|pending|awarded|rejected|blocked',
    needAnalysis: {
      efc: 'number|null',
      estimatedNeed: 'number|null',
      annualCostOfAttendance: 'number|null',
      familyContribution: 'number|null',
    },
    requiredDocuments: ['string'],
    awardSummary: 'string',
    providerMetadata: {
      providerName: 'string',
      requestedAidYear: 'string',
      statusCode: 'string',
      lastUpdatedAt: 'ISO-8601 datetime',
    },
  },
  notes: [
    'This contract is the provider-facing representation of FAFSA-style aid data. HigherEd should treat it as an external feed and normalize into the campus aid workflow.',
    'Institutional aid logic remains in the internal IM workflow; the federal provider is a trusted source for applicant data and aid status, not the authoritative decision engine.',
  ],
})

export const buildFederalAidProviderRequest = ({
  studentId = 'student-unknown',
  aidYear = '2026-27',
  term = 'fall',
  profile = {},
  requestedFields = ['needs_analysis', 'dependency_status', 'household_income'],
} = {}) => ({
  studentId,
  aidYear,
  term,
  profile: {
    dependencyStatus: profile.dependencyStatus || 'unknown',
    citizenshipStatus: profile.citizenshipStatus || 'unknown',
    householdSize: profile.householdSize ?? null,
    incomeBand: profile.incomeBand ?? null,
    residency: profile.residency || 'unknown',
    term: profile.term || term,
  },
  requestedFields,
  source: 'FAFSA',
})

export const buildFederalAidProviderResponse = ({
  studentId = 'student-unknown',
  applicationId = 'fa-application-unknown',
  providerTrackingId = 'FA-UNKNOWN',
  applicationStatus = 'in_review',
  needAnalysis = {},
  requiredDocuments = [],
  awardSummary = 'Aid application received and awaiting provider review.',
  providerMetadata = {},
} = {}) => ({
  studentId,
  applicationId,
  providerTrackingId,
  applicationStatus,
  needAnalysis: {
    efc: needAnalysis.efc ?? null,
    estimatedNeed: needAnalysis.estimatedNeed ?? null,
    annualCostOfAttendance: needAnalysis.annualCostOfAttendance ?? null,
    familyContribution: needAnalysis.familyContribution ?? null,
  },
  requiredDocuments,
  awardSummary,
  providerMetadata: {
    providerName: providerMetadata.providerName || 'Federal Aid Provider',
    requestedAidYear: providerMetadata.requestedAidYear || '2026-27',
    statusCode: providerMetadata.statusCode || applicationStatus,
    lastUpdatedAt: providerMetadata.lastUpdatedAt || new Date().toISOString(),
  },
})

export default FEDERAL_AID_PROVIDER_CONTRACT
