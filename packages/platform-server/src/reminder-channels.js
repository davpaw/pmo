import net from 'node:net'
import tls from 'node:tls'
import { createHash } from 'node:crypto'

/**
 * The two ways a due-date reminder leaves HigherEd (step 8.27.5).
 *
 * Text: one POST to logmap-channels' outbound route (/sms/send), the owner's SMS and voice project. HigherEd holds only the
 * address of that service and the token it accepts from HigherEd (a proxy credential); the provider's own keys stay in
 * logmap-channels. Both come from the platform server's environment, set from .env.local. Unset, partial or an address that
 * is not https (loopback http is allowed for local development) sends nothing.
 *
 * Email: through SMTP when SMTP_HOST, SMTP_PORT, SMTP_USER and SMTP_PASSWORD are all set; otherwise nothing is sent and the
 * message is written to a local outbox marked "simulated". The outbox keeps a masked address, never the full one.
 *
 * Neither adapter logs, stores or returns a phone number, an address or a credential.
 */
export const REMINDER_ENV = Object.freeze({
  url: 'LOGMAP_CHANNELS_URL', token: 'LOGMAP_CHANNELS_PROXY_TOKEN',
  smtpHost: 'SMTP_HOST', smtpPort: 'SMTP_PORT', smtpUser: 'SMTP_USER', smtpPassword: 'SMTP_PASSWORD', smtpFrom: 'SMTP_FROM',
  utcOffset: 'REMINDER_UTC_OFFSET_MINUTES', interval: 'REMINDER_INTERVAL_MINUTES',
})
const PHONE = /^\+[1-9]\d{7,14}$/
const EMAIL = /^[^\s@<>"',;]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/
const TOKEN = /^[\x21-\x7e]{8,4096}$/
const HOST = /^[A-Za-z0-9.-]{1,253}$/
const MAX_RESPONSE_BYTES = 16 * 1024

export const isDestination = (channel, value) => typeof value === 'string' && (channel === 'sms' ? PHONE.test(value) : channel === 'email' ? EMAIL.test(value) && value.length <= 254 : false)
export const maskDestination = (channel, value) => (channel === 'email' ? `${value.slice(0, 1)}***${value.slice(value.indexOf('@'))}` : `***${value.slice(-2)}`)
const loopback = (hostname) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
export const isChannelsUrl = (value) => {
  try {
    const url = new URL(value)
    if (url.username || url.password || url.search || url.hash) return false
    return url.protocol === 'https:' || (url.protocol === 'http:' && loopback(url.hostname))
  } catch { return false }
}

export const createLogmapSmsAdapter = ({ env = process.env, fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) => {
  const base = env[REMINDER_ENV.url], token = env[REMINDER_ENV.token]
  const ready = isChannelsUrl(base) && typeof token === 'string' && TOKEN.test(token)
  const endpoint = ready ? `${base.replace(/\/+$/, '')}/sms/send` : null
  /** One text: { to, text }. Returns { ok } or { ok: false, code } with a code from a short fixed list. */
  const send = async ({ to, text } = {}) => {
    if (!ready) return { ok: false, code: 'not_configured' }
    if (!isDestination('sms', to) || typeof text !== 'string' || !text.trim() || text.length > 320) return { ok: false, code: 'invalid_delivery' }
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'content-type': 'application/json', accept: 'application/json', 'x-internal-app': 'logmap', 'x-internal-token': token },
        body: JSON.stringify({ to, message: text, channel: 'sms' }),
      })
      if (!response.ok) return { ok: false, code: response.status === 429 ? 'rate_limited' : response.status >= 500 ? 'provider_unavailable' : 'provider_refused' }
      const reader = response.body?.getReader()
      if (!reader) return { ok: false, code: 'unconfirmed' }
      const chunks = []; let size = 0
      try {
        for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > MAX_RESPONSE_BYTES) { await reader.cancel(); return { ok: false, code: 'response_too_large' } } chunks.push(value) }
      } finally { reader.releaseLock() }
      let answer
      try { answer = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return { ok: false, code: 'unconfirmed' } }
      return answer?.ok === true ? { ok: true } : { ok: false, code: 'unconfirmed' }
    } catch { return { ok: false, code: 'connection_failed' } }
  }
  return Object.freeze({ configured: ready, send })
}

/**
 * A small SMTP submission client over node:net / node:tls (no provider SDK). Port 465 is implicit TLS; any other port must
 * offer STARTTLS, and the password is never sent over a connection that is not encrypted.
 */
const readReply = (socket) => new Promise((resolve, reject) => {
  let buffer = ''
  const onData = (chunk) => {
    buffer += chunk.toString('utf8')
    const lines = buffer.split('\r\n')
    const last = lines.at(-2)
    if (lines.length >= 2 && last && /^\d{3} /.test(last)) { cleanup(); resolve({ code: Number(last.slice(0, 3)), text: lines.slice(0, -1).join('\n') }) }
  }
  const onError = (error) => { cleanup(); reject(error) }
  const onClose = () => { cleanup(); reject(new Error('closed')) }
  const cleanup = () => { socket.off('data', onData); socket.off('error', onError); socket.off('close', onClose) }
  socket.on('data', onData); socket.on('error', onError); socket.on('close', onClose)
})
const header = (value) => String(value).replace(/[\r\n]+/g, ' ').slice(0, 200)

export const sendSmtp = async ({ host, port, user, password, from, to, subject, text, timeoutMs = 10000, connect = null }) => {
  const implicit = Number(port) === 465
  let socket = connect ? connect() : implicit ? tls.connect({ host, port: Number(port), servername: host }) : net.connect({ host, port: Number(port) })
  socket.setTimeout(timeoutMs, () => socket.destroy(new Error('timeout')))
  try {
    const expect = async (codes) => { const reply = await readReply(socket); if (!codes.includes(reply.code)) throw Object.assign(new Error('smtp_refused'), { reply }); return reply }
    const command = async (line, codes) => { socket.write(`${line}\r\n`); return expect(codes) }
    await expect([220])
    let hello = await command('EHLO highered', [250])
    if (!implicit) {
      if (!/STARTTLS/i.test(hello.text)) return { ok: false, code: 'tls_required' }
      await command('STARTTLS', [220])
      socket = tls.connect({ socket, servername: host })
      socket.setTimeout(timeoutMs, () => socket.destroy(new Error('timeout')))
      hello = await command('EHLO highered', [250])
    }
    const login = (value) => Buffer.from(value).toString('base64')
    await command('AUTH LOGIN', [334]); await command(login(user), [334]); await command(login(password), [235])
    await command(`MAIL FROM:<${from}>`, [250]); await command(`RCPT TO:<${to}>`, [250, 251]); await command('DATA', [354])
    const body = text.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..')
    socket.write(`From: ${header(from)}\r\nTo: ${header(to)}\r\nSubject: ${header(subject)}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}\r\n.\r\n`)
    await expect([250])
    socket.write('QUIT\r\n')
    return { ok: true }
  } catch (error) { return { ok: false, code: error?.reply ? 'provider_refused' : 'connection_failed' } } finally { socket.destroy() }
}

/** The outbox of messages that were not sent because no SMTP provider is set up. Local, bounded, masked. */
export const createSimulatedOutbox = ({ storage, key = 'reminder-outbox-v1', max = 200, now = () => Date.now() } = {}) => {
  const read = () => { try { const rows = JSON.parse(storage?.getItem(key) || '[]'); return Array.isArray(rows) ? rows : [] } catch { return [] } }
  return Object.freeze({
    add({ id, to, subject, text }) {
      const rows = read().filter((row) => row.id !== id)
      rows.push({ id, status: 'simulated', channel: 'email', to: maskDestination('email', to), subject, text, at: new Date(now()).toISOString() })
      storage?.setItem(key, JSON.stringify(rows.slice(-max)))
    },
    list: () => read().map((row) => ({ ...row })),
  })
}

export const createEmailAdapter = ({ env = process.env, outbox, send = sendSmtp } = {}) => {
  const host = env[REMINDER_ENV.smtpHost], port = env[REMINDER_ENV.smtpPort], user = env[REMINDER_ENV.smtpUser], password = env[REMINDER_ENV.smtpPassword]
  const from = env[REMINDER_ENV.smtpFrom] || user
  const configured = HOST.test(host || '') && /^\d{2,5}$/.test(port || '') && Boolean(user) && Boolean(password) && EMAIL.test(from || '')
  /** One email: { id, to, subject, text }. Returns { ok, simulated? } or { ok: false, code }. */
  const deliver = async ({ id, to, subject, text } = {}) => {
    if (!isDestination('email', to) || typeof subject !== 'string' || typeof text !== 'string' || !id) return { ok: false, code: 'invalid_delivery' }
    if (!configured) { outbox?.add({ id, to, subject, text }); return { ok: true, simulated: true } }
    const result = await send({ host, port, user, password, from, to, subject, text })
    return result.ok ? { ok: true } : { ok: false, code: result.code }
  }
  return Object.freeze({ configured, simulated: !configured, deliver })
}

export const idFor = (...parts) => createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 24)
