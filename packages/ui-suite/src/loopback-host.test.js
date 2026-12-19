import test from 'node:test'
import assert from 'node:assert/strict'
import { loopbackRedirect } from './loopback-host.js'

test('a request on localhost goes to the same path and query on 127.0.0.1', () => {
  assert.equal(loopbackRedirect('localhost:5181', '/v1/platform/auth/sign-in?returnTo=/'), 'http://127.0.0.1:5181/v1/platform/auth/sign-in?returnTo=/')
  assert.equal(loopbackRedirect('LOCALHOST:5181', '/'), 'http://127.0.0.1:5181/')
  assert.equal(loopbackRedirect('[::1]:5181', '/a'), 'http://127.0.0.1:5181/a')
  assert.equal(loopbackRedirect('localhost', '/'), 'http://127.0.0.1/')
})

test('a request already on 127.0.0.1 is served as before', () => {
  assert.equal(loopbackRedirect('127.0.0.1:5181', '/'), null)
  assert.equal(loopbackRedirect('127.0.0.1', '/x'), null)
  assert.equal(loopbackRedirect(undefined, '/'), null)
})

test('the redirect cannot be turned into another site', () => {
  assert.equal(loopbackRedirect('localhost:5181', '//evil.example/x'), 'http://127.0.0.1:5181/')
  assert.equal(loopbackRedirect('localhost:5181', 'http://evil.example/'), 'http://127.0.0.1:5181/')
})
