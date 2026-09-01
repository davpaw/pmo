import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildFAProviderApplicationRequest,
  buildFAProviderApplicationResponse,
  getFAProviderRuntimeConfig,
} from './fa-provider-client.js'

test('getFAProviderRuntimeConfig falls back to mock mode when provider settings are not configured', () => {
  const config = getFAProviderRuntimeConfig()

  assert.equal(config.mode, 'mock')
  assert.equal(config.apiBaseUrl, '')
  assert.equal(config.authScheme, 'Bearer')
})

test('buildFAProviderApplicationRequest and response shape a FAFSA-style aid payload', () => {
  const request = buildFAProviderApplicationRequest({
    studentId: 'stu-123',
    aidYear: '2026-27',
    profile: {
      dependencyStatus: 'dependent',
      term: 'fall',
    },
  })

  const response = buildFAProviderApplicationResponse({
    studentId: 'stu-123',
    status: 'in_review',
    trackingId: 'FA-2026-27-001',
  })

  assert.equal(request.studentId, 'stu-123')
  assert.equal(request.aidYear, '2026-27')
  assert.equal(request.profile.dependencyStatus, 'dependent')
  assert.equal(response.studentId, 'stu-123')
  assert.equal(response.status, 'in_review')
  assert.equal(response.trackingId, 'FA-2026-27-001')
})
