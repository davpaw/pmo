import assert from 'node:assert/strict'
import test from 'node:test'

import { projectTree } from '../src/portal-data.js'
import { WORKSPACE_MOCKUP_BLUEPRINTS } from '../src/module-screen-mockups.js'

test('every project workspace has a distinct decision-first mock-up blueprint', () => {
  const workspaceIds = projectTree.flatMap((section) => section.items.map((item) => item.id))
  assert.deepEqual(Object.keys(WORKSPACE_MOCKUP_BLUEPRINTS).sort(), [...workspaceIds].sort())

  for (const id of workspaceIds) {
    const blueprint = WORKSPACE_MOCKUP_BLUEPRINTS[id]
    assert.ok(blueprint.lens)
    assert.ok(blueprint.question.endsWith('?'), `${id} must start from a user decision question`)
    assert.equal(blueprint.metrics.length, 3, `${id} needs a minimal three-signal overview`)
    assert.equal(blueprint.decisions.length, 3, `${id} needs three visible next decisions`)
    assert.ok(blueprint.exception, `${id} needs an exception path`)
    assert.match(blueprint.api, /^highered\./, `${id} needs an authorized service boundary`)
  }
})

test('mock-up language keeps AI in an accountable assistance role', () => {
  const text = Object.values(WORKSPACE_MOCKUP_BLUEPRINTS).flatMap((blueprint) => Object.values(blueprint)).flat().join(' ').toLowerCase()
  assert.doesNotMatch(text, /auto-approve|predict (?:failure|success)|decide for/)
})
