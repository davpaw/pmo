/**
 * The HTTP side of feedback: POST /api/feedback files a note in Jira.
 *
 * Browser input is untrusted. The handler checks who is asking and where from,
 * limits the rate and the size, validates and masks the note, and answers with
 * the issue key only. Jira's own errors are mapped to short fixed messages.
 */

import { validateScreenshot } from './screenshot-validation.js'
import { normalizeAnnotation } from './annotation.js'
import { JIRA_MESSAGES, buildFeedbackIssue } from './jira.js'

export const FEEDBACK_PATH = '/api/feedback'
export const MAX_BODY = 1450 * 1024
export const MAX_PER_MINUTE = 10

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers })
  res.end(JSON.stringify(body))
}

const readBody = (req) => new Promise((resolve) => {
  const chunks = []
  let size = 0
  let tooBig = false
  req.on('data', (chunk) => {
    size += chunk.length
    if (size > MAX_BODY) tooBig = true
    else chunks.push(chunk)
  })
  req.on('end', () => resolve(tooBig ? { tooBig } : { text: Buffer.concat(chunks).toString('utf8') }))
  req.on('error', () => resolve({ tooBig: false, text: '' }))
})

/**
 * @param {object} options
 * @param {{ createIssue: Function }} options.jira
 * @param {object} options.config  resolved Jira settings
 * @param {(req) => Promise<{id: string, role?: string} | null>} options.authorize
 * @param {string[]} [options.origins]  browser origins allowed to call this
 * @param {(event: object) => void} [options.onEvent]  audit hook
 * @param {() => number} [options.now]
 */
export const createFeedbackHandler = ({ jira, config, authorize, origins = [], onEvent = () => {}, now = Date.now }) => {
  const allowed = new Set(origins)
  const recent = new Map()

  const limited = (actor) => {
    const cutoff = now() - 60_000
    const times = (recent.get(actor) ?? []).filter((time) => time > cutoff)
    if (times.length >= MAX_PER_MINUTE) { recent.set(actor, times); return true }
    times.push(now())
    recent.set(actor, times)
    if (recent.size > 500) for (const [key, value] of recent) if (!value.some((time) => time > cutoff)) recent.delete(key)
    return false
  }

  /** Returns true when the request was for this handler. */
  return async (req, res) => {
    const path = String(req.url ?? '').split('?')[0]
    if (path !== FEEDBACK_PATH) return false

    const origin = req.headers?.origin
    const known = origin !== undefined && allowed.has(origin)
    const cors = known ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : { Vary: 'Origin' }

    if (req.method === 'OPTIONS') {
      send(res, known ? 204 : 403, known ? undefined : { ok: false, error: 'That origin is not allowed.' }, known ? { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600' } : cors)
      return true
    }
    if (req.method !== 'POST') { send(res, 405, { ok: false, error: 'Use POST.' }, { ...cors, Allow: 'POST, OPTIONS' }); return true }
    if (origin !== undefined && !known) { send(res, 403, { ok: false, error: 'That origin is not allowed.' }, cors); return true }
    if (!/^application\/json\b/i.test(String(req.headers?.['content-type'] ?? ''))) { send(res, 415, { ok: false, error: 'Send JSON.' }, cors); return true }

    const actor = await authorize(req).catch(() => null)
    if (!actor) { send(res, 401, { ok: false, error: 'Sign in again; this device is not allowed to send feedback.' }, cors); return true }
    if (limited(actor.id)) { send(res, 429, { ok: false, error: 'Too many notes in a minute; wait a little.' }, cors); return true }
    if (!config.configured) { send(res, 503, { ok: false, error: JIRA_MESSAGES.not_configured }, cors); return true }

    const body = await readBody(req)
    if (body.tooBig) { send(res, 413, { ok: false, error: 'That note is too large.' }, cors); return true }
    let input
    try { input = JSON.parse(body.text) } catch { send(res, 400, { ok: false, error: 'The note was not valid JSON.' }, cors); return true }

    const { screenshot: image, ...note } = input && typeof input === 'object' ? input : {}
    if (Buffer.byteLength(JSON.stringify(note)) > 32 * 1024) { send(res, 413, { ok: false, error: 'That note is too large.' }, cors); return true }
    const screenshot = validateScreenshot(image)
    if (!screenshot.ok) { send(res, 400, { ok: false, error: 'The screenshot is invalid or too large.' }, cors); return true }
    const checked = normalizeAnnotation(input)
    if (!checked.ok) { send(res, 400, { ok: false, error: 'The note is incomplete.', details: checked.errors }, cors); return true }

    const result = await jira.createIssue(buildFeedbackIssue(checked.annotation, config, actor))
    if (!result.ok) {
      onEvent({ type: 'feedback.failed', actor: actor.id, code: result.code })
      send(res, 502, { ok: false, error: JIRA_MESSAGES[result.code] ?? JIRA_MESSAGES.server }, cors)
      return true
    }
    onEvent({ type: 'feedback.created', actor: actor.id, role: actor.role ?? null, key: result.key, environment: checked.annotation.environment, module: checked.annotation.module })
    let attachmentError = false
    if (screenshot.bytes) {
      let attached
      try { attached = await jira.addAttachment(result.key, screenshot.bytes) } catch { attached = { ok: false } }
      attachmentError = !attached.ok
      onEvent({ type: attached.ok ? 'feedback.attachment.created' : 'feedback.attachment.failed', actor: actor.id, key: result.key })
    }
    send(res, 201, { ok: true, key: result.key, url: result.url, ...(attachmentError ? { attachmentError: true } : {}) }, cors)
    return true
  }
}
