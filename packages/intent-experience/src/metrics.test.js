import test from 'node:test'
import assert from 'node:assert/strict'

import { MODULE_WORKSPACE_OPENED, createEventBackbone, createEventLog, createMemoryStorage, recordModuleWorkspaceOpened } from '@highered/demo-state'
import { createScreensMetric, SCREEN_BASELINES } from './metrics.js'
import { renderMetricsStrip } from './render.js'

const harness = () => {
  const backbone = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) })
  const metric = createScreensMetric({ events: () => backbone.events({ type: MODULE_WORKSPACE_OPENED }) })
  const visit = (task, screensUsed) => recordModuleWorkspaceOpened({ moduleId: 'student-registration', task, screensUsed, actorId: 'stu-1', backbone })
  return { metric, visit }
}

test('without recorded visits every baseline is an estimate and the summary says so', () => {
  const { metric } = harness()
  metric.record({ task: 'proposal.approve', via: 'inbox' })
  const summary = metric.summary()
  assert.equal(summary.basis, 'estimated')
  assert.equal(summary.recordedTasks, 0)
  assert.equal(summary.estimatedTasks, 1)
  assert.equal(summary.baselineScreens, SCREEN_BASELINES['proposal.approve'])
  assert.match(renderMetricsStrip(summary), /Baselines are estimates, not telemetry/)
})

test('recorded module visits replace the estimated baseline for their task', () => {
  const { metric, visit } = harness()
  metric.record({ task: 'proposal.approve', via: 'inbox' })
  visit('proposal.approve', 5)
  visit('proposal.approve', 6)
  const summary = metric.summary()
  // the inbox task is measured against the 5.5 screens people used, and the two visits avoid nothing
  assert.equal(summary.byRoute.module, 2)
  assert.equal(summary.tasks, 3)
  assert.equal(summary.baselineScreens, 5.5 + 5 + 6)
  assert.equal(summary.screensUsed, 1 + 5 + 6)
  assert.equal(summary.screensAvoided, 4.5)
  assert.equal(summary.basis, 'recorded')
  assert.equal(summary.estimatedTasks, 0)
  assert.match(renderMetricsStrip(summary), /Baselines come from recorded module visits/)
})

test('a task without visits stays estimated while another is recorded', () => {
  const { metric, visit } = harness()
  metric.record({ task: 'proposal.approve', via: 'inbox' })
  metric.record({ task: 'status.check', via: 'intent' })
  visit('status.check', 3)
  const summary = metric.summary()
  assert.equal(summary.basis, 'mixed')
  assert.equal(summary.recordedTasks, 2)
  assert.equal(summary.estimatedTasks, 1)
  assert.equal(summary.baselineScreens, SCREEN_BASELINES['proposal.approve'] + 3 + 3)
  assert.match(renderMetricsStrip(summary), /recorded where module visits exist/)
})

test('module visits count toward the share of tasks done from the intent bar', () => {
  const { metric, visit } = harness()
  metric.record({ task: 'status.check', via: 'intent' })
  visit('status.check', 2)
  assert.equal(metric.summary().intentShare, 0.5)
})

test('the metric reads the log on every summary, so a visit recorded later is seen', () => {
  const { metric, visit } = harness()
  assert.equal(metric.summary().tasks, 0)
  visit('question.answer', 2)
  assert.equal(metric.summary().tasks, 1)
})

test('a failing event source falls back to estimates', () => {
  const metric = createScreensMetric({ events: () => { throw new Error('log unavailable') } })
  metric.record({ task: 'status.check', via: 'inbox' })
  assert.equal(metric.summary().basis, 'estimated')
})
