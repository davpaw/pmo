/**
 * Add screen feedback to a page. One line in a host page:
 *
 *   window.HIGHERED_FEEDBACK = { endpoint, environment: 'demo', token }
 *   import '@highered/feedback/install'
 *
 * It adds a small Feedback button and the shortcut Alt+Shift+F. It does
 * nothing unless an endpoint and an environment are configured.
 */

import { startAnnotation } from './overlay.js'

const ENVIRONMENTS = ['pilot', 'demo', 'prod']
const LAUNCHER_ID = 'highered-feedback-launcher'

const LAUNCHER_STYLE = `
:host { all: initial; }
button { position: fixed; right: var(--space-4, 16px); bottom: var(--space-4, 16px); z-index: 2147483000; min-height: var(--tap-min, 44px); padding: 0 var(--space-4, 16px); font: var(--size-sm, 15px) var(--font-body, system-ui, sans-serif); border-radius: var(--radius-pill, 999px); border: var(--border-width, 1px) solid var(--border, GrayText); background: var(--surface-1, Canvas); color: var(--text, CanvasText); cursor: pointer; }
button:focus-visible { outline: 2px solid var(--accent, Highlight); outline-offset: 2px; }
`

const MESSAGES = Object.freeze({
  401: 'This device is not allowed to send feedback. Ask for a new link.',
  403: 'This page is not allowed to send feedback.',
  429: 'Too many notes in a minute; wait a little.',
})

/** A `send` that posts to the gateway. The token is read when sending, never stored in the page text. */
export const createSender = ({ endpoint, token, getToken, fetchImpl = (...args) => globalThis.fetch(...args) }) => async (note) => {
  const bearer = typeof getToken === 'function' ? await getToken() : token
  let response
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      body: JSON.stringify(note),
      credentials: 'omit',
    })
  } catch {
    return { ok: false, error: 'Could not reach the feedback service.' }
  }
  const body = await response.json().catch(() => null)
  if (response.ok && body?.ok) return { ok: true, key: body.key, url: body.url }
  return { ok: false, error: MESSAGES[response.status] ?? (typeof body?.error === 'string' ? body.error.slice(0, 200) : 'The note could not be sent.') }
}

export const installFeedback = (config = {}, doc = globalThis.document) => {
  if (!doc || !config.endpoint || !ENVIRONMENTS.includes(config.environment)) return null
  if (doc.getElementById(LAUNCHER_ID)) return null
  const send = createSender(config)
  const open = () => startAnnotation({ doc, send, environment: config.environment, module: config.module ?? null, captureText: config.captureText })

  const host = doc.createElement('div')
  host.id = LAUNCHER_ID
  const shadow = host.attachShadow({ mode: 'open' })
  const style = doc.createElement('style')
  style.textContent = LAUNCHER_STYLE
  const button = doc.createElement('button')
  button.type = 'button'
  button.textContent = 'Feedback'
  button.title = 'Circle part of this screen and tell us what to change (Alt+Shift+F)'
  button.addEventListener('click', open)
  shadow.append(style, button)
  doc.body.append(host)

  const onKey = (event) => { if (event.altKey && event.shiftKey && event.code === 'KeyF') { event.preventDefault(); open() } }
  doc.defaultView.addEventListener('keydown', onKey)
  return { open, remove: () => { doc.defaultView.removeEventListener('keydown', onKey); host.remove() } }
}

if (typeof window !== 'undefined' && window.HIGHERED_FEEDBACK) {
  const start = () => installFeedback(window.HIGHERED_FEEDBACK, document)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true })
  else start()
}
