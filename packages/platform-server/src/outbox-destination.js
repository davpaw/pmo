import { isConnectionUrl } from '../../../src/contracts/campus-connections.js'

/**
 * Where approved action packages are sent (step 7.3.2). The destination is a GW MCP registry workflow the college installed
 * for the owning offices; the platform never takes a target from a request. The URL, the credential and the college's
 * confirmation that it may receive these packages come from the environment of the platform server, set by the setup
 * orchestrator's action-outbox module. Anything unset, partial or unconfirmed contacts nobody and leaves the package waiting.
 */
export const OUTBOX_ENV_KEYS = Object.freeze({ url: 'HIGHERED_OUTBOX_URL', credential: 'HIGHERED_OUTBOX_TOKEN', consent: 'HIGHERED_OUTBOX_CONSENT' })
export const OUTBOX_SCHEMA = 'highered.action-package.v1'
const WORKFLOW_PATH = /^\/v1\/registry\/workflows\/([A-Za-z0-9_.-]+)\/invoke$/
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_.:-]{1,240}$/
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024

export const isOutboxEndpoint = (value) => isConnectionUrl(value) && WORKFLOW_PATH.test(new URL(value).pathname)

export const createOutboxDestination = ({ env = process.env, fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}) => {
  const url = env[OUTBOX_ENV_KEYS.url]
  const credential = env[OUTBOX_ENV_KEYS.credential]
  const ready = isOutboxEndpoint(url) && typeof credential === 'string' && /^[\x21-\x7e]{1,4096}$/.test(credential) && env[OUTBOX_ENV_KEYS.consent] === 'true'
  const send = async ({ package: pkg, idempotencyKey } = {}) => {
    if (!ready) return { ok: false, code: 'not_configured' }
    if (!pkg || !IDEMPOTENCY_KEY.test(idempotencyKey || '') || idempotencyKey !== pkg.id) return { ok: false, code: 'invalid_delivery' }
    try {
      const response = await fetchImpl(url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: { authorization: `Bearer ${credential}`, accept: 'application/json', 'content-type': 'application/json', 'x-requester-id': 'action-outbox', 'x-authenticated': 'true', 'x-roles': 'ROLE_SERVICE' },
        body: JSON.stringify({
          requestId: idempotencyKey, parameters: {}, stickySessionKey: 'action-outbox',
          body: {
            schema: OUTBOX_SCHEMA, idempotencyKey, packageId: pkg.id, proposalId: pkg.proposalId, workUnitId: pkg.workUnitId,
            recipient: pkg.recipient, system: pkg.system, target: pkg.target, subjectId: pkg.subjectId,
            approvedBy: pkg.approvedBy, approvedAt: pkg.approvedAt, policyVersions: pkg.policyVersions, fields: pkg.fields,
          },
        }),
      })
      if (!response.ok) return { ok: false, code: 'provider_refused' }
      const reader = response.body?.getReader()
      if (!reader) return { ok: true, acknowledged: false }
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
      try { answer = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return { ok: true, acknowledged: false } }
      // The destination must name this exact package; a 2xx alone means it was handed over, not that anyone has taken it.
      const workflowId = new URL(url).pathname.split('/')[4]
      const acknowledged = answer?.requestId === idempotencyKey && answer.workflowId === workflowId && answer.data?.accepted === true && answer.data.idempotencyKey === idempotencyKey
      return { ok: true, acknowledged }
    } catch { return { ok: false, code: 'connection_failed' } }
  }
  return Object.freeze({
    configured: () => ready,
    enabled: () => Boolean(url || credential || env[OUTBOX_ENV_KEYS.consent] === 'true'),
    send,
  })
}
