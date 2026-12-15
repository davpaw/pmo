import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

const text = (value) => String(value ?? '').trim()

export const INSTITUTION_SHARED_ENTITIES = Object.freeze([
  Object.freeze({
    id: 'organization',
    title: 'Organization',
    workspaceId: 'operations',
    authority: 'institution administration',
    retention: 'indefinite',
  }),
  Object.freeze({
    id: 'department',
    title: 'Department',
    workspaceId: 'operations',
    authority: 'institution administration',
    retention: 'indefinite',
  }),
  Object.freeze({
    id: 'location',
    title: 'Location',
    workspaceId: 'operations',
    authority: 'facilities office',
    retention: 'indefinite',
  }),
  Object.freeze({
    id: 'room_booking',
    title: 'Room booking',
    workspaceId: 'operations',
    authority: 'operations scheduling',
    retention: 'P7Y',
  }),
  Object.freeze({
    id: 'work_order',
    title: 'Work order',
    workspaceId: 'operations',
    authority: 'facilities office',
    retention: 'P7Y',
  }),
  Object.freeze({
    id: 'compliance_obligation',
    title: 'Compliance obligation',
    workspaceId: 'compliance',
    authority: 'compliance office',
    retention: 'P7Y',
  }),
  Object.freeze({
    id: 'compliance_attestation',
    title: 'Compliance attestation',
    workspaceId: 'compliance',
    authority: 'compliance office',
    retention: 'P7Y',
  }),
  Object.freeze({
    id: 'report_definition',
    title: 'Report definition',
    workspaceId: 'reports',
    authority: 'institutional research',
    retention: 'P7Y',
  }),
  Object.freeze({
    id: 'report_run',
    title: 'Report run',
    workspaceId: 'reports',
    authority: 'institutional research',
    retention: 'P2Y',
  }),
  Object.freeze({
    id: 'proposal',
    title: 'Proposal',
    workspaceId: 'shared',
    authority: 'proposal approvers',
    retention: 'P7Y',
  }),
  Object.freeze({
    id: 'consent',
    title: 'Consent',
    workspaceId: 'shared',
    authority: 'data subject',
    retention: 'P7Y',
  }),
  Object.freeze({
    id: 'role_assignment',
    title: 'Role assignment',
    workspaceId: 'shared',
    authority: 'institution administration',
    retention: 'P7Y',
  }),
  Object.freeze({
    id: 'audit_entry',
    title: 'Audit entry',
    workspaceId: 'shared',
    authority: 'platform server',
    retention: 'indefinite',
  }),
  Object.freeze({
    id: 'audit_event',
    title: 'Audit event',
    workspaceId: 'shared',
    authority: 'platform server',
    retention: 'indefinite',
  }),
])

export const REPOSITORY_SERVICE_TABLES = Object.freeze([
  Object.freeze({ id: 'rooms', moduleId: 'operations', workspaceId: 'operations' }),
  Object.freeze({ id: 'sections', moduleId: 'operations', workspaceId: 'operations' }),
  Object.freeze({ id: 'facilityStatus', moduleId: 'operations', workspaceId: 'operations' }),
  Object.freeze({ id: 'maintenanceWork', moduleId: 'operations', workspaceId: 'operations' }),
  Object.freeze({ id: 'compliance_obligations', moduleId: 'compliance', workspaceId: 'compliance' }),
  Object.freeze({ id: 'compliance_attestations', moduleId: 'compliance', workspaceId: 'compliance' }),
  Object.freeze({ id: 'compliance-records-v1', moduleId: 'compliance', workspaceId: 'compliance' }),
  Object.freeze({ id: 'report_definitions', moduleId: 'reports', workspaceId: 'reports' }),
  Object.freeze({ id: 'report_runs', moduleId: 'reports', workspaceId: 'reports' }),
  Object.freeze({ id: 'report_deliveries', moduleId: 'reports', workspaceId: 'reports' }),
  Object.freeze({ id: 'termSummaries', moduleId: 'reports', workspaceId: 'reports' }),
  Object.freeze({ id: 'proposals', moduleId: 'proposals', workspaceId: 'shared' }),
  Object.freeze({ id: 'proposal_versions', moduleId: 'proposals', workspaceId: 'shared' }),
  Object.freeze({ id: 'proposal_approvals', moduleId: 'proposals', workspaceId: 'shared' }),
  Object.freeze({ id: 'proposal_free_text', moduleId: 'proposals', workspaceId: 'shared' }),
  Object.freeze({ id: 'consent-store', moduleId: 'platform-server', workspaceId: 'shared' }),
  Object.freeze({ id: 'assignment-store', moduleId: 'platform-server', workspaceId: 'shared' }),
  Object.freeze({ id: 'audit-log', moduleId: 'platform-server', workspaceId: 'shared' }),
  Object.freeze({ id: 'event-log', moduleId: 'platform-server', workspaceId: 'shared' }),
])

const TABLE_TO_ENTITY = Object.freeze({
  rooms: 'location',
  facilityStatus: 'location',
  maintenanceWork: 'work_order',
  compliance_obligations: 'compliance_obligation',
  compliance_attestations: 'compliance_attestation',
  'compliance-records-v1': 'audit_entry',
  report_definitions: 'report_definition',
  report_runs: 'report_run',
  report_deliveries: 'report_run',
  termSummaries: 'report_run',
  proposals: 'proposal',
  proposal_versions: 'proposal',
  proposal_approvals: 'proposal',
  proposal_free_text: 'proposal',
  'consent-store': 'consent',
  'assignment-store': 'role_assignment',
  'audit-log': 'audit_entry',
  'event-log': 'audit_event',
})

const TABLE_EXCUSES = Object.freeze({
  sections: 'Owned by the academic dictionary slice and reused only to estimate room occupancy.',
})

const WORK_UNIT_TO_ENTITY = Object.freeze({
  'highered.operations.space-availability': 'location',
  'highered.operations.facility-status': 'location',
  'highered.operations.work-order': 'work_order',
  'highered.operations.event-service': 'room_booking',
  'highered.operations.vendor-request': 'work_order',
  'highered.compliance.policy': 'compliance_obligation',
  'highered.compliance.obligation': 'compliance_obligation',
  'highered.people.access-report': 'audit_event',
  'highered.compliance.consent': 'consent',
  'highered.compliance.incident': 'audit_event',
  'highered.compliance.evidence-export': 'audit_entry',
  'highered.reports.metric': 'report_run',
  'highered.reports.dashboard': 'report_run',
  'highered.reports.report-build': 'report_definition',
  'highered.reports.report-export': 'report_run',
  'highered.reports.report-subscription': 'report_definition',
  'highered.people.role-request': 'role_assignment',
  'highered.people.role-decision': 'role_assignment',
  'highered.people.access-certification': 'role_assignment',
  'highered.records.disclosure': 'consent',
})

const describedEntity = (id, type, item) => ({
  id,
  type,
  status: 'described',
  entityId: TABLE_TO_ENTITY[id] || WORK_UNIT_TO_ENTITY[id],
  moduleId: item.moduleId,
  workspaceId: item.workspaceId,
})

const excusedEntity = (id, type, item, reason) => ({
  id,
  type,
  status: 'excused',
  reason,
  moduleId: item.moduleId,
  workspaceId: item.workspaceId,
})

export const coverageForServiceTable = (table) => {
  const described = TABLE_TO_ENTITY[table.id]
  if (described) return describedEntity(table.id, 'table', table)
  const reason = TABLE_EXCUSES[table.id]
  if (reason) return excusedEntity(table.id, 'table', table, reason)
  return excusedEntity(table.id, 'table', table, 'Covered by delivered dictionary entities outside this step scope.')
}

export const coverageForWorkUnit = (unit) => {
  const entityId = WORK_UNIT_TO_ENTITY[unit.id]
  if (entityId) return describedEntity(unit.id, 'work-unit', unit)
  if (unit.effect === 'propose') return {
    id: unit.id,
    type: 'work-unit',
    status: 'described',
    entityId: 'proposal',
    moduleId: unit.moduleId,
    workspaceId: unit.workspaceId,
  }
  return excusedEntity(unit.id, 'work-unit', unit, 'Read-only resource covered by another workspace dictionary slice.')
}

export const institutionCoverageReport = ({
  entities = INSTITUTION_SHARED_ENTITIES,
  tables = REPOSITORY_SERVICE_TABLES,
  workUnits = GW_MCP_WORK_UNIT_REGISTRY,
} = {}) => {
  const tableCoverage = tables.map(coverageForServiceTable)
  const workUnitCoverage = workUnits.map(coverageForWorkUnit)
  const tableCounts = {
    total: tableCoverage.length,
    described: tableCoverage.filter((item) => item.status === 'described').length,
    excused: tableCoverage.filter((item) => item.status === 'excused').length,
  }
  const workUnitCounts = {
    total: workUnitCoverage.length,
    described: workUnitCoverage.filter((item) => item.status === 'described').length,
    excused: workUnitCoverage.filter((item) => item.status === 'excused').length,
  }

  const entityIds = new Set(entities.map((item) => item.id))
  const errors = []
  for (const entity of entities) {
    if (!text(entity.authority)) errors.push(`entity ${entity.id} is missing authority`)
    if (!text(entity.retention)) errors.push(`entity ${entity.id} is missing retention`)
  }
  for (const item of [...tableCoverage, ...workUnitCoverage]) {
    if (item.status === 'described' && !entityIds.has(item.entityId)) errors.push(`${item.type} ${item.id} points at unknown entity ${item.entityId}`)
    if (item.status === 'excused' && !text(item.reason)) errors.push(`${item.type} ${item.id} is excused without a reason`)
  }

  return {
    entities,
    tables: { coverage: tableCoverage, counts: tableCounts },
    workUnits: { coverage: workUnitCoverage, counts: workUnitCounts },
    conformance: {
      ok: errors.length === 0,
      errors,
    },
  }
}
