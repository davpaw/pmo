import test from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_WORKSPACE_SERVICE_REGISTRY, WORKSPACE_SERVICE_IDS } from '../contracts/gw-mcp.js'
import { handleShowcaseServiceRequest, invokeShowcaseService, listShowcaseServices, SYNTHETIC_SHOWCASE_FIXTURES } from './showcase-service-registry.js'

const session = { authenticated: true, subjectId: 'showcase-presenter', roles: ['demo-presenter'], scopes: ['highered:*'] }

test('GW MCP registry publishes a synthetic showcase service for every workspace', () => {
  assert.deepEqual(GW_MCP_WORKSPACE_SERVICE_REGISTRY.map((service) => service.workspaceId).sort(), [...WORKSPACE_SERVICE_IDS].sort())
  assert.deepEqual(Object.keys(SYNTHETIC_SHOWCASE_FIXTURES).sort(), [...WORKSPACE_SERVICE_IDS].sort())
  assert.ok(listShowcaseServices().every((service) => service.dataMode === 'synthetic'))
})

test('showcase stubs authorize before returning synthetic records and never write', () => {
  const denied = invokeShowcaseService({ serviceId: 'highered.registration.schedule.answer', question: 'Show the schedule' })
  assert.equal(denied.status, 401)
  assert.equal(denied.body.code, 'AUTHENTICATION_REQUIRED')

  const allowed = invokeShowcaseService({ serviceId: 'highered.registration.schedule.answer', session, channel: 'voice', question: 'Show the schedule' })
  assert.equal(allowed.status, 200)
  assert.equal(allowed.body.service.dataMode, 'synthetic')
  assert.match(allowed.body.answer, /Three complete schedules/)
  assert.equal(allowed.body.authorizationTrace.channel, 'voice')

  const write = invokeShowcaseService({ serviceId: 'highered.registration.schedule.answer', session: { ...session, stepUpVerified: true }, mode: 'execute_action' })
  assert.equal(write.status, 405)
  assert.equal(write.body.code, 'STUB_READ_ONLY')
})

test('HTTP adapter publishes the registry and resolves registered service paths only', () => {
  const registry = handleShowcaseServiceRequest({ pathname: '/v1/showcase/services' })
  assert.equal(registry.status, 200)
  assert.equal(registry.body.services.length, WORKSPACE_SERVICE_IDS.length)

  const answer = handleShowcaseServiceRequest({
    pathname: '/v1/registration/schedules/answer',
    context: session,
    query: { channel: 'accessibility-device', question: 'What fits?' },
  })
  assert.equal(answer.status, 200)
  assert.equal(answer.body.authorizationTrace.channel, 'accessibility-device')
  assert.equal(handleShowcaseServiceRequest({ pathname: '/v1/not-a-showcase-service' }), null)
})
