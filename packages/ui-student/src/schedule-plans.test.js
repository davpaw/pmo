import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, toHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { PLAN_MESSAGES, SAMPLE_PLANS, planStatuses, renderAdvisorCard, renderPlanCards } from './schedule-plans.js'

// Step 8.27.60: the Schedule screen derives each plan's status from its rule results, never from a claim.

const clock = () => new Date('2026-10-14T14:00:00Z')
const host = (language = 'en-US') => createHost({ modules: [studentModule], clock, preferences: { language, locale: language } })
const must = (met) => ({ id: 'r', level: 'must', label: 'Rule', met })
const nice = (met) => ({ id: 'n', level: 'nice', label: 'Nice', met })

test('a failed must-meet rule fails the plan; an unchecked one is not called valid', () => {
  const [a, b] = planStatuses([{ id: 'A', rules: [must(false)] }, { id: 'B', rules: [must(null)] }])
  assert.equal(a.status, 'failed')
  assert.equal(b.status, 'unchecked')
})

test('the first ready plan is ready and later ones are standby, with weaker rules listed', () => {
  const out = planStatuses([{ id: 'A', rules: [must(true)] }, { id: 'B', rules: [must(true), nice(false)] }])
  assert.deepEqual(out.map((entry) => entry.status), ['ready', 'standby'])
  assert.equal(out[1].weaker.length, 1)
})

test('the sample plans give one failed, one ready and one standby plan', () => {
  assert.deepEqual(planStatuses(SAMPLE_PLANS.options).map((entry) => entry.status), ['failed', 'ready', 'standby'])
})

test('a failed plan cannot be made primary; a ready one can', () => {
  const state = host().getState()
  const markup = toHtml(renderPlanCards(state, { options: SAMPLE_PLANS.options, prototype: true }))
  assert.match(markup, /data-plan="A"[\s\S]*?disabled[\s\S]*?data-plan="B"/)
  assert.equal((markup.match(/data-action="registration-pick"/g) ?? []).length, 2)
  assert.doesNotMatch(markup.split('data-plan="B"')[0], /registration-pick/)
})

test('the primary plan shows a disabled Primary plan button', () => {
  const markup = toHtml(renderPlanCards(host().getState(), { options: SAMPLE_PLANS.options, primaryId: 'B' }))
  assert.match(markup, /aria-current="true"/)
})

test('a plan with no rule results says the reason was not provided', () => {
  const markup = toHtml(renderPlanCards(host().getState(), { options: [{ id: 'Z', strategy: null, courses: [], rules: [] }] }))
  assert.match(markup, /Reason not provided|Fit not given/)
})

test('the advisor card shows on, off and unknown from the consent read', () => {
  const state = host().getState()
  for (const [context, key] of [[true, 'on'], [false, 'off'], [null, 'unknown']]) assert.match(toHtml(renderAdvisorCard(state, { context })), new RegExp(`data-advisor-card="${key}"`))
})

test('the Schedule screen opens on the list, with the plans card and the advisor card', () => {
  const store = host()
  store.navigate('schedule')
  const page = renderAppHtml(store.getState(), store.meta)
  assert.match(page, /data-my-schedule="list"/)
  assert.match(page, /data-advisor-card/)
  assert.match(page, /data-plans/)
})

test('the plan messages have the same keys in both languages', () => {
  assert.deepEqual(Object.keys(PLAN_MESSAGES['es-US']).sort(), Object.keys(PLAN_MESSAGES['en-US']).sort())
})

test('the Spanish Schedule screen renders Spanish plan text', () => {
  const store = host('es-US')
  store.navigate('schedule')
  assert.match(renderAppHtml(store.getState(), store.meta), /Alternativas/)
})
