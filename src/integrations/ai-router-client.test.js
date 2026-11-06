import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AI_COMPLETE_PATH, buildSampleStudentAIRouterPayload, getAIRouterRuntimeConfig, invokeAIRouterTurn } from './ai-router-client.js'
import { sampleUsers } from '../portal-data.js'

const student = sampleUsers.find((user) => user.id === 'student-full')
const requestBody = () => buildSampleStudentAIRouterPayload(student, { task: 'general_guidance' })
const PLATFORM = 'https://platform.example'

/** Runs a test body with the platform hook set, and puts the global back. */
const withPlatform = async (hook, body) => {
  const before = globalThis.HIGHERED_PLATFORM
  globalThis.HIGHERED_PLATFORM = hook
  try { await body() } finally {
    if (before === undefined) delete globalThis.HIGHERED_PLATFORM
    else globalThis.HIGHERED_PLATFORM = before
  }
}

const reply = (body, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) })

test('the browser reaches AIRouter only through the platform, and its config holds no model token', async () => {
  await withPlatform({ baseUrl: `${PLATFORM}/`, getToken: () => 'session' }, () => {
    const config = getAIRouterRuntimeConfig()
    assert.equal(config.endpoint, `${PLATFORM}${AI_COMPLETE_PATH}`)
    assert.equal(AI_COMPLETE_PATH, '/v1/platform/ai/complete')
    assert.deepEqual(Object.keys(config).filter((key) => /token|auth|secret/i.test(key)), ['getToken'])
    assert.equal(config.mode, 'mock', 'the flag is off in this environment')
  })
  await withPlatform({}, () => assert.equal(getAIRouterRuntimeConfig().apiBaseUrl, ''))
})

test('a live call goes to the platform route with the person\'s session and no model token', async () => {
  const calls = []
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return reply({ answer: 'ok' }) }
  const config = { enabled: true, apiBaseUrl: PLATFORM, endpoint: `${PLATFORM}${AI_COMPLETE_PATH}`, getToken: () => 'person-session' }
  const result = await invokeAIRouterTurn({ requestBody: requestBody(), user: student, fetchImpl, config, consentScopes: [] })
  assert.equal(result.mode, 'live')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, `${PLATFORM}/v1/platform/ai/complete`)
  assert.equal(calls[0].init.headers.Authorization, 'Bearer person-session')
  assert.deepEqual(Object.keys(calls[0].init.headers).sort(), ['Authorization', 'Content-Type'])
})

test('without a session no credential is sent at all', async () => {
  let headers
  const config = { enabled: true, apiBaseUrl: PLATFORM, endpoint: `${PLATFORM}${AI_COMPLETE_PATH}`, getToken: () => null }
  await invokeAIRouterTurn({ requestBody: requestBody(), user: student, config, fetchImpl: async (_url, init) => { headers = init.headers; return reply({}) } })
  assert.equal(headers.Authorization, undefined)
})

test('when the platform refuses, has no AIRouter, or cannot be reached, the local answer is kept', async () => {
  const config = { enabled: true, apiBaseUrl: PLATFORM, endpoint: `${PLATFORM}${AI_COMPLETE_PATH}`, getToken: () => 's' }
  const attempts = [
    async () => reply({ error: { code: 'RESTRICTED_FIELD' } }, 422),
    async () => reply({ error: { code: 'AI_NOT_CONFIGURED' } }, 501),
    async () => { throw new TypeError('network down') },
  ]
  for (const fetchImpl of attempts) {
    const result = await invokeAIRouterTurn({ requestBody: requestBody(), user: student, config, fetchImpl })
    assert.equal(result.mode, 'mock-fallback')
    assert.ok(result.response, 'the on-device answer is still produced')
  }
  await assert.rejects(invokeAIRouterTurn({ requestBody: requestBody(), user: student, config, fetchImpl: attempts[0], fallbackToMock: false }), /HTTP 422/)
})

test('with no platform address the local mock answers and nothing is fetched', async () => {
  let called = false
  const result = await invokeAIRouterTurn({
    requestBody: requestBody(),
    user: student,
    config: { enabled: true, apiBaseUrl: '', endpoint: AI_COMPLETE_PATH },
    fetchImpl: async () => { called = true; return reply({}) },
  })
  assert.equal(called, false)
  assert.equal(result.mode, 'mock')
})

test('no browser source reads a model token from the page build', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const banned = ['VITE_AIROUTER_API_' + 'TOKEN', 'VITE_AIROUTER_AUTH_' + 'SCHEME']
  const offenders = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) { walk(full); continue }
      if (!/\.(js|mjs|html|css)$/.test(name)) continue
      const text = readFileSync(full, 'utf8')
      if (banned.some((word) => text.includes(word))) offenders.push(relative(root, full))
    }
  }
  walk(root)
  assert.deepEqual(offenders, [], 'a model token must not be read by the browser build')
})
