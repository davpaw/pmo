import test from 'node:test'
import assert from 'node:assert/strict'
import atlas from '../../../src/contracts/module-atlas.generated.json' with { type: 'json' }
import {
  EVALUATION_CHANNELS,
  buildRoleWorkspaceCorpus,
  corpusProblems,
  evaluateRoleWorkspaceCorpus,
  buildRuleReplayOutcomes,
} from '../../../src/contracts/role-workspace-evaluation.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

const corpus = buildRoleWorkspaceCorpus({ atlasData: atlas, workUnits: GW_MCP_WORK_UNIT_REGISTRY })

test('atlas role/workspace corpus covers every eligible cell with twelve questions', () => {
  assert.ok(corpus.questions.length >= 1500)
  assert.equal(corpus.questions.length, corpus.matrix.eligibleCellCount * 12)
  assert.deepEqual(corpusProblems(corpus), [])
  const counts = new Map()
  for (const question of corpus.questions) {
    const key = `${question.roleId}|${question.workspaceId}`
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  assert.equal(counts.size, corpus.matrix.eligibleCellCount)
  assert.ok([...counts.values()].every((count) => count === 12))
})

test('every question has text and a four-channel variant', () => {
  for (const question of corpus.questions) {
    assert.ok(question.question.length >= 12)
    assert.deepEqual(Object.keys(question.channelVariants).sort(), [...EVALUATION_CHANNELS].sort())
    for (const channel of EVALUATION_CHANNELS) assert.ok(question.channelVariants[channel].length >= 12)
  }
})

test('rule replay is deterministic and reports missing outcomes fail closed', () => {
  const replay = (question) => question.expected?.type === 'work-unit'
    ? { workUnitId: question.expected.workUnitId }
    : { workUnitId: null }
  const outcomes = buildRuleReplayOutcomes(corpus, replay)
  assert.equal(outcomes.length, corpus.questions.length * EVALUATION_CHANNELS.length)
  const report = evaluateRoleWorkspaceCorpus(corpus, outcomes)
  assert.equal(report.totalQuestions, corpus.questions.length)
  assert.equal(report.totalVariants, corpus.questions.length * EVALUATION_CHANNELS.length)
  assert.ok(report.scores.overall >= 0)
  assert.ok(report.scores.overall <= 1)
  assert.deepEqual(buildRuleReplayOutcomes(corpus, replay), outcomes)

  const empty = evaluateRoleWorkspaceCorpus(corpus, [])
  assert.equal(empty.evaluatedVariants, 0)
  assert.equal(empty.missingRecordings, corpus.questions.length * EVALUATION_CHANNELS.length)
  assert.equal(empty.scores.overall, 0)
})

test('negative and protected questions expect refusal rather than a work unit', () => {
  const negative = corpus.questions.filter((question) => question.kind === 'role-inappropriate')
  assert.ok(negative.length > 0)
  assert.ok(negative.every((question) => question.expected.type === 'refusal'))
  assert.ok(negative.every((question) => question.sensitivity === 'protected'))
})
