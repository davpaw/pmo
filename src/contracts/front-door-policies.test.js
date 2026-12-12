import test from 'node:test'
import assert from 'node:assert/strict'
import { LIFECYCLE_DECISION_UNITS, GW_MCP_WORK_UNIT_REGISTRY } from './gw-mcp-work-units.js'
import { FRONT_DOOR_POLICIES } from './front-door-policies.js'
import { ACADEMIC_POLICIES } from './academic-policies.js'
import { validatePolicy } from './policy.js'
test('each governed lifecycle unit is registered and has independent owning-office approval', () => {
  for (const unit of LIFECYCLE_DECISION_UNITS) {
    assert.ok(GW_MCP_WORK_UNIT_REGISTRY.some(item => item.id === unit.id && item.effect === 'propose'))
    const policies = [...FRONT_DOOR_POLICIES, ...ACADEMIC_POLICIES]
    const policy = policies.find(item => unit.selfService ? item.id === `lifecycle.${unit.id}.approval` : item.effect === 'require_approval' && item.approverRole === unit.role && item.appliesTo?.workUnitIds?.includes(unit.id))
    if (unit.selfService) { assert.equal(policy, undefined); assert.ok(['student', 'executive'].includes(unit.role), 'a self-service unit belongs to the person who owns the record'); continue }
    assert.ok(policy)
    assert.deepEqual(validatePolicy(policy), [])
    assert.equal(policy.approverRole, unit.role)
    assert.equal(policy.effect, 'require_approval')
  }
})
