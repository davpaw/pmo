import test from 'node:test'
import assert from 'node:assert/strict'
import { AI_CONTEXT_CLASSES, AI_CONTEXT_FIELD_RULES, minimizeAIRouterRequest } from './ai-context.js'
import { buildSampleStudentAIRouterPayload, invokeAIRouterTurn } from '../integrations/ai-router-client.js'
import { sampleUsers } from '../portal-data.js'

const student = sampleUsers.find((user) => user.id === 'student-full')
const fullPayload = () => buildSampleStudentAIRouterPayload(student, { task: 'general_guidance' })

test('with no consent only operational context leaves, and the student id is withheld', () => {
  const { request, withheld } = minimizeAIRouterRequest(fullPayload(), { consentScopes: [] })
  assert.deepEqual(Object.keys(request.context).sort(), ['allowedActions', 'higherEdTask', 'persona', 'roles', 'visibleModules', 'workflowHints'])
  assert.equal(request.clientProfile.id, 'withheld')
  assert.ok(withheld.some((item) => item.path === 'liveStatus.financialAid' && item.reason === 'consent_required'))
  assert.ok(withheld.some((item) => item.path === 'schedulePreferences'))
  assert.doesNotMatch(JSON.stringify(request), /"Active"|BIO-220|workStudy|"id":"student-full"/)
})

test('each consent scope releases only its own class', () => {
  const only = (scope) => minimizeAIRouterRequest(fullPayload(), { consentScopes: [scope] }).request.context
  assert.ok('studyLoad' in only('ai-context:registration').liveStatus)
  assert.equal(only('ai-context:registration').liveStatus.financialAid, undefined)
  assert.equal(only('ai-context:financial').liveStatus.financialAid, 'Active')
  assert.equal(only('ai-context:financial').liveStatus.studyLoad, undefined)
  assert.ok(only('ai-context:schedule').schedulePreferences)
  assert.equal(only('ai-context:schedule').liveStatus, undefined)
})

test('a field nobody classified is withheld, and protected-looking names are called out', () => {
  const request = { context: { persona: 'student', liveStatus: { studyLoad: 'Full-time', ssn: '000-00-0000', accommodations: 'extra time' }, newField: 'x' }, clientProfile: { id: 'a', persona: 'student', roles: [] } }
  const { request: out, withheld } = minimizeAIRouterRequest(request, { consentScopes: Object.values(AI_CONTEXT_CLASSES).map((item) => item.consentScope).filter(Boolean) })
  assert.deepEqual(out.context, { persona: 'student', liveStatus: { studyLoad: 'Full-time' } })
  assert.deepEqual(withheld.map((item) => [item.path, item.reason]), [['liveStatus.ssn', 'protected_record'], ['liveStatus.accommodations', 'protected_record'], ['newField', 'unclassified']])
})

test('every rule points at a real class and the original request is not mutated', () => {
  for (const rule of Object.values(AI_CONTEXT_FIELD_RULES)) assert.ok(AI_CONTEXT_CLASSES[rule], rule)
  const original = fullPayload()
  const before = JSON.stringify(original)
  minimizeAIRouterRequest(original, { consentScopes: [] })
  assert.equal(JSON.stringify(original), before)
})

test('what is sent over the network is the minimized copy, and the caller can see what was withheld', async () => {
  let sentBody = null
  const fetchImpl = async (_url, init) => {
    sentBody = JSON.parse(init.body)
    return { ok: true, text: async () => JSON.stringify({ answer: 'ok' }) }
  }
  const config = { enabled: true, apiBaseUrl: 'https://router.invalid', endpoint: 'https://router.invalid/ai/complete', authConfigured: false }
  const result = await invokeAIRouterTurn({ requestBody: fullPayload(), user: student, fetchImpl, config, consentScopes: ['ai-context:registration'] })
  assert.equal(result.mode, 'live')
  assert.equal(sentBody.context.liveStatus.studyLoad, 'Full-time')
  assert.doesNotMatch(JSON.stringify(sentBody), /financialAid|workStudy|schedulePreferences|"id":"student-full"/)
  assert.deepEqual(result.requestBody, sentBody)
  assert.ok(result.withheld.length > 0)
})
