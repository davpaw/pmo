import { CAMPUS_CONNECTIONS, connectionEnvKeys, isConnectionEndpoint, validateCampusFeed } from '../../../src/contracts/campus-connections.js'

/** Server-held credentials. An unset, partial or unconsented connection never contacts a provider. */
/**
 * `onFailure({ system, code })` is told when a configured system fails or sends something inconsistent (step 8.23.26). It gets the system
 * and the code only, never a payload, an error list or a response; whatever it throws is ignored so a ledger fault cannot change what a caller sees.
 */
export const createCampusConnections = ({ env = process.env, fetchImpl = globalThis.fetch, now = Date.now, timeoutMs = 5000, onFailure = null } = {}) => {
  const configs = Object.fromEntries(Object.keys(CAMPUS_CONNECTIONS).map((id) => {
    const [urlKey, tokenKey, consentKey] = connectionEnvKeys(id)
    const url = env[urlKey]
    const token = env[tokenKey]
    return [id, { url, token, enabled: Boolean(url || token || env[consentKey] === 'true'), ready: isConnectionEndpoint(id, url) && typeof token === 'string' && /^[\x21-\x7e]{1,4096}$/.test(token) && env[consentKey] === 'true' }]
  }))
  const request = async (id, options = {}) => {
    const result = await attempt(id, options)
    if (!result.ok && !['not_configured', 'invalid_delivery'].includes(result.code) && typeof onFailure === 'function') { try { onFailure({ system: id, code: result.code }) } catch { /* a failure report never changes the answer */ } }
    return result
  }
  const attempt = async (id, { payload, idempotencyKey } = {}) => {
    const config = configs[id]
    const spec = CAMPUS_CONNECTIONS[id]
    if (!config?.ready || !spec) return { ok: false, code: 'not_configured' }
    if (spec.direction === 'write' && (!payload || !/^[A-Za-z0-9_.:-]{1,240}$/.test(idempotencyKey || ''))) return { ok: false, code: 'invalid_delivery' }
    try {
      const response = await fetchImpl(config.url, {
        method: spec.direction === 'read' ? 'GET' : 'POST',
        redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: { authorization: `Bearer ${config.token}`, accept: 'application/json', ...(payload ? { 'x-requester-id': 'campus-connector', 'x-authenticated': 'true', 'x-roles': 'ROLE_SERVICE' } : {}), ...(payload ? { 'content-type': 'application/json', 'idempotency-key': idempotencyKey } : {}) },
        ...(payload ? { body: JSON.stringify({ requestId: idempotencyKey, parameters: {}, body: { ...payload, idempotencyKey }, stickySessionKey: 'campus-connector' }) } : {}),
      })
      if (!response.ok) return { ok: false, code: 'provider_refused' }
      // Bound response memory even when Content-Length is absent or incorrect.
      const reader = response.body?.getReader()
      if (!reader) return { ok: false, code: 'invalid_response' }
      const chunks = []; let size = 0
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          size += value.length
          if (size > 2 * 1024 * 1024) { await reader.cancel(); return { ok: false, code: 'response_too_large' } }
          chunks.push(value)
        }
      } finally { reader.releaseLock() }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (spec.direction === 'read') {
        const errors = validateCampusFeed(id, body, { now: now() })
        return errors.length ? { ok: false, code: 'invalid_feed', errors } : { ok: true, data: body }
      }
      // The provider must acknowledge this exact key; a 2xx alone does not mean delivery.
      const workflowId = new URL(config.url).pathname.split('/')[4]
      if (body?.requestId !== idempotencyKey || body.workflowId !== workflowId || body.data?.accepted !== true || body.data.idempotencyKey !== idempotencyKey) return { ok: false, code: 'unconfirmed' }
      return { ok: true, status: 'accepted' }
    } catch { return { ok: false, code: 'connection_failed' } }
  }
  return Object.freeze({
    enabled: (id) => Boolean(configs[id]?.enabled),
    configured: (id) => Boolean(configs[id]?.ready),
    read: (id) => CAMPUS_CONNECTIONS[id]?.direction === 'read' ? request(id) : Promise.resolve({ ok: false, code: 'invalid_feed' }),
    send: (id, payload, idempotencyKey) => CAMPUS_CONNECTIONS[id]?.direction === 'write' ? request(id, { payload, idempotencyKey }) : Promise.resolve({ ok: false, code: 'invalid_delivery' }),
    describe: () => Object.fromEntries(Object.keys(configs).map((id) => [id, { configured: Boolean(configs[id].ready) }])),
  })
}
