import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DICTIONARY_ENTITIES,
  assessDictionaryChange,
  renderDictionaryWorkspace,
  searchDictionaryEntities,
} from './index.js'

test('the governance package exposes a dictionary catalog with workspace and module filters', () => {
  assert.ok(Array.isArray(DICTIONARY_ENTITIES) && DICTIONARY_ENTITIES.length > 0)
  const hits = searchDictionaryEntities('student', { workspace: 'student-services', module: 'student-support' })
  assert.ok(hits.some((entity) => entity.id === 'support_case'))
  assert.ok(hits.every((entity) => entity.workspace === 'student-services' && entity.module === 'student-support'))
})

test('a descendant change is flagged with the right review level and compatibility text', () => {
  const report = assessDictionaryChange({
    kind: 'descendant',
    entityId: 'student',
    attribute: 'x_demo_current_term',
    changeType: 'add',
    overrides: ['status'],
  })
  assert.equal(report.level, 'additive')
  assert.equal(report.reviewers, 2)
  assert.match(report.summary, /descendant|review/i)
})

test('the dictionary workspace renders a searchable browse page without record values', () => {
  const page = renderDictionaryWorkspace({
    role: 'steward',
    query: 'support',
    selectedId: 'support_case',
    drafts: [],
    entities: DICTIONARY_ENTITIES,
  }, { grants: { steward: ['data.steward'] } })

  assert.match(page, /Data dictionary/i)
  assert.match(page, /support_case/i)
  assert.doesNotMatch(page, /[0-9]{4}-[0-9]{2}-[0-9]{2}/)
})
