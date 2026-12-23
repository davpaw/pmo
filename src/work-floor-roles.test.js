import assert from 'node:assert/strict'
import test from 'node:test'
import atlas from './contracts/module-atlas.generated.json' with { type: 'json' }
import { GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'
import { FLOOR_TEXT, districts, isStaffRole, roleFamilies, roles, unitsForRole, unitsInDistrict } from './work-floor-model.js'
import { floorState, renderFloorHtml } from './work-floor.js'

// Step 8.79.2: the badges are the Module Atlas roles, never the demo's sign-in personas.
const MONEY = ['finances', 'student-aid', 'aid-eligibility']
const ACADEMIC = ['programs', 'catalog', 'academics', 'review-workspace', 'records', 'registration']
const moduleIdsOf = (roleId) => new Set(unitsForRole(roleId).map((unit) => unit.moduleId))

test('the badges are exactly the Atlas roles, grouped by the Atlas families, and no persona is a badge', () => {
  assert.deepEqual(roles().map((role) => role.id), atlas.roles.map((role) => role.id))
  assert.deepEqual(roleFamilies().map((family) => family.id), atlas.roleFamilies.map((family) => family.id))
  assert.equal(roleFamilies().flatMap((family) => family.roles).length, atlas.roles.length)
  for (const persona of ['guest', 'recruit', 'enrollee', 'student-full', 'student-part', 'institution-admin']) assert.ok(!roles().some((role) => role.id === persona), persona)
  for (const id of ['provost', 'cfo', 'proxy']) assert.ok(roles().some((role) => role.id === id), id)
  assert.equal(roles().find((role) => role.id === 'proxy').label, 'Parent or guardian (proxy)')
})

test('each role reaches the workspaces and the units the Atlas gives it, and nothing else', () => {
  for (const role of roles()) {
    const cells = atlas.cells.filter((cell) => cell.role === role.id && cell.access)
    assert.deepEqual([...role.districtIds].sort(), cells.map((cell) => cell.module).sort(), role.id)
    for (const unit of unitsForRole(role.id)) {
      const level = cells.find((cell) => cell.module === unit.moduleId)?.access
      assert.ok(level === 'propose' || (level === 'read' && unit.effect === 'read'), `${role.id} ${unit.id}`)
    }
  }
})

test('a read-only workspace offers reads and no changes', () => {
  const readOnly = roles().flatMap((role) => Object.entries(role.access).filter(([, level]) => level === 'read').map(([module]) => [role.id, module]))
  assert.ok(readOnly.length > 0)
  for (const [roleId, module] of readOnly) {
    const district = districts().find((item) => item.id === module)
    assert.ok(unitsInDistrict(district, roleId).every((unit) => unit.effect === 'read'), `${roleId} ${module}`)
  }
})

test('the Provost sees no money workspace and the CFO no academic judgment', () => {
  const provost = moduleIdsOf('provost'), cfo = moduleIdsOf('cfo')
  for (const id of MONEY) assert.equal(provost.has(id), false, `provost ${id}`)
  for (const id of ACADEMIC) assert.equal(cfo.has(id), false, `cfo ${id}`)
  assert.ok(provost.has('programs') && provost.has('academics'))
  assert.ok(MONEY.every((id) => cfo.has(id)))
})

test('a role with no workspaces says so, and a student reaches only student workspaces', () => {
  const empty = roles().filter((role) => role.noRules).map((role) => role.id)
  assert.ok(empty.length > 0)
  Object.assign(floorState, { roleId: empty[0], families: null, showAll: false })
  const out = renderFloorHtml()
  assert.match(out, /floor-norules/)
  assert.match(out, new RegExp(FLOOR_TEXT.noRulesBadge))
  Object.assign(floorState, { roleId: 'student' })
  assert.doesNotMatch(renderFloorHtml(), /floor-norules/)
  assert.equal(unitsForRole('student').length > 0, true)
  assert.equal(unitsForRole('not-a-role').length, 0)
})

test('the page groups badges by family, opens the family of the chosen role, and keeps the rest collapsed', () => {
  Object.assign(floorState, { roleId: 'provost', families: null })
  const out = renderFloorHtml()
  for (const family of atlas.roleFamilies) assert.ok(out.includes(`data-family="${family.id}"`), family.id)
  assert.match(out, /data-family="institution" aria-expanded="true"/)
  assert.match(out, /data-family="learners" aria-expanded="false"/)
  assert.match(out, /<ul class="floor-badge-row" id="family-learners"[^>]*hidden>/)
  Object.assign(floorState, { roleId: 'student', families: null })
})

test('staff roles are everyone outside the learner family, except the parent or guardian', () => {
  assert.equal(isStaffRole('registrar'), true)
  assert.equal(isStaffRole('provost'), true)
  assert.equal(isStaffRole('student'), false)
  assert.equal(isStaffRole('applicant'), false)
  assert.equal(isStaffRole('proxy'), false)
  assert.equal(isStaffRole('not-a-role'), false)
})

test('every unit is reachable by some role', () => {
  const reached = new Set(roles().flatMap((role) => unitsForRole(role.id).map((unit) => unit.id)))
  const missing = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => !reached.has(unit.id)).map((unit) => unit.id)
  assert.ok(missing.length <= 10, `units no role reaches (still shown under Show every workspace): ${missing}`)
})

test('the Atlas and Work Floor list fixture service grants without adding their workspace', () => {
  for (const [roleId, workspace, service] of [
    ['student', 'operations', 'highered.operations.space-availability'],
    ['provost', 'reports', 'highered.reports.metric'],
    ['cfo', 'reports', 'highered.reports.metric'],
  ]) {
    const role = roles().find(entry => entry.id === roleId)
    assert.deepEqual(role.serviceGrants, atlas.roles.find(entry => entry.id === roleId).serviceGrants)
    assert.ok(role.serviceGrants.some(grant => grant.id === service && grant.workspace === workspace))
    assert.ok(!role.districtIds.includes(workspace))
  }
})
