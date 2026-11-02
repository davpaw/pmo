import test from 'node:test'
import assert from 'node:assert/strict'
import { AI_CONTEXT_CLASSES, AI_CONTEXT_FIELD_RULES, minimizeAIRouterRequest } from './ai-context.js'
import { buildSampleStudentAIRouterPayload, invokeAIRouterTurn } from '../integrations/ai-router-client.js'
import { sampleUsers } from '../portal-data.js'

const student = sampleUsers.find((user) => user.id === 'student-full')
const fullPayload = () => buildSampleStudentAIRouterPayload(student, { task: 'general_guidance' })

test('with no consent only operational context leaves, and the student id is withheld', () => {
  const { request, withheld } = minimizeAIRouterRequest(fullPayload(), { consentScopes: [] })
  assert.deepEqual(Object.keys(request.context).sort(), ['persona', 'roles', 'visibleModules'])
  assert.equal(request.clientProfile.id, 'withheld')
  assert.ok(withheld.some((item) => item.path === 'liveStatus.financialAid' && item.reason === 'consent_required'))
  assert.ok(withheld.some((item) => item.path === 'schedulePreferences.workBlocks'))
  assert.ok(withheld.some((item) => item.path === 'higherEdTask' && item.consentScope === 'ai-context:guidance'))
  assert.doesNotMatch(JSON.stringify(request), /"Active"|BIO-220|workStudy|"id":"student-full"/)
})

test('derived guidance and the question reveal the data they come from, so they need their own consent', () => {
  const payload = buildSampleStudentAIRouterPayload(student, { task: 'billing_help' })
  assert.match(JSON.stringify(payload), /hold|aid/i)
  const none = minimizeAIRouterRequest(payload, { consentScopes: [] }).request
  assert.doesNotMatch(JSON.stringify(none), /billing_help|hold_review|aid_checklist|payment_followup|Explain active holds/)
  assert.deepEqual(none.history, [{ role: 'user', content: 'What should I do next?' }])
  const consented = minimizeAIRouterRequest(payload, { consentScopes: ['ai-context:guidance'] }).request
  assert.equal(consented.context.higherEdTask, 'billing_help')
  assert.deepEqual(consented.history, payload.history)
})

test('unknown top-level fields and unknown children of allowed objects are withheld', () => {
  const payload = { ...fullPayload(), extra: { note: 'free text' }, authToken: 'secret' }
  payload.context.schedulePreferences = { ...payload.context.schedulePreferences, therapyDay: 'Tuesday' }
  const { request, withheld } = minimizeAIRouterRequest(payload, { consentScopes: ['ai-context:schedule'] })
  assert.equal(request.extra, undefined)
  assert.equal(request.authToken, undefined)
  assert.equal(request.context.schedulePreferences.therapyDay, undefined)
  assert.ok(request.context.schedulePreferences.earliestClassTime)
  assert.ok(withheld.some((item) => item.path === 'schedulePreferences.therapyDay' && item.reason === 'protected_record'))
  assert.ok(withheld.some((item) => item.path === 'extra'))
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

test('restricted canaries inside schedule edits never reach the outbound body, even with all consent scopes', async () => {
  const canary = 'RESTRICTED_CANARY_MEDICAL_SCHEDULE_362'
  const user = { ...structuredClone(student), scheduleEdits: { scheduleA: { medicalDiagnosis: canary } } }
  let outbound = null
  const requestBody = buildSampleStudentAIRouterPayload(user)
  const result = await invokeAIRouterTurn({ requestBody, user, consentScopes: Object.values(AI_CONTEXT_CLASSES).map((item) => item.consentScope).filter(Boolean), config: { enabled: true, apiBaseUrl: 'https://router.invalid', endpoint: 'https://router.invalid/ai/complete' }, fetchImpl: async (_url, init) => { outbound = init.body; return { ok: true, text: async () => '{"answer":"ok"}' } } })
  assert.equal(result.mode, 'live')
  assert.ok(outbound, 'the network boundary must be exercised')
  assert.ok(!outbound.includes(canary), 'medical data nested under an allowed schedule path must be removed')
})

test('restricted interview answer fields never reach the outbound body', async () => {
  const { buildIMInterviewAIRouterRequest } = await import('../integrations/im-interview-script.js')
  const canary = 'RESTRICTED_CANARY_SSN_INTERVIEW_362'
  const requestBody = buildIMInterviewAIRouterRequest({ student, answers: { ssn: canary } })
  let outbound = null
  const result = await invokeAIRouterTurn({ requestBody, user: student, consentScopes: ['ai-context:guidance'], config: { enabled: true, apiBaseUrl: 'https://router.invalid', endpoint: 'https://router.invalid/ai/complete' }, fetchImpl: async (_url, init) => { outbound = init.body; return { ok: true, text: async () => '{"answer":"ok"}' } } })
  assert.equal(result.mode, 'live')
  assert.ok(outbound, 'the network boundary must be exercised')
  assert.ok(!outbound.includes(canary), 'restricted answer fields must not be copied into model history')
})
