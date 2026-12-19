import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SIGNOUT_ENV, SIGNED_OUT_PATH, signOutFromEnvironment } from './signout-settings.js'

test('blank settings send people to the platform sign-out page', () => {
  assert.deepEqual(signOutFromEnvironment({}), { schoolName: null, redirectUrl: null, mascotUrl: null, mascotAlt: null, next: SIGNED_OUT_PATH })
})

test('valid settings are used, with the configured address as next', () => {
  const s = signOutFromEnvironment({ [SIGNOUT_ENV.redirect]: 'https://www.example.edu/bye', [SIGNOUT_ENV.mascot]: 'https://cdn.example.edu/m.png', [SIGNOUT_ENV.mascotAlt]: 'The Panther' })
  assert.equal(s.next, 'https://www.example.edu/bye')
  assert.equal(s.mascotUrl, 'https://cdn.example.edu/m.png')
  assert.equal(s.mascotAlt, 'The Panther')
})

test('bad values are refused and the message names the setting', () => {
  for (const [key, value] of [[SIGNOUT_ENV.redirect, 'http://example.edu'], [SIGNOUT_ENV.redirect, 'javascript:alert(1)'], [SIGNOUT_ENV.redirect, 'https://u:p@example.edu'], [SIGNOUT_ENV.redirect, 'https://example.edu/#x'], [SIGNOUT_ENV.redirect, 'not a url'], [SIGNOUT_ENV.mascot, 'http://example.edu/m.png'], [SIGNOUT_ENV.mascot, `https://example.edu/${'a'.repeat(2100)}`], [SIGNOUT_ENV.mascotAlt, 'a\nb'], [SIGNOUT_ENV.mascotAlt, 'x'.repeat(201)]]) {
    assert.throws(() => signOutFromEnvironment({ [key]: value }), (e) => e.message.includes(key), `${key}=${value.slice(0, 20)}`)
  }
})

test('the names match the setup adapter', () => {
  const text = readFileSync(new URL('../../setup-orchestrator/src/signout-adapter.js', import.meta.url), 'utf8')
  for (const name of Object.values(SIGNOUT_ENV)) assert.ok(text.includes(`'${name}'`), name)
})
