import { readdirSync, readFileSync, existsSync } from 'node:fs'
import test from 'node:test'
import { OWNER_DECISION_UNITS, OWNER_INTAKE_UNITS } from './gw-mcp-work-units.js'
import assert from 'node:assert/strict'
test('owner decisions and evidenced intake are distinct, uniquely registered governed propose units', () => {
  const units = [...OWNER_DECISION_UNITS, ...OWNER_INTAKE_UNITS]
  assert.equal(OWNER_DECISION_UNITS.length, 10)
  assert.equal(OWNER_INTAKE_UNITS.length, 6)
  assert.equal(new Set(units.map((unit) => unit.id)).size, units.length)
  for (const unit of units) {
    assert.equal(unit.effect, 'propose')
    assert.ok(unit.role && unit.workspaceId && unit.api.path)
  }
})
import {
  GW_MCP_API_STATUSES,
  GW_MCP_DOMAIN_MODULES,
  GW_MCP_DOMAIN_PACKAGE_NAMES,
  GW_MCP_EXCLUDED_PACKAGES,
  GW_MCP_WORK_UNIT_REGISTRY,
  GW_MCP_WORK_UNIT_REGISTRY_VERSION,
  validateGatewayMcpWorkUnits,
} from './gw-mcp-work-units.js'
import { GW_MCP_SERVICE_REGISTRY } from './gw-mcp.js'

test('every domain module has governed, API-mapped work units and every workspace package is classified', () => {
  const packageNames = [...GW_MCP_DOMAIN_PACKAGE_NAMES, ...GW_MCP_EXCLUDED_PACKAGES.map((entry) => entry.packageName)]
  assert.deepEqual(validateGatewayMcpWorkUnits({ packageNames }), [])
  assert.equal(new Set(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => unit.moduleId)).size, GW_MCP_DOMAIN_MODULES.length)
  assert.ok(GW_MCP_WORK_UNIT_REGISTRY.every((unit) => GW_MCP_SERVICE_REGISTRY.some((service) => service.id === unit.id && service.path === unit.api.path)))
})

test('every unit declares a known api.status, and the mounted routes are no longer called planned', () => {
  assert.deepEqual([...GW_MCP_API_STATUSES], ['planned', 'mounted', 'served'])
  assert.ok(GW_MCP_WORK_UNIT_REGISTRY.every((unit) => unit.api.status === 'mounted'))
  assert.equal(GW_MCP_WORK_UNIT_REGISTRY_VERSION, '2026-10-21.work-units.v2')
  const broken = GW_MCP_WORK_UNIT_REGISTRY.map((unit, index) => (index === 0 ? { ...unit, api: { ...unit.api, status: 'live' } } : unit))
  assert.deepEqual(validateGatewayMcpWorkUnits({ workUnits: broken }), [`work unit ${broken[0].id} has an invalid api.status: live`])
})

test('the student records directory is one distinct records-owned read route', () => {
  const directory = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.id === 'highered.records.directory')
  assert.equal(directory.length, 1)
  assert.deepEqual(
    { moduleId: directory[0].moduleId, workspaceId: directory[0].workspaceId, effect: directory[0].effect, method: directory[0].api.method, path: directory[0].api.path },
    { moduleId: 'records', workspaceId: 'records', effect: 'read', method: 'GET', path: '/v1/records/directory' },
  )
  assert.equal(GW_MCP_WORK_UNIT_REGISTRY.some((unit) => unit.id === 'highered.people.directory'), true)
})

test('Dorms captures resident work including RA, laundry, visitors, maintenance, and package storage', () => {
  const ids = new Set(GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === 'dorms').map((unit) => unit.id))
  for (const id of ['available-rooms', 'resident-assistant', 'ra-message', 'laundry-reservation', 'visitor-registration', 'maintenance-request', 'package-status']) {
    assert.ok(ids.has(`highered.housing.${id}`))
  }
})

test('the review workspace has five reads and five request work units, owned by its own module', () => {
  const units = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === 'review-workspace')
  assert.deepEqual(units.map((unit) => [unit.id, unit.effect, unit.api.method, unit.api.path]), [
    ['highered.review.case', 'read', 'GET', '/v1/review/case'],
    ['highered.review.artifact', 'read', 'GET', '/v1/review/artifact'],
    ['highered.review.dockets', 'read', 'GET', '/v1/review/dockets'],
    ['highered.review.rollup', 'read', 'GET', '/v1/review/rollup'],
    ['highered.review.case-summary', 'read', 'GET', '/v1/review/case-summary'],
    ['highered.review.score-sheet', 'propose', 'POST', '/v1/review/score-sheet'],
    ['highered.review.discussion-post', 'propose', 'POST', '/v1/review/discussion-post'],
    ['highered.review.vote', 'propose', 'POST', '/v1/review/vote'],
    ['highered.review.advance', 'propose', 'POST', '/v1/review/advance'],
    ['highered.review.decision', 'propose', 'POST', '/v1/review/decision'],
  ])
  assert.ok(units.every((unit) => unit.workspaceId === 'review-workspace'))
  assert.deepEqual(validateGatewayMcpWorkUnits({ packageNames: ['@highered/review-workspace'] }), [])
})


test('actual workspace manifests, including standalone Atlas, are exhaustively classified without inventing domain work', () => {
  const directory = new URL('../../packages/', import.meta.url)
  const packageNames = readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isDirectory()).flatMap(entry => {
    const manifest = new URL(`${entry.name}/package.json`, directory)
    return existsSync(manifest) ? [JSON.parse(readFileSync(manifest, 'utf8')).name] : []
  }).filter(Boolean)
  assert.ok(packageNames.includes('@highered/module-atlas'))
  assert.deepEqual(validateGatewayMcpWorkUnits({ packageNames }), [])
  assert.equal(GW_MCP_EXCLUDED_PACKAGES.find(entry => entry.packageName === '@highered/module-atlas').classification, 'utility')
  assert.equal(GW_MCP_DOMAIN_PACKAGE_NAMES.includes('@highered/module-atlas'), false)
  assert.ok(validateGatewayMcpWorkUnits({ packageNames: [...packageNames, '@highered/unclassified-fixture'] }).some(error => error.includes('@highered/unclassified-fixture')))
})
