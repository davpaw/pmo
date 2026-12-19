import test from 'node:test'
import assert from 'node:assert/strict'
import { signedOutHeaders, signedOutPage } from './signed-out-page.js'

const MASCOT = 'https://cdn.example.edu/panther.png'

test('with a mascot: centred image with its description, the school name, the line and a Sign in again button', () => {
  const html = signedOutPage({ schoolName: 'Example University', mascotUrl: MASCOT, mascotAlt: 'The Panther', nonce: 'n1' })
  assert.match(html, /role="img" aria-label="The Panther"/)
  assert.ok(html.includes(`background-image:url("${MASCOT}")`))
  assert.match(html, /<h1[^>]*>You have been logged out<\/h1>/)
  assert.match(html, /Example University/)
  assert.match(html, /href="\/v1\/platform\/auth\/sign-in"[^>]*>Sign in again/)
  assert.doesNotMatch(html, /<script|<img/)
})

test('without a mascot: a monogram of the school name, no image anywhere', () => {
  const html = signedOutPage({ schoolName: 'example University' })
  assert.match(html, /class="mascot" aria-hidden="true">E</)
  assert.doesNotMatch(html, /url\(/)
})

test('an unsafe mascot address is ignored, and names are escaped', () => {
  const html = signedOutPage({ schoolName: '<b>X</b>', mascotUrl: 'https://x.edu/a"); background:url(//evil' })
  assert.doesNotMatch(html, /url\(/)
  assert.ok(!html.includes('<b>X</b>'))
})

test('Spanish copy', () => {
  const html = signedOutPage({ language: 'es-US' })
  assert.match(html, /lang="es"/)
  assert.match(html, /Cerraste la sesión/)
  assert.match(html, /Iniciar sesión de nuevo/)
})

test('policy: images only from the mascot origin, none without one, no script, no forms', () => {
  assert.match(signedOutHeaders('n', MASCOT)['content-security-policy'], /img-src https:\/\/cdn\.example\.edu;/)
  assert.match(signedOutHeaders('n')['content-security-policy'], /img-src 'none'/)
  const csp = signedOutHeaders('n', MASCOT)['content-security-policy']
  assert.match(csp, /default-src 'none'/)
  assert.doesNotMatch(csp, /script-src/)
  assert.match(csp, /form-action 'none'/)
  assert.equal(signedOutHeaders('n')['cache-control'], 'no-store')
})
