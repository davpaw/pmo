import test from 'node:test'
import assert from 'node:assert/strict'
import { LAUNCHER_HOST, checkRequest, startRefusal } from './guard.js'

const PORT = 5198
const TOKEN = 't'.repeat(32)
const ok = { host: `127.0.0.1:${PORT}`, 'x-launcher-token': TOKEN }
const check = (request, needsToken = true) => checkRequest(request, { port: PORT, token: TOKEN, needsToken })

test('the launcher listens on 127.0.0.1', () => assert.equal(LAUNCHER_HOST, '127.0.0.1'))

test('it refuses to start in production, on a hosted build or CI, or when an address other than this machine is asked for', () => {
  assert.equal(startRefusal({}, 'darwin'), null)
  assert.equal(startRefusal({ NODE_ENV: 'development', HOST: '127.0.0.1' }, 'linux'), null)
  assert.match(startRefusal({ NODE_ENV: 'production' }, 'darwin'), /production/)
  for (const marker of ['VERCEL', 'VERCEL_ENV', 'VERCEL_URL', 'CI']) assert.match(startRefusal({ [marker]: '1' }, 'darwin'), new RegExp(marker))
  for (const name of ['LAUNCHER_HOST', 'HOST', 'HOSTNAME', 'BIND', 'BIND_ADDRESS']) {
    assert.match(startRefusal({ [name]: '0.0.0.0' }, 'darwin'), /listens on 127\.0\.0\.1 only/, name)
    assert.match(startRefusal({ [name]: 'platform.example.edu' }, 'darwin'), /only and has no setting/, name)
  }
  assert.match(startRefusal({}, 'win32'), /process groups/)
})

test('a request from the launcher page is accepted, on either loopback name', () => {
  assert.deepEqual(check({ method: 'GET', headers: ok }), { ok: true })
  assert.deepEqual(check({ method: 'POST', headers: { ...ok, origin: `http://127.0.0.1:${PORT}` } }), { ok: true })
  assert.deepEqual(check({ method: 'POST', headers: { host: `localhost:${PORT}`, origin: `http://localhost:${PORT}`, 'x-launcher-token': TOKEN } }), { ok: true })
})

test('a foreign Host (DNS rebinding), a foreign Origin, or a missing Origin on a change is refused', () => {
  assert.equal(check({ method: 'GET', headers: { ...ok, host: 'evil.example.com' } }).code, 'FOREIGN_HOST')
  assert.equal(check({ method: 'GET', headers: { ...ok, host: `127.0.0.1:${PORT + 1}` } }).code, 'FOREIGN_HOST')
  assert.equal(check({ method: 'GET', headers: { ...ok, host: undefined } }).code, 'FOREIGN_HOST')
  assert.equal(check({ method: 'POST', headers: { ...ok, origin: 'https://evil.example.com' } }).code, 'FOREIGN_ORIGIN')
  assert.equal(check({ method: 'POST', headers: { ...ok, origin: 'null' } }).code, 'FOREIGN_ORIGIN')
  assert.equal(check({ method: 'POST', headers: ok }).code, 'ORIGIN_REQUIRED')
})

test('a missing or wrong token is refused, except for the static page', () => {
  assert.equal(check({ method: 'GET', headers: { host: ok.host } }).code, 'TOKEN_REQUIRED')
  assert.equal(check({ method: 'GET', headers: { ...ok, 'x-launcher-token': 'x'.repeat(32) } }).code, 'TOKEN_REQUIRED')
  assert.equal(check({ method: 'GET', headers: { ...ok, 'x-launcher-token': TOKEN.slice(1) } }).code, 'TOKEN_REQUIRED')
  assert.deepEqual(check({ method: 'GET', headers: { host: ok.host } }, false), { ok: true })
})
