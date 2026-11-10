import { RECORD_ENVELOPE } from '../../../src/contracts/entity-design.js'

const STORE_ENVELOPE = Object.freeze(Object.keys(RECORD_ENVELOPE))
const DEFAULT_CURRENCY = 'USD'

const RETENTION = Object.freeze({
  catalog: 'Outlined: kept for the period the college retention policy sets for catalog and operations reference data.',
  education: 'Outlined: kept for the period the college retention policy sets for education records and student lifecycle data.',
  financial: 'Outlined: kept for the period the college retention policy sets for financial records and student account data.',
  compliance: 'Outlined: kept for the period the college retention policy sets for compliance, safety and health records.',
})

const ACTIVE_ONLY = Object.freeze(['active', 'superseded', 'voided'])
const ACTIVE_ENDED = Object.freeze(['active', 'superseded', 'ended', 'voided'])

const AUTHOR = Object.freeze({
  supply: 'import',
  owner: 'module owner',
  source: 'module-owned service table',
})

const table = (id, key, columns, extra = {}) => ({
  id,
  key,
  columns,
  supply: extra.supply || AUTHOR.supply,
  owner: extra.owner || AUTHOR.owner,
  source: extra.source || AUTHOR.source,
  title: extra.title || id,
  summary: extra.summary || `Outlined module-owned table ${id}.`,
  holdsPersonalData: Boolean(extra.holdsPersonalData),
  changesOverTime: Boolean(extra.changesOverTime),
  dataClass: extra.dataClass || (extra.holdsPersonalData ? 'education' : 'catalog'),
  sensitive: Boolean(extra.sensitive),
  measured: extra.measured !== false,
  moneyColumns: extra.moneyColumns || [],
})

const MEASURED_TABLES = Object.freeze([
  table('accountLedger', ['id'], ['id', 'studentId', 'term', 'kind', 'category', 'description', 'amountCents', 'postedAt'], { owner: 'bursar', source: 'billing and student accounts system', holdsPersonalData: true, changesOverTime: true, dataClass: 'financial', moneyColumns: ['amountCents'] }),
  table('aidAwards', ['id'], ['id', 'studentId', 'aidYear', 'type', 'name', 'status', 'amountCents'], { owner: 'financial aid office', source: 'financial aid system', holdsPersonalData: true, changesOverTime: true, dataClass: 'financial', moneyColumns: ['amountCents'] }),
  table('aidVerifications', ['studentId', 'aidYear'], ['studentId', 'aidYear', 'status', 'requestedAt', 'documents'], { owner: 'financial aid office', source: 'financial aid system', holdsPersonalData: true, changesOverTime: true, dataClass: 'financial' }),
  table('applications', ['id'], ['id', 'prospectId', 'name', 'term', 'intendedMajor', 'gpa', 'stage', 'submittedAt', 'readerId', 'documents', 'missing'], { owner: 'admissions', source: 'admissions workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'education' }),
  table('attestations', ['obligationId', 'staffId'], ['obligationId', 'staffId', 'status'], { owner: 'compliance officer', source: 'compliance training system', holdsPersonalData: true, changesOverTime: true, dataClass: 'compliance' }),
  table('campaigns', ['id'], ['id', 'name', 'channel', 'filter', 'status'], { owner: 'recruiting', source: 'recruiting campaign system', holdsPersonalData: false, changesOverTime: true, dataClass: 'catalog' }),
  table('campusMessages', ['id'], ['id', 'subject', 'status', 'author', 'moderatorId'], { owner: 'campus life', source: 'campus messaging workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'compliance', sensitive: true }),
  table('candidates', ['id'], ['id', 'name', 'source', 'stage', 'track', 'consent', 'createdAt', 'duplicateOf', 'roleFamily'], { owner: 'HR office', source: 'candidate intake workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'education' }),
  table('catalogConflicts', ['id'], ['id', 'courseId', 'field', 'values', 'status'], { owner: 'catalog manager', source: 'catalog source review', holdsPersonalData: false, changesOverTime: true, dataClass: 'catalog' }),
  table('catalogReleases', ['id'], ['id', 'source', 'courseCount', 'status', 'immutable'], { owner: 'catalog manager', source: 'catalog release workflow', holdsPersonalData: false, changesOverTime: true, dataClass: 'catalog' }),
  table('credentials', ['studentId'], ['studentId', 'status', 'photoStatus', 'cardNumber', 'accessSystems'], { owner: 'ID office', source: 'ID card system', holdsPersonalData: true, changesOverTime: true, dataClass: 'compliance', sensitive: true }),
  table('curriculumRevisions', ['id'], ['id', 'courseId', 'majorName', 'change', 'affectedRequirements', 'status'], { owner: 'programs', source: 'curriculum review workflow', holdsPersonalData: false, changesOverTime: true, dataClass: 'catalog' }),
  table('decisions', ['applicationId', 'decidedAt'], ['applicationId', 'decidedAt', 'decidedBy', 'outcome', 'reason'], { owner: 'admissions', source: 'admissions decision workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'education', sensitive: true }),
  table('diningAccounts', ['studentId', 'planId'], ['studentId', 'planId', 'swipesRemaining', 'flexRemainingCents'], { owner: 'campus life', source: 'dining operations', holdsPersonalData: true, changesOverTime: true, dataClass: 'financial', moneyColumns: ['flexRemainingCents'] }),
  table('diningPlans', ['id'], ['id', 'name', 'swipes', 'flexCents', 'priceCents'], { owner: 'campus life', source: 'dining operations', holdsPersonalData: false, changesOverTime: true, dataClass: 'financial', moneyColumns: ['flexCents', 'priceCents'] }),
  table('eventRsvps', ['eventId', 'studentId'], ['eventId', 'studentId'], { owner: 'campus life', source: 'campus events workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'education' }),
  table('events', ['id'], ['id', 'name', 'startsAt', 'capacity', 'status'], { owner: 'campus life', source: 'campus events workflow', holdsPersonalData: false, changesOverTime: true, dataClass: 'catalog' }),
  table('healthIntakes', ['studentId'], ['studentId', 'intakeStatus', 'immunizationCleared', 'routedTo'], { owner: 'student health', source: 'student health intake', holdsPersonalData: true, changesOverTime: true, dataClass: 'compliance', sensitive: true }),
  table('housingAssignments', ['studentId', 'roomId'], ['studentId', 'roomId', 'bed', 'status', 'moveInAt', 'moveInException', 'needsAccessibleRoom'], { owner: 'housing office', source: 'housing operations', holdsPersonalData: true, changesOverTime: true, dataClass: 'education' }),
  table('housingBuildings', ['id'], ['id', 'name', 'kind', 'beds'], { owner: 'housing office', source: 'housing inventory', holdsPersonalData: false, changesOverTime: true, dataClass: 'catalog' }),
  table('housingRooms', ['id'], ['id', 'buildingId', 'floor', 'beds', 'occupied', 'type', 'accessible'], { owner: 'housing office', source: 'housing inventory', holdsPersonalData: false, changesOverTime: true, dataClass: 'catalog' }),
  table('incidents', ['id'], ['id', 'reportedAt', 'category', 'severity', 'status', 'building', 'responderId', 'followUpDueAt', 'disclosure'], { owner: 'campus safety', source: 'incident workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'compliance', sensitive: true }),
  table('obligations', ['id'], ['id', 'name', 'regulation', 'cadence', 'ownerId', 'dueAt', 'status'], { owner: 'compliance officer', source: 'compliance workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'compliance' }),
  table('offers', ['applicationId', 'deadline'], ['applicationId', 'deadline', 'status', 'aidOfferCents', 'depositCents'], { owner: 'admissions', source: 'admissions offer workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'financial', moneyColumns: ['aidOfferCents', 'depositCents'] }),
  table('operationalExceptions', ['id'], ['id', 'type', 'status', 'ownerId', 'dueAt', 'ref', 'workflow'], { owner: 'operations', source: 'operations exception workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'compliance', sensitive: true }),
  table('parkingLots', ['id'], ['id', 'name', 'permitType', 'capacity', 'occupancyPct'], { owner: 'campus operations', source: 'parking operations', holdsPersonalData: false, changesOverTime: true, dataClass: 'catalog' }),
  table('parkingPermits', ['id'], ['id', 'studentId', 'lotId', 'status'], { owner: 'campus operations', source: 'parking operations', holdsPersonalData: true, changesOverTime: true, dataClass: 'education' }),
  table('parkingRestrictions', ['id'], ['id', 'name', 'startsAt', 'endsAt', 'lotIds'], { owner: 'campus operations', source: 'parking operations', holdsPersonalData: false, changesOverTime: true, dataClass: 'catalog' }),
  table('paymentPlans', ['studentId', 'nextDueAt'], ['studentId', 'installments', 'paid', 'installmentCents', 'nextDueAt'], { owner: 'bursar', source: 'billing and student accounts system', holdsPersonalData: true, changesOverTime: true, dataClass: 'financial', moneyColumns: ['installmentCents'] }),
  table('prospects', ['id'], ['id', 'name', 'source', 'stage', 'territory', 'highSchool', 'intendedMajor', 'consent', 'createdAt', 'duplicateOf'], { owner: 'recruiting', source: 'recruiting CRM', holdsPersonalData: true, changesOverTime: true, dataClass: 'education' }),
  table('releaseConsents', ['id'], ['id', 'studentId', 'recipient', 'scope', 'expiresAt'], { owner: 'registrar', source: 'student information system', holdsPersonalData: true, changesOverTime: true, dataClass: 'compliance' }),
  table('roleAssignments', ['id'], ['id', 'staffId', 'role', 'scope', 'status', 'grantedAt', 'expiresAt'], { owner: 'IT access administrator', source: 'HR and identity management', holdsPersonalData: true, changesOverTime: true, dataClass: 'compliance' }),
  table('rooms', ['id'], ['id', 'building', 'number', 'capacity'], { owner: 'housing office', source: 'housing inventory', holdsPersonalData: false, changesOverTime: true, dataClass: 'catalog' }),
  table('sapReviews', ['id'], ['id', 'studentId', 'term', 'status', 'gpa', 'pace'], { owner: 'financial aid office', source: 'financial aid system', holdsPersonalData: true, changesOverTime: true, dataClass: 'financial' }),
  table('seatRequests', ['id'], ['id', 'studentId', 'sectionId', 'status', 'reason', 'requestedAt'], { owner: 'registrar', source: 'registration workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'education' }),
  table('supportCases', ['id'], ['id', 'studentId', 'ownerId', 'category', 'status', 'openedAt', 'consentToShare'], { owner: 'student support', source: 'student support workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'compliance', sensitive: true }),
  table('supportSlots', ['id'], ['id', 'studentId', 'coachId', 'startsAt'], { owner: 'student support', source: 'student support workflow', holdsPersonalData: true, changesOverTime: true, dataClass: 'education' }),
  table('termSummaries', ['term', 'basis'], ['term', 'headcount', 'basis'], { owner: 'institutional research', source: 'computed from enrollments and grades', supply: 'derived', holdsPersonalData: false, changesOverTime: true, dataClass: 'catalog' }),
  table('transcriptRequests', ['id'], ['id', 'studentId', 'recipient', 'purpose', 'status', 'requestedAt', 'identityCheck'], { owner: 'registrar', source: 'student information system', holdsPersonalData: true, changesOverTime: true, dataClass: 'education' }),
  table('transcripts', ['studentId', 'term', 'courseId'], ['studentId', 'term', 'courseId', 'grade', 'points', 'credits'], { owner: 'registrar', source: 'student information system', holdsPersonalData: true, changesOverTime: true, dataClass: 'education' }),
])

const OUTLINED_TABLES = Object.freeze([
  table('clubs', ['id'], ['id', 'name', 'status'], { owner: 'campus life', source: 'campus engagement service', holdsPersonalData: false, changesOverTime: true, measured: false }),
  table('contentReports', ['id'], ['id', 'status', 'reportedAt', 'moderatorId'], { owner: 'campus safety', source: 'content moderation workflow', holdsPersonalData: true, changesOverTime: true, measured: false, dataClass: 'compliance', sensitive: true }),
  table('contentTargets', ['id'], ['id', 'status', 'ownerId'], { owner: 'campus life', source: 'content moderation workflow', holdsPersonalData: true, changesOverTime: true, measured: false, dataClass: 'compliance', sensitive: true }),
  table('acceptedRoommates', ['id'], ['id', 'studentId', 'roommateId', 'status'], { owner: 'housing office', source: 'housing workflow', holdsPersonalData: true, changesOverTime: true, measured: false }),
  table('maintenanceCrews', ['id'], ['id', 'name', 'status'], { owner: 'campus operations', source: 'facilities workflow', holdsPersonalData: false, changesOverTime: true, measured: false }),
  table('maintenanceRequests', ['id'], ['id', 'status', 'reportedAt', 'ownerId'], { owner: 'campus operations', source: 'facilities workflow', holdsPersonalData: true, changesOverTime: true, measured: false, dataClass: 'compliance' }),
  table('packages', ['id'], ['id', 'studentId', 'status', 'receivedAt'], { owner: 'housing office', source: 'housing mail workflow', holdsPersonalData: true, changesOverTime: true, measured: false }),
  table('residentAssistants', ['id'], ['id', 'staffId', 'status'], { owner: 'housing office', source: 'housing workflow', holdsPersonalData: true, changesOverTime: true, measured: false }),
  table('roommatePreferences', ['id'], ['id', 'studentId', 'status'], { owner: 'housing office', source: 'housing workflow', holdsPersonalData: true, changesOverTime: true, measured: false }),
  table('taxDocuments', ['id'], ['id', 'studentId', 'taxYear', 'status'], { owner: 'bursar', source: 'tax-form provider', holdsPersonalData: true, changesOverTime: true, measured: false, dataClass: 'financial' }),
  table('parkingCitations', ['id'], ['id', 'studentId', 'status', 'issuedAt'], { owner: 'campus operations', source: 'parking operations', holdsPersonalData: true, changesOverTime: true, measured: false }),
  table('disclosureRequests', ['id'], ['id', 'studentId', 'status', 'requestedAt'], { owner: 'campus safety', source: 'disclosure workflow', holdsPersonalData: true, changesOverTime: true, measured: false, dataClass: 'compliance', sensitive: true }),
  table('incidentReportLinks', ['id'], ['id', 'incidentId', 'status'], { owner: 'campus safety', source: 'incident workflow', holdsPersonalData: true, changesOverTime: true, measured: false, dataClass: 'compliance' }),
  table('attendance', ['id'], ['id', 'studentId', 'sectionId', 'status'], { owner: 'registrar', source: 'learning management system', holdsPersonalData: true, changesOverTime: true, measured: false, supply: 'later' }),
  table('caseConsents', ['id'], ['id', 'caseId', 'studentId', 'status'], { owner: 'student support', source: 'student support workflow', holdsPersonalData: true, changesOverTime: true, measured: false, dataClass: 'compliance', sensitive: true }),
  table('facilityStatus', ['id'], ['id', 'status', 'updatedAt'], { owner: 'campus operations', source: 'facilities workflow', holdsPersonalData: false, changesOverTime: true, measured: false }),
  table('maintenanceWork', ['id'], ['id', 'requestId', 'status', 'startedAt'], { owner: 'campus operations', source: 'facilities workflow', holdsPersonalData: false, changesOverTime: true, measured: false }),
  table('diningLocations', ['id'], ['id', 'name', 'status'], { owner: 'campus life', source: 'dining feed', holdsPersonalData: false, changesOverTime: true, measured: false }),
  table('diningMenus', ['id'], ['id', 'locationId', 'status', 'effectiveDate'], { owner: 'campus life', source: 'dining feed', holdsPersonalData: false, changesOverTime: true, measured: false }),
  table('healthAppointments', ['id'], ['id', 'studentId', 'status', 'startsAt'], { owner: 'student health', source: 'student health workflow', holdsPersonalData: true, changesOverTime: true, measured: false, dataClass: 'compliance', sensitive: true }),
  table('healthAvailability', ['id'], ['id', 'staffId', 'status', 'startsAt'], { owner: 'student health', source: 'student health workflow', holdsPersonalData: true, changesOverTime: true, measured: false, dataClass: 'compliance', sensitive: true }),
])

export const MODULE_OWNED_ENTITY_TEMPLATES = Object.freeze(Object.fromEntries([...MEASURED_TABLES, ...OUTLINED_TABLES].map((item) => [item.id, item])))

const labelFor = (id) => id.replace(/([A-Z])/g, ' $1').replace(/^./, (ch) => ch.toUpperCase()).trim()

const classifyField = (fieldId, tableDef) => {
  const low = fieldId.toLowerCase()
  const idLike = low === 'id' || low.endsWith('id')
  const personIdentity = /(studentid|staffid|ownerid|advisorid|coachid|responderid|author|moderatorid|recipient|name|email|cardnumber)/.test(low)
  if (!tableDef.holdsPersonalData) return { classification: 'public', personalData: false }
  if (personIdentity || (idLike && /(student|staff|owner|advisor|coach|responder|author|moderator|recipient|prospect|application|roommate|case)/.test(low))) {
    return { classification: 'identity', personalData: true }
  }
  if (tableDef.sensitive || /(consent|immunization|disclosure|reason|documents|diagnos|medical|case|incident)/.test(low)) {
    return { classification: 'sensitive', personalData: true }
  }
  return { classification: 'restricted', personalData: true }
}

const fieldType = (fieldId, tableDef) => {
  const low = fieldId.toLowerCase()
  if (tableDef.moneyColumns.map((x) => x.toLowerCase()).includes(low) || low.endsWith('cents')) return 'money'
  if (low.endsWith('at') || low.endsWith('date')) return 'date'
  if (low.includes('count') || low.includes('capacity') || low.includes('beds') || low.includes('headcount') || low.includes('installments') || low.includes('paid') || low.includes('swipes') || low.endsWith('pct') || low === 'gpa' || low === 'pace' || low === 'credits' || low === 'floor') return 'quantity'
  if (low.startsWith('is') || low.startsWith('has') || low.startsWith('needs') || low.startsWith('immutable')) return 'boolean'
  return 'string'
}

const quantityUnit = (fieldId) => {
  const low = fieldId.toLowerCase()
  if (low.includes('pct')) return 'percent'
  if (low.includes('capacity') || low.includes('beds') || low.includes('headcount') || low.includes('occupancy')) return 'count'
  if (low.includes('installments') || low.includes('swipes')) return 'count'
  if (low === 'gpa') return 'grade points'
  if (low === 'pace') return 'ratio'
  if (low === 'credits') return 'credits'
  if (low === 'floor') return 'floor level'
  return 'count'
}

const lifecycleFor = (tableDef) => (tableDef.changesOverTime ? ACTIVE_ENDED : ACTIVE_ONLY)

const fieldDescription = (tableId, fieldId, measured) => {
  const source = measured ? 'Measured from synthetic dataset table rows.' : 'Outlined from service-read table names; row shape still to be measured.'
  return `Outlined definition for ${tableId}.${fieldId}. ${source}`
}

export const describeModuleOwnedEntity = (tableId) => {
  const tableDef = MODULE_OWNED_ENTITY_TEMPLATES[tableId]
  if (!tableDef) return null
  const authority = `${tableDef.owner}, through the ${tableDef.source}`
  const retention = RETENTION[tableDef.dataClass] || RETENTION.education
  return {
    id: tableDef.id,
    title: tableDef.title,
    description: tableDef.summary,
    owner: tableDef.owner,
    source: tableDef.source,
    supply: tableDef.supply,
    businessKeys: [...tableDef.key],
    holdsPersonalData: tableDef.holdsPersonalData,
    changesOverTime: tableDef.changesOverTime,
    lifecycle: { states: [...lifecycleFor(tableDef)] },
    envelope: [...STORE_ENVELOPE],
    enforcement: { vocabulary: false },
    dataClass: tableDef.dataClass,
    fields: tableDef.columns.map((fieldId) => {
      const type = fieldType(fieldId, tableDef)
      const level = classifyField(fieldId, tableDef)
      return {
        id: fieldId,
        type,
        label: labelFor(fieldId),
        description: fieldDescription(tableDef.id, fieldId, tableDef.measured),
        ...level,
        ...(type === 'money' ? { unit: DEFAULT_CURRENCY } : {}),
        ...(type === 'quantity' ? { unit: quantityUnit(fieldId) } : {}),
        authority,
        retention,
        required: tableDef.key.includes(fieldId),
      }
    }),
  }
}

export const describeAllModuleOwnedEntities = () => Object.keys(MODULE_OWNED_ENTITY_TEMPLATES).map((id) => describeModuleOwnedEntity(id))

export const MODULE_OWNED_NO_ID_TABLES = Object.freeze(['transcripts', 'housingAssignments', 'diningAccounts', 'aidVerifications', 'paymentPlans', 'healthIntakes', 'credentials', 'decisions', 'offers', 'attestations', 'eventRsvps', 'termSummaries'])

export const MODULE_OWNED_MONEY_TABLES = Object.freeze(['diningPlans', 'diningAccounts', 'aidAwards', 'accountLedger', 'paymentPlans', 'offers'])

export const MODULE_OWNED_PERSON_LINKED_TABLES = Object.freeze(['seatRequests', 'housingAssignments', 'diningAccounts', 'supportCases', 'supportSlots', 'healthIntakes', 'parkingPermits', 'prospects', 'applications', 'decisions', 'offers', 'eventRsvps', 'candidates', 'incidents', 'campusMessages', 'operationalExceptions'])
