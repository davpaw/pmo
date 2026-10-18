import assert from 'node:assert/strict'
import test from 'node:test'
import { createEnrollmentService } from './index.js'

const service = createEnrollmentService()

test('enrollment answers with stated assumptions', () => {
  const reply = service.answer()
  assert.match(reply.answer, /projects \d+ matriculants/)
  assert.ok(reply.citations.some((line) => /assumed/.test(line)))
})

test('the funnel and offers agree', () => {
  const funnel = service.funnel()
  assert.equal(funnel.offers, service.offers().length)
  assert.equal(funnel.offers, funnel.stages.admitted)
  assert.ok(service.offers({ status: 'accepted' }).every((offer) => offer.status === 'accepted'))
})

test('scenario B never projects fewer matriculants than scenario A', () => {
  const scenarios = service.scenarios()
  assert.ok(scenarios.scenarioB >= scenarios.scenarioA)
  assert.ok(scenarios.assumptions.baseline > 0 && scenarios.assumptions.baseline < 1)
})
