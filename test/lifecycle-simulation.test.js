import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8')

test('student journey simulation turns blocking counts into accountable activation gates', () => {
  assert.match(source, /label: 'Activation blockers'/)
  assert.match(source, /Named branches need a design decision or accountable sign-off\./)
  assert.match(source, /const getLifecycleBlockerPlan/)
  assert.match(source, /Design the missing branch/)
  assert.match(source, /Review the exception path/)
  assert.match(source, /Accountable owner/)
  assert.match(source, /Evidence to resolve/)
  assert.match(source, /renderLifecycleBlockerCards\(parentSummary\.blockers\)/)
  assert.match(source, /renderLifecycleBlockerCards\(simulationDashboard\.blockers\)/)
  assert.doesNotMatch(source, /label: 'Needs work'/)
})
