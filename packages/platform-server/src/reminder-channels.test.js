import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { REMINDER_ENV, createEmailAdapter, createLogmapSmsAdapter, createSimulatedOutbox, isChannelsUrl, maskDestination, sendSmtp } from './reminder-channels.js'

// Step 8.27.5: the two outbound channels, against a fake proxy and a fake SMTP server. No live send is made here.

const TOKEN = 'proxy-token-value-1234'
const ENV = { [REMINDER_ENV.url]: 'https://channels.example/', [REMINDER_ENV.token]: TOKEN }
const answer = (body, status = 200) => ({ ok: status < 300, status, body: new Response(JSON.stringify(body)).body })

test('text goes only through the logmap-channels proxy with the internal app and token headers, and unset or partial settings send nothing', async () => {
  const calls = []
  const fetchImpl = async (url, options) => { calls.push({ url, options }); return answer({ ok: true, sid: 'SM1' }) }
  const adapter = createLogmapSmsAdapter({ env: ENV, fetchImpl })
  assert.equal(adapter.configured, true)
  assert.deepEqual(await adapter.send({ to: '+15551234567', text: 'An item is due.' }), { ok: true })
  assert.equal(calls[0].url, 'https://channels.example/sms/send')
  assert.equal(calls[0].options.headers['x-internal-token'], TOKEN)
  assert.equal(calls[0].options.headers['x-internal-app'], 'logmap')
  assert.deepEqual(JSON.parse(calls[0].options.body), { to: '+15551234567', message: 'An item is due.', channel: 'sms' })
  assert.equal(calls[0].options.redirect, 'error')
  for (const env of [{}, { [REMINDER_ENV.url]: ENV[REMINDER_ENV.url] }, { [REMINDER_ENV.token]: TOKEN }, { ...ENV, [REMINDER_ENV.url]: 'http://channels.example' }, { ...ENV, [REMINDER_ENV.url]: 'https://u:p@channels.example' }]) {
    let called = false
    const off = createLogmapSmsAdapter({ env, fetchImpl: async () => { called = true; return answer({ ok: true }) } })
    assert.deepEqual(await off.send({ to: '+15551234567', text: 'x' }), { ok: false, code: 'not_configured' })
    assert.equal(called, false)
  }
  assert.equal(isChannelsUrl('http://127.0.0.1:3000'), true, 'loopback http is allowed for local development')
  assert.equal(isChannelsUrl('http://channels.example'), false)
})

test('a refusal, a rate limit, an outage, a slow answer and a non-confirming answer each come back as a short code with no detail', async () => {
  const run = async (fetchImpl) => createLogmapSmsAdapter({ env: ENV, fetchImpl }).send({ to: '+15551234567', text: 'x' })
  assert.equal((await run(async () => answer({ error: 'no' }, 403))).code, 'provider_refused')
  assert.equal((await run(async () => answer({ error: 'slow down' }, 429))).code, 'rate_limited')
  assert.equal((await run(async () => answer({ error: 'down' }, 502))).code, 'provider_unavailable')
  assert.equal((await run(async () => { throw new Error('ECONNREFUSED 10.0.0.1') })).code, 'connection_failed')
  assert.equal((await run(async () => answer({ ok: false }))).code, 'unconfirmed')
  assert.equal((await run(async () => answer('not json'))).code, 'unconfirmed')
  const bad = createLogmapSmsAdapter({ env: ENV, fetchImpl: async () => answer({ ok: true }) })
  assert.equal((await bad.send({ to: '5551234567', text: 'x' })).code, 'invalid_delivery', 'a number must be in international form')
  assert.equal((await bad.send({ to: '+15551234567', text: 'x'.repeat(400) })).code, 'invalid_delivery')
})

test('no credential or number appears in a result', async () => {
  const adapter = createLogmapSmsAdapter({ env: ENV, fetchImpl: async () => { throw new Error(`failed with ${TOKEN} to +15551234567`) } })
  const result = await adapter.send({ to: '+15551234567', text: 'x' })
  assert.doesNotMatch(JSON.stringify(result), /proxy-token|5551234567/)
})

test('with no SMTP provider the email is not sent, is written to a masked simulated outbox and says so; with SMTP the same call sends', async () => {
  const store = new Map()
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
  const outbox = createSimulatedOutbox({ storage, now: () => Date.parse('2026-12-09T12:00:00Z') })
  let sent = null
  const send = async (message) => { sent = message; return { ok: true } }
  const simulated = createEmailAdapter({ env: {}, outbox, send })
  assert.equal(simulated.configured, false)
  assert.deepEqual(await simulated.deliver({ id: 'm1', to: 'ana@college.edu', subject: 'An item is due', text: 'Sign in.' }), { ok: true, simulated: true })
  assert.equal(sent, null, 'nothing is sent')
  assert.deepEqual(outbox.list().map((row) => [row.id, row.status, row.to]), [['m1', 'simulated', 'a***@college.edu']])
  assert.doesNotMatch(store.get('reminder-outbox-v1'), /ana@college/)
  await simulated.deliver({ id: 'm1', to: 'ana@college.edu', subject: 'An item is due', text: 'Sign in.' })
  assert.equal(outbox.list().length, 1, 'the same message is kept once')
  const env = { [REMINDER_ENV.smtpHost]: 'smtp.college.edu', [REMINDER_ENV.smtpPort]: '587', [REMINDER_ENV.smtpUser]: 'noreply@college.edu', [REMINDER_ENV.smtpPassword]: 'secret-password' }
  const real = createEmailAdapter({ env, outbox, send })
  assert.equal(real.configured, true)
  assert.deepEqual(await real.deliver({ id: 'm2', to: 'ana@college.edu', subject: 'An item is due', text: 'Sign in.' }), { ok: true })
  assert.equal(sent.host, 'smtp.college.edu'); assert.equal(sent.to, 'ana@college.edu'); assert.equal(sent.from, 'noreply@college.edu')
  assert.equal(outbox.list().length, 1, 'a real send is not also written to the outbox')
  for (const part of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD']) assert.equal(createEmailAdapter({ env: { ...env, [REMINDER_ENV[{ SMTP_HOST: 'smtpHost', SMTP_PORT: 'smtpPort', SMTP_USER: 'smtpUser', SMTP_PASSWORD: 'smtpPassword' }[part]]]: '' }, outbox, send }).configured, false, `${part} unset`)
  assert.equal(maskDestination('sms', '+15551234567'), '***67')
})

// A scripted fake server socket: it answers each command line with the next reply.
const fakeSocket = (script) => {
  const socket = new EventEmitter()
  const received = []
  socket.setTimeout = () => {}
  socket.destroy = () => { socket.destroyed = true }
  socket.write = (data) => {
    const text = String(data)
    received.push(text)
    const reply = script(text, received)
    if (reply) queueMicrotask(() => socket.emit('data', Buffer.from(reply)))
  }
  queueMicrotask(() => socket.emit('data', Buffer.from('220 fake ready\r\n')))
  return { socket, received }
}
const base = { host: 'smtp.college.edu', user: 'noreply@college.edu', password: 'secret-password', from: 'noreply@college.edu', to: 'ana@college.edu', subject: 'An item is due', text: 'Sign in.\n.hidden dot' }

test('the SMTP client walks EHLO, AUTH, MAIL, RCPT and DATA on an encrypted connection and escapes a leading dot', async () => {
  const { socket, received } = fakeSocket((line) => {
    if (line.startsWith('EHLO')) return '250-fake\r\n250 AUTH LOGIN\r\n'
    if (line.startsWith('AUTH LOGIN')) return '334 VXNlcm5hbWU6\r\n'
    if (line.trim() === Buffer.from(base.user).toString('base64')) return '334 UGFzc3dvcmQ6\r\n'
    if (line.trim() === Buffer.from(base.password).toString('base64')) return '235 ok\r\n'
    if (line.startsWith('MAIL FROM') || line.startsWith('RCPT TO')) return '250 ok\r\n'
    if (line.startsWith('DATA')) return '354 go\r\n'
    if (line.includes('\r\n.\r\n')) return '250 queued\r\n'
    return ''
  })
  assert.deepEqual(await sendSmtp({ ...base, port: 465, connect: () => socket }), { ok: true })
  const data = received.find((line) => line.includes('Subject:'))
  assert.match(data, /Subject: An item is due/); assert.match(data, /\r\n\.\.hidden dot/)
  assert.equal(socket.destroyed, true)
})

test('the SMTP client refuses to send the password without TLS and reports a refusal as a short code', async () => {
  const plain = fakeSocket((line) => (line.startsWith('EHLO') ? '250-fake\r\n250 AUTH LOGIN\r\n' : ''))
  assert.deepEqual(await sendSmtp({ ...base, port: 25, connect: () => plain.socket }), { ok: false, code: 'tls_required' })
  assert.equal(plain.received.some((line) => line.includes(Buffer.from(base.password).toString('base64'))), false, 'the password was never written')
  const refused = fakeSocket((line) => (line.startsWith('EHLO') ? '250-fake\r\n250 AUTH LOGIN\r\n' : line.startsWith('AUTH LOGIN') ? '535 no\r\n' : ''))
  assert.deepEqual(await sendSmtp({ ...base, port: 465, connect: () => refused.socket }), { ok: false, code: 'provider_refused' })
})

test('the setup adapter names the same environment keys as the platform', async () => {
  const { readFileSync } = await import('node:fs')
  const text = readFileSync(new URL('../../setup-orchestrator/src/reminders-adapter.js', import.meta.url), 'utf8')
  const block = /REMINDER_ENV = Object\.freeze\(\{([^}]*)\}\)/.exec(text)[1]
  const names = [...block.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1])
  const { REMINDER_ENV: platform } = await import('./reminder-channels.js')
  assert.ok(names.length >= 7)
  for (const name of names) assert.ok(Object.values(platform).includes(name), name)
})
