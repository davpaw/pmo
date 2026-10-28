import test from 'node:test'
import assert from 'node:assert/strict'
import { HEALTH_WORK_UNITS, validateHealthRequest } from './student-health.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from './gw-mcp-work-units.js'

test('health contract covers exactly the registered work units and rejects clinical or cross-subject payloads', () => {
  assert.deepEqual([...HEALTH_WORK_UNITS].sort(), GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.moduleId === 'student-health').map((unit) => unit.id).sort())
  const unit='highered.student-health.appointment-request'
  assert.deepEqual(validateHealthRequest(unit, { action:'book', slotId:'slot-1' }, 'student-1'), [])
  assert.ok(validateHealthRequest(unit, { action:'book', slotId:'slot-1', diagnosis:'private' }, 'student-1').length)
  assert.ok(validateHealthRequest(unit, { action:'cancel', appointmentId:'a', studentId:'other' }, 'student-1').length)
  assert.ok(validateHealthRequest(unit, { action:'move' }, 'student-1').length)
})
