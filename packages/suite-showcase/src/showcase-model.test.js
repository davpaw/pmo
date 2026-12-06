import test from 'node:test'
import assert from 'node:assert/strict'
import { getShowcaseSeed } from '@highered/demo-state'
import { buildRoleApplicationView, buildRoleAutoDemo, ROLE_APPLICATIONS } from './showcase-model.js'

test('sales showcase ships distinct, decision-first role applications', () => {
  assert.deepEqual(ROLE_APPLICATIONS.map((application) => application.id), ['student-success', 'admissions-yield', 'academic-operations', 'campus-operations'])
  for (const application of ROLE_APPLICATIONS) {
    assert.equal(application.modules.length, 4)
    assert.equal(application.decisions.length, 3)
    assert.match(application.api, /^highered\./)
  }
  assert.equal(buildRoleApplicationView('missing').id, 'student-success')
})

test('every role application has a concise, anchored auto-demo narrative', () => {
  for (const application of ROLE_APPLICATIONS) {
    const beats = buildRoleAutoDemo(application.id)
    assert.deepEqual(beats.map((beat) => beat.anchor), ['outcome', 'decisions', 'modules', 'proof'])
    assert.ok(beats.every((beat) => beat.title && beat.body && beat.duration >= 4000))
  }
})

test('indicators and the featured person come from the persona seed', () => {
  for (const application of ROLE_APPLICATIONS) {
    const seed = getShowcaseSeed(application.id)
    assert.equal(application.featured, seed.featured)
    assert.deepEqual(application.metrics.map(({ value, label }) => [value, label]), seed.metrics.map(({ value, label }) => [value, label]))
    const view = buildRoleApplicationView(application.id)
    assert.equal(view.featured.name, seed.featured.name)
  }
})
