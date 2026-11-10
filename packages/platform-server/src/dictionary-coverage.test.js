import test from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import {
  INSTITUTION_SHARED_ENTITIES,
  REPOSITORY_SERVICE_TABLES,
  coverageForServiceTable,
  coverageForWorkUnit,
  institutionCoverageReport,
} from './dictionary-coverage.js'

test('institution and shared entities state both authority and retention', () => {
  for (const entity of INSTITUTION_SHARED_ENTITIES) {
    assert.equal(typeof entity.authority, 'string', entity.id)
    assert.equal(entity.authority.length > 0, true, entity.id)
    assert.equal(typeof entity.retention, 'string', entity.id)
    assert.equal(entity.retention.length > 0, true, entity.id)
  }
})

test('every known service table is classified as described or excused', () => {
  const rows = REPOSITORY_SERVICE_TABLES.map(coverageForServiceTable)
  assert.equal(rows.length, REPOSITORY_SERVICE_TABLES.length)
  for (const row of rows) {
    assert.ok(['described', 'excused'].includes(row.status), row.id)
    if (row.status === 'described') assert.equal(typeof row.entityId, 'string', row.id)
    if (row.status === 'excused') assert.equal(typeof row.reason, 'string', row.id)
  }
})

test('every work-unit resource is classified as described or excused', () => {
  const rows = GW_MCP_WORK_UNIT_REGISTRY.map(coverageForWorkUnit)
  assert.equal(rows.length, GW_MCP_WORK_UNIT_REGISTRY.length)
  for (const row of rows) {
    assert.ok(['described', 'excused'].includes(row.status), row.id)
    if (row.status === 'described') assert.equal(typeof row.entityId, 'string', row.id)
    if (row.status === 'excused') assert.equal(typeof row.reason, 'string', row.id)
  }
})

test('institution workspace work-units are described, not excused', () => {
  const institution = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => ['operations', 'compliance', 'reports'].includes(unit.moduleId))
  const coverage = institution.map(coverageForWorkUnit)
  assert.equal(coverage.every((row) => row.status === 'described'), true)
})

test('the overall coverage report is conformant and complete', () => {
  const report = institutionCoverageReport()
  assert.equal(report.tables.counts.total, REPOSITORY_SERVICE_TABLES.length)
  assert.equal(report.workUnits.counts.total, GW_MCP_WORK_UNIT_REGISTRY.length)
  assert.equal(report.tables.counts.described + report.tables.counts.excused, report.tables.counts.total)
  assert.equal(report.workUnits.counts.described + report.workUnits.counts.excused, report.workUnits.counts.total)
  assert.equal(report.conformance.ok, true)
  assert.deepEqual(report.conformance.errors, [])
})
