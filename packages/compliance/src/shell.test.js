import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultDataset } from '@highered/synthetic-data'
import { COMPLIANCE_ROLE_SHELL, COMPLIANCE_WORK_UNITS, DUE_SOON_DAYS, buildComplianceHome, createComplianceService } from './index.js'

const NOW = '2026-10-18T12:00:00.000Z'
const day = (offset) => new Date(Date.parse(NOW) + offset * 86400000).toISOString()
const service = () => {
  const base = defaultDataset()
  const obligations = [
    { id: 'O-1', name: 'FERPA training', regulation: 'FERPA', status: 'active', dueAt: day(-5) },
    { id: 'O-2', name: 'HIPAA refresher', regulation: 'HIPAA', status: 'active', dueAt: day(10) },
    { id: 'O-3', name: 'Records review', regulation: null, status: 'active', dueAt: day(200) },
    { id: 'O-4', name: 'Done early', regulation: 'FERPA', status: 'active', dueAt: day(-20) },
  ]
  const attestations = [
    { staffId: 'S-SECRET-1', obligationId: 'O-1', status: 'complete' },
    { staffId: 'S-SECRET-2', obligationId: 'O-1', status: 'pending' },
    { staffId: 'S-SECRET-1', obligationId: 'O-2', status: 'pending' },
    { staffId: 'S-SECRET-3', obligationId: 'O-3', status: 'pending' },
    { staffId: 'S-SECRET-1', obligationId: 'O-4', status: 'complete' },
  ]
  return createComplianceService({ ...base, tables: { ...base.tables, obligations, attestations } })
}
const officer = { id: 'co-1', roles: ['compliance-officer'] }

test('the shell is for the compliance officer, with oversight read by the roles that may see totals', () => {
  assert.equal(COMPLIANCE_ROLE_SHELL.role, 'compliance-officer')
  assert.deepEqual([...COMPLIANCE_ROLE_SHELL.roles], ['compliance-officer', 'institution-admin', 'auditor'])
  assert.equal(COMPLIANCE_ROLE_SHELL.tier, 'aggregate')
  assert.ok(COMPLIANCE_ROLE_SHELL.screens.some((item) => item.id === COMPLIANCE_ROLE_SHELL.home))
})

test('every screen is one of the compliance work units, and propose screens are the three that change something', () => {
  const units = Object.values(COMPLIANCE_WORK_UNITS)
  assert.ok(COMPLIANCE_ROLE_SHELL.screens.every((item) => units.includes(item.workUnitId)))
  assert.equal(new Set(COMPLIANCE_ROLE_SHELL.screens.map((item) => item.workUnitId)).size, units.length, 'each unit has one screen')
  assert.deepEqual(COMPLIANCE_ROLE_SHELL.screens.filter((item) => item.kind === 'propose').map((item) => item.workUnitId).sort(),
    [COMPLIANCE_WORK_UNITS.consent, COMPLIANCE_WORK_UNITS.evidenceExport, COMPLIANCE_WORK_UNITS.incident].sort())
})

test('the overview sorts obligations by due date and marks them overdue, due soon, upcoming or complete', () => {
  const home = buildComplianceHome(service(), { actor: officer, now: NOW })
  assert.equal(home.found, true)
  assert.deepEqual(home.obligations.map((row) => [row.obligationId, row.state]), [['O-4', 'complete'], ['O-1', 'overdue'], ['O-2', 'due-soon'], ['O-3', 'upcoming']])
  assert.deepEqual(home.totals, { obligations: 4, overdue: 1, dueSoon: 1, complete: 1, assigned: 5, outstanding: 3 })
  assert.equal(DUE_SOON_DAYS, 30)
})

test('the overview names no staff member', () => {
  assert.doesNotMatch(JSON.stringify(buildComplianceHome(service(), { actor: officer, now: NOW })), /S-SECRET/)
})

test('a role outside compliance oversight is refused and gets no data', () => {
  for (const actor of [undefined, { id: 's-1', roles: ['staff'] }, { id: 'st-1', roles: ['student'] }]) {
    const home = buildComplianceHome(service(), { actor, now: NOW })
    assert.equal(home.refused, true)
    assert.equal(home.obligations, undefined)
  }
  assert.equal(buildComplianceHome(service(), { actor: { id: 'a', roles: ['auditor'] }, now: NOW }).found, true)
})

test('the overview counts the policies in effect and the open findings by severity', () => {
  const home = buildComplianceHome(service(), { actor: officer, now: NOW, policies: [
    { id: 'P1', title: 'One', effect: 'allow', explanation: '', objective: '', effectiveFrom: '2026-01-01', appliesTo: {} },
    { id: 'P2', title: 'Two', effect: 'allow', explanation: '', objective: '', effectiveFrom: '2027-01-01', appliesTo: {} },
  ], findings: [
    { id: 'F1', severity: 'high', status: 'open' }, { id: 'F2', severity: 'high', status: 'open' }, { id: 'F3', severity: 'low', status: 'closed' },
  ] })
  assert.deepEqual(home.policies, { inEffect: 1, titles: ['One'] })
  assert.deepEqual(home.findings, { open: 2, bySeverity: { critical: 0, high: 2, medium: 0, low: 0 } })
})
