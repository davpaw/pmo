import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import test from 'node:test'

// src/main.js was split into modules (step 2.3.2); read every root module.
const srcDir = new URL('../src/', import.meta.url)
const files = (await readdir(srcDir)).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))
const source = (await Promise.all(files.map((f) => readFile(new URL(f, srcDir), 'utf8')))).join('\n')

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
