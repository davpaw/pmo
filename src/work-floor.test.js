import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'
import { resetDemoProposals } from './demo-proposals.js'
import { FLOOR_TEXT, coverage, districts, fillText, matchUnit, roles, stagesFor, unitsForRole } from './work-floor-model.js'
import { bindWorkFloor, decideUnit, floorState, renderFloorHtml, runUnit, setStageDelay } from './work-floor.js'

// Step 8.78.1: the Work Floor reads the registry and the demo proposal service; nothing is typed in twice.
setStageDelay(0)
const reset = () => { resetDemoProposals(); floorState.runs = {}; floorState.notes = {}; floorState.openUnitId = null; floorState.showAll = true; floorState.roleId = 'student-full'; floorState.districtId = null }

test('every registered unit and workspace is on the floor, exactly once', () => {
  const list = districts()
  assert.deepEqual(list.map((district) => district.id), GW_MCP_DOMAIN_MODULES.map((module) => module.id))
  const ids = list.flatMap((district) => district.units.map((unit) => unit.id))
  assert.equal(ids.length, GW_MCP_WORK_UNIT_REGISTRY.length)
  assert.equal(new Set(ids).size, ids.length)
})

test('every workspace is reached by some role, and a role with none says so', () => {
  const reached = new Set()
  for (const role of roles()) { assert.equal(role.noRules, role.districtIds.length === 0, role.id); role.districtIds.forEach((id) => reached.add(id)) }
  const orphans = GW_MCP_DOMAIN_MODULES.map((module) => module.id).filter((id) => !reached.has(id))
  assert.deepEqual(orphans, [], 'workspaces no role reaches')
})

test('an ask finds the unit it describes for the badge, and nothing for nonsense', () => {
  const units = unitsForRole('student')
  assert.match(matchUnit('what is left to graduate', units)?.label || '', /degree progress/i)
  assert.equal(matchUnit('zzzqqq', units), null)
})

test('a read stops after policy and a change uses all six stages', () => {
  const read = GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.effect === 'read')
  const change = GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.effect === 'propose')
  assert.deepEqual(stagesFor(read).filter((stage) => stage.needed).map((stage) => stage.id), ['ask', 'route', 'policy'])
  assert.equal(stagesFor(change).filter((stage) => stage.needed).length, 6)
})

test('running a read answers from fixtures and counts toward coverage', async () => {
  reset()
  const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.moduleId === 'academics' && item.effect === 'read')
  const run = await runUnit(unit.id)
  assert.equal(run.phase, 'done')
  assert.equal(run.answer.kind, 'table')
  assert.match(JSON.stringify(run.answer), /Quantitative/)
  assert.equal(coverage([unit], floorState.runs).ran, 1)
})

test('a change goes through the real proposal service: policy, approval, stub execution and a sealed audit entry', async () => {
  reset()
  const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.moduleId === 'registration' && item.id.endsWith('waitlist'))
  const waiting = await runUnit(unit.id, 'Put me on the waitlist for CS 1100')
  assert.equal(waiting.phase, 'waiting')
  assert.ok(waiting.proposalId)
  const done = await decideUnit(unit.id, 'approve', 'Looks right')
  assert.equal(done.phase, 'done')
  assert.equal(done.decided, 'approved')
  assert.ok(done.audit.entries >= 1)
  assert.equal(done.audit.chainValid, true)
})

test('declining changes nothing and is still sealed', async () => {
  reset()
  const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.moduleId === 'finances' && item.effect === 'propose')
  await runUnit(unit.id)
  const declined = await decideUnit(unit.id, 'decline', 'Not now')
  assert.equal(declined.phase, 'declined')
  assert.equal(declined.audit.chainValid, true)
  assert.equal(await decideUnit(unit.id, 'approve'), null, 'a decided run cannot be decided again')
})

test('the page lists every badge, a tile per workspace, the units of the open workspace and escapes what it shows', () => {
  reset()
  const out = renderFloorHtml()
  for (const role of roles()) assert.ok(out.includes(`data-role="${role.id}"`), role.id)
  for (const district of districts()) assert.ok(out.includes(`data-district="${district.id}"`), district.id)
  assert.match(out, /data-form="floor-ask"/)
  floorState.notes = { [GW_MCP_WORK_UNIT_REGISTRY[0].id]: '<img src=x onerror=alert(1)>' }
  assert.ok(!renderFloorHtml().includes('<img src=x'), 'notes are escaped')
  assert.ok(typeof bindWorkFloor === 'function')
})

test('copy: every word is in one table, with no empty entries', () => {
  const walk = (value) => typeof value === 'string' ? [value] : Object.values(value).flatMap(walk)
  for (const text of walk(FLOOR_TEXT)) assert.ok(text.length > 0)
  assert.equal(fillText(FLOOR_TEXT.scoreRun, { run: 2, total: 9 }), '2 of 9 units run')
})

test('the stylesheet uses tokens and logical properties only and stops motion when asked', () => {
  const css = readFileSync(new URL('./work-floor.css', import.meta.url), 'utf8')
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(css), 'a hex colour')
  assert.ok(!/(margin|padding|border)-(left|right)\b|(^|[\s;{])(left|right):|text-align: (left|right)/.test(css), 'a physical property')
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(css, /max-width: 767\.98px/)
})

test('the service-caller fixture submits an access review through policy and records the decision', async () => {
  reset()
  floorState.roleId = 'admin'
  const { skeletonsFor } = await import('./work-floor-skeletons.js')
  const step = skeletonsFor('operations')[0].workflow.find(step => step.unitId === 'highered.people.access-review')
  const waiting = await runUnit(step.unitId, step.ask)
  assert.equal(waiting.phase, 'waiting')
  assert.ok(waiting.proposalId)
  const decided = await decideUnit(step.unitId, 'approve', 'Reviewed the fixture service grant.')
  assert.equal(decided.decided, 'approved')
  assert.ok(decided.audit.entries > 0)
  assert.equal(decided.audit.chainValid, true)
})
