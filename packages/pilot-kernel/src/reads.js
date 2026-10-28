import { html } from '@highered/shared-ui'

/**
 * Honest states for data read from the platform. A screen must never turn
 * "we have not been given this yet" into "there is nothing", or a refused
 * request into an empty page. Each outcome of a read gets its own state and
 * its own words, and a module can word each of its read units for its own
 * screen.
 *
 * What the platform sends (see the platform API):
 *   200 { data: { found: true, ... } }                      loaded
 *   200 { data: { found: true, missing: ['grades'] } }      partial
 *   200 { data: { found: false, notLoaded: true } }         the college has not published it
 *   200 { data: { found: false } }                          loaded, and this person has none
 *   401 { error: { code: 'AUTHENTICATION_REQUIRED' } }      the session ended
 *   403 { error: { code: 'STEP_UP_REQUIRED' } }             a second confirmation is needed
 *   403 { error: { code: ... } }                            the role may not read this
 *   501 { error: { code: 'NOT_IMPLEMENTED' } }              no service provides it yet
 * Only the state is kept here, never the records: the data stays with the view
 * that draws it.
 */
export const READ_STATUS = Object.freeze({
  LOADING: 'loading',
  LOADED: 'loaded',
  PARTIAL: 'partial',
  NOT_LOADED: 'not-loaded',
  NO_RESULT: 'no-result',
  NOT_AVAILABLE: 'not-available',
  DENIED: 'denied',
  SESSION_EXPIRED: 'session-expired',
  STEP_UP_REQUIRED: 'step-up-required',
  FAILED: 'failed',
})

const S = READ_STATUS
const MAX_TEXT = 300
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const clean = (value) => (typeof value === 'string' ? value.trim().slice(0, MAX_TEXT) : '')

/** The states that replace a screen, as opposed to `loaded` and `partial`, which show it. */
export const BLOCKING_STATUSES = Object.freeze([S.LOADING, S.NOT_LOADED, S.NO_RESULT, S.NOT_AVAILABLE, S.DENIED, S.SESSION_EXPIRED, S.STEP_UP_REQUIRED, S.FAILED])

/** The two states that interrupt the person, not just the screen. */
export const SESSION_STATUSES = Object.freeze({ [S.SESSION_EXPIRED]: 'expired', [S.STEP_UP_REQUIRED]: 'step-up' })

/**
 * Reads a platform response, `{ status, body }`, into one state.
 * A missing or unreadable response, including a failed network call, is `failed`.
 */
export const classifyRead = (response) => {
  if (!isObject(response) || !Number.isInteger(response.status)) return { status: S.FAILED, message: '' }
  const { status } = response
  const body = isObject(response.body) ? response.body : {}
  const error = isObject(body.error) ? body.error : null
  const code = clean(error?.code)
  const message = clean(error?.message)

  if (code === 'STEP_UP_REQUIRED') return { status: S.STEP_UP_REQUIRED, code, message }
  if (status === 401) return { status: S.SESSION_EXPIRED, code: code || 'AUTHENTICATION_REQUIRED', message }
  if (status === 403) return { status: S.DENIED, code, message }
  if (status === 501 || code === 'NOT_IMPLEMENTED') return { status: S.NOT_AVAILABLE, code: code || 'NOT_IMPLEMENTED', message }
  if (status < 200 || status >= 300 || error) return { status: S.FAILED, code, message }

  const data = isObject(body.data) ? body.data : body
  if (data.found === false) return data.notLoaded === true ? { status: S.NOT_LOADED, message: clean(data.message) } : { status: S.NO_RESULT, message: clean(data.message) }
  const missing = Array.isArray(data.missing) ? data.missing.map(clean).filter(Boolean) : []
  if (missing.length || data.partial === true) return { status: S.PARTIAL, missing }
  return { status: S.LOADED }
}

const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1)
const listOf = (items) => items.join(', ')

/**
 * The words for one state of one read unit; a loaded read has none. A unit is `{ label, notLoaded?, noResult?, partial? }, label a lower-case noun phrase such as `your balance``;
 * the optional text replaces the default sentence for that state.
 */
export const readWording = (unit, read) => {
  const label = unit.label
  switch (read.status) {
    case S.LOADED:
      return null
    case S.LOADING:
      return { title: `Loading ${label}`, message: 'This is still being read. Nothing is shown until it arrives.', action: '', tone: 'neutral', role: 'status' }
    case S.NOT_LOADED:
      return {
        title: `${cap(label)} is not loaded yet`,
        message: unit.notLoaded || 'The college has not published the data this needs, so nothing was checked. That is not an answer about you or your record.',
        action: 'Ask the person who loads your college’s data to publish it. This screen shows it as soon as it is.',
        tone: 'warn',
        role: 'status',
      }
    case S.NO_RESULT:
      return {
        title: `${cap(label)} has nothing to show`,
        message: unit.noResult || read.message || 'The data is loaded and there is nothing on file here.',
        action: 'If you expected something, check with the office that owns it.',
        tone: 'neutral',
        role: 'status',
      }
    case S.PARTIAL:
      return {
        title: `${cap(label)} is incomplete`,
        message: `${unit.partial || 'Some of the data behind this is not loaded. Totals and lists below may be short.'}${read.missing?.length ? ` Missing: ${listOf(read.missing)}.` : ''}`,
        action: 'Do not treat a missing figure as zero.',
        tone: 'warn',
        role: 'status',
      }
    case S.NOT_AVAILABLE:
      return { title: `${cap(label)} is not available yet`, message: 'No service provides this data in this release.', action: 'Nothing is wrong with your record.', tone: 'neutral', role: 'status' }
    case S.DENIED:
      return { title: `You cannot open ${label}`, message: read.message || 'Your role does not permit this.', action: 'Ask your administrator if you need access.', tone: 'warn', role: 'alert' }
    case S.SESSION_EXPIRED:
      return { title: `${cap(label)} needs you to sign in again`, message: 'Your session ended, so this was not read. You are still on this screen, and a reason you were writing is kept.', action: 'Sign in again, then continue.', tone: 'warn', role: 'alert' }
    case S.STEP_UP_REQUIRED:
      return { title: `${cap(label)} needs a second confirmation`, message: 'This needs the code we sent you before it can be read or changed. You are still on this screen.', action: 'Confirm with the code, then continue.', tone: 'warn', role: 'alert' }
    default:
      return { title: `${cap(label)} could not be read`, message: 'The read failed, so this is not an answer about you or your record.', action: 'Try again in a moment.', tone: 'warn', role: 'alert' }
  }
}

/** One notice for one read unit in one state. */
export const renderReadNotice = (unit, read, unitId = '') => {
  const words = readWording(unit, read)
  return html`<section class="notice ${words.tone === 'warn' ? 'notice--warn' : ''}" role="${words.role}" data-read-state="${read.status}" data-read-unit="${unitId}">
  <h2>${words.title}</h2>
  <p>${words.message}</p>
  ${words.action && html`<p class="muted">${words.action}</p>`}
</section>`
}

/**
 * Wraps a view so it shows what a read really returned. With no read recorded
 * the view draws as before. With a blocking state the notice replaces the view;
 * with `partial` the notice sits above it. `units` is one unit id or several.
 */
export const readGate = (units, render) => (state, meta) => {
  const defined = meta.reads?.[state.role] || {}
  const known = [].concat(units).map((id) => [id, state.reads?.[id]]).filter(([, read]) => read)
  const unitOf = (id) => defined[id] || { label: id }
  const blocking = known.filter(([, read]) => BLOCKING_STATUSES.includes(read.status))
  if (blocking.length) return html`<div class="stack">${blocking.map(([id, read]) => renderReadNotice(unitOf(id), read, id))}</div>`
  const partial = known.filter(([, read]) => read.status === S.PARTIAL)
  const view = render(state, meta)
  if (!partial.length) return view
  return html`<div class="stack">${partial.map(([id, read]) => renderReadNotice(unitOf(id), read, id))}${view}</div>`
}

/** The banner for a session that ended or a step-up that is needed. It names the screen the person stays on. */
export const renderSessionBanner = (state, meta) => {
  const session = state.session
  if (!session) return ''
  const routes = meta.routes[session.place.role] || []
  const screen = routes.find((route) => route.id === session.place.route)?.label || 'this screen'
  const expired = session.kind === 'expired'
  return html`<div class="banner" role="alert" data-session="${session.kind}">
    <p><strong>${expired ? 'Your session ended.' : 'This needs a second confirmation.'}</strong>
      ${expired ? ' Sign in again to keep going.' : ' Confirm with the code we sent you to keep going.'}
      You stay on ${screen}, and a reason you were writing is kept.</p>
    <button type="button" class="btn" data-action="resume-session">${expired ? 'I have signed in again' : 'I have confirmed'}</button>
  </div>`
}
