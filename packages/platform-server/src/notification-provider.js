import { isConnectionUrl } from '../../../src/contracts/campus-connections.js'

/**
 * Where approval requests and outcomes are sent as email and SMS (step 7.3.7). The destination is a GW MCP registry
 * workflow the college installed for messaging; the platform never takes a target from a request. The URL, the
 * credential and the college's confirmation that the workflow may message its people come from the environment of the
 * platform server, set by the setup orchestrator's notifications module. Anything unset, partial or unconfirmed
 * contacts nobody and leaves the message waiting.
 */
export const NOTIFY_ENV_KEYS = Object.freeze({ url: 'HIGHERED_NOTIFY_URL', credential: 'HIGHERED_NOTIFY_TOKEN', consent: 'HIGHERED_NOTIFY_CONSENT' })
export const NOTIFY_SCHEMA = 'highered.notification.v1'
const WORKFLOW_PATH = /^\/v1\/registry\/workflows\/([A-Za-z0-9_.-]+)\/invoke$/
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_.:-]{1,240}$/
const EMAIL = /^[^\s@<>"',;]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/
const PHONE = /^\+[1-9]\d{6,14}$/
const MAX_RESPONSE_BYTES = 256 * 1024

export const isNotificationEndpoint = (value) => isConnectionUrl(value) && WORKFLOW_PATH.test(new URL(value).pathname)
export const isDestinationFor = (channel, destination) => typeof destination === 'string' && (channel === 'email' ? EMAIL.test(destination) && destination.length <= 254 : channel === 'sms' ? PHONE.test(destination) : false)

export const createNotificationProvider = ({ env = process.env, fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}) => {
  const url = env[NOTIFY_ENV_KEYS.url]
  const credential = env[NOTIFY_ENV_KEYS.credential]
  const ready = isNotificationEndpoint(url) && typeof credential === 'string' && /^[\x21-\x7e]{1,4096}$/.test(credential) && env[NOTIFY_ENV_KEYS.consent] === 'true'

  /** One message: { id, kind, channel, to, subject, text }. The id is the idempotency key. */
  const send = async ({ message, idempotencyKey } = {}) => {
    if (!ready) return { ok: false, code: 'not_configured' }
    if (!message || !IDEMPOTENCY_KEY.test(idempotencyKey || '') || idempotencyKey !== message.id || !isDestinationFor(message.channel, message.to)) return { ok: false, code: 'invalid_delivery' }
    try {
      const response = await fetchImpl(url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: { authorization: `Bearer ${credential}`, accept: 'application/json', 'content-type': 'application/json', 'x-requester-id': 'notifications', 'x-authenticated': 'true', 'x-roles': 'ROLE_SERVICE' },
        body: JSON.stringify({
          requestId: idempotencyKey, parameters: {}, stickySessionKey: 'notifications',
          body: { schema: NOTIFY_SCHEMA, idempotencyKey, kind: message.kind, channel: message.channel, to: message.to, ...(message.channel === 'email' ? { subject: message.subject } : {}), text: message.text },
        }),
      })
      if (!response.ok) return { ok: false, code: 'provider_refused' }
      const reader = response.body?.getReader()
      if (!reader) return { ok: false, code: 'unconfirmed' }
      const chunks = []; let size = 0
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          size += value.length
          if (size > MAX_RESPONSE_BYTES) { await reader.cancel(); return { ok: false, code: 'response_too_large' } }
          chunks.push(value)
        }
      } finally { reader.releaseLock() }
      let answer
      try { answer = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return { ok: false, code: 'unconfirmed' } }
      // The workflow must name this exact message; a 2xx alone does not mean anyone was told.
      const workflowId = new URL(url).pathname.split('/')[4]
      const confirmed = answer?.requestId === idempotencyKey && answer.workflowId === workflowId && answer.data?.accepted === true && answer.data.idempotencyKey === idempotencyKey
      return confirmed ? { ok: true } : { ok: false, code: 'unconfirmed' }
    } catch { return { ok: false, code: 'connection_failed' } }
  }

  return Object.freeze({
    configured: () => ready,
    enabled: () => Boolean(url || credential || env[NOTIFY_ENV_KEYS.consent] === 'true'),
    send,
  })
}
